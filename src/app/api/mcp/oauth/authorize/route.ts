import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user";
import {
  readClientId,
  makeAuthCode,
  isAllowedRedirect,
  resolveIdentity,
} from "@/lib/mcp-oauth/tokens";

// OAuth 2.1 authorization endpoint. Authenticates the user with their existing
// workspace session, shows a one-click consent, then redirects back to the
// client (Claude) with a code.
//
// Lives under /api so the auth middleware doesn't bounce it to /login itself —
// instead this handler does its own session check and preserves the return URL.
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const p = url.searchParams;

  const responseType = p.get("response_type");
  const clientId = p.get("client_id") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  const codeChallenge = p.get("code_challenge") ?? "";
  const codeChallengeMethod = p.get("code_challenge_method") ?? "S256";
  const state = p.get("state") ?? "";
  const scope = p.get("scope") ?? "mcp";
  const approved = p.get("approved") === "1";

  // ── Validate the client + redirect BEFORE trusting the redirect_uri ─────────
  const client = readClientId(clientId);
  if (!client) {
    return errorPage(
      "Invalid client",
      "The OAuth client_id is missing or invalid. Try removing and re-adding the connector.",
    );
  }
  if (
    !redirectUri ||
    !client.redirect_uris.includes(redirectUri) ||
    !isAllowedRedirect(redirectUri)
  ) {
    return errorPage(
      "Invalid redirect",
      "The redirect_uri is not registered for this client.",
    );
  }

  // From here, errors can be returned to the (validated) redirect_uri.
  const bounce = (params: Record<string, string>) => {
    const u = new URL(redirectUri);
    Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
    if (state) u.searchParams.set("state", state);
    return NextResponse.redirect(u.toString());
  };

  if (responseType !== "code") {
    return bounce({ error: "unsupported_response_type" });
  }
  if (!codeChallenge || codeChallengeMethod !== "S256") {
    return bounce({
      error: "invalid_request",
      error_description: "PKCE S256 code_challenge required",
    });
  }

  // ── Require a workspace login; preserve the return URL through /login ────────
  const user = await getCurrentUser();
  if (!user) {
    const next = url.pathname + url.search;
    const login = new URL("/login", url.origin);
    login.searchParams.set("next", next);
    return NextResponse.redirect(login.toString());
  }

  // ── Resolve identity → decide org-scoped vs personal (all-orgs) grant ────────
  const identity = await resolveIdentity(user.id);
  const multiOrg = (identity?.orgCount ?? 1) > 1 && !!identity?.authUserId;
  // Default: multi-org users get a personal (all-orgs) grant, single-org users
  // get an org-scoped one — mirrors the API-key UI default. Overridable via
  // the consent buttons (?personal=1|0). A personal token does NOT silently
  // pick an org: the MCP surface makes the agent choose/ask per call.
  const personalParam = p.get("personal");
  const personal = personalParam != null ? personalParam === "1" : multiOrg;

  // ── Consent ──────────────────────────────────────────────────────────────────
  if (!approved) {
    return consentPage({
      url,
      userName: user.name,
      userEmail: user.email,
      orgName: user.org_name,
      orgCount: identity?.orgCount ?? 1,
      multiOrg,
      redirectUri,
      state,
    });
  }

  // ── Approved → issue a short-lived, PKCE-bound auth code ─────────────────────
  const usePersonal = personal && !!identity?.authUserId;
  const grant = usePersonal
    ? {
        personal: true as const,
        auth_user_id: identity!.authUserId!,
        client_id: clientId,
      }
    : {
        personal: false as const,
        person_id: user.id,
        org_id: user.org_id,
        client_id: clientId,
      };
  const code = makeAuthCode({
    ...grant,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
  });
  void scope;
  return bounce({ code });
}

function htmlResponse(html: string, status = 200) {
  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c] as string,
  );
}

function errorPage(title: string, detail: string) {
  return htmlResponse(
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
     <div style="font-family:ui-sans-serif,system-ui,Arial;max-width:440px;margin:80px auto;padding:24px;border:1px solid #eee;border-radius:12px">
       <h2 style="margin:0 0 8px">${esc(title)}</h2>
       <p style="color:#666">${esc(detail)}</p>
     </div>`,
    400,
  );
}

function consentPage(args: {
  url: URL;
  userName: string;
  userEmail: string;
  orgName: string;
  orgCount: number;
  multiOrg: boolean;
  redirectUri: string;
  state: string;
}) {
  const approveUrlFor = (personal: boolean) => {
    const u = new URL(args.url.toString());
    u.searchParams.set("approved", "1");
    u.searchParams.set("personal", personal ? "1" : "0");
    return esc(u.toString());
  };
  const cancelUrl = new URL(args.redirectUri);
  cancelUrl.searchParams.set("error", "access_denied");
  if (args.state) cancelUrl.searchParams.set("state", args.state);

  // Single-org user: one button (org-scoped). Multi-org user: choose all-orgs
  // (personal/PAT — Claude asks which org per task) or just this org.
  const actions = args.multiOrg
    ? `<a href="${approveUrlFor(true)}" style="display:block;text-align:center;padding:11px;border-radius:9px;background:#4f46e5;color:#fff;text-decoration:none;font-weight:600;margin-bottom:8px">Authorize all my organizations (${args.orgCount})</a>
       <a href="${approveUrlFor(false)}" style="display:block;text-align:center;padding:10px;border-radius:9px;border:1px solid #c7d2fe;color:#4f46e5;text-decoration:none;font-weight:600;margin-bottom:8px">Just ${esc(args.orgName)}</a>
       <a href="${esc(cancelUrl.toString())}" style="display:block;text-align:center;padding:9px;border-radius:9px;color:#666;text-decoration:none">Cancel</a>`
    : `<div style="display:flex;gap:10px">
         <a href="${esc(cancelUrl.toString())}" style="flex:1;text-align:center;padding:10px;border-radius:9px;border:1px solid #e0e0e0;color:#333;text-decoration:none">Cancel</a>
         <a href="${approveUrlFor(false)}" style="flex:2;text-align:center;padding:10px;border-radius:9px;background:#4f46e5;color:#fff;text-decoration:none;font-weight:600">Authorize</a>
       </div>`;

  const scopeNote = args.multiOrg
    ? `<p style="color:#666;margin:0 0 18px;font-size:13px">You belong to <b>${args.orgCount}</b> organizations. "All my organizations" lets Claude work across them — it will <b>ask you which org</b> before creating anything; "Just this org" limits it to ${esc(args.orgName)}.</p>`
    : "";

  return htmlResponse(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
     <title>Connect to Autometa Workspace</title>
     <div style="font-family:ui-sans-serif,system-ui,Arial;background:#f7f7f5;min-height:100vh;display:grid;place-items:center;margin:0">
       <div style="background:#fff;max-width:430px;width:90%;padding:28px;border:1px solid #e9e8e4;border-radius:14px;box-shadow:0 4px 20px rgba(0,0,0,.06)">
         <div style="width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#4f46e5,#7c3aed);display:grid;place-items:center;color:#fff;font-weight:700;margin-bottom:16px">A</div>
         <h2 style="margin:0 0 6px;font-size:20px">Connect Claude to Autometa Workspace</h2>
         <p style="color:#666;margin:0 0 16px;font-size:14px">Claude will be able to read and act on your workspace data as you.</p>
         <div style="background:#f7f7f5;border:1px solid #eee;border-radius:10px;padding:12px 14px;margin-bottom:16px;font-size:14px">
           <div><b>${esc(args.userName)}</b> <span style="color:#888">(${esc(args.userEmail)})</span></div>
           <div style="color:#666;margin-top:2px">Current org: <b>${esc(args.orgName)}</b></div>
         </div>
         ${scopeNote}
         ${actions}
         <p style="color:#999;font-size:11px;margin:16px 0 0">Revoke anytime in Settings → Integrations (shows as a "Claude (OAuth)" key).</p>
       </div>
     </div>`,
  );
}
