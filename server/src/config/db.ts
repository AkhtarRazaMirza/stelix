import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { env } from "../env.js";
import { logger } from "./logger.js";
import { getPgSslConfig } from "./ssl.js";
import { assertSafeTestDatabaseUrl } from "./test-db-guard.js";

if (process.env.VITEST === "true" || env.NODE_ENV === "test") {
  assertSafeTestDatabaseUrl(env.DATABASE_URL, env.NODE_ENV);
}

/**
 * Single, explicitly-configured PostgreSQL connection pool for the app.
 */
const ssl = getPgSslConfig(env.DATABASE_URL, env.NODE_ENV);

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  // 10s connection timeout accommodates serverless PostgreSQL (Neon) cold starts
  // without allowing requests to hang indefinitely.
  connectionTimeoutMillis: 10_000,
  statement_timeout: 30_000,
  ...(ssl ? { ssl } : {}),
});

// Surface pool-level errors (e.g. a backend connection dropped by the DB) so
// they are logged instead of crashing the process with an unhandled 'error'.
pool.on("error", (error) => {
  logger.error("Unexpected PostgreSQL pool error", {
    error: error instanceof Error ? error.message : "Unknown error",
  });
});

export const db = drizzle(pool);
