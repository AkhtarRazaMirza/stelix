import { expect, test } from "@playwright/test";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

async function registerAndAuthenticate(
  page: import("@playwright/test").Page,
  email: string
) {
  const res = await page.request.post(`${API_URL}/auth/register`, {
    headers: {
      "Content-Type": "application/json",
      "x-csrf-protection": "1",
    },
    data: {
      fullName: "Focus E2E User",
      email,
      password: "Password123!",
    },
  });
  expect(res.status()).toBe(201);
}

test.describe("Focus Timer Regression Suite", () => {
  test("never renders NaN:NaN across start/pause/resume/reset, mode transitions, refresh persistence, preferences, task linking, and completion", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const apiFailures: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        const loc = msg.location()?.url || "";
        if (
          !text.includes("_vercel/speed-insights") &&
          !loc.includes("_vercel/speed-insights")
        ) {
          consoleErrors.push(`${text} (${loc})`);
        }
      }
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (
        res.status() >= 400 &&
        !res.url().includes("_vercel/speed-insights")
      ) {
        apiFailures.push(`${res.status()} ${res.url()}`);
      }
    });

    const email = `focus.e2e.${Date.now()}@stelix.local`;
    await registerAndAuthenticate(page, email);

    // Seed a task for task linking
    const taskRes = await page.request.post(`${API_URL}/productivity/tasks`, {
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
      },
      data: {
        title: "Write Pomodoro Regression Suite",
        status: "in_progress",
        priority: "high",
      },
    });
    expect(taskRes.status()).toBe(201);

    // Inject corrupted localStorage before loading /focus
    await page.goto("/command-center");
    await page.evaluate(() => {
      localStorage.setItem(
        "stelix_pomodoro_mirror_v1",
        '{"status":"running","mode":"work","targetEndAt":"invalid-date","durationSeconds":-999}'
      );
    });

    await page.goto("/focus");
    const clock = page.getByTestId("pomodoro-clock");
    await expect(clock).toHaveText("25:00");

    // Link task
    await page.getByLabel("Linked Task").click();
    await page
      .getByRole("option", { name: "Write Pomodoro Regression Suite" })
      .click();
    await expect(page.locator("#focus-label")).toHaveValue(
      "Write Pomodoro Regression Suite"
    );

    // Start -> tick -> Pause -> validate valid MM:SS (never NaN:NaN)
    await page.getByRole("button", { name: "Start Focus" }).click();
    await expect(page.getByText("Running")).toBeVisible();
    await page.waitForTimeout(1200);
    const runningText = (await clock.textContent()) || "";
    expect(runningText).toMatch(/^\d{2}:\d{2}$/);
    expect(runningText).not.toContain("NaN");

    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused")).toBeVisible();
    const pausedText = (await clock.textContent()) || "";
    expect(pausedText).toMatch(/^\d{2}:\d{2}$/);
    expect(pausedText).not.toContain("NaN");

    // Refresh persistence preserves paused status & valid clock
    await page.reload();
    await expect(page.getByText("Paused")).toBeVisible();
    const reloadedPausedText = (await clock.textContent()) || "";
    expect(reloadedPausedText).toBe(pausedText);

    // Resume -> Reset
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByText("Running")).toBeVisible();
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByText("Ready")).toBeVisible();
    await expect(clock).toHaveText("25:00");

    // Mode switching: Focus -> Short Break -> Long Break -> Focus
    await page.getByRole("button", { name: "Short Break" }).click();
    await expect(clock).toHaveText("05:00");
    await page.getByRole("button", { name: "Long Break" }).click();
    await expect(clock).toHaveText("15:00");
    await page.getByRole("button", { name: "Focus", exact: true }).click();
    await expect(clock).toHaveText("25:00");

    // Invalid preference guard + Save preferences
    await page.fill("#work-min", "0");
    await expect(page.locator("#work-min")).toHaveValue("25");
    await page.fill("#work-min", "30");
    await page.getByRole("button", { name: "Save Timer Preferences" }).click();
    await expect(clock).toHaveText("30:00");

    // Automatic focus-to-break completion transition via 10s backend minimum session
    await page.evaluate(async (apiUrl) => {
      await fetch(`${apiUrl}/productivity/pomodoro/state`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-protection": "1",
        },
        body: JSON.stringify({
          action: "start",
          mode: "work",
          durationSeconds: 10,
          label: "Auto Transition Check",
        }),
      });
    }, API_URL);
    await page.reload();
    // Wait up to 15s for countdown to hit 00:00 and auto-switch to Short Break
    await expect(page.getByText("Auto Transition Check").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("button", { name: "Short Break" })
    ).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
    const breakClockAfterComplete = (await clock.textContent()) || "";
    expect(breakClockAfterComplete).toMatch(/^\d{2}:\d{2}$/);
    expect(breakClockAfterComplete).not.toContain("NaN");

    // Verify break-to-focus completion transition cleanly via complete endpoint + reload
    await page.evaluate(async (apiUrl) => {
      await fetch(`${apiUrl}/productivity/pomodoro/complete`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-protection": "1",
        },
        body: JSON.stringify({
          mode: "short_break",
          durationSeconds: 300,
          label: "Short Break Complete",
          autoSwitch: false,
        }),
      });
    }, API_URL);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Focus", exact: true })
    ).toHaveAttribute("aria-pressed", "true");
    await expect(clock).toHaveText("30:00");

    // Mobile responsive check (375x844)
    await page.setViewportSize({ width: 375, height: 844 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await expect(clock).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
  });
});
