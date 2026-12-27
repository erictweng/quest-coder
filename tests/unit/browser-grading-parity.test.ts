// The grading contract must give the same verdicts in the browser (Pyodide, one interpreter, Run basic) as on the
// runner (CPython, a fresh worker process per call): exact types, any-order comparators, the no-division block and
// the fast recorder. Round trips are the exception by design: the browser refuses them (nothing runs) and Run goes to
// the runner. Fixtures: runner/tests/grading_fixtures.py (invented, non-production).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide } from "pyodide";

const ROOT = process.cwd();
type Json = Record<string, unknown>;
type Source = { code: string; want: string; mismatch?: string; phase?: string };
type Fixture = { id: string; sources: Record<string, Source>; runtime?: Json } & Json;
type Case = { caseId: string; status: string; passed: boolean; actual?: unknown; mismatch?: string; phase?: string; error?: { kind: string; line?: number } | null };
type Result = { status: string; kind?: string; block?: Json; cases: Case[] };

function python(args: string[]): string {
  return execFileSync("python3", args, { cwd: ROOT, maxBuffer: 50_000_000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }).toString();
}

/** What must match: verdicts, notes, phases, answers, error kinds/lines and the block (not timings or wording of Python's own errors). */
function verdict(result: Result, source: string): Json {
  const block = result.block ? { ...result.block } : null;
  // An f-string division: Python 3.12+ tokenizes the operator inside the f-string, 3.9-3.11 can't, so the runner
  // underlines the whole expression there. Same line and rule either way.
  if (block && source === "fstring") { delete block.col; delete block.endCol; delete block.endLine; }
  return {
    status: result.status,
    block,
    cases: result.cases.map((item) => ({ caseId: item.caseId, status: item.status, passed: item.passed, actual: item.actual, mismatch: item.mismatch ?? null, phase: item.phase ?? null, error: item.error ? { kind: item.error.kind, line: item.error.line ?? null } : null }))
  };
}

test("grading-contract verdicts: browser (Pyodide) matches runner (isolated CPython)", { timeout: 900_000 }, async () => {
  const { runtime, fixtures } = JSON.parse(python(["runner/tests/grading_fixtures.py"])) as { runtime: Json; fixtures: Fixture[] };
  const runner = JSON.parse(python(["runner/tests/grading_fixtures.py", "--grade"])) as Array<{ challenge: string; source: string; result: Result }>;

  const pyodide = await loadPyodide();
  pyodide.FS.mkdirTree("/home/pyodide/runner");
  pyodide.FS.writeFile("/home/pyodide/runner/__init__.py", "");
  for (const name of ["quest_runner.py", "browser_run.py"]) pyodide.FS.writeFile(`/home/pyodide/runner/${name}`, readFileSync(join(ROOT, "runner", name), "utf8"));
  pyodide.runPython("import sys\nsys.path.insert(0, '/home/pyodide')\nfrom runner.browser_run import run_public\nimport runner.quest_runner as qr\nassert not qr.HAS_ALARM and qr.resource is None");
  const runPublic = pyodide.globals.get("run_public");

  let compared = 0;
  for (const fixture of fixtures) {
    const { sources, runtime: own, ...challenge } = fixture;
    for (const [name, source] of Object.entries(sources)) {
      const browser = JSON.parse(runPublic(source.code, JSON.stringify(challenge), JSON.stringify(own ?? runtime))) as Result;
      const server = runner.find((row) => row.challenge === fixture.id && row.source === name)!.result;
      if ((challenge.grading as Json | undefined)?.roundTrip) {
        // Round trips are graded only by the runner (two fresh processes): the browser engine refuses without running
        // anything and the page sends Run to the server, whose verdict is the one the player sees.
        assert.deepEqual(browser, { kind: "server_required", reason: "round_trip", executed: false }, `${fixture.id} / ${name}: browser refuses`);
        assert.equal(server.status, source.want, `${fixture.id} / ${name}: runner verdict`);
        compared += 1;
        continue;
      }
      assert.equal(browser.status, source.want, `${fixture.id} / ${name}: browser verdict`);
      assert.deepEqual(verdict(browser, name), verdict(server, name), `${fixture.id} / ${name}: browser vs runner`);
      if (source.mismatch) assert.ok(browser.cases.some((item) => (item.mismatch ?? "").includes(source.mismatch!)), `${fixture.id} / ${name}: note`);
      if (browser.kind === "source_blocked") assert.deepEqual(browser.cases, [], "blocked code never ran");
      compared += 1;
    }
  }
  assert.ok(compared >= 70, `compared ${compared} sources`);
});
