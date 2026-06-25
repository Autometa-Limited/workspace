import { NextRequest, NextResponse } from "next/server";
import {
  readAuthCode,
  readRefreshToken,
  makeRefreshToken,
  mintAccessToken,
  verifyPkce,
} from "@/lib/mcp-oauth/tokens";

// OAuth 2.1 token endpoint. Exchanges an authorization code (PKCE) or a refresh
// token for an access token. The access token is a real `amk_` org key minted
// into the existing api_keys table — the MCP endpoint validates it unchanged.
export async function POST(request: NextRequest) {
  // Accept both form-encoded (OAuth default) and JSON bodies.
  const params = await readBody(request);

  const grantType = params.get("grant_type");
  const clientId = params.get("client_id") ?? "";

  if (grantType === "authorization_code") {
    const code = params.get("code") ?? "";
    const verifier = params.get("code_verifier") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";

    const payload = readAuthCode(code);
    if (!payload) return tokenError("invalid_grant", "Code invalid or expired");
    if (payload.client_id !== clientId)
      return tokenError("invalid_grant", "client_id mismatch");
    if (payload.redirect_uri !== redirectUri)
      return tokenError("invalid_grant", "redirect_uri mismatch");
    if (!verifyPkce(verifier, payload.code_challenge))
      return tokenError("invalid_grant", "PKCE verification failed");

    return issueTokens({
      personal: payload.personal,
      auth_user_id: payload.auth_user_id,
      person_id: payload.person_id,
      org_id: payload.org_id,
      client_id: payload.client_id,
    });
  }

  if (grantType === "refresh_token") {
    const refresh = params.get("refresh_token") ?? "";
    const payload = readRefreshToken(refresh);
    if (!payload)
      return tokenError("invalid_grant", "Refresh token invalid or expired");
    // client_id is optional on refresh for public clients; if sent, it must match.
    if (clientId && payload.client_id !== clientId)
      return tokenError("invalid_grant", "client_id mismatch");

    return issueTokens({
      personal: payload.personal,
      auth_user_id: payload.auth_user_id,
      person_id: payload.person_id,
      org_id: payload.org_id,
      client_id: payload.client_id,
    });
  }

  return tokenError(
    "unsupported_grant_type",
    `grant_type '${grantType}' not supported`,
  );
}

async function readBody(request: NextRequest): Promise<URLSearchParams> {
  const ct = request.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    try {
      const json = (await request.json()) as Record<string, unknown>;
      const sp = new URLSearchParams();
      Object.entries(json).forEach(([k, v]) => sp.set(k, String(v)));
      return sp;
    } catch {
      return new URLSearchParams();
    }
  }
  const text = await request.text();
  return new URLSearchParams(text);
}

interface Grant {
  personal: boolean;
  auth_user_id?: string;
  person_id?: string;
  org_id?: string;
  client_id: string;
}

async function issueTokens(grant: Grant) {
  if (grant.personal && !grant.auth_user_id)
    return tokenError("invalid_grant", "Malformed personal grant");
  if (!grant.personal && (!grant.person_id || !grant.org_id))
    return tokenError("invalid_grant", "Malformed org grant");

  const minted = await mintAccessToken(grant);
  if (!minted) return tokenError("server_error", "Could not issue token");
  const refresh_token = makeRefreshToken(grant);
  return NextResponse.json(
    {
      access_token: minted.access_token,
      token_type: "Bearer",
      expires_in: minted.expires_in,
      refresh_token,
      scope: "mcp",
    },
    { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
}

function tokenError(error: string, description: string, status = 400) {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
