import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// Auth gate for the protected workspaces.
// - If NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are set,
//   Supabase is considered configured and the session is verified
//   properly: auth.getUser() validates the sb- cookie against Supabase
//   Auth. Without a valid session the user is redirected to /auth/login.
//   Merely checking that a cookie name starts with "sb-" is NOT enough:
//   a stale or forged cookie would pass that check, and (before the
//   browser client fix) a real signed-in session stored only in
//   localStorage would fail it.
// - If Supabase is NOT configured, the app runs in demo mode and every
//   request is allowed through. This is honest demo behaviour, not real
//   security: without an auth provider there is nothing to check against.
//   Do not treat demo mode as protected.
// ---------------------------------------------------------------------------
const PROTECTED_PATHS = [
  "/choose-plan",
  "/dashboard",
  "/finance",
  "/accounting",
  "/economics",
  "/documents",
  "/reports",
  "/automation",
  "/billing",
  "/admin",
];

export async function middleware(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    // Demo mode: Supabase not configured, allow through.
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // getUser() validates the session token with Supabase Auth; a missing,
  // expired or invalid token returns no user. Never trust the cookie
  // name alone.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = new URL("/auth/login", request.url);
    return NextResponse.redirect(loginUrl);
  }
  return supabaseResponse;
}

export const config = {
  // Both the bare path (e.g. /finance) and every sub-path under it.
  // NOTE: Next.js requires a static matcher array — it cannot be built
  // with flatMap/map at config time, so the list is written out here.
  matcher: [
    "/choose-plan", "/choose-plan/:path*",
    "/dashboard", "/dashboard/:path*",
    "/finance", "/finance/:path*",
    "/accounting", "/accounting/:path*",
    "/economics", "/economics/:path*",
    "/documents", "/documents/:path*",
    "/reports", "/reports/:path*",
    "/automation", "/automation/:path*",
    "/billing", "/billing/:path*",
    "/admin", "/admin/:path*",
  ],
};
