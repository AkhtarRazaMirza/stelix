import { AuthMissingError } from "corsair/core";
import type { PluginConnectionState } from "corsair";

import { corsair } from "../corsair.js";
import { logger } from "../config/logger.js";
import {
  AppError,
  IntegrationAuthExpiredError,
  IntegrationProviderError,
  IntegrationRateLimitError,
  IntegrationScopeMissingError,
  NotFoundError,
  redactSensitiveText,
} from "../errors/app.errors.js";
import type { IntegrationProvider } from "../types/integration.types.js";

const CONNECTION_STATUS_CACHE_TTL_MS = 45_000;
const MAX_STATUS_CACHE_SIZE = 500;

interface CacheEntry {
  data: Record<string, PluginConnectionState>;
  fetchedAt: number;
}

const statusCache = new Map<string, CacheEntry>();
const inFlightStatusPromises = new Map<
  string,
  Promise<Record<string, PluginConnectionState>>
>();
const reconnectRequiredMap = new Map<string, Set<IntegrationProvider>>();
const refreshLockTail = new Map<string, Promise<void>>();

function pruneStatusCache() {
  const now = Date.now();
  for (const [key, entry] of statusCache.entries()) {
    if (now - entry.fetchedAt >= CONNECTION_STATUS_CACHE_TTL_MS) {
      statusCache.delete(key);
    }
  }
  if (statusCache.size > MAX_STATUS_CACHE_SIZE) {
    const firstKey = statusCache.keys().next().value;
    if (firstKey !== undefined) statusCache.delete(firstKey);
  }
}

function getNumericErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { status?: unknown; code?: unknown };
  if (typeof candidate.status === "number") return candidate.status;
  if (typeof candidate.code === "number") return candidate.code;
  return undefined;
}

function collectErrorText(error: unknown): string {
  if (!(error instanceof Error)) {
    return typeof error === "string" ? error : "";
  }
  const extra = error as { body?: unknown; cause?: unknown };
  const parts: string[] = [error.name, error.message];
  if (extra.body !== undefined) {
    try {
      parts.push(
        typeof extra.body === "string" ? extra.body : JSON.stringify(extra.body)
      );
    } catch {
      // ignore unserializable error body
    }
  }
  if (extra.cause instanceof Error) {
    parts.push(extra.cause.message);
  }
  return parts.join(" ");
}

/**
 * Classifies raw Corsair SDK and Google OAuth/API exceptions into structured
 * AppErrors so callers never leak raw secrets or collapse provider/auth states
 * into generic HTTP 500s.
 */
export function classifyProviderError(
  provider: IntegrationProvider,
  error: unknown
): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const status = getNumericErrorStatus(error);
  const text = collectErrorText(error);
  const lower = text.toLowerCase();

  // 1. Server-level OAuth client configuration issues
  if (
    lower.includes("client_credentials") ||
    lower.includes("no client id or client secret") ||
    lower.includes("credentials not configured for") ||
    lower.includes("not configured on this server")
  ) {
    return new AppError(
      "Google OAuth credentials are not configured on this server",
      503,
      "INTEGRATION_NOT_CONFIGURED"
    );
  }

  // 2. Resource not found in Google APIs (e.g., deleted messageId / eventId)
  if (status === 404) {
    return new NotFoundError(
      provider === "gmail" ? "Email not found" : "Event not found"
    );
  }

  // 3. Rate limits (HTTP 429 or Google 403 rateLimitExceeded)
  const isRateLimited =
    status === 429 ||
    lower.includes("ratelimitexceeded") ||
    lower.includes("userratelimitexceeded") ||
    lower.includes("too many requests") ||
    (typeof (error as { isRateLimitError?: unknown })?.isRateLimitError ===
      "function" &&
      Boolean((error as { isRateLimitError: () => boolean }).isRateLimitError()));
  if (isRateLimited) {
    return new IntegrationRateLimitError(provider);
  }

  // 4. Insufficient OAuth scopes / forbidden
  if (
    status === 403 ||
    lower.includes("insufficientpermissions") ||
    lower.includes("insufficient_scope") ||
    lower.includes("access_token_scope_insufficient") ||
    lower.includes("insufficient authentication scopes")
  ) {
    return new IntegrationScopeMissingError(provider);
  }

  // 5. Expired, revoked, missing, or undecryptable user OAuth refresh/access tokens
  const isAuthExpired =
    error instanceof AuthMissingError ||
    status === 401 ||
    lower.includes("invalid_grant") ||
    lower.includes("invalid_token") ||
    lower.includes("invalid credentials") ||
    lower.includes("token has been expired or revoked") ||
    lower.includes("[auth-missing:") ||
    lower.includes("account not found for tenant") ||
    lower.includes("no dek found for account") ||
    lower.includes("unsupported state") ||
    lower.includes("unable to authenticate data") ||
    lower.includes("invalid encrypted") ||
    lower.includes("failed to obtain valid access token") ||
    lower.includes("failed to refresh access token");
  if (isAuthExpired) {
    return new IntegrationAuthExpiredError(provider);
  }

  // 6. Temporary upstream provider or network outages (5xx / network errors)
  if (
    (status !== undefined && status >= 500) ||
    lower.includes("fetch failed") ||
    lower.includes("etimedout") ||
    lower.includes("econnreset") ||
    lower.includes("econnrefused") ||
    lower.includes("enotfound") ||
    lower.includes("eai_again") ||
    lower.includes("timed out") ||
    lower.includes("service unavailable") ||
    lower.includes("bad gateway")
  ) {
    return new IntegrationProviderError(provider, 503);
  }

  // 7. Other upstream Corsair / Google API failures (non-500 app crash)
  return new IntegrationProviderError(provider, 502);
}

/**
 * Executes a Corsair provider call using CorsairService error translation when
 * available, while still safely classifying errors for minimal unit test doubles.
 */
export async function runProviderOperation<T>(
  corsairService: CorsairService,
  userId: string,
  provider: IntegrationProvider,
  operation: () => Promise<T>
): Promise<T> {
  if (
    typeof (corsairService as Partial<CorsairService>).executeProviderCall ===
    "function"
  ) {
    return corsairService.executeProviderCall(userId, provider, operation);
  }

  try {
    return await operation();
  } catch (error) {
    throw classifyProviderError(provider, error);
  }
}

export class CorsairService {
  resolveTenant(userId: string) {
    return corsair.withTenant(userId);
  }

  logProviderOperation(
    userId: string,
    provider: IntegrationProvider,
    operation: string,
    meta?: Record<string, unknown>
  ) {
    logger.info(`Corsair ${operation}`, {
      userId,
      provider,
      ...meta,
    });
  }

  clearConnectionStatusCache(userId: string) {
    statusCache.delete(userId);
    inFlightStatusPromises.delete(userId);
  }

  markReconnectRequired(userId: string, provider: IntegrationProvider) {
    let set = reconnectRequiredMap.get(userId);
    if (!set) {
      set = new Set<IntegrationProvider>();
      reconnectRequiredMap.set(userId, set);
    }
    set.add(provider);
    this.clearConnectionStatusCache(userId);
  }

  clearReconnectRequired(userId: string, provider?: IntegrationProvider) {
    if (!provider) {
      reconnectRequiredMap.delete(userId);
    } else {
      const set = reconnectRequiredMap.get(userId);
      if (set) {
        set.delete(provider);
        if (set.size === 0) {
          reconnectRequiredMap.delete(userId);
        }
      }
    }
    this.clearConnectionStatusCache(userId);
  }

  /**
   * Checks whether this user/provider requires OAuth reconnection without
   * calling Google's token endpoint or triggering an OAuth refresh.
   */
  async isReconnectRequired(
    userId: string,
    provider: IntegrationProvider
  ): Promise<boolean> {
    if (reconnectRequiredMap.get(userId)?.has(provider)) {
      return true;
    }

    try {
      const tenant = corsair.withTenant(userId) as Record<string, any>;
      const keys = tenant[provider]?.keys;
      if (!keys || typeof keys.get_refresh_token !== "function") {
        return false;
      }

      const refreshToken = await keys.get_refresh_token();
      if (!refreshToken) {
        this.markReconnectRequired(userId, provider);
        return true;
      }
      return false;
    } catch (error) {
      const text = collectErrorText(error).toLowerCase();
      if (
        text.includes("account not found") ||
        text.includes("no dek found") ||
        text.includes("unsupported state") ||
        text.includes("unable to authenticate data") ||
        text.includes("invalid encrypted") ||
        text.includes("auth-missing")
      ) {
        this.markReconnectRequired(userId, provider);
        return true;
      }
      return false;
    }
  }

  /**
   * Checks whether Corsair's stored OAuth access token is absent or within
   * Google's 5-minute refresh window, without triggering a network refresh.
   */
  private async needsTokenRefresh(
    userId: string,
    provider: IntegrationProvider
  ): Promise<boolean> {
    try {
      const tenant = corsair.withTenant(userId) as Record<string, any>;
      const keys = tenant[provider]?.keys;
      if (
        !keys ||
        typeof keys.get_access_token !== "function" ||
        typeof keys.get_expires_at !== "function"
      ) {
        return false;
      }
      const [accessToken, expiresAt] = await Promise.all([
        keys.get_access_token(),
        keys.get_expires_at(),
      ]);
      if (!accessToken || !expiresAt) return true;
      const nowSec = Math.floor(Date.now() / 1000);
      return Number(expiresAt) <= nowSec + 300;
    } catch {
      return false;
    }
  }

  private async withRefreshLock<T>(
    userId: string,
    provider: IntegrationProvider,
    fn: () => Promise<T>
  ): Promise<T> {
    const key = `${userId}:${provider}`;
    const prev = refreshLockTail.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => current, () => current);
    refreshLockTail.set(key, tail);

    try {
      await prev.catch(() => undefined);
      return await fn();
    } finally {
      release();
      if (refreshLockTail.get(key) === tail) {
        refreshLockTail.delete(key);
      }
    }
  }

  async executeProviderCall<T>(
    userId: string,
    provider: IntegrationProvider,
    operation: () => Promise<T>
  ): Promise<T> {
    try {
      const shouldSerialize = await this.needsTokenRefresh(userId, provider);
      if (shouldSerialize) {
        return await this.withRefreshLock(userId, provider, operation);
      }
      return await operation();
    } catch (error) {
      const classified = classifyProviderError(provider, error);

      if (
        classified instanceof IntegrationAuthExpiredError ||
        classified instanceof IntegrationScopeMissingError
      ) {
        this.markReconnectRequired(userId, provider);
      }

      logger.warn("Corsair provider operation failed", {
        userId,
        provider,
        code: classified.code,
        statusCode: classified.statusCode,
        error: redactSensitiveText(collectErrorText(error)),
      });

      throw classified;
    }
  }

  async connectionStatus(
    userId: string
  ): Promise<Record<string, PluginConnectionState>> {
    const cached = statusCache.get(userId);
    if (
      cached &&
      Date.now() - cached.fetchedAt < CONNECTION_STATUS_CACHE_TTL_MS
    ) {
      return cached.data;
    }

    const inFlight = inFlightStatusPromises.get(userId);
    if (inFlight) {
      return inFlight;
    }

    const promise = (async () => {
      try {
        const status = await corsair.manage.connectionStatus.get({
          tenantId: userId,
        });
        pruneStatusCache();
        statusCache.set(userId, { data: status, fetchedAt: Date.now() });
        return status;
      } finally {
        inFlightStatusPromises.delete(userId);
      }
    })();

    inFlightStatusPromises.set(userId, promise);
    return promise;
  }

  async clearAccount(userId: string, provider: IntegrationProvider) {
    this.clearReconnectRequired(userId, provider);

    const tenant = corsair.withTenant(userId) as Record<string, any>;
    const account = tenant[provider]?.keys;

    if (!account) {
      return;
    }

    await account.set_access_token(null);
    await account.set_refresh_token(null);

    this.logProviderOperation(userId, provider, "clear_account");
  }
}
