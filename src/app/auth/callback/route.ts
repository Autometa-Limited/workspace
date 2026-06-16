import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ensureSelfServeWorkspace } from "@/lib/actions/self-serve-onboard";

// Supabase Auth OAuth callback. Google → Supabase → here with ?code=...
// We exchange the code for a session cookie, then provision a self-serve
// workspace (new org + org_owner person) for first-time sign-ins before
// redirecting into the app. Provisioning is idempotent for returning users.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");

  // Only allow same-origin relative redirects (no open-redirect via ?next).
  const nextParam = url.searchParams.get("next") || "/workspace";
  const next =
    nextParam.startsWith("/") && !nextParam.startsWith("//")
      ? nextParam
      : "/workspace";

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=missing_code", url.origin));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(error.message)}`, url.origin),
    );
  }

  // First sign-in: provision a brand-new org + org_owner person so the
  // workspace is usable. Idempotent for returning users. If it fails, bail
  // out to login rather than landing the user in a half-provisioned state.
  const provisioned = await ensureSelfServeWorkspace();
  if (!provisioned.ok) {
    return NextResponse.redirect(
      new URL("/login?error=provisioning_failed", url.origin),
    );
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
