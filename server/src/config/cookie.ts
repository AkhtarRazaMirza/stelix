import { env } from "../env.js";

/**
 * Centralised, environment-driven cookie configuration for the auth cookie.
 *
 * Resolution rules:
 *   - domain:   COOKIE_DOMAIN if set; else in production, automatically derived
 *               when APP_URL and the API OAuth redirect URI share a custom
 *               parent domain (e.g. stelix.akhtarraza.in and
 *               api.stelix.akhtarraza.in -> ".stelix.akhtarraza.in"); else
 *               undefined (host-only cookie for localhost and *.onrender.com /
 *               *.vercel.app preview deployments).
 *   - sameSite: COOKIE_SAMESITE if set; else "lax" when domain is a shared
 *               parent domain (same-site subdomains) or in development, and
 *               "none" in production when frontend and API are cross-site.
 *   - secure:   COOKIE_SECURE if set, else true in production, false otherwise.
 *               Forced true whenever sameSite is "none".
 */
export type CookieSameSite = "lax" | "strict" | "none";

export interface AuthCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: CookieSameSite;
  domain?: string;
  path: string;
}

const MULTI_TENANT_PLATFORM_SUFFIXES = [
  "vercel.app",
  "onrender.com",
  "herokuapp.com",
  "netlify.app",
  "github.io",
  "pages.dev",
];

function isIpAddress(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

function safeHostname(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function deriveSharedCookieDomain(): string | undefined {
  if (env.COOKIE_DOMAIN?.trim()) {
    return env.COOKIE_DOMAIN.trim();
  }
  if (env.NODE_ENV !== "production") {
    return undefined;
  }

  const appHost = safeHostname(env.APP_URL);
  if (
    !appHost ||
    appHost === "localhost" ||
    isIpAddress(appHost) ||
    MULTI_TENANT_PLATFORM_SUFFIXES.some((s) => appHost.endsWith(s))
  ) {
    return undefined;
  }

  const apiHosts = [
    safeHostname(env.GOOGLE_OAUTH_REDIRECT_URI),
    safeHostname(env.CORSAIR_OAUTH_REDIRECT_URI),
  ].filter((h): h is string => Boolean(h && h !== "localhost" && !isIpAddress(h)));

  // If the API is a subdomain of APP_URL (e.g. api.stelix.akhtarraza.in under
  // stelix.akhtarraza.in), scope the cookie to .<appHost> so Next.js on
  // APP_URL receives the cookie on page requests.
  const appLabels = appHost.split(".");
  if (
    appLabels.length >= 3 &&
    apiHosts.some((apiHost) => apiHost !== appHost && apiHost.endsWith(`.${appHost}`))
  ) {
    return `.${appHost}`;
  }

  return undefined;
}

function resolveSecure(sameSite: CookieSameSite): boolean {
  const configured =
    env.COOKIE_SECURE ?? (env.NODE_ENV === "production" ? true : false);

  // sameSite:"none" is only honoured by browsers on secure cookies.
  return sameSite === "none" ? true : configured;
}

function resolveSameSite(domain: string | undefined): CookieSameSite {
  if (env.COOKIE_SAMESITE) {
    return env.COOKIE_SAMESITE;
  }
  if (env.NODE_ENV !== "production") {
    return "lax";
  }
  // Subdomains sharing a parent domain (e.g. stelix.akhtarraza.in and
  // api.stelix.akhtarraza.in) are same-site, so "lax" works for fetch and
  // top-level OAuth navigations while providing stronger CSRF protection.
  return domain ? "lax" : "none";
}

/**
 * Base attributes shared by both setting and clearing the cookie. maxAge is
 * intentionally excluded here so the same base can be reused for clearCookie,
 * which must match every attribute EXCEPT maxAge/expires.
 */
export function baseAuthCookieOptions(): AuthCookieOptions {
  const domain = deriveSharedCookieDomain();
  const sameSite = resolveSameSite(domain);

  const options: AuthCookieOptions = {
    httpOnly: true,
    secure: resolveSecure(sameSite),
    sameSite,
    path: "/",
  };

  if (domain) {
    options.domain = domain;
  }

  return options;
}
