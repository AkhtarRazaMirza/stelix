import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeProgressPct,
  computeRemainingSeconds,
  durationSecondsForMode,
  formatClock,
  sanitizeMinutes,
  sanitizePomodoroMirror,
} from "../lib/pomodoro-timer";

describe("Pomodoro Timer Pure Helpers", () => {
  it("never produces NaN or Infinity in formatClock", () => {
    assert.equal(formatClock(Number.NaN), "00:00");
    assert.equal(formatClock(Number.POSITIVE_INFINITY), "00:00");
    assert.equal(formatClock(Number.NEGATIVE_INFINITY), "00:00");
    assert.equal(formatClock(-42), "00:00");
    assert.equal(formatClock(0), "00:00");
    assert.equal(formatClock(1500), "25:00");
    assert.equal(formatClock(1499.9), "24:59");
    assert.equal(formatClock(7200), "120:00");
  });

  it("handles missing or null timer state cleanly", () => {
    assert.equal(computeRemainingSeconds(null, Date.now()), 1500);
    assert.equal(computeRemainingSeconds(undefined, Date.now()), 1500);
    assert.equal(computeRemainingSeconds({}, Date.now()), 1500);
  });

  it("recovers safely when updatePomodoroState omits remainingSeconds on pause/reset", () => {
    const pausedWithoutField = {
      mode: "work",
      status: "paused",
      durationSeconds: 1500,
      targetEndAt: null,
      remainingSecondsOnPause: 912,
    };
    const rem = computeRemainingSeconds(pausedWithoutField, Date.now());
    assert.equal(rem, 912);
    assert.equal(formatClock(rem), "15:12");

    const idleResetWithoutField = {
      mode: "short_break",
      status: "idle",
      durationSeconds: 300,
      targetEndAt: null,
      remainingSecondsOnPause: null,
    };
    const breakRem = computeRemainingSeconds(idleResetWithoutField, Date.now());
    assert.equal(breakRem, 300);
    assert.equal(formatClock(breakRem), "05:00");
  });

  it("handles invalid targetEndAt timestamps and invalid nowMs safely", () => {
    const brokenRunning = {
      mode: "work",
      status: "running",
      durationSeconds: 1500,
      targetEndAt: "not-a-valid-date",
      remainingSecondsOnPause: null,
    };
    const rem = computeRemainingSeconds(brokenRunning, Number.NaN);
    assert.equal(rem, 1500);
    assert.equal(formatClock(rem), "25:00");

    const validFuture = new Date(1_800_000_000_000 + 45_000).toISOString();
    assert.equal(
      computeRemainingSeconds(
        {
          mode: "work",
          status: "running",
          durationSeconds: 1500,
          targetEndAt: validFuture,
        },
        1_800_000_000_000
      ),
      45
    );
  });

  it("handles zero, negative, and NaN durations & preferences safely", () => {
    assert.equal(sanitizeMinutes(0, 25, 1, 120), 25);
    assert.equal(sanitizeMinutes(-10, 5, 1, 60), 5);
    assert.equal(sanitizeMinutes(Number.NaN, 15, 1, 90), 15);
    assert.equal(sanitizeMinutes(999, 25, 1, 120), 120);

    assert.equal(
      durationSecondsForMode("work", { workMin: 0 }),
      1500
    );
    assert.equal(
      durationSecondsForMode("short_break", { shortBreakMin: -5 }),
      300
    );
    assert.equal(
      durationSecondsForMode("long_break", { longBreakMin: Number.NaN }),
      900
    );

    const zeroDur = computeRemainingSeconds(
      {
        mode: "work",
        status: "idle",
        durationSeconds: 0,
        remainingSeconds: Number.NaN,
      },
      Date.now(),
      { workMin: 0 }
    );
    assert.equal(zeroDur, 1500);
    assert.equal(formatClock(zeroDur), "25:00");
    assert.equal(
      computeProgressPct({ mode: "work", durationSeconds: -5 }, Number.NaN),
      0
    );
  });

  it("rejects corrupted localStorage mirror payloads safely", () => {
    assert.equal(sanitizePomodoroMirror(null), null);
    assert.equal(sanitizePomodoroMirror("{broken json"), null);
    assert.equal(
      sanitizePomodoroMirror(JSON.stringify({ status: "bogus", mode: "work" })),
      null
    );
    const recovered = sanitizePomodoroMirror(
      JSON.stringify({
        status: "paused",
        mode: "short_break",
        targetEndAt: "invalid-date",
        durationSeconds: -10,
        savedAt: "bad",
      })
    );
    assert.ok(recovered);
    assert.equal(recovered.durationSeconds, 300);
    assert.equal(recovered.targetEndAt, null);
  });
});
