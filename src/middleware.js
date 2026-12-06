import { NextResponse } from "next/server";

/**
 * Cookie presence only. Every protected API route and dashboard page
 * still validates the session with the Stytch Node SDK.
 */
const OPEN_API = new Set([
  "/api/auth/magic-link",
  "/api/leads/ingest",
  "/api/health",
]);

export function middleware(request) {
  const { pathname } = request.nextUrl;
  if (OPEN_API.has(pathname)) return NextResponse.next();

  const token = request.cookies.get("stytch_session_jwt")?.value;
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Sign in required.", code: "unauthenticated" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/profile", "/api/:path*"],
};
