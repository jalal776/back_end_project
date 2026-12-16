import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// why: proxy only notices a missing cookie; Redis and account status are checked again in the layout.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const protectedPath = pathname.startsWith("/dashboard") || pathname.startsWith("/account");
  const hasSession = request.cookies.has("session") || request.cookies.has("__Host-session");
  if (protectedPath && !hasSession) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/account/:path*"],
};
