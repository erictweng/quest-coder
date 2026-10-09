import assert from "node:assert/strict";
import { test } from "node:test";
import type { RunResult } from "../../lib/game-types.ts";
import { partyResultPresentation } from "../../lib/party-result-presentation.ts";
import { spunVaultPayoff } from "../../lib/spun-vault-teaching.ts";

// Minimal unit fixtures, not runner responses or browser grading evidence.
const fixture = (actual: number, events: unknown[] = []) => ({ questId: "boss-mimic-king", passed: true, cases: [], execution: { mode: "submit" }, replay: { actual, status: "passed", events }, source: "# submitted player draft" }) as unknown as RunResult & { source: string };
test("zero-event and watched party grades retain actual zero and minus one ending, without animation", () => {
  for (const actual of [0, -1]) for (const watched of [false, true]) {
    const given = fixture(actual);
    const p = partyResultPresentation(given, watched, true);
    assert.equal(p.animate, false); assert.equal(p.graded?.replay?.actual, actual);
    assert.equal("source" in p.graded!, false); assert.equal(p.source, given.source);
    const copy = spunVaultPayoff(p.graded);
    assert.match(copy!, actual === 0 ? /position 0/ : /forged entry/);
    if (actual === -1) assert.doesNotMatch(copy!, /Jewel is back/);
  }
});
test("watched replay and no replay flag suppress only playback, not available authoritative grade", () => {
  const run = fixture(9, [{ kind: "return" }]);
  assert.equal(partyResultPresentation(run, false, true).animate, true);
  for (const [watched, available] of [[true, true], [false, false]]) {
    const p = partyResultPresentation(run, watched, available);
    assert.equal(p.animate, false); assert.equal(p.graded?.replay?.actual, 9);
    assert.match(spunVaultPayoff(p.graded)!, /Crown Jewel is back/);
  }
  assert.equal(partyResultPresentation(null, true, false).graded, null);
});
