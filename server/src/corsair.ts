import { Pool } from "pg";

import { createCorsair } from "corsair";
import { gmail } from "@corsair-dev/gmail";
import { googlecalendar } from "@corsair-dev/googlecalendar";

import { env } from "./env.js";
import { logger } from "./config/logger.js";

// Corsair owns its own pool (separate from the app's drizzle pool). Exported
// so it can be drained on graceful shutdown alongside the main pool.
export const corsairPool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ...(env.NODE_ENV === "production" || env.DATABASE_URL.includes("sslmode") || env.DATABASE_URL.includes("neon.tech")
    ? { ssl: { rejectUnauthorized: false } }
    : {}),
});

// Surface pool-level errors so dropped idle connections don't crash the process.
corsairPool.on("error", (error) => {
  logger.error("Unexpected Corsair PostgreSQL pool error", {
    error: error instanceof Error ? error.message : "Unknown error",
  });
});

export const corsair = createCorsair({
  plugins: [
    gmail(),
    googlecalendar(),
  ],
  database: corsairPool,
  kek: env.CORSAIR_KEK,
  multiTenancy: true,
});