import type { Server } from "node:http";

import { sql } from "drizzle-orm";

import { serverConfig } from "./config/server.js";
import { db, pool } from "./config/db.js";
import { corsairPool } from "./corsair.js";
import { env } from "./env.js";
import { logger } from "./config/logger.js";
import { bootstrapCorsairCredentials } from "./config/corsair.bootstrap.js";
import { retryWithBackoff } from "./config/startup.js";

// How long to wait for in-flight requests to drain on shutdown before forcing
// exit. Kept under typical platform kill timeouts (Render sends SIGTERM then
// SIGKILL after ~30s) so we always exit cleanly first.
const SHUTDOWN_TIMEOUT_MS = 10_000;

async function drainPools(): Promise<void> {
  await Promise.allSettled([pool.end(), corsairPool.end()]);
}

async function startServer(): Promise<void> {
  logger.info("Starting Stelix API server", { env: env.NODE_ENV });

  let shuttingDown = false;
  let activeServer: Server | null = null;
  const startupAbort = new AbortController();

  const shutdown = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    startupAbort.abort();

    logger.info(`Received ${signal}, shutting down gracefully`);

    const forceExit = setTimeout(() => {
      logger.error("Shutdown timed out, forcing exit");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      if (activeServer && activeServer.listening) {
        await new Promise<void>((resolve, reject) => {
          activeServer!.close((err) => (err ? reject(err) : resolve()));
        });
        logger.info("HTTP server closed, draining connection pools");
      }

      await drainPools();
      logger.info("Connection pools closed, exiting");

      clearTimeout(forceExit);
      process.exit(exitCode);
    } catch (error) {
      logger.error("Error during graceful shutdown", {
        error: error instanceof Error ? error.message : "Unknown error",
      });
      clearTimeout(forceExit);
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM", 0));
  process.on("SIGINT", () => void shutdown("SIGINT", 0));

  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", {
      reason: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });

  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception, initiating graceful shutdown", {
      error: error.message,
      stack: error.stack,
    });
    void shutdown("uncaughtException", 1);
  });

  const app = serverConfig({ isShuttingDown: () => shuttingDown });

  try {
    // Verify the database is reachable BEFORE accepting traffic, using bounded
    // backoff retries to survive Neon cold starts or brief DB restarts.
    await retryWithBackoff(() => db.execute(sql`select 1`), {
      label: "Database connection check",
      maxAttempts: 5,
      baseDelayMs: 1_000,
      maxDelayMs: 8_000,
      signal: startupAbort.signal,
    });
    logger.info("Database connection established");

    await retryWithBackoff(() => bootstrapCorsairCredentials(), {
      label: "Corsair credentials bootstrap",
      maxAttempts: 4,
      baseDelayMs: 1_000,
      maxDelayMs: 5_000,
      signal: startupAbort.signal,
    });

    if (shuttingDown) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const server = app.listen(env.PORT, () => {
        activeServer = server;
        logger.info(`Server listening on port ${env.PORT}`);
        resolve();
      });

      server.on("error", (err) => {
        if (!activeServer) {
          reject(err);
          return;
        }
        logger.error("HTTP server socket error", {
          error: err.message,
          stack: err.stack,
        });
      });
    });
  } catch (error) {
    if (!shuttingDown) {
      logger.error("Fatal error during server startup", {
        error: error instanceof Error ? error.message : "Unknown error",
        stack: error instanceof Error ? error.stack : undefined,
      });
      await drainPools();
      process.exit(1);
    }
  }
}

void startServer();
