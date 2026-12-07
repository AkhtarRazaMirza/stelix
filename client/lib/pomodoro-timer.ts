export type PomodoroMode = "work" | "short_break" | "long_break";
export type PomodoroStatus = "idle" | "running" | "paused";

export interface TimerPreferencesInput {
  workMin?: number | null;
  shortBreakMin?: number | null;
  longBreakMin?: number | null;
}

export interface PartialPomodoroState {
  mode?: PomodoroMode | string | null;
  status?: PomodoroStatus | string | null;
  durationSeconds?: number | null;
  targetEndAt?: string | null;
  remainingSecondsOnPause?: number | null;
  remainingSeconds?: number | null;
}

export interface SanitizedPomodoroMirror {
  status: PomodoroStatus;
  mode: PomodoroMode;
  targetEndAt: string | null;
  durationSeconds: number;
  savedAt: number;
}

export const DEFAULT_TIMER_MINUTES: Record<PomodoroMode, number> = {
  work: 25,
  short_break: 5,
  long_break: 15,
};

export function normalizeMode(mode: unknown): PomodoroMode {
  if (mode === "short_break" || mode === "long_break" || mode === "work") {
    return mode;
  }
  return "work";
}

export function sanitizeMinutes(
  value: unknown,
  fallback: number,
  min = 1,
  max = 120
): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < min) {
    return fallback;
  }
  return Math.min(max, Math.floor(numeric));
}

export function durationSecondsForMode(
  mode: unknown,
  prefs?: TimerPreferencesInput
): number {
  const safeMode = normalizeMode(mode);
  const rawMin =
    safeMode === "work"
      ? prefs?.workMin
      : safeMode === "short_break"
        ? prefs?.shortBreakMin
        : prefs?.longBreakMin;
  const maxMin =
    safeMode === "work" ? 120 : safeMode === "short_break" ? 60 : 90;
  const minutes = sanitizeMinutes(
    rawMin,
    DEFAULT_TIMER_MINUTES[safeMode],
    1,
    maxMin
  );
  return minutes * 60;
}

export function sanitizeDurationSeconds(
  rawDuration: unknown,
  mode: unknown,
  prefs?: TimerPreferencesInput
): number {
  const numeric =
    typeof rawDuration === "number" ? rawDuration : Number(rawDuration);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(14400, Math.floor(numeric));
  }
  return durationSecondsForMode(mode, prefs);
}

export function parseTimestampMs(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function computeRemainingSeconds(
  state: PartialPomodoroState | null | undefined,
  nowMs: number,
  prefs?: TimerPreferencesInput
): number {
  if (!state) {
    return durationSecondsForMode("work", prefs);
  }

  const safeMode = normalizeMode(state.mode);
  const safeDuration = sanitizeDurationSeconds(
    state.durationSeconds,
    safeMode,
    prefs
  );
  const safeNowMs = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : null;

  if (state.status === "running") {
    const targetMs = parseTimestampMs(state.targetEndAt);
    if (targetMs !== null && safeNowMs !== null) {
      return Math.max(0, Math.ceil((targetMs - safeNowMs) / 1000));
    }
    if (
      typeof state.remainingSeconds === "number" &&
      Number.isFinite(state.remainingSeconds) &&
      state.remainingSeconds >= 0
    ) {
      return Math.floor(state.remainingSeconds);
    }
    return safeDuration;
  }

  if (state.status === "paused") {
    if (
      typeof state.remainingSecondsOnPause === "number" &&
      Number.isFinite(state.remainingSecondsOnPause) &&
      state.remainingSecondsOnPause >= 0
    ) {
      return Math.floor(state.remainingSecondsOnPause);
    }
    if (
      typeof state.remainingSeconds === "number" &&
      Number.isFinite(state.remainingSeconds) &&
      state.remainingSeconds >= 0
    ) {
      return Math.floor(state.remainingSeconds);
    }
    return safeDuration;
  }

  if (
    typeof state.remainingSeconds === "number" &&
    Number.isFinite(state.remainingSeconds) &&
    state.remainingSeconds > 0
  ) {
    return Math.floor(state.remainingSeconds);
  }

  return safeDuration;
}

export function computeProgressPct(
  state: PartialPomodoroState | null | undefined,
  remainingSeconds: number,
  prefs?: TimerPreferencesInput
): number {
  if (!state) return 0;
  const safeDuration = sanitizeDurationSeconds(
    state.durationSeconds,
    state.mode,
    prefs
  );
  const safeRemaining =
    Number.isFinite(remainingSeconds) && remainingSeconds >= 0
      ? remainingSeconds
      : safeDuration;
  if (safeDuration <= 0) return 0;
  const elapsed = safeDuration - safeRemaining;
  return Math.min(100, Math.max(0, Math.round((elapsed / safeDuration) * 100)));
}

export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return "00:00";
  }
  const safe = Math.floor(totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function currentEpochMs(): number {
  return Date.now();
}

export function sanitizePomodoroMirror(
  raw: string | null
): SanitizedPomodoroMirror | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;

    const status = parsed.status;
    if (status !== "idle" && status !== "running" && status !== "paused") {
      return null;
    }

    const mode = normalizeMode(parsed.mode);
    const durationSeconds = sanitizeDurationSeconds(parsed.durationSeconds, mode);
    const targetEndAt =
      typeof parsed.targetEndAt === "string" &&
      parseTimestampMs(parsed.targetEndAt) !== null
        ? parsed.targetEndAt
        : null;
    const savedAt =
      typeof parsed.savedAt === "number" && Number.isFinite(parsed.savedAt)
        ? parsed.savedAt
        : Date.now();

    return {
      status,
      mode,
      targetEndAt,
      durationSeconds,
      savedAt,
    };
  } catch {
    return null;
  }
}
