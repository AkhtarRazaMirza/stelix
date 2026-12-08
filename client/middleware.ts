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

function deleteAccessTokenCookies(
  response: NextResponse,
  request: NextRequest
) {
  response.cookies.delete("accessToken");
  const configuredDomain = process.env.COOKIE_DOMAIN?.trim();
  const hostname = request.nextUrl.hostname.toLowerCase();
  const sharedDomain =
    configuredDomain ||
    (hostname.split(".").length >= 3 &&
    !hostname.endsWith("vercel.app") &&
    !hostname.endsWith("onrender.com")
      ? `.${hostname}`
      : undefined);

  if (sharedDomain) {
    response.cookies.delete({
      name: "accessToken",
      path: "/",
      domain: sharedDomain,
    });
  }
}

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
      deleteAccessTokenCookies(response, request);
    }
    return response;
  }

  if (hasValidSession && isAuthRoute) {
    return NextResponse.redirect(new URL("/command-center", request.url));
  }

  if (!hasValidSession && rawToken && isAuthRoute) {
    const response = NextResponse.next();
    deleteAccessTokenCookies(response, request);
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
