/**
 * Determines whether PostgreSQL TLS/SSL should be enabled for a connection string.
 * Respects explicit `sslmode=disable` while enabling TLS for production and
 * known managed PostgreSQL hosts (Neon, Render) or explicit SSL query params.
 */
export function getPgSslConfig(
  databaseUrl: string,
  nodeEnv: string
): { rejectUnauthorized: boolean } | undefined {
  const lower = databaseUrl.toLowerCase();
  if (lower.includes("sslmode=disable")) {
    return undefined;
  }

  const requiresSsl =
    nodeEnv === "production" ||
    lower.includes("sslmode=require") ||
    lower.includes("sslmode=verify-full") ||
    lower.includes("sslmode=verify-ca") ||
    lower.includes("neon.tech") ||
    lower.includes("render.com");

  return requiresSsl ? { rejectUnauthorized: false } : undefined;
}
