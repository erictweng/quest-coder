/**
 * Run basic in the browser: a Web Worker with Python (Pyodide) and the runner's own grading engine
 * (public/engine, copied from runner/ at build time). Results are advisory: no rewards, no streak.
 * Submit always goes to the runner on the server.
 *
 * Status: idle → loading → ready, or failed (Python couldn't load: the caller falls back to the server).
 */
import type { RunResult } from "./game-types";
import { parseSourceBlocked, type GradingContract, type SourceBlock } from "./grading.ts";

export type BrowserRunStatus = "idle" | "loading" | "ready" | "failed";
export type BrowserRunChallenge = {
  id: string;
  entrypoint: string;
  budget?: unknown;
  /** The pack's grading contract (comparator, round trip, source rules): the same engine applies it here. */
  grading?: GradingContract;
  /** The public signature: its return annotation says where a tuple is the promised type (`-> tuple[int, int]`). */
  signature?: string;
  tests: { run: unknown[]; replayCaseId?: string };
};
/** `importsAllowed`: the modules player code may import (the engine's SAFE_MODULES); most packs allow none. */
export type BrowserRunRuntime = { timeLimitMs: number; timelineEventCap: number; importsAllowed?: string[] };

export type BrowserRunOutcome =
  | { kind: "result"; result: RunResult }
  /** The code broke the challenge's source rule: nothing ran and it is not an attempt. */
  | { kind: "source_blocked"; block: SourceBlock }
  | { kind: "unavailable" }
  /** The code didn't come back in time (e.g. stuck inside one long built-in call); the worker was replaced. */
  | { kind: "timed_out" };

/** Same whole-run deadline as the runner (runner/browser_run.py TOTAL_BUDGET_MS), plus slack for the worker. */
export const BROWSER_RUN_TOTAL_MS = 5_500;
export const BROWSER_RUN_HARD_TIMEOUT_MS = BROWSER_RUN_TOTAL_MS + 1_500;
/** Give up on loading Python after this long and use the server instead. */
export const BROWSER_RUN_LOAD_TIMEOUT_MS = 60_000;
export const WORKER_URL = "/engine/run-worker.mjs";

type Pending = { resolve: (outcome: BrowserRunOutcome) => void; timer: ReturnType<typeof setTimeout> };
type WorkerMessage =
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "result"; id: number; result: RunResult }
  | { type: "error"; id: number; message: string };

class BrowserRunner {
  private worker: Worker | null = null;
  private ready: Promise<boolean> | null = null;
  private status: BrowserRunStatus = "idle";
  private listeners = new Set<(status: BrowserRunStatus) => void>();
  private pending = new Map<number, Pending>();
  private nextId = 1;

  getStatus(): BrowserRunStatus {
    return this.status;
  }

  subscribe(listener: (status: BrowserRunStatus) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** Start loading Python in the background (idempotent). Called when a quest opens. */
  preload(): void {
    if (this.status === "idle") this.start();
  }

  async run(source: string, challenge: BrowserRunChallenge, runtime: BrowserRunRuntime): Promise<BrowserRunOutcome> {
    // Never grade a round trip here, even if a caller skips browserRunInputs: the runner does it in two processes.
    if (challenge.grading?.roundTrip) return { kind: "unavailable" };
    this.preload();
    if (!this.ready || !(await this.ready) || !this.worker) return { kind: "unavailable" };
    const worker = this.worker;
    const id = this.nextId++;
    return new Promise<BrowserRunOutcome>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        // Code stuck inside a single built-in call never reaches Python's own deadline: replace the worker.
        this.restart();
        resolve({ kind: "timed_out" });
      }, BROWSER_RUN_HARD_TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      worker.postMessage({ type: "run", id, source, challenge, runtime });
    });
  }

  private setStatus(status: BrowserRunStatus) {
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }

  private start() {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      this.setStatus("failed");
      this.ready = Promise.resolve(false);
      return;
    }
    this.setStatus("loading");
    let worker: Worker;
    try {
      worker = new Worker(WORKER_URL, { type: "module", name: "quest-coder-run" });
    } catch {
      this.setStatus("failed");
      this.ready = Promise.resolve(false);
      return;
    }
    this.worker = worker;
    this.ready = new Promise<boolean>((resolve) => {
      const fail = () => {
        if (this.worker !== worker) return resolve(false);
        clearTimeout(loadTimer);
        worker.terminate();
        this.worker = null;
        this.setStatus("failed");
        this.failPending();
        resolve(false);
      };
      const loadTimer = setTimeout(fail, BROWSER_RUN_LOAD_TIMEOUT_MS);
      worker.onerror = fail;
      worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
        const message = event.data;
        if (message.type === "ready") {
          clearTimeout(loadTimer);
          this.setStatus("ready");
          resolve(true);
        } else if (message.type === "failed") {
          fail();
        } else {
          const entry = this.pending.get(message.id);
          if (!entry) return;
          clearTimeout(entry.timer);
          this.pending.delete(message.id);
          entry.resolve(message.type === "result" ? browserOutcome(message.result) : { kind: "unavailable" });
        }
      };
    });
  }

  private restart() {
    this.worker?.terminate();
    this.worker = null;
    this.failPending();
    this.start();
  }

  private failPending() {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.resolve({ kind: "unavailable" });
      this.pending.delete(id);
    }
  }
}

/** The worker's reply: a graded run, or blocked code (a malformed block falls back to the server's Run). */
export function browserOutcome(result: unknown): BrowserRunOutcome {
  // The engine refused to grade here (a round trip needs the runner's two fresh processes): use the server.
  if (result && typeof result === "object" && (result as { kind?: unknown }).kind === "server_required") return { kind: "unavailable" };
  try {
    const blocked = parseSourceBlocked(result);
    return blocked ? { kind: "source_blocked", block: blocked.block } : { kind: "result", result: result as RunResult };
  } catch {
    return { kind: "unavailable" };
  }
}

let shared: BrowserRunner | null = null;

/** One worker per tab, shared by every quest. */
export function browserRunner(): BrowserRunner {
  shared ??= new BrowserRunner();
  return shared;
}

/** The public data Run needs, or null when this quest can't run in the browser (then Run uses the server). */
export function browserRunInputs(challenge: { id: string; entrypoint?: string; budget?: unknown; grading?: GradingContract; signature?: string; tests?: { run: unknown[]; replayCaseId?: string } }, runtime?: Partial<BrowserRunRuntime>): { challenge: BrowserRunChallenge; runtime: BrowserRunRuntime } | null {
  if (!challenge.entrypoint || !challenge.tests?.run?.length || !runtime?.timeLimitMs || !runtime.timelineEventCap) return null;
  // A round trip runs encode and decode in two fresh worker processes; one browser interpreter can't, so Run uses the runner.
  if (challenge.grading?.roundTrip) return null;
  return {
    challenge: {
      id: challenge.id, entrypoint: challenge.entrypoint, budget: challenge.budget,
      ...(challenge.grading ? { grading: challenge.grading } : {}),
      ...(challenge.signature ? { signature: challenge.signature } : {}),
      tests: { run: challenge.tests.run, replayCaseId: challenge.tests.replayCaseId }
    },
    runtime: {
      timeLimitMs: runtime.timeLimitMs, timelineEventCap: runtime.timelineEventCap,
      ...(runtime.importsAllowed?.length ? { importsAllowed: runtime.importsAllowed } : {}),
    }
  };
}
