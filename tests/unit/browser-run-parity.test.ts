// B1 safety net: Run in the browser (Pyodide + runner/browser_run.py) must give exactly the verdict and
// replay that Run on the runner gives (runner/quest_runner_cli.py), for every quest in every public pack.
// Only timing fields differ. Uses the real pyodide npm package, which also runs in Node.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide } from "pyodide";

const ROOT = process.cwd();
const FIXTURE = join(ROOT, "runner/tests/fixtures/non-production-private-pack.json");
const SLUGS = ["forest-of-patience-climbing-stairs", "spun-vault-binary-search"];

type Json = Record<string, unknown>;
type Challenge = { id: string; entrypoint: string; tests: { run: Json[]; replayCaseId?: string } } & Json;

// Pyodide is Python 3.14 and the runner image is 3.11 (this Mac: 3.9), and Python rewords syntax errors between
// versions ("'(' was never closed" vs "unexpected EOF while parsing"). The kind and line must still match.
const COMPILE_MESSAGE = "<python-version-specific syntax error wording>";
// Error columns (the editor squiggle) also depend on the Python version: tracebacks only carry them from 3.11, and
// syntax errors point at different spots between versions. The line must match; columns are checked separately.
const VERSION_SPECIFIC = new Set(["durationMs", "memoryKb", "startedAt", "col", "endCol"]);

function comparable(value: unknown, compileError = false): unknown {
  if (Array.isArray(value)) return value.map((inner) => comparable(inner, compileError));
  if (value && typeof value === "object") {
    const record = value as Json;
    const isCompile = compileError || record.kind === "compile_error" || record.status === "compile_error";
    const out: Json = {};
    for (const [key, inner] of Object.entries(record)) {
      if (VERSION_SPECIFIC.has(key)) continue;
      out[key] = key === "message" && isCompile && typeof inner === "string" ? COMPILE_MESSAGE : comparable(inner, isCompile);
    }
    return out;
  }
  return value;
}

/** A function with the quest's entrypoint shape and the given body (indented 8 spaces). */
function withBody(entrypoint: string, body: string): string {
  const method = entrypoint.startsWith("Solution().") ? entrypoint.slice("Solution().".length) : null;
  return method
    ? `class Solution:\n    def ${method}(self, *args):\n${body}\n`
    : `def ${entrypoint}(*args):\n${body.replace(/^ {4}/gm, "")}\n`;
}

function sourcesFor(slug: string, challenge: Challenge, reference: string): Record<string, string> {
  const first = JSON.stringify(challenge.tests.run[0].expected);
  const sources: Record<string, string> = {
    reference,
    hardcoded: withBody(challenge.entrypoint, `        return ${first === "null" ? "None" : first}`),
    runtimeError: withBody(challenge.entrypoint, `        raise ValueError("the dummy fights back")`),
    compileError: withBody(challenge.entrypoint, `        return (`),
    blocked: `import os\n${reference}`
  };
  if (slug === "spun-vault-binary-search") {
    // A full scan opens every chest: the lockpick budget must fail it the same way in both places.
    sources.scan = withBody(challenge.entrypoint, `        nums = args[0]\n        best = 0\n        for i in range(len(nums)):\n            best = max(best, nums[i])\n        return best`);
  }
  if (challenge.id.startsWith("boss-")) sources.infiniteLoop = withBody(challenge.entrypoint, `        steps = 1\n        while steps > 0:\n            steps += 1`);
  if (challenge.id === "boss-old-bramblehorn") {
    // The boss's call budget: naive recursion passes the small Run cases; recomputing it 100 times runs out of calls on
    // n = 10 and must stop the same way (status, counts, message, replay) in both places.
    sources.naive = withBody(challenge.entrypoint, `        def go(k):\n            if k <= 1:\n                return 1\n            return go(k - 1) + go(k - 2)\n        return go(args[0])`);
    sources.repeatedWork = withBody(challenge.entrypoint, `        def go(k):\n            if k <= 1:\n                return 1\n            return go(k - 1) + go(k - 2)\n        answer = 0\n        for _ in range(100):\n            answer = go(args[0])\n        return answer`);
    // Every whole-number local is recorded on the replay, under any name: both engines must record the same names in
    // the same order, skip bools and apply the 16-int cap identically. (No comprehension here: CPython <= 3.11 runs
    // one as its own frame with call/return events and Pyodide's 3.14 inlines it, whatever variables are recorded.)
    sources.prevNames = withBody(challenge.entrypoint, `        n = args[0]\n        prev2, prev1 = 1, 1\n        for _ in range(2, n + 1):\n            current = prev1 + prev2\n            prev2 = prev1\n            prev1 = current\n        return prev1`);
    const many = Array.from({ length: 20 }, (_, k) => `        v${String(k).padStart(2, "0")} = ${k}`).join("\n");
    sources.manyInts = withBody(challenge.entrypoint, `        n = args[0]\n        done = False\n${many}\n        one, two = 1, 1\n        for _ in range(n - 1):\n            one, two = two, one + two\n        done = True\n        return two`);
  }
  return sources;
}

function runOnRunner(source: string, slug: string, challengeId: string): Json {
  const stdout = execFileSync("python3", ["runner/quest_runner_cli.py"], {
    cwd: ROOT,
    input: JSON.stringify({ source, packSlug: slug, challengeId, mode: "run" }),
    env: { ...process.env, QUEST_CODER_PRIVATE_PACK_PATH: FIXTURE },
    maxBuffer: 20_000_000
  });
  return JSON.parse(stdout.toString());
}

test("Run in the browser matches Run on the runner for every public quest", { timeout: 600_000 }, async () => {
  const pyodide = await loadPyodide();
  pyodide.FS.mkdirTree("/home/pyodide/runner");
  pyodide.FS.writeFile("/home/pyodide/runner/__init__.py", "");
  for (const name of ["quest_runner.py", "browser_run.py"]) {
    pyodide.FS.writeFile(`/home/pyodide/runner/${name}`, readFileSync(join(ROOT, "runner", name), "utf8"));
  }
  pyodide.runPython("import sys\nsys.path.insert(0, '/home/pyodide')\nfrom runner.browser_run import run_public\nimport runner.quest_runner as qr\nassert not qr.HAS_ALARM and qr.resource is None");
  const runPublic = pyodide.globals.get("run_public");

  let compared = 0;
  for (const slug of SLUGS) {
    const pub = JSON.parse(readFileSync(join(ROOT, `content/public/${slug}.json`), "utf8"));
    const server = JSON.parse(readFileSync(join(ROOT, `content/server/${slug}.json`), "utf8"));
    const references = new Map<string, string>([...server.quests, server.boss].map((c: { id: string; solution: { code: string } }) => [c.id, c.solution.code]));
    for (const challenge of [...pub.quests, pub.boss] as Challenge[]) {
      for (const [kind, source] of Object.entries(sourcesFor(slug, challenge, references.get(challenge.id)!))) {
        const browser = JSON.parse(runPublic(source, JSON.stringify(challenge), JSON.stringify(pub.runtime)));
        const runner = runOnRunner(source, slug, challenge.id);
        assert.deepEqual(comparable(browser), comparable(runner), `${challenge.id} / ${kind}`);
        if (kind === "reference") assert.equal(browser.passed, true, `${challenge.id} reference must pass`);
        if (kind === "infiniteLoop") assert.equal(browser.status, "loop_guard", `${challenge.id} loop`);
        if (kind === "naive") assert.equal(browser.passed, true, `${challenge.id} naive recursion passes Run`);
        if (kind === "prevNames" || kind === "manyInts") {
          assert.equal(browser.passed, true, `${challenge.id} ${kind} passes Run`);
          const events = (browser.replay as { events: { vars?: Record<string, unknown> }[] }).events;
          const seen = new Set(events.flatMap((event) => Object.keys(event.vars ?? {})));
          if (kind === "prevNames") for (const name of ["prev2", "prev1", "current"]) assert.ok(seen.has(name), `${name} recorded`);
          if (kind === "manyInts") {
            assert.ok(!seen.has("done"), "bool not recorded");
            assert.ok(events.every((event) => Object.keys(event.vars ?? {}).filter((name) => name !== "n").length <= 16), "16-int cap");
          }
        }
        if (kind === "repeatedWork") {
          assert.equal(browser.status, "repeated_work", `${challenge.id} repeated work`);
          const stopped = (browser.cases as { status: string; error: { calls?: number; repeatedCall?: string; repeatedCount?: number } }[]).find((item) => item.status === "repeated_work")!;
          assert.equal(stopped.error.calls, 10_001);
          assert.equal(stopped.error.repeatedCall, "go(1)");
          assert.ok((stopped.error.repeatedCount ?? 0) > 1_000, `${challenge.id} repeated count`);
        }
        if (kind === "runtimeError") {
          // Pyodide is 3.11+, so the browser always knows which expression crashed: the squiggle has columns.
          const error = (browser.cases as { error: { line?: number; col?: number; endCol?: number } }[])[0].error;
          assert.ok(error.line && error.col && error.endCol && error.endCol > error.col, `${challenge.id} runtime error columns`);
        }
        compared += 1;
      }
    }
  }
  assert.ok(compared >= 40, `compared ${compared} runs`);
});
