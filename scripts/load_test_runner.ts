#!/usr/bin/env node
/**
 * S2 load test: simulated players Submit against the runner directly, in rising steps, so we can see where
 * the runner starts to bend before it breaks. See docs/RUNNER_CAPACITY.md.
 *
 *   RUNNER_URL=https://quest-coder-runner-staging-....run.app RUNNER_TOKEN=... node scripts/load_test_runner.ts
 *
 * Settings (environment):
 *   STAGES=50,200,500,1000,1500   players at each step (players are added, never removed, between steps)
 *   STAGE_SECONDS=180             how long each step runs
 *   INTERVAL_MIN_S=30 INTERVAL_MAX_S=60   each player waits a random time in this range between Submits
 *   PASS_SHARE=0.7                share of Submits that send the reference solution (the rest send starter code)
 *   OUT=path.json                 also write the full results as JSON
 *
 * It refuses any target that isn't localhost or a "staging" service, so real players are never load-tested.
 * The token is read from the environment and never printed.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Outcome = { stage: number; startedAt: number; ms: number; status: number | "network" | "timeout"; instance: string | null; expectPass: boolean; passed: boolean | null };
export type StageSummary = {
  stage: number; players: number; seconds: number; sent: number; submitsPerSecond: number;
  ok: number; busy: number; busyRate: number; serverErrors: number; otherErrors: number; network: number; timeouts: number;
  p50: number | null; p95: number | null; p99: number | null; max: number | null;
  instances: number; newInstances: number; wrongVerdicts: number;
};
export type Targets = { p95Ms: number; maxBusyRate: number };
export const DEFAULT_TARGETS: Targets = { p95Ms: 2000, maxBusyRate: 0.005 };
const REQUEST_TIMEOUT_MS = 15_000; // Cloud Run's request timeout for the runner

/** Nearest-rank percentile of an ascending list; null when empty. */
export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/** Numbers for one step. Requests belong to the step they were sent in, even if they finish later. */
export function summarizeStage(outcomes: Outcome[], stage: number, players: number, seconds: number, seenBefore: Set<string>): StageSummary {
  const mine = outcomes.filter((item) => item.stage === stage);
  const okTimes = mine.filter((item) => item.status === 200).map((item) => item.ms).sort((a, b) => a - b);
  const instances = new Set(mine.map((item) => item.instance).filter((id): id is string => Boolean(id)));
  const busy = mine.filter((item) => item.status === 429).length;
  return {
    stage, players, seconds, sent: mine.length,
    submitsPerSecond: round(mine.length / seconds, 2),
    ok: okTimes.length,
    busy,
    busyRate: mine.length ? round(busy / mine.length, 4) : 0,
    serverErrors: mine.filter((item) => typeof item.status === "number" && item.status >= 500).length,
    otherErrors: mine.filter((item) => typeof item.status === "number" && item.status >= 400 && item.status < 500 && item.status !== 429).length,
    network: mine.filter((item) => item.status === "network").length,
    timeouts: mine.filter((item) => item.status === "timeout").length,
    p50: percentile(okTimes, 50), p95: percentile(okTimes, 95), p99: percentile(okTimes, 99), max: okTimes.at(-1) ?? null,
    instances: instances.size,
    newInstances: [...instances].filter((id) => !seenBefore.has(id)).length,
    // A graded Submit whose verdict is wrong means the runner is broken under load, not just slow.
    wrongVerdicts: mine.filter((item) => item.status === 200 && item.passed !== item.expectPass).length
  };
}

/** ok/OUT against the S2 targets: p95 under 2 s, under 0.5% busy, no 5xx, timeouts, network failures or wrong verdicts. */
export function verdict(summary: StageSummary, targets: Targets = DEFAULT_TARGETS): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (summary.p95 === null || summary.p95 >= targets.p95Ms) reasons.push(`p95 ${summary.p95 ?? "n/a"} ms`);
  if (summary.busyRate >= targets.maxBusyRate) reasons.push(`busy ${(summary.busyRate * 100).toFixed(2)}%`);
  if (summary.serverErrors) reasons.push(`${summary.serverErrors} server errors`);
  if (summary.timeouts) reasons.push(`${summary.timeouts} timeouts`);
  if (summary.network) reasons.push(`${summary.network} network failures`);
  if (summary.wrongVerdicts) reasons.push(`${summary.wrongVerdicts} wrong verdicts`);
  return { ok: reasons.length === 0, reasons };
}

export function parseStages(raw: string | undefined): number[] {
  const stages = (raw ?? "50,200,500,1000,1500").split(",").map((part) => Number(part.trim()));
  if (!stages.length || stages.some((n) => !Number.isInteger(n) || n < 1)) throw new Error("STAGES must be whole numbers above 0, e.g. 50,200,500");
  if (stages.some((n, index) => index > 0 && n < stages[index - 1])) throw new Error("STAGES must not go down (players are only ever added)");
  return stages;
}

/** Only localhost or a service with "staging" in its host name: the load test must never hit real players. */
export function isAllowedTarget(url: string, anyTarget = false): boolean {
  if (anyTarget) return true;
  const host = new URL(url).hostname;
  return host === "127.0.0.1" || host === "localhost" || host.includes("staging");
}

type Quest = { packSlug: string; challengeId: string; pass: string; fail: string };

function loadQuests(root: string): Quest[] {
  const dir = join(root, "content/server");
  const quests: Quest[] = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
    const pack = JSON.parse(readFileSync(join(dir, file), "utf8"));
    for (const challenge of [...pack.quests, ...(pack.boss ? [pack.boss] : [])]) {
      quests.push({ packSlug: pack.slug, challengeId: challenge.id, pass: challenge.solution.code, fail: challenge.starterCode });
    }
  }
  return quests;
}

/** One readable line per step. */
export function line(summary: StageSummary): string {
  const check = verdict(summary);
  return `[${check.ok ? "ok " : "OUT"}] ${String(summary.players).padStart(5)} players | ${summary.submitsPerSecond} Submits/s | ` +
    `p50 ${summary.p50 ?? "-"} p95 ${summary.p95 ?? "-"} p99 ${summary.p99 ?? "-"} ms | busy ${(summary.busyRate * 100).toFixed(2)}% | ` +
    `5xx ${summary.serverErrors} timeouts ${summary.timeouts} network ${summary.network} | instances ${summary.instances} (+${summary.newInstances} new)` +
    (summary.wrongVerdicts ? ` | ${summary.wrongVerdicts} wrong verdicts` : "") + (check.ok ? "" : ` | ${check.reasons.join(", ")}`);
}

function round(value: number, places: number) { const f = 10 ** places; return Math.round(value * f) / f; }
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

async function main() {
  const url = process.env.RUNNER_URL?.trim().replace(/\/$/, "");
  const token = process.env.RUNNER_TOKEN?.trim();
  if (!url || !token) throw new Error("Set RUNNER_URL and RUNNER_TOKEN (the staging runner's).");
  if (!isAllowedTarget(url, process.env.LOAD_TEST_ANY_TARGET === "1")) {
    throw new Error(`Refusing ${new URL(url).hostname}: load-test only localhost or a staging runner (LOAD_TEST_ANY_TARGET=1 overrides).`);
  }
  const stages = parseStages(process.env.STAGES);
  const stageSeconds = Number(process.env.STAGE_SECONDS ?? 180);
  const minWait = Number(process.env.INTERVAL_MIN_S ?? 30) * 1000;
  const maxWait = Number(process.env.INTERVAL_MAX_S ?? 60) * 1000;
  const passShare = Number(process.env.PASS_SHARE ?? 0.7);
  if (!(stageSeconds > 0) || !(minWait >= 0) || !(maxWait >= minWait) || !(passShare >= 0 && passShare <= 1)) throw new Error("Check STAGE_SECONDS, INTERVAL_MIN_S/MAX_S and PASS_SHARE.");
  const quests = loadQuests(new URL("../", import.meta.url).pathname);

  const outcomes: Outcome[] = [];
  let stage = 0;
  let running = true;
  const randomWait = () => minWait + Math.random() * (maxWait - minWait);

  async function submitOnce() {
    const quest = pick(quests);
    const expectPass = Math.random() < passShare;
    const startedAt = Date.now();
    const sentInStage = stage;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let status: Outcome["status"] = "network";
    let instance: string | null = null;
    let passed: boolean | null = null;
    try {
      const response = await fetch(`${url}/v1/runs`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ source: expectPass ? quest.pass : quest.fail, packSlug: quest.packSlug, challengeId: quest.challengeId, mode: "submit" }),
        signal: controller.signal
      });
      status = response.status;
      instance = response.headers.get("x-runner-instance");
      const body = await response.json().catch(() => ({}));
      if (response.status === 200) passed = body.passed === true;
    } catch (error) {
      status = error instanceof Error && error.name === "AbortError" ? "timeout" : "network";
    } finally { clearTimeout(timer); }
    outcomes.push({ stage: sentInStage, startedAt, ms: Date.now() - startedAt, status, instance, expectPass, passed });
  }

  async function player() {
    // Players start spread across one wait interval, like people arriving, not all pressing Submit at once.
    await sleep(Math.random() * maxWait);
    while (running) {
      await submitOnce();
      await sleep(randomWait());
    }
  }

  console.log(`Load test against ${new URL(url).hostname}: steps ${stages.join(" → ")} players, ${stageSeconds}s each, ` +
    `a Submit every ${minWait / 1000}-${maxWait / 1000}s per player, ${Math.round(passShare * 100)}% correct code, ${quests.length} quests.`);
  const players: Promise<void>[] = [];
  const summarizeAll = () => {
    const seen = new Set<string>();
    return stages.map((target, index) => {
      const summary = summarizeStage(outcomes, index, target, stageSeconds, seen);
      for (const item of outcomes) if (item.stage === index && item.instance) seen.add(item.instance);
      return summary;
    });
  };
  for (const [index, target] of stages.entries()) {
    stage = index;
    while (players.length < target) players.push(player());
    await sleep(stageSeconds * 1000);
    // Live line: Submits still running at the end of a step are added to it in the final table.
    console.log("live " + line(summarizeAll()[index]));
  }
  running = false;
  // Let the last Submits finish (each is capped at the request timeout) so every step's numbers are complete.
  await Promise.race([Promise.all(players), sleep(REQUEST_TIMEOUT_MS + maxWait)]);
  const summaries = summarizeAll();
  console.log("\nFinal (every Submit counted in the step it was sent in):");
  for (const summary of summaries) console.log("     " + line(summary));
  const report = { target: new URL(url).hostname, startedAt: new Date(outcomes[0]?.startedAt ?? Date.now()).toISOString(), stageSeconds, stages: summaries, targets: DEFAULT_TARGETS };
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(report, null, 2));
  const firstOut = summaries.find((summary) => !verdict(summary).ok);
  console.log(firstOut ? `First step outside the targets: ${firstOut.players} players.` : "Every step stayed inside the targets.");
  process.exit(0);
}

if (import.meta.main) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
}
