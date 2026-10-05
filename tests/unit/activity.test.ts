import assert from "node:assert/strict";
import { test } from "node:test";
import { activeDayCount, activityDay, addActivity, bestStreak, currentStreak, isDayKey, normalizeActiveDays, runLevel, trainingCalendar, withAttemptDays, MAX_ACTIVE_DAYS } from "../../lib/activity.ts";

test("a run counts on the player's local day, but only within a day of the server's date", () => {
  const now = new Date("2026-10-06T03:00:00Z");
  assert.equal(activityDay("2026-10-05", now), "2026-10-05"); // evening in California
  assert.equal(activityDay("2026-10-07", now), "2026-10-07"); // morning in Tokyo
  assert.equal(activityDay("2026-10-09", now), "2026-10-06"); // too far: server date
  assert.equal(activityDay("2026-02-30", now), "2026-10-06"); // not a real date
  assert.equal(activityDay(undefined, now), "2026-10-06");
  assert.equal(isDayKey("2026-1-05"), false);
});

test("activity keeps the newest days only and ignores junk", () => {
  let days = {};
  days = addActivity(days, "2026-10-05");
  days = addActivity(days, "2026-10-05");
  assert.deepEqual(days, { "2026-10-05": 2 });
  const many: Record<string, number> = {};
  for (let i = 0; i < 450; i += 1) many[new Date(Date.UTC(2025, 0, 1) + i * 86_400_000).toISOString().slice(0, 10)] = 1;
  const kept = normalizeActiveDays({ ...many, junk: 3, "2026-10-01": -1, "2026-10-02": "x" });
  assert.equal(Object.keys(kept).length, MAX_ACTIVE_DAYS);
  assert.ok(!("2025-01-01" in kept), "oldest days drop first");
  assert.ok(!("junk" in kept));
});

test("streaks: today or yesterday keeps it alive; best streak finds the longest run", () => {
  const days = { "2026-10-01": 1, "2026-10-02": 3, "2026-10-03": 1, "2026-10-05": 2, "2026-10-06": 1 };
  assert.equal(currentStreak(days, "2026-10-06"), 2);
  assert.equal(currentStreak(days, "2026-10-07"), 2, "not trained yet today");
  assert.equal(currentStreak(days, "2026-10-08"), 0, "missed a whole day");
  assert.equal(bestStreak(days), 3);
  assert.equal(bestStreak({}), 0);
});

test("the training calendar ends on today's week, Monday first", () => {
  const cal = trainingCalendar({ "2026-10-06": 4, "2026-09-28": 1 }, "2026-10-06", 2); // Tue 6 Oct
  assert.equal(cal.length, 2);
  assert.equal(cal[0][0].day, "2026-09-28");
  assert.equal(cal[0][0].level, 1);
  assert.equal(cal[1][1].day, "2026-10-06");
  assert.equal(cal[1][1].level, 2);
  assert.equal(cal[1][2].future, true);
  assert.deepEqual([0, 1, 2, 3, 6].map(runLevel), [0, 1, 1, 2, 3]);
  assert.equal(activeDayCount({ "2026-10-06": 4, "2026-09-28": 1, "2026-01-01": 1 }, "2026-09-01", "2026-10-06"), 2);
});

test("older history is filled in from attempt timestamps", () => {
  const merged = withAttemptDays({ "2026-10-06": 1 }, ["2026-10-03T12:00:00.000Z", "2026-10-03T13:00:00.000Z", "garbage"]);
  const key = Object.keys(merged).find((k) => k !== "2026-10-06")!;
  assert.ok(isDayKey(key));
  assert.equal(merged[key], 2);
  assert.equal(merged["2026-10-06"] >= 1, true);
});
