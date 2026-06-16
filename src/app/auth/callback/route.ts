import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Supabase Auth OAuth callback. Google → Supabase → here with ?code=...
// We exchange the code for a session cookie, then redirect into the app.
// Phase 2 will provision an org + person here when the signed-in user has no
// `people` row yet (self-serve). For now we just establish the session.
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

  return NextResponse.redirect(new URL(next, url.origin));
}
