import { NextResponse, type NextRequest } from "next/server";

/** Same shape check as lib/server/session.ts (middleware runs on the edge, so it is repeated here). */
const TOKEN = /^[A-Za-z0-9_-]{16,256}$/;
const PUBLIC = ["/signin", "/set-password"];

/**
 * Console pages need a session cookie: without one, go straight to /signin?next=<this page>.
 * The (console) layout still validates the session with the backend on every request; this only
 * saves a round trip and tells the layout which page was asked for (for the `next` parameter).
 */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  const here = `${pathname}${search}`;

  const token = request.cookies.get("lw_staff_session")?.value;
  if (!token || !TOKEN.test(token)) {
    const url = request.nextUrl.clone();
    url.pathname = "/signin";
    url.search = here === "/" ? "" : `?next=${encodeURIComponent(here)}`;
    return NextResponse.redirect(url);
  }
  const headers = new Headers(request.headers);
  headers.set("x-lw-path", here);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Pages only: not the /api proxy, Next internals or static files.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.[a-z0-9]+$).*)"],
};
