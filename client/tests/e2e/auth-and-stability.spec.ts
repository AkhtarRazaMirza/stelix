import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

const WORKSPACE_ROUTES = [
  "/command-center",
  "/dashboard",
  "/tasks",
  "/focus",
  "/habits",
  "/finance",
  "/bookmarks",
  "/notes",
  "/planner",
  "/calendar",
  "/mail",
  "/inbox",
  "/weather",
  "/agent",
  "/assistant",
  "/settings",
];

// Automated Axe tags covering WCAG 2.0, 2.1, and 2.2 Level A & AA criteria.
const AXE_WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Explicit waiver list: any accepted violation MUST document route, rule ID,
// rationale, and owner. Empty by default so ALL severities fail tests.
const ALLOWLISTED_AXE_VIOLATIONS: Array<{
  route: string;
  id: string;
  reason: string;
  owner: string;
}> = [];

function findUnapprovedViolations(
  route: string,
  violations: Array<{ id: string; impact?: string | null; nodes: unknown[] }>
) {
  return violations
    .filter(
      (v) =>
        !ALLOWLISTED_AXE_VIOLATIONS.some(
          (allowed) => allowed.route === route && allowed.id === v.id
        )
    )
    .map((v) => ({
      route,
      id: v.id,
      impact: v.impact ?? "unknown",
      nodes: v.nodes.length,
    }));
}

const A11Y_ROUTES = [
  "/command-center",
  "/dashboard",
  "/tasks",
  "/focus",
  "/calendar",
  "/notes",
  "/settings",
  "/agent",
];

async function signUpFreshUser(
  page: import("@playwright/test").Page,
  emailPrefix: string
) {
  const uniqueEmail = `${emailPrefix}.${Date.now()}@stelix.local`;
  await page.goto("/signup");
  await page.getByLabel("Full Name").fill("E2E Hardening User");
  await page.getByLabel("Email").fill(uniqueEmail);
  await page.getByLabel("Password", { exact: true }).fill("Password123!");
  await page.getByLabel(/^confirm password$/i).fill("Password123!");
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/command-center", { timeout: 20_000 });
  return uniqueEmail;
}

test.describe("Stelix Production Hardening E2E Suite", () => {
  test("auth recovery routes render without redirect loops, block open redirects, and pass landing a11y", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");
    await expect(page.getByRole("heading").first()).toBeVisible();

    const landingAxe = await new AxeBuilder({ page })
      .withTags(AXE_WCAG_TAGS)
      .analyze();
    expect(findUnapprovedViolations("/", landingAxe.violations)).toEqual([]);

    // Missing token /reset-password
    await page.goto("/reset-password");
    await expect(
      page.getByRole("heading", { name: "Invalid reset link" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Request New Reset Link/i })
    ).toBeVisible();

    // Invalid/expired token stays on /reset-password and displays error banner
    await page.goto("/reset-password?token=expired-or-invalid-token");
    await expect(
      page.getByRole("heading", { name: "Choose a new password" })
    ).toBeVisible();
    await page.getByLabel("New password").fill("ValidPass123!");
    await page.getByLabel("Confirm password").fill("ValidPass123!");
    await page.getByRole("button", { name: /Update Password/i }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /invalid or expired/i })
    ).toBeVisible();
    expect(page.url()).toContain("/reset-password");

    // Missing and invalid /verify-email states stay on /verify-email
    await page.goto("/verify-email");
    await expect(
      page.getByRole("heading", { name: "Verification unavailable" })
    ).toBeVisible();

    await page.goto("/verify-email?token=bad-verification-token");
    await expect(
      page.getByRole("heading", { name: "Verification unavailable" })
    ).toBeVisible({ timeout: 10_000 });
    expect(page.url()).toContain("/verify-email");

    // Hostile external redirect query param must clamp cleanly to /command-center
    const uniqueEmail = await signUpFreshUser(page, "openredirect");
    await page.goto("/settings");
    await page.getByRole("button", { name: /^Logout$/i }).click();
    await page.waitForURL("**/login", { timeout: 15_000 });

    await page.goto("/login?redirect=https://evil.example.com/phish");
    await page.getByLabel("Email address").fill(uniqueEmail);
    await page.getByLabel("Password", { exact: true }).fill("Password123!");
    await page.getByRole("button", { name: /Sign In/i }).click();
    await page.waitForURL("**/command-center", { timeout: 20_000 });
    expect(new URL(page.url()).pathname).toBe("/command-center");

    expect(pageErrors).toEqual([]);
  });

  test("Agent deterministic Scenario B (unconfigured 503) and Scenario A (mocked 200 action flow)", async ({
    page,
  }) => {
    await signUpFreshUser(page, "agent");

    // Scenario B: Unconfigured AI provider must strictly return HTTP 503 and render error state
    await page.goto("/agent");
    const chatBox = page.getByRole("textbox").first();
    await chatBox.fill("Check my tasks");
    const [res503] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/agent/chat")),
      chatBox.press("Enter"),
    ]);
    expect(res503.status()).toBe(503);
    await expect(
      page.getByText(/AI service is not configured/i)
    ).toBeVisible({ timeout: 10_000 });

    // Scenario A: Mocked configured AI provider renders assistant response + action pill deterministically
    await page.route("**/api/agent/chat", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          response: "You have 2 priority tasks queued for today.",
          actions: [
            {
              tool: "list_tasks",
              category: "tasks",
              summary: "Listed 2 open tasks",
              status: "success",
            },
          ],
        }),
      });
    });

    await chatBox.fill("List my open tasks");
    const [res200] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/agent/chat")),
      chatBox.press("Enter"),
    ]);
    expect(res200.status()).toBe(200);
    await expect(
      page.getByText("You have 2 priority tasks queued for today.")
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Listed 2 open tasks")).toBeVisible();

    // Scenario C: Partial success after side effect preserves action card + reuses same idempotencyKey on retry
    await page.unroute("**/api/agent/chat");
    const sentIdempotencyKeys: string[] = [];
    let attempt = 0;
    await page.route("**/api/agent/chat", async (route) => {
      const postData = route.request().postDataJSON() as {
        idempotencyKey?: string;
      };
      if (postData?.idempotencyKey) {
        sentIdempotencyKeys.push(postData.idempotencyKey);
      }
      attempt += 1;
      if (attempt === 1) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            response:
              "Completed 1 action (Email sent to john@example.com), but the AI summary step was interrupted before a final reply could be generated. It was executed safely and will not be duplicated if you retry.",
            partialSuccess: true,
            actions: [
              {
                tool: "send_email",
                category: "email",
                summary: "Email sent to john@example.com",
                status: "success",
                detail: { to: "john@example.com", subject: "Running late" },
              },
            ],
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            response: "Your email to John was already sent safely.",
            deduplicated: true,
            actions: [
              {
                tool: "send_email",
                category: "email",
                summary: "Email sent to john@example.com",
                status: "success",
                detail: {
                  to: "john@example.com",
                  subject: "Running late",
                  deduplicated: true,
                },
              },
            ],
          }),
        });
      }
    });

    await chatBox.fill("Send email to john@example.com");
    await chatBox.press("Enter");
    await expect(
      page.getByText(/will not be duplicated if you retry/i)
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Email Sent").first()).toBeVisible();

    // Retrying the exact partial prompt reuses the identical client idempotencyKey
    await chatBox.fill("Send email to john@example.com");
    await chatBox.press("Enter");
    await expect(
      page.getByText("Your email to John was already sent safely.")
    ).toBeVisible({ timeout: 10_000 });
    expect(sentIdempotencyKeys).toHaveLength(2);
    expect(sentIdempotencyKeys[0]).toBe(sentIdempotencyKeys[1]);
  });

  test("accessibility audit across 8 authenticated routes fails on ALL unapproved violations (WCAG 2.0/2.1/2.2 A/AA)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signUpFreshUser(page, "a11y");
    await page.setViewportSize({ width: 1440, height: 900 });

    const unapprovedViolations: Array<{
      route: string;
      id: string;
      impact: string;
      nodes: number;
    }> = [];

    for (const route of A11Y_ROUTES) {
      await page.goto(route);
      await expect(page.locator("main").first()).toBeVisible({
        timeout: 15_000,
      });

      const axeResult = await new AxeBuilder({ page })
        .withTags(AXE_WCAG_TAGS)
        .analyze();

      const summary = axeResult.violations.map((v) => ({
        id: v.id,
        impact: v.impact ?? "unknown",
        nodes: v.nodes.length,
      }));
      console.log(`AXE ${route}:`, JSON.stringify(summary));

      unapprovedViolations.push(
        ...findUnapprovedViolations(route, axeResult.violations)
      );
    }

    expect(unapprovedViolations).toEqual([]);
  });

  test("all 16 authenticated routes render without 5xx, page errors, or overflow across all 6 viewports", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const pageErrors: string[] = [];
    const server5xx: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        server5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    await signUpFreshUser(page, "matrix");

    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      for (const route of WORKSPACE_ROUTES) {
        await page.goto(route);
        const main = page.locator("main").first();
        await expect(main, `main visible on ${route} at ${vp.width}x${vp.height}`).toBeVisible({
          timeout: 15_000,
        });

        const layoutCheck = await page.evaluate(() => {
          const doc = document.documentElement;
          const header = document.querySelector("header");
          const nav = document.querySelector("nav");
          const navVisible =
            Boolean(nav && nav.getBoundingClientRect().width > 0) ||
            Boolean(header && header.getBoundingClientRect().height > 0);
          return {
            overflow: doc.scrollWidth > doc.clientWidth,
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            navVisible,
          };
        });

        expect(
          layoutCheck.overflow,
          `Horizontal overflow on ${route} at ${vp.width}x${vp.height} (scrollWidth=${layoutCheck.scrollWidth}, clientWidth=${layoutCheck.clientWidth})`
        ).toBe(false);
        expect(
          layoutCheck.navVisible,
          `Navigation missing on ${route} at ${vp.width}x${vp.height}`
        ).toBe(true);
      }
    }

    expect(server5xx).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("integration reconnect-required (424) surfaces Reconnect UX cleanly without logging out to /login", async ({
    page,
  }) => {
    let reconnected = false;
    let integrationsCallCount = 0;

    await page.route("**/api/integrations", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      integrationsCallCount += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          integrations: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              provider: "gmail",
              connected: reconnected,
              reconnectRequired: !reconnected && integrationsCallCount > 1,
            },
            {
              id: "22222222-2222-4222-8222-222222222222",
              provider: "googlecalendar",
              connected: reconnected,
              reconnectRequired: !reconnected && integrationsCallCount > 1,
            },
          ].map((item) =>
            integrationsCallCount === 1
              ? { ...item, connected: true, reconnectRequired: false }
              : item
          ),
        }),
      });
    });

    await page.route("**/api/gmail/inbox**", async (route) => {
      await route.fulfill({
        status: 424,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "Gmail authorization expired or was revoked. Please reconnect Gmail in Settings.",
          code: "INTEGRATION_RECONNECT_REQUIRED",
        }),
      });
    });

    await page.route("**/api/gmail/sent**", async (route) => {
      await route.fulfill({
        status: 424,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "Gmail authorization expired or was revoked. Please reconnect Gmail in Settings.",
          code: "INTEGRATION_RECONNECT_REQUIRED",
        }),
      });
    });

    await page.route("**/api/calendar/events**", async (route) => {
      await route.fulfill({
        status: 424,
        contentType: "application/json",
        body: JSON.stringify({
          error:
            "Google Calendar authorization expired or was revoked. Please reconnect Google Calendar in Settings.",
          code: "INTEGRATION_RECONNECT_REQUIRED",
        }),
      });
    });

    await signUpFreshUser(page, "reconnect");

    // Stelix session MUST stay active on /command-center (zero /login redirect)
    await expect(page).toHaveURL(/\/command-center/);
    await expect(page.getByText("Gmail needs reconnection")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Calendar needs reconnection")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Reconnect Gmail" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reconnect Calendar" })
    ).toBeVisible();

    // Navigating to Settings shows explicit Reconnect Required badges and Reconnect buttons
    await page.getByRole("button", { name: "Reconnect Gmail" }).click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByText("Reconnect Required").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Reconnect" }).first()).toBeVisible();

    reconnected = true;
  });

  test("middleware protects /command-center from unauthenticated and invalid/expired cookies while keeping valid sessions signed in", async ({
    page,
    context,
  }) => {
    // 1. Unauthenticated /command-center redirects to /login
    await context.clearCookies();
    await page.goto("/command-center", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login/);

    // 2. Malformed/expired accessToken cookie is rejected by middleware (no loop on /login)
    await context.addCookies([
      {
        name: "accessToken",
        value: "invalid.jwt.token",
        url: new URL(page.url()).origin,
      },
    ]);
    await page.goto("/command-center", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login/);

    // 3. Valid signup/login session accesses /command-center and authenticated API cleanly
    await signUpFreshUser(page, "sessioncheck");
    await expect(page).toHaveURL(/\/command-center/);
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8010/api";
    const meStatus = await page.evaluate(async (base) => {
      const res = await fetch(`${base}/auth/me`, { credentials: "include" });
      return res.status;
    }, apiBase);
    expect(meStatus).toBe(200);
  });

  test("Google account switching from A to B via login, logout, and relogin reflects B in /api/auth/me and header UI", async ({
    page,
    context,
  }) => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";
    let activeUser: { id: string; full_name: string; email: string } | null = null;

    await context.clearCookies();

    const corsHeaders = (requestOrigin: string | undefined) => ({
      "Access-Control-Allow-Origin": requestOrigin || "http://127.0.0.1:3010",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-csrf-protection",
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    });

    // Stub Google Identity Services script so <GoogleLogin> renders an interactive trigger
    await page.route("https://accounts.google.com/gsi/client**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: `
          window.google = {
            accounts: {
              id: {
                _cfg: null,
                initialize(cfg) { this._cfg = cfg; },
                renderButton(el) {
                  if (!el) return;
                  el.innerHTML = '<button type="button" data-testid="mock-google-btn">Continue with Google</button>';
                  el.querySelector('button').onclick = () => {
                    const cred = window.__TEST_GOOGLE_CREDENTIAL || 'token-a';
                    this._cfg.callback({ credential: cred });
                  };
                },
                disableAutoSelect() {},
                prompt() {},
                cancel() {},
              }
            }
          };
        `,
      });
    });

    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const origin = req.headers()["origin"];
      const headers = corsHeaders(origin);

      if (req.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers });
        return;
      }

      const url = req.url();
      if (url.endsWith("/auth/google")) {
        const body = req.postDataJSON() as { idToken?: string };
        activeUser =
          body.idToken === "token-b"
            ? { id: "user-b-id", full_name: "Google Account B", email: "account-b@example.com" }
            : { id: "user-a-id", full_name: "Stelix Test A", email: "test-a@example.com" };

        const exp = Math.floor(Date.now() / 1000) + 3600;
        const b64 = (v: unknown) =>
          Buffer.from(JSON.stringify(v)).toString("base64url");
        const fakeJwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
          userId: activeUser.id,
          sub: activeUser.id,
          exp,
        })}.sig`;

        await context.addCookies([
          {
            name: "accessToken",
            value: fakeJwt,
            url: new URL(page.url()).origin,
          },
        ]);

        await route.fulfill({
          status: 200,
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            user: {
              id: activeUser.id,
              fullName: activeUser.full_name,
              email: activeUser.email,
              profileImageUrl: null,
              emailVerified: true,
            },
          }),
        });
        return;
      }

      if (url.endsWith("/auth/me")) {
        if (!activeUser) {
          await route.fulfill({
            status: 401,
            headers: { ...headers, "Content-Type": "application/json" },
            body: '{"error":"Unauthorized"}',
          });
          return;
        }
        await route.fulfill({
          status: 200,
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ user: { ...activeUser, created_at: new Date().toISOString() } }),
        });
        return;
      }

      if (url.endsWith("/auth/logout")) {
        activeUser = null;
        await context.clearCookies();
        await route.fulfill({
          status: 200,
          headers: { ...headers, "Content-Type": "application/json" },
          body: '{"message":"Logged out successfully"}',
        });
        return;
      }

      if (url.endsWith("/integrations")) {
        await route.fulfill({
          status: 200,
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ integrations: [] }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        headers: { ...headers, "Content-Type": "application/json" },
        body: "{}",
      });
    });

    // 1. Account A signs in
    await page.goto("/login");
    await page.evaluate(() => {
      (window as unknown as { __TEST_GOOGLE_CREDENTIAL?: string }).__TEST_GOOGLE_CREDENTIAL = "token-a";
    });
    const googleBtn = page.getByTestId("mock-google-btn");
    await expect(googleBtn).toBeVisible({ timeout: 10_000 });
    await googleBtn.click();
    await page.waitForURL("**/command-center", { timeout: 15_000 });
    const meA = await page.evaluate(async (base) => {
      const res = await fetch(`${base}/auth/me`, { credentials: "include" });
      return res.json();
    }, apiBase);
    expect(meA.user.email).toBe("test-a@example.com");

    // 2. Logout and sign in as Account B in same browser
    await page.getByRole("button", { name: /account menu/i }).click();
    await page.getByRole("menuitem", { name: /Logout/i }).click();
    await page.waitForURL("**/login", { timeout: 15_000 });

    await page.evaluate(() => {
      (window as unknown as { __TEST_GOOGLE_CREDENTIAL?: string }).__TEST_GOOGLE_CREDENTIAL = "token-b";
    });
    await expect(page.getByTestId("mock-google-btn")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("mock-google-btn").click();
    await page.waitForURL("**/command-center", { timeout: 15_000 });

    // 3. /api/auth/me must return B, never A
    const meB = await page.evaluate(async (base) => {
      const res = await fetch(`${base}/auth/me`, { credentials: "include" });
      return res.json();
    }, apiBase);
    expect(meB.user.email).toBe("account-b@example.com");
    expect(meB.user.id).toBe("user-b-id");
    await expect(page.getByRole("button", { name: /GA account menu/i })).toBeVisible();
  });
});
