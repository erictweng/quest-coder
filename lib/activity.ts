/**
 * Training activity: which days the player ran code, for the streak and the training calendar.
 * The server records one count per run on the player's local date (sent by the browser, accepted only within a day of
 * the server's date); the profile reads it back. Pure functions, unit-tested.
 */

export const MAX_ACTIVE_DAYS = 400;
export const MAX_RUNS_PER_DAY = 10_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export type ActiveDays = Record<string, number>;

/** "YYYY-MM-DD" for a date in the browser's own time zone. */
export function localDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const utcKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const keyToMs = (key: string) => Date.parse(`${key}T00:00:00Z`);
export const isDayKey = (value: unknown): value is string => typeof value === "string" && DAY_RE.test(value) && Number.isFinite(keyToMs(value)) && utcKey(keyToMs(value)) === value;

/**
 * The day a run counts for. Every time zone's "today" is within one day of UTC's, so anything further is ignored
 * (a wrong clock or a forged date can move a run by at most a day).
 */
export function activityDay(claimed: unknown, now: Date): string {
  const today = utcKey(now.getTime());
  if (!isDayKey(claimed)) return today;
  return Math.abs(keyToMs(claimed) - keyToMs(today)) <= DAY_MS ? claimed : today;
}

export function normalizeActiveDays(value: unknown): ActiveDays {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, unknown>)
    .filter((entry): entry is [string, number] => isDayKey(entry[0]) && typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0)
    .map(([day, runs]) => [day, Math.min(MAX_RUNS_PER_DAY, Math.floor(runs))] as [string, number])
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, MAX_ACTIVE_DAYS);
  return Object.fromEntries(entries);
}

/** Adds one run on `day`, keeping only the newest MAX_ACTIVE_DAYS days. */
export function addActivity(days: ActiveDays, day: string): ActiveDays {
  return normalizeActiveDays({ ...days, [day]: Math.min(MAX_RUNS_PER_DAY, (days[day] ?? 0) + 1) });
}

/** Older accounts: fill history from the timestamps on saved attempts (the server list only starts now). */
export function withAttemptDays(days: ActiveDays, attemptTimes: string[]): ActiveDays {
  const fromAttempts: ActiveDays = {};
  for (const at of attemptTimes) {
    const ms = Date.parse(at);
    if (!Number.isFinite(ms)) continue;
    const key = localDayKey(new Date(ms));
    fromAttempts[key] = (fromAttempts[key] ?? 0) + 1;
  }
  const merged: ActiveDays = { ...fromAttempts };
  for (const [day, runs] of Object.entries(days)) merged[day] = Math.max(runs, merged[day] ?? 0);
  return merged;
}

const shift = (key: string, by: number) => utcKey(keyToMs(key) + by * DAY_MS);

/** Days in a row up to today. Today not trained yet still keeps yesterday's streak alive. */
export function currentStreak(days: ActiveDays, today: string): number {
  let day = days[today] ? today : shift(today, -1);
  let streak = 0;
  while (days[day]) { streak += 1; day = shift(day, -1); }
  return streak;
}

export function bestStreak(days: ActiveDays): number {
  const keys = Object.keys(days).filter((k) => days[k] > 0).sort();
  let best = 0, run = 0, prev = "";
  for (const key of keys) {
    run = prev && shift(prev, 1) === key ? run + 1 : 1;
    best = Math.max(best, run);
    prev = key;
  }
  return best;
}

export type CalendarCell = { day: string; runs: number; level: 0 | 1 | 2 | 3; future: boolean };

export const runLevel = (runs: number): 0 | 1 | 2 | 3 => (runs <= 0 ? 0 : runs <= 2 ? 1 : runs <= 5 ? 2 : 3);

/** `weeks` columns of Monday→Sunday, the last column holding today. */
export function trainingCalendar(days: ActiveDays, today: string, weeks: number): CalendarCell[][] {
  const weekday = (new Date(keyToMs(today)).getUTCDay() + 6) % 7; // Monday = 0
  const start = shift(today, -weekday - (weeks - 1) * 7);
  const columns: CalendarCell[][] = [];
  for (let w = 0; w < weeks; w += 1) {
    const column: CalendarCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const day = shift(start, w * 7 + d);
      const runs = days[day] ?? 0;
      column.push({ day, runs, level: runLevel(runs), future: day > today });
    }
    columns.push(column);
  }
  return columns;
}

export function activeDayCount(days: ActiveDays, from: string, to: string) {
  return Object.keys(days).filter((day) => day >= from && day <= to && days[day] > 0).length;
}
