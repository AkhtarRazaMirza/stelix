import { existsSync } from "node:fs";
import dotenv from "dotenv";

const ALLOWED_TEST_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const ALLOWED_TEST_DB_PATTERN = /^(test|[a-z0-9_-]+_test)$/i;
const REMOTE_CLOUD_MARKERS = [
  "neon.tech",
  "amazonaws.com",
  "render.com",
  "supabase.",
  "railway.",
  "elephantsql",
];

/**
 * Ensures tests fail closed before touching any production, remote, or
 * non-test PostgreSQL database (such as remote Neon instances).
 */
export function assertSafeTestDatabaseUrl(
  url: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV
): void {
  if (nodeEnv === "production") {
    throw new Error(
      "[TEST DB SAFETY GUARD] Refusing to run tests when NODE_ENV=production."
    );
  }

  if (!url || !url.trim()) {
    throw new Error(
      "[TEST DB SAFETY GUARD] Refusing to run tests without an explicit test DATABASE_URL."
    );
  }

  const lowerUrl = url.toLowerCase();
  for (const marker of REMOTE_CLOUD_MARKERS) {
    if (lowerUrl.includes(marker)) {
      throw new Error(
        `[TEST DB SAFETY GUARD] Refusing remote/cloud database target matching "${marker}".`
      );
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      "[TEST DB SAFETY GUARD] Invalid DATABASE_URL provided to test environment."
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      `[TEST DB SAFETY GUARD] Unsupported database protocol "${parsed.protocol}" in test environment.`
    );
  }

  if (!parsed.username) {
    throw new Error(
      "[TEST DB SAFETY GUARD] Refusing DATABASE_URL without explicit database user."
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_TEST_HOSTS.has(host)) {
    throw new Error(
      `[TEST DB SAFETY GUARD] Refusing non-local database host "${host}". Only local test databases (${Array.from(ALLOWED_TEST_HOSTS).join(", ")}) are allowed in tests.`
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (!ALLOWED_TEST_DB_PATTERN.test(dbName)) {
    throw new Error(
      `[TEST DB SAFETY GUARD] Refusing non-test database name "${dbName}". Test DATABASE_URL must target "test" or a "*_test" database.`
    );
  }
}

export interface PrepareVitestEnvOptions {
  envTestPath?: string;
}

/**
 * Preserves the caller's original environment, rejects production mode BEFORE
 * mutating any variables, avoids loading server/.env, and validates test DB
 * isolation fail-closed prior to setting non-DB unit test defaults.
 */
export function prepareVitestEnvironment(
  targetEnv: NodeJS.ProcessEnv = process.env,
  options: PrepareVitestEnvOptions = {}
): void {
  const initialNodeEnv = targetEnv.NODE_ENV;
  if (initialNodeEnv === "production") {
    throw new Error(
      "[TEST DB SAFETY GUARD] Refusing to initialize Vitest when NODE_ENV=production."
    );
  }

  const envTestPath = options.envTestPath ?? ".env.test";
  if (existsSync(envTestPath)) {
    dotenv.config({ path: envTestPath, override: false });
  }

  if (targetEnv.NODE_ENV === "production") {
    throw new Error(
      "[TEST DB SAFETY GUARD] Refusing to initialize Vitest when NODE_ENV=production."
    );
  }

  assertSafeTestDatabaseUrl(targetEnv.DATABASE_URL, targetEnv.NODE_ENV);

  targetEnv.NODE_ENV ??= "test";
  targetEnv.GOOGLE_OAUTH_CLIENT_ID ??= "test-client-id";
  targetEnv.GOOGLE_OAUTH_CLIENT_SECRET ??= "test-client-secret";
  targetEnv.GOOGLE_OAUTH_REDIRECT_URI ??= "http://localhost:3000/auth/callback";
  targetEnv.CLOUDINARY_CLOUD_NAME ??= "test-cloud";
  targetEnv.CLOUDINARY_API_KEY ??= "test-key";
  targetEnv.CLOUDINARY_API_SECRET ??= "test-secret";
  targetEnv.RESEND_API_KEY ??= "test-resend";
  targetEnv.EMAIL_FROM ??= "test@example.com";
  targetEnv.JWT_ACCESS_TOKEN_SECRET ??= "test-access-secret";
  targetEnv.JWT_ACCESS_TOKEN_EXPIRES_IN ??= "15m";
  targetEnv.JWT_EMAIL_VARIFICATION_TOKEN_SECRET ??= "test-email-secret";
  targetEnv.JWT_EMAIL_VARIFICATION_TOKEN_EXPIRES_IN ??= "1h";
  targetEnv.APP_URL ??= "http://localhost:3000";
  targetEnv.JWT_PASSWORD_RESET_SECRET ??= "test-reset-secret";
  targetEnv.JWT_PASSWORD_RESET_EXPIRES_IN ??= "1h";
  targetEnv.GROQ_API_KEY ??= "test-groq-key";
  targetEnv.TAVILY_API_KEY ??= "test-tavily-key";
  targetEnv.CORSAIR_DEV_KEY ??= "test-corsair-dev-key";
  targetEnv.CORSAIR_KEK ??= "test-corsair-kek";
}
