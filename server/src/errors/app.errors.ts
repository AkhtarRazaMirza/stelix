import { createHash } from "node:crypto";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404, "NOT_FOUND");
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(message, 401, "UNAUTHORIZED");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(message, 403, "FORBIDDEN");
  }
}

export class ValidationError extends AppError {
  constructor(message = "Validation failed") {
    super(message, 400, "VALIDATION_ERROR");
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict", code = "CONFLICT") {
    super(message, 409, code);
  }
}

export class IntegrationNotConnectedError extends AppError {
  constructor(provider: string) {
    super(
      `${provider} integration is not connected`,
      404,
      "INTEGRATION_NOT_CONNECTED"
    );
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = "Too many requests") {
    super(message, 429, "TOO_MANY_REQUESTS");
  }
}

function providerDisplayName(provider: string): string {
  if (provider === "gmail") return "Gmail";
  if (provider === "googlecalendar") return "Google Calendar";
  return provider;
}

export class IntegrationAuthExpiredError extends AppError {
  readonly provider: string;

  constructor(provider: string, message?: string) {
    const label = providerDisplayName(provider);
    super(
      message ??
        `${label} authorization expired or was revoked. Please reconnect ${label} in Settings.`,
      424,
      "INTEGRATION_RECONNECT_REQUIRED"
    );
    this.provider = provider;
  }
}

export class IntegrationScopeMissingError extends AppError {
  readonly provider: string;

  constructor(provider: string, message?: string) {
    const label = providerDisplayName(provider);
    super(
      message ??
        `${label} permissions are incomplete. Please reconnect ${label} in Settings and grant access.`,
      403,
      "INTEGRATION_SCOPE_MISSING"
    );
    this.provider = provider;
  }
}

export class IntegrationRateLimitError extends AppError {
  readonly provider: string;

  constructor(provider: string, message?: string) {
    const label = providerDisplayName(provider);
    super(
      message ??
        `${label} rate limit reached. Please wait a moment and try again.`,
      429,
      "INTEGRATION_RATE_LIMITED"
    );
    this.provider = provider;
  }
}

export class IntegrationProviderError extends AppError {
  readonly provider: string;

  constructor(provider: string, statusCode: 502 | 503 = 503, message?: string) {
    const label = providerDisplayName(provider);
    super(
      message ?? `${label} is temporarily unavailable. Please try again shortly.`,
      statusCode,
      "INTEGRATION_UNAVAILABLE"
    );
    this.provider = provider;
  }
}

/**
 * Strips bearer tokens, Google OAuth tokens/client secrets, JWTs, and URL token
 * parameters before writing diagnostic error messages or stack traces to logs.
 */
export function redactSensitiveText(input: string): string {
  return input
    .replace(/ya29\.[A-Za-z0-9._-]+/g, "[REDACTED_ACCESS_TOKEN]")
    .replace(/1\/\/[A-Za-z0-9._-]+/g, "[REDACTED_REFRESH_TOKEN]")
    .replace(/GOCSPX-[A-Za-z0-9_-]+/g, "[REDACTED_CLIENT_SECRET]")
    .replace(/\d+-[a-z0-9-]+\.apps\.googleusercontent\.com/gi, "[REDACTED_CLIENT_ID]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED_JWT]")
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._+/=-]+/gi, "$1 [REDACTED]")
    .replace(/([?&](?:access_token|refresh_token|client_secret|code|token)=)[^&\s]+/gi, "$1[REDACTED]");
}

/**
 * Redacts an email address for safe diagnostic logs (e.g. "al***@example.com").
 */
export function redactEmail(email: string | undefined | null): string {
  if (!email) return "[none]";
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return "[redacted-email]";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

/**
 * Produces a short non-reversible hash prefix for sensitive identifiers (e.g. Google `sub`).
 */
export function hashDiagnosticId(value: string | undefined | null): string {
  if (!value) return "[none]";
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}
