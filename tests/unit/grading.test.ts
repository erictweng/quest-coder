// The grading contract's app side: the "source blocked" reply (nothing ran, no attempt) is parsed strictly at every
// boundary, and the browser's Run gets the pack's grading contract and signature. Rules: runner/quest_runner.py.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { browserOutcome, browserRunInputs, browserRunner } from "../../lib/browser-runner.ts";
import { describeBlock, parseSourceBlocked } from "../../lib/grading.ts";
import { parseRunRequest } from "../../lib/run-contract.ts";
import { preflightOnRunner, RunnerBoundaryError, submitToRunner } from "../../lib/runner-client.ts";

const BLOCK = { code: "division_forbidden", message: "No dividing on this quest: `/` on line 3. Nothing ran and no attempt was used.", line: 3, col: 18, endLine: 3, endCol: 19 };
const BLOCKED = { schemaVersion: "source_blocked.v1", kind: "source_blocked", questId: "boss-x", language: "python", status: "source_blocked", passed: false, executed: false, attemptDelta: 0, mode: "submit", block: BLOCK, cases: [], replay: null };

test("a source_blocked reply parses to the rule and the spot, and nothing else", () => {
  const parsed = parseSourceBlocked({ ...BLOCKED, smuggled: "x", block: { ...BLOCK, extra: 1 } });
  assert.deepEqual(parsed?.block, BLOCK);
  assert.equal(parsed?.passed, false);
  assert.equal(parsed?.attemptDelta, 0);
  assert.equal("smuggled" in (parsed ?? {}), false);
  assert.equal(describeBlock(BLOCK), `${BLOCK.message} (line 3, column 18)`);
  assert.equal(describeBlock({ code: "x", message: "m", line: 2 }), "m (line 2)");
});

test("other replies are not blocks; a malformed block throws instead of passing as a run", () => {
  assert.equal(parseSourceBlocked({ schemaVersion: "timeline.v0", status: "passed", passed: true, cases: [] }), null);
  assert.equal(parseSourceBlocked(null), null);
  for (const bad of [
    { ...BLOCKED, passed: true }, { ...BLOCKED, schemaVersion: "x" }, { ...BLOCKED, block: { ...BLOCK, line: 0 } },
    { ...BLOCKED, block: { ...BLOCK, message: 5 } }, { ...BLOCKED, block: null }, { ...BLOCKED, questId: 3 }
  ]) assert.throws(() => parseSourceBlocked(bad));
  // Contradictions are rejected, never rewritten into a no-attempt block.
  for (const contradiction of [
    { executed: true }, { attemptDelta: 1 }, { status: "passed" }, { cases: [{ status: "passed" }] }, { replay: {} },
    { cases: undefined }, { mode: "sometimes" }, { kind: "source_blocked", status: undefined }
  ]) assert.throws(() => parseSourceBlocked({ ...BLOCKED, ...contradiction }), JSON.stringify(contradiction));
  assert.equal(parseSourceBlocked({ ...BLOCKED, mode: "check" })?.mode, "check");
  // Columns that make no sense are dropped, not trusted.
  const odd = parseSourceBlocked({ ...BLOCKED, block: { ...BLOCK, col: 5, endCol: 4, endLine: -1 } });
  assert.deepEqual(odd?.block, { code: BLOCK.code, message: BLOCK.message, line: 3, col: 5 });
});

async function fakeRunner(reply: unknown): Promise<{ server: Server; url: string }> {
  const server = createServer((_request, response) => { response.setHeader("content-type", "application/json"); response.end(JSON.stringify(reply)); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function viaRunner<T = Record<string, unknown>>(reply: unknown, call?: () => Promise<T>): Promise<T> {
  const { server, url } = await fakeRunner(reply);
  const previous = { url: process.env.QUEST_CODER_RUNNER_URL, token: process.env.QUEST_CODER_RUNNER_TOKEN };
  process.env.QUEST_CODER_RUNNER_URL = url;
  process.env.QUEST_CODER_RUNNER_TOKEN = "t";
  try {
    if (call) return await call();
    return await submitToRunner(parseRunRequest({ source: "x = 1 / 2\n", packSlug: "forest-of-patience-climbing-stairs", challengeId: "patience-pip-nests", mode: "submit" })) as T;
  } finally {
    server.close();
    if (previous.url === undefined) delete process.env.QUEST_CODER_RUNNER_URL; else process.env.QUEST_CODER_RUNNER_URL = previous.url;
    if (previous.token === undefined) delete process.env.QUEST_CODER_RUNNER_TOKEN; else process.env.QUEST_CODER_RUNNER_TOKEN = previous.token;
  }
}

test("the runner client returns a valid block and rejects a malformed one", async () => {
  const result = await viaRunner(BLOCKED);
  assert.equal(result.kind, "source_blocked");
  assert.deepEqual(result.block, BLOCK);
  await assert.rejects(viaRunner({ ...BLOCKED, block: { line: 1 } }), (error: unknown) => error instanceof RunnerBoundaryError && error.code === "invalid_runner_response");
  await assert.rejects(viaRunner({ ...BLOCKED, executed: true }), (error: unknown) => error instanceof RunnerBoundaryError && error.code === "invalid_runner_response");
});

test("the party boss's pre-Submit check: ok, blocked, or an error (callers fail closed)", async () => {
  const check = () => preflightOnRunner("x = 1\n", "forest-of-patience-climbing-stairs", "boss-old-bramblehorn");
  assert.equal(await viaRunner({ schemaVersion: "source_check.v1", kind: "source_ok", questId: "boss-old-bramblehorn", executed: false }, check), null);
  assert.deepEqual(await viaRunner({ ...BLOCKED, mode: "check" }, check), BLOCK);
  for (const bad of [{ kind: "source_ok", questId: "other", schemaVersion: "source_check.v1", executed: false }, { kind: "source_ok", questId: "boss-old-bramblehorn", schemaVersion: "source_check.v1", executed: true }, { status: "passed", passed: true, cases: [] }]) {
    await assert.rejects(viaRunner(bad, check), (error: unknown) => error instanceof RunnerBoundaryError, JSON.stringify(bad));
  }
});

test("a round trip never runs in the browser: no Run inputs, the runner refuses to start, the engine's refusal falls back", async () => {
  const runtime = { timeLimitMs: 2000, timelineEventCap: 3000 };
  const tests = { run: [{ id: "a", input: { strs: ["x"] }, expected: ["x"] }], replayCaseId: "a" };
  const grading = { roundTrip: { encode: "Codec().encode", decode: "Codec().decode", input: "strs" } };
  assert.equal(browserRunInputs({ id: "c", entrypoint: "Codec().encode", grading, tests }, runtime), null);
  const runner = browserRunner();
  assert.deepEqual(await runner.run("x = 1\n", { id: "c", entrypoint: "Codec().encode", grading, tests }, runtime), { kind: "unavailable" });
  assert.equal(runner.getStatus(), "idle", "no worker was even started");
  assert.deepEqual(browserOutcome({ kind: "server_required", reason: "round_trip", executed: false }), { kind: "unavailable" });
});

test("the browser's Run maps a block to its own outcome; a malformed one falls back to the server", () => {
  assert.deepEqual(browserOutcome(BLOCKED), { kind: "source_blocked", block: BLOCK });
  assert.equal(browserOutcome({ ...BLOCKED, block: {} }).kind, "unavailable");
  const run = { schemaVersion: "timeline.v0", status: "passed", passed: true, cases: [] };
  assert.deepEqual(browserOutcome(run), { kind: "result", result: run });
});

test("Run basic sends the pack's grading contract and signature to the browser engine", () => {
  const runtime = { timeLimitMs: 2000, timelineEventCap: 3000 };
  const tests = { run: [{ id: "a", input: {}, expected: 1 }], replayCaseId: "a" };
  const grading = { comparator: "unordered_pair" as const, forbid: ["division" as const] };
  const inputs = browserRunInputs({ id: "q", entrypoint: "f", grading, signature: "f() -> tuple[int, int]", tests }, runtime);
  assert.deepEqual(inputs?.challenge.grading, grading);
  assert.equal(inputs?.challenge.signature, "f() -> tuple[int, int]");
  const plain = browserRunInputs({ id: "q", entrypoint: "f", tests }, runtime);
  assert.equal("grading" in (plain?.challenge ?? {}), false);
  assert.equal("signature" in (plain?.challenge ?? {}), false);
});
