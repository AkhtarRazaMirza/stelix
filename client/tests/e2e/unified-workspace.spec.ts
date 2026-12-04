import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const uniqueTag = Date.now();
const testEmail = `e2e.${uniqueTag}@stelix.local`;
const testPassword = "Password123!";

test.describe("Stelix Unified Workspace E2E", () => {
  test("full productivity workflow, persistence, accessibility, and responsive layout", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const unexpectedFailures: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        const loc = msg.location()?.url || "";
        const isExpected =
          text.includes("_vercel/speed-insights") ||
          loc.includes("_vercel/speed-insights") ||
          loc.includes("/api/gmail/") ||
          loc.includes("/api/calendar/") ||
          text.includes("status of 409") ||
          text.includes("status of 403");
        if (!isExpected) {
          consoleErrors.push(`${text} (${loc})`);
        }
      }
    });
    page.on("response", (res) => {
      const status = res.status();
      const url = res.url();
      if (url.includes("_vercel/speed-insights")) return;
      if (
        status >= 500 ||
        (status === 404 && url.includes("/api/productivity"))
      ) {
        unexpectedFailures.push(`${status} ${url}`);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 1. Landing & Registration
    await page.goto("/signup");
    await page.getByLabel("Full Name").fill("E2E Unified User");
    await page.getByLabel("Email").fill(testEmail);
    await page.getByLabel("Password", { exact: true }).fill(testPassword);
    await page.getByLabel("Confirm Password").fill(testPassword);
    await page.getByRole("button", { name: /create account/i }).click();

    await page.waitForURL("**/command-center", { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /Good (Morning|Afternoon|Evening)/i })).toBeVisible();

    // 2. Unified Overview Dashboard
    await page.goto("/dashboard");
    await expect(page.getByText("Tasks Queue")).toBeVisible();
    await expect(page.getByText("Monthly Spending")).toBeVisible();
    await page.getByRole("button", { name: "30 Days" }).click();
    await expect(page.getByText("Focus (30D)")).toBeVisible();

    const dashboardAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(
      dashboardAxe.violations.filter((v) => v.impact === "critical")
    ).toEqual([]);

    // 3. Tasks workflow (create -> move to Done -> List view -> Search)
    await page.goto("/tasks");
    await expect(
      page.getByRole("heading", { name: "Tasks & Workflows" })
    ).toBeVisible();

    await page.getByRole("button", { name: "New Task" }).click();
    await page.getByLabel("Title").fill("Ship Stelix Integration");
    await page.getByLabel("Category").fill("Engineering");
    await page.getByRole("button", { name: "Create Task" }).click();
    await expect(page.getByText("Ship Stelix Integration")).toBeVisible();

    await page.getByRole("button", { name: "List" }).click();
    await expect(page.getByRole("table")).toBeVisible();
    await page.getByRole("button", { name: "Board" }).click();
    await page.getByRole("button", { name: "Done" }).first().click();

    const tasksAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(
      tasksAxe.violations.filter((v) => v.impact === "critical")
    ).toEqual([]);

    // 4. Pomodoro Timer timestamp persistence across reload
    await page.goto("/focus");
    const clock = page.getByTestId("pomodoro-clock");
    await expect(clock).toHaveText("25:00");
    await page.getByRole("button", { name: /Start Focus/i }).click();
    await expect(page.getByText("Running")).toBeVisible();
    await page.waitForTimeout(1_200);

    await page.reload();
    await expect(page.getByText("Running")).toBeVisible();
    const afterReloadClock = await page.getByTestId("pomodoro-clock").textContent();
    expect(afterReloadClock).not.toBe("25:00");
    await page.getByRole("button", { name: /Pause/i }).click();
    await page.getByRole("button", { name: /Reset/i }).click();

    // 5. Bookmarks + Duplicate URL constraint check + safe link attributes
    await page.goto("/bookmarks");
    await page.getByRole("button", { name: "Add Bookmark" }).click();
    await page.getByLabel("Title").fill("Drizzle ORM Docs");
    await page.getByLabel("URL").fill(`https://orm.drizzle.team/e2e-${uniqueTag}`);
    await page.getByRole("button", { name: "Add Bookmark" }).last().click();

    const savedLink = page.getByRole("link", { name: /Drizzle ORM Docs/i });
    await expect(savedLink).toBeVisible();
    await expect(savedLink).toHaveAttribute("rel", "noopener noreferrer");

    await page.getByRole("button", { name: "Add Bookmark" }).click();
    await page.getByLabel("Title").fill("Duplicate Bookmark");
    await page.getByLabel("URL").fill(`https://orm.drizzle.team/e2e-${uniqueTag}`);
    await page.getByRole("button", { name: "Add Bookmark" }).last().click();
    await expect(page.getByRole("alert")).toContainText(/bookmark already exists/i);
    await page.getByRole("button", { name: "Cancel" }).click();

    // 6. Finance & Budgets
    await page.goto("/finance");
    await page.getByRole("button", { name: "Set Budget" }).click();
    await page.getByLabel(/Monthly Limit/i).fill("5000");
    await page.getByRole("button", { name: "Save Budget" }).click();
    await expect(page.getByText(/5,000/)).toBeVisible();

    await page.getByRole("button", { name: "Log Entry" }).click();
    await page.getByLabel(/Amount/i).fill("1200");
    await page.getByLabel("Note").fill("Team lunch");
    await page.getByRole("button", { name: "Save Entry" }).click();
    await expect(page.getByText("Team lunch")).toBeVisible();

    // 7. Weather graceful fallback when unconfigured (or live data if set)
    await page.goto("/weather");
    await expect(
      page.getByRole("heading", { name: "Weather Forecast" })
    ).toBeVisible();
    await expect(
      page
        .getByText(/OpenWeatherMap API Key Not Configured|5-Day Forecast/i)
        .first()
    ).toBeVisible();

    // 8. Habits & Streaks
    await page.goto("/habits");
    await page.getByRole("button", { name: "New Habit" }).click();
    await page.getByLabel("Habit Name").fill("Evening Review");
    await page.getByRole("button", { name: "Create Habit" }).click();
    await expect(page.getByText("Evening Review")).toBeVisible();

    // 9. Quick Capture Inbox & 1-click Convert to Task
    await page.goto("/notes");
    await page.getByLabel("Title (optional)").fill("Inbox Idea");
    await page.getByLabel("Content").fill("Prepare release checklist");
    await page.getByRole("button", { name: "Capture Entry" }).click();
    await expect(page.getByText("Inbox Idea")).toBeVisible();
    await page.getByRole("button", { name: /Convert to Task/i }).first().click();
    await expect(
      page.getByText("Converted to Task", { exact: true })
    ).toBeVisible();

    // 10. Unified Calendar & Planner
    await page.goto("/calendar");
    await expect(
      page.getByRole("heading", { name: "Unified Calendar & Planner" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Personal Event", exact: true }).click();
    await page.getByLabel("Title").fill("Focus Sprint Block");
    await page.getByRole("button", { name: "Create Event" }).click();
    await expect(page.getByText(/Focus Sprint Block/).first()).toBeVisible();

    // 11. Unified Settings (Preferences save persistence, Integrations, Export)
    await page.goto("/settings");
    await expect(page.getByText(testEmail)).toBeVisible();
    await expect(page.getByText("Gmail")).toBeVisible();
    await expect(page.getByText("Google Calendar")).toBeVisible();
    await page.getByLabel("Default Weather City").fill("Bengaluru");
    await page.getByRole("button", { name: "Save Preferences" }).click();
    await page.reload();
    await expect(page.getByLabel("Default Weather City")).toHaveValue("Bengaluru");
    await expect(
      page.getByRole("button", { name: /Export Full JSON Archive/i })
    ).toBeVisible();

    // 12. Responsive Viewport Checks (Desktop, Laptop, Tablet, Mobile)
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto("/dashboard");
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
      );
      expect(overflow, `Horizontal overflow at ${vp.width}x${vp.height}`).toBe(
        false
      );
    }

    expect(unexpectedFailures).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
