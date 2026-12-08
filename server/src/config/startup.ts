import { logger } from "./logger.js";

const TRANSIENT_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "08001", // sqlclient_unable_to_establish_sqlconnection
  "08004", // sqlserver_rejected_establishment_of_sqlconnection
  "08006", // connection_failure
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now (DB starting up)
  "53300", // too_many_connections
]);

const PERMANENT_ERROR_CODES = new Set([
  "28P01", // invalid_password
  "28000", // invalid_authorization_specification
  "3D000", // invalid_catalog_name (database does not exist)
  "42P01", // undefined_table
  "42601", // syntax_error
]);

function extractErrorDetails(error: unknown): {
  codes: string[];
  messages: string[];
} {
  const codes: string[] = [];
  const messages: string[] = [];
  let current: unknown = error;
  let depth = 0;

  while (current && typeof current === "object" && depth < 5) {
    const errObj = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
      errors?: unknown[];
    };
    if (typeof errObj.code === "string") {
      codes.push(errObj.code);
    }
    if (typeof errObj.message === "string") {
      messages.push(errObj.message.toLowerCase());
    }
    if (Array.isArray(errObj.errors)) {
      for (const inner of errObj.errors) {
        const innerDetails = extractErrorDetails(inner);
        codes.push(...innerDetails.codes);
        messages.push(...innerDetails.messages);
      }
    }
    current = errObj.cause;
    depth += 1;
  }

  return { codes, messages };
}

/**
 * Classifies whether a startup error is transient (e.g. Neon cold-start or
 * brief network blip) and safe to retry with bounded backoff.
 */
export function isTransientStartupError(error: unknown): boolean {
  const { codes, messages } = extractErrorDetails(error);

  if (codes.some((code) => PERMANENT_ERROR_CODES.has(code))) {
    return false;
  }

  if (codes.some((code) => TRANSIENT_ERROR_CODES.has(code))) {
    return true;
  }

  const combined = messages.join(" ");
  return (
    combined.includes("connection terminated") ||
    combined.includes("timeout") ||
    combined.includes("econnrefused") ||
    combined.includes("econnreset") ||
    combined.includes("database system is starting up") ||
    combined.includes("cannot connect now")
  );
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error("Startup aborted"));
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Startup aborted"));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface RetryOptions {
  label: string;
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  shouldRetry?: (error: unknown) => boolean;
}

/**
 * Runs an async startup dependency check with bounded exponential backoff.
 * Never retries indefinitely and aborts immediately on non-transient errors
 * or shutdown signals.
 */
export async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  options: RetryOptions
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 5;
  const baseDelayMs = options.baseDelayMs ?? 1_000;
  const maxDelayMs = options.maxDelayMs ?? 8_000;
  const shouldRetry = options.shouldRetry ?? isTransientStartupError;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (options.signal?.aborted) {
      throw new Error(`${options.label} aborted during shutdown`);
    }

    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const retryable = shouldRetry(error);
      const hasMoreAttempts = attempt < maxAttempts;

      if (!retryable || !hasMoreAttempts) {
        throw error;
      }

      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.floor(Math.random() * Math.min(250, expDelay * 0.2));
      const delayMs = expDelay + jitter;

      logger.warn(`${options.label} failed, retrying with bounded backoff`, {
        attempt,
        maxAttempts,
        retryDelayMs: delayMs,
        error: error instanceof Error ? error.message : String(error),
      });

      await abortableSleep(delayMs, options.signal);
    }
  }

  throw lastError;
}
