import { NextRequest, NextResponse } from "next/server";
import { isValidSessionCookieToken } from "@/lib/auth/session-cookie";

const PROTECTED_ROUTES = [
  "/command-center",
  "/dashboard",
  "/inbox",
  "/mail",
  "/calendar",
  "/tasks",
  "/focus",
  "/finance",
  "/bookmarks",
  "/weather",
  "/habits",
  "/planner",
  "/notes",
  "/agent",
  "/assistant",
  "/settings",
];

const AUTH_ROUTES = ["/login", "/signup"];

export async function middleware(request: NextRequest) {
  const rawToken = request.cookies.get("accessToken")?.value;
  const pathname = request.nextUrl.pathname;

  const isProtectedRoute = PROTECTED_ROUTES.some((route) =>
    pathname.startsWith(route)
  );
  const isAuthRoute = AUTH_ROUTES.some((route) => pathname.startsWith(route));

  if (!isProtectedRoute && !isAuthRoute) {
    return NextResponse.next();
  }

  const hasValidSession = await isValidSessionCookieToken(rawToken);

  if (!hasValidSession && isProtectedRoute) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/command-center") {
      loginUrl.searchParams.set("redirect", pathname);
    }
    const response = NextResponse.redirect(loginUrl);
    if (rawToken) {
      response.cookies.delete("accessToken");
    }
    return response;
  }

  if (hasValidSession && isAuthRoute) {
    return NextResponse.redirect(new URL("/command-center", request.url));
  }

  if (!hasValidSession && rawToken && isAuthRoute) {
    const response = NextResponse.next();
    response.cookies.delete("accessToken");
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/command-center/:path*",
    "/dashboard/:path*",
    "/inbox/:path*",
    "/mail/:path*",
    "/calendar/:path*",
    "/tasks/:path*",
    "/focus/:path*",
    "/finance/:path*",
    "/bookmarks/:path*",
    "/weather/:path*",
    "/habits/:path*",
    "/planner/:path*",
    "/notes/:path*",
    "/agent/:path*",
    "/assistant/:path*",
    "/settings/:path*",
    "/login",
    "/signup",
  ],
};
