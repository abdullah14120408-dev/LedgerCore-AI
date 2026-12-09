import { NextRequest, NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// Auth gate for the protected workspaces.
// - If NEXT_PUBLIC_SUPABASE_URL is set, Supabase is considered configured
//   and a Supabase auth cookie (any cookie whose name starts with "sb-")
//   is required for the protected paths below. Without one, the user is
//   redirected to /auth/login.
// - If Supabase is NOT configured, the app runs in demo mode and every
//   request is allowed through. This is honest demo behaviour, not real
//   security: without an auth provider there is nothing to check against.
//   Do not treat demo mode as protected.
// ---------------------------------------------------------------------------
const PROTECTED_PATHS = [
  "/finance",
  "/accounting",
  "/economics",
  "/documents",
  "/reports",
  "/automation",
  "/billing",
  "/admin",
];

export function middleware(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) {
    // Demo mode: Supabase not configured, allow through.
    return NextResponse.next();
  }
  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));
  if (!hasAuthCookie) {
    const loginUrl = new URL("/auth/login", request.url);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  // Both the bare path (e.g. /finance) and every sub-path under it.
  // NOTE: Next.js requires a static matcher array — it cannot be built
  // with flatMap/map at config time, so the list is written out here.
  matcher: [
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
