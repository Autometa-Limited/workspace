import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

const LEGACY_ROUTES = [
  "/okrs",
  "/tasks",
  "/periods",
  "/sprints",
  "/standups",
  "/blockers",
  "/retros",
  "/kpis",
  "/teams",
  "/people",
  "/settings",
  "/analytics",
];

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // OAuth discovery (.well-known/*) must stay public — never bounce it to
  // /login. It's rewritten to /api/oauth/metadata/* in next.config.ts.
  if (pathname.startsWith("/.well-known")) {
    return NextResponse.next({ request });
  }

  // Skip session refresh for API routes with their own auth (API keys, etc).
  // Agent and liveblocks use browser cookies — they need session refresh.
  if (
    pathname.startsWith("/api") &&
    !pathname.startsWith("/api/agent") &&
    !pathname.startsWith("/api/liveblocks")
  ) {
    return NextResponse.next({ request });
  }

  // Cookie-dependent API routes need full getUser() verification on Vercel Edge.
  // Page routes use fast getSession() (cookie-only, no network call).
  const needsVerify =
    pathname.startsWith("/api/agent") || pathname.startsWith("/api/liveblocks");
  const response = await updateSession(request, {
    forceVerify: needsVerify,
  });

  // Skip routing logic for auth routes, static assets, etc.
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/select-org") ||
    pathname.startsWith("/_next") ||
    pathname.includes(".")
  ) {
    return response;
  }

  // Get org slug from cookie
  const selectedOrgSlug = request.cookies.get("selected_org_slug")?.value;

  // If visiting an org route, update the selected org cookies so that
  // subsequent server-side data fetches (getCurrentUser, etc.) target the
  // right org without needing a second render.
  const orgRouteMatch = pathname.match(/^\/org\/([^\/]+)/);
  if (orgRouteMatch) {
    const visitingOrgSlug = orgRouteMatch[1];
    if (visitingOrgSlug !== selectedOrgSlug) {
      // Mutate REQUEST cookies (not just response) so the in-flight render
      // sees the new org context. Without this, server actions / pages read
      // the stale cookie value and fetch the previous org's data — leaking
      // standups, retros, tasks, etc. across orgs on the first navigation
      // into a different org. The response-cookie set below is still needed
      // so the browser sends the right cookie on subsequent requests.
      request.cookies.set("selected_org_slug", visitingOrgSlug);

      let resolvedId: string | null = null;
      try {
        const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        // Use the service role key here, not the anon key. The
        // organizations table has an RLS policy (users_see_own_org)
        // that only exposes rows where id = get_user_org_id() — i.e.
        // the org the caller already belongs to. The middleware
        // fetch carries no user JWT, so an anon-keyed lookup gets
        // zero rows and we fall through to deleting selected_org_id.
        // Downstream, getCurrentUser then resolves the user via the
        // "first active person record" fallback, which silently
        // picks a different org than the URL says — leaking the
        // previous org's teams/standups/retros into the new org's
        // pages for multi-org users.
        const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (supaUrl && supaKey) {
          const lookup = await fetch(
            `${supaUrl}/rest/v1/organizations?slug=eq.${encodeURIComponent(
              visitingOrgSlug,
            )}&is_active=eq.true&select=id&limit=1`,
            { headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` } },
          );
          if (lookup.ok) {
            const rows = (await lookup.json()) as { id: string }[];
            resolvedId = rows[0]?.id ?? null;
          }
        }
      } catch {
        // Non-fatal — fall through with resolvedId null
      }

      if (resolvedId) {
        request.cookies.set("selected_org_id", resolvedId);
      } else {
        request.cookies.delete("selected_org_id");
      }

      // Rebuild the response so the mutated request.cookies actually
      // propagate to downstream rendering. Then carry over any cookies
      // updateSession set on the original response — chiefly the Supabase
      // auth session-refresh cookies. Without this carry-over the new
      // response loses the refreshed JWT, supabase.auth.getUser() returns
      // null on the next page render, and protected pages 404 (e.g.
      // workspace page route bails when getCurrentUserForOrg is null).
      const newResponse = NextResponse.next({ request });
      response.cookies.getAll().forEach((cookie) => {
        newResponse.cookies.set(cookie);
      });
      newResponse.cookies.set("selected_org_slug", visitingOrgSlug, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
        path: "/",
      });
      if (resolvedId) {
        newResponse.cookies.set("selected_org_id", resolvedId, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 365,
          path: "/",
        });
      } else {
        newResponse.cookies.delete("selected_org_id");
      }
      return newResponse;
    }
  }

  // Redirect root "/" to org route or selection page
  if (pathname === "/") {
    const url = request.nextUrl.clone();
    if (selectedOrgSlug) {
      url.pathname = `/org/${selectedOrgSlug}`;
    } else {
      url.pathname = "/select-org";
    }
    return NextResponse.redirect(url);
  }

  // Redirect legacy routes to org-scoped routes
  for (const route of LEGACY_ROUTES) {
    if (pathname === route || pathname.startsWith(route + "/")) {
      const url = request.nextUrl.clone();
      if (selectedOrgSlug) {
        url.pathname = `/org/${selectedOrgSlug}${pathname}`;
      } else {
        url.pathname = "/select-org";
      }
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
