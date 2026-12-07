import { ApiError } from "@/lib/api/client";
import type { ErrorKind } from "@/components/ui/error-state";

export interface ClassifiedError {
  kind: ErrorKind;
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}

export function classifyError(
  error: unknown,
  fallbackMessage = "Something unexpected happened. Please try again."
): ClassifiedError {
  if (error instanceof ApiError) {
    const code = (error.code || "").toUpperCase();
    const status = error.status;
    const msg = error.message || fallbackMessage;

    if (code === "NETWORK_ERROR" || status === 0) {
      return {
        kind: "network",
        title: "Connection interrupted",
        description:
          "Unable to reach Stelix right now. Check your network connection and try again.",
      };
    }

    if (code === "UNAUTHORIZED" || status === 401) {
      return {
        kind: "auth",
        title: "Session expired",
        description: "Your session has expired. Sign in again to continue.",
        actionHref: "/login",
        actionLabel: "Sign In",
      };
    }

    if (code === "FORBIDDEN" || status === 403) {
      return {
        kind: "permission",
        title: "Permission required",
        description: msg,
      };
    }

    if (
      code.includes("INTEGRATION") ||
      code.includes("GMAIL") ||
      code.includes("CALENDAR") ||
      code.includes("OAUTH") ||
      status === 502 ||
      status === 503
    ) {
      return {
        kind: "integration",
        title: "Connected service unavailable",
        description: msg,
        actionHref: "/settings",
        actionLabel: "Check Integrations",
      };
    }

    if (code === "NOT_FOUND" || status === 404) {
      return {
        kind: "not-found",
        title: "Item not found",
        description: msg,
      };
    }

    if (
      code.includes("VALIDATION") ||
      code === "CONFLICT" ||
      status === 400 ||
      status === 409 ||
      status === 422
    ) {
      return {
        kind: "validation",
        title: "Could not complete request",
        description: msg,
      };
    }

    if (status !== undefined && status >= 500) {
      return {
        kind: "server",
        title: "Service temporarily unavailable",
        description:
          "Stelix encountered a temporary server issue. Please try again in a moment.",
      };
    }

    return {
      kind: "unknown",
      title: "Request could not be completed",
      description: msg,
    };
  }

  if (error instanceof Error) {
    const lower = error.message.toLowerCase();
    if (lower.includes("failed to fetch") || lower.includes("network")) {
      return {
        kind: "network",
        title: "Connection interrupted",
        description:
          "Unable to reach Stelix right now. Check your network connection and try again.",
      };
    }
    return {
      kind: "unknown",
      title: "Unable to complete action",
      description: error.message || fallbackMessage,
    };
  }

  return {
    kind: "unknown",
    title: "Unable to complete action",
    description: fallbackMessage,
  };
}
