import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// Gate every app route behind Supabase Auth. updateSession refreshes the
// session cookie and redirects unauthenticated visitors to /login (and signed-in
// visitors away from /login). See src/lib/supabase/middleware.ts for the rules.
export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Run on all request paths EXCEPT:
     * - _next/static (build assets)
     * - _next/image (image optimization)
     * - favicon.ico
     * - image asset files (svg/png/jpg/jpeg/gif/webp/ico)
     * The auth/public-path allow-list itself lives in updateSession.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
