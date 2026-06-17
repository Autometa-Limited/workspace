import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consumePendingTeamspaceInvites } from "@/lib/actions/self-serve-onboard";

// Invite-accept landing. The invitation email's "Sign in to join" button
// points here.
//
// Two cases:
//   • Not signed in → middleware bounces to /login; after Google OAuth the
//     /auth/callback handler runs ensureSelfServeWorkspace, which consumes the
//     pending invite. So invites are always consumed for fresh sign-ins.
//   • Already signed in → the OAuth callback never fires (a live session
//     short-circuits /login → /workspace), so the invite would otherwise sit
//     pending forever. This route consumes it explicitly for that case, then
//     drops the user into the joined workspace.
export async function GET(req: Request) {
  const url = new URL(req.url);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // No session → send to login. The post-login callback consumes invites.
  if (!user) {
    return NextResponse.redirect(new URL("/login", url.origin));
  }

  await consumePendingTeamspaceInvites();

  // Land in the workspace; the active-org cookie now points at the invited org
  // (set by consumePendingTeamspaceInvites on success).
  return NextResponse.redirect(new URL("/workspace", url.origin));
}
