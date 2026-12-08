import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertSafeTestDatabaseUrl,
  prepareVitestEnvironment,
} from "../config/test-db-guard.js";

const SERVER_ROOT = path.resolve(process.cwd());

function spawnVitestWithEnv(overrides: Record<string, string | undefined>) {
  const cleanEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== "VITEST" && k !== "VITEST_WORKER_ID" && k !== "VITEST_POOL_ID") {
      cleanEnv[k] = v;
    }
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) {
      delete cleanEnv[k];
    } else {
      cleanEnv[k] = v;
    }
  }

  return spawnSync(
    process.execPath,
    [
      path.join(SERVER_ROOT, "node_modules/vitest/vitest.mjs"),
      "run",
      "src/tests/reply-recipient.test.ts",
    ],
    {
      cwd: SERVER_ROOT,
      env: cleanEnv,
      encoding: "utf8",
      timeout: 20_000,
    }
  );
}

describe("Test Database Safety Guard & Real Vitest Initialization", () => {
  it("accepts local disposable test databases", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        "postgres://test:test@localhost:5432/test",
        "test"
      )
    ).not.toThrow();

    expect(() =>
      assertSafeTestDatabaseUrl(
        "postgres://postgres:postgres@127.0.0.1:5433/stelix_test",
        "development"
      )
    ).not.toThrow();
  });

  it("rejects production mode BEFORE modifying any environment variables", () => {
    const envCopy: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
    };

    expect(() =>
      prepareVitestEnvironment(envCopy, { envTestPath: "/nonexistent/.env.test" })
    ).toThrow(/NODE_ENV=production/i);

    // Must preserve caller NODE_ENV rather than silently overwriting it
    expect(envCopy.NODE_ENV).toBe("production");
  });

  it("rejects Neon hosts, remote PostgreSQL hosts, production DB names, and missing DATABASE_URL", () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        "postgresql://user:pass@ep-aged-resonance.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
        "test"
      )
    ).toThrow(/remote\/cloud database|non-local/i);

    expect(() =>
      assertSafeTestDatabaseUrl(
        "postgres://user:pass@db.internal.company.com:5432/test",
        "test"
      )
    ).toThrow(/non-local database host/i);

    expect(() =>
      assertSafeTestDatabaseUrl(
        "postgres://postgres:postgres@localhost:5433/neondb",
        "test"
      )
    ).toThrow(/non-test database name/i);

    expect(() =>
      assertSafeTestDatabaseUrl(
        "postgres://postgres:postgres@localhost:5433/stelix_dev",
        "test"
      )
    ).toThrow(/non-test database name/i);

    expect(() =>
      prepareVitestEnvironment(
        { NODE_ENV: "test" },
        { envTestPath: "/nonexistent/.env.test" }
      )
    ).toThrow(/explicit test DATABASE_URL/i);
  });

  it("enforces fail-closed protection in real Vitest subprocess initialization", () => {
    const prodRun = spawnVitestWithEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
    });
    expect(prodRun.status).not.toBe(0);
    expect(`${prodRun.stdout}\n${prodRun.stderr}`).toMatch(
      /TEST DB SAFETY GUARD.*NODE_ENV=production/i
    );

    const neonRun = spawnVitestWithEnv({
      NODE_ENV: "test",
      DATABASE_URL:
        "postgresql://user:pass@ep-aged-resonance.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
    });
    expect(neonRun.status).not.toBe(0);
    expect(`${neonRun.stdout}\n${neonRun.stderr}`).toMatch(
      /TEST DB SAFETY GUARD/i
    );

    // Even inside server/ where server/.env exists, missing DATABASE_URL must fail closed
    const missingUrlRun = spawnVitestWithEnv({
      NODE_ENV: "test",
      DATABASE_URL: undefined,
    });
    expect(missingUrlRun.status).not.toBe(0);
    expect(`${missingUrlRun.stdout}\n${missingUrlRun.stderr}`).toMatch(
      /TEST DB SAFETY GUARD.*explicit test DATABASE_URL/i
    );
  }, 45_000);
});
