import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(
  request: NextRequest,
  { forceVerify = false }: { forceVerify?: boolean } = {},
) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options?: Record<string, unknown>;
          }>,
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: getUser() validates the token with the auth server, which is
  // the supported way to gate protected routes (getSession() trusts the cookie
  // and can be spoofed). Do not run any logic between createServerClient and
  // getUser() or you risk hard-to-debug session bugs.
  // `forceVerify` is kept for API callers that previously relied on it; the
  // behaviour is now always a verified getUser().
  void forceVerify;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Local dev runs in "no-login test mode": getCurrentUser() falls back to a
  // fixed staging person so the workspace renders without a real Supabase
  // session. Gating routes on getUser() here would bounce every local
  // navigation to /login (and, because the Supabase Site URL points at
  // production, the Google flow then lands on the cloud app). Skip the auth
  // gate outside production so local testing works; production keeps protected
  // routes.
  if (process.env.NODE_ENV !== "production") {
    return supabaseResponse;
  }

  // Paths reachable WITHOUT a session: the login page, the OAuth callback
  // (/auth/...), API routes (they enforce their own auth), and public
  // share links (/share/<token> — the unguessable token IS the auth, and
  // the route enforces expiry/password itself). Next internals and static
  // assets never reach here thanks to the matcher in src/middleware.ts.
  const isPublicPath =
    pathname.startsWith("/login") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/share") ||
    // OAuth discovery docs (RFC 8414/9728), rewritten to /api/oauth/metadata/*.
    // Claude's MCP connector fetches these UNauthenticated to find the OAuth
    // endpoints — without this they 307'd to /login and DCR ("Couldn't
    // register with …'s sign-in service") failed.
    pathname.startsWith("/.well-known");

  // Protected app routes - redirect unauthenticated visitors to /login.
  // Everything that is not an explicitly public path is protected, which
  // covers the root "/" (it redirects into /workspace) and all of /workspace.
  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Already signed in but sitting on /login → send them into the workspace.
  if (user && pathname.startsWith("/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/workspace";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
