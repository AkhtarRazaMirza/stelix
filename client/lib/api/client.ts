const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export interface ApiFetchOptions extends RequestInit {
  skipAuthRedirect?: boolean;
}

export async function apiFetch<T>(
  endpoint: string,
  options?: ApiFetchOptions
): Promise<T> {
  const { skipAuthRedirect, ...fetchOptions } = options ?? {};
  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      cache: "no-store",
      ...fetchOptions,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        // CSRF protection: the API requires this custom header on
        // state-changing requests. A cross-site attacker cannot set it
        // without triggering a CORS preflight that the API rejects. The
        // value is not a secret — its presence is what the server checks.
        "x-csrf-protection": "1",
        ...fetchOptions.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Unable to reach Stelix servers. Check your connection and try again.",
      "NETWORK_ERROR",
      0
    );
  }

  if (response.status === 401) {
    const body = await response.json().catch(() => ({}));
    const isIntegrationAuthCode =
      body.code === "INTEGRATION_RECONNECT_REQUIRED" ||
      body.code === "INTEGRATION_SCOPE_MISSING";
    if (typeof window !== "undefined" && !skipAuthRedirect && !isIntegrationAuthCode) {
      const { pathname } = window.location;
      const isAuthPage =
        pathname.startsWith("/login") ||
        pathname.startsWith("/signup") ||
        pathname.startsWith("/forgot-password") ||
        pathname.startsWith("/reset-password") ||
        pathname.startsWith("/verify-email");
      if (!isAuthPage) {
        window.location.href = `/login?redirect=${encodeURIComponent(pathname)}`;
      }
    }
    throw new ApiError(
      body.error ?? "Session expired. Please sign in again.",
      body.code ?? "UNAUTHORIZED",
      401
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(
      body.error ?? "Request failed",
      body.code ?? "UNKNOWN_ERROR",
      response.status
    );
  }

  return response.json();
}

export function isIntegrationAuthError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.status === 424 ||
      error.code === "INTEGRATION_RECONNECT_REQUIRED" ||
      error.code === "INTEGRATION_SCOPE_MISSING")
  );
}
