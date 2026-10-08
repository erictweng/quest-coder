import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { BRAMBLEHORN_EXAMPLE, EXAMPLE_ROUTES, FOREST_CLEAR_CAPTIONS } from "../../lib/bramblehorn-example.ts";

test("the three-step teaching states agree with execution of the unchanged Python reference", () => {
  const run = spawnSync("python3", ["-c", `
import json, sys
p=json.load(open('content/server/forest-of-patience-climbing-stairs.json'))
states=[]
code=compile(p['boss']['solution']['code'], '<reference>', 'exec')
def trace(frame,event,arg):
    if frame.f_code.co_filename=='<reference>' and event=='line' and 'a' in frame.f_locals:
        pair=[frame.f_locals['a'],frame.f_locals['b']]
        if not states or pair!=states[-1]: states.append(pair)
    return trace
ns={}; exec(code, ns)
sys.settrace(trace)
answer=ns['Solution']().climbStairs(3)
sys.settrace(None)
def routes(n):
    if n==0: return [[]]
    return [[m]+r for m in [1,2] if m<=n for r in routes(n-m)]
assert ns['Solution']().climbStairs(1)==1
assert ns['Solution']().climbStairs(45)==1836311903
print(json.dumps({'states':states,'answer':answer,'routes':routes(3)}))
`], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const actual = JSON.parse(run.stdout);
  assert.deepEqual(actual.routes, EXAMPLE_ROUTES);
  assert.equal(actual.answer, 3);
  assert.deepEqual(actual.states, [[1,1], [1,2], [2,3]]);
  const frames = BRAMBLEHORN_EXAMPLE.filter(b=>b.counts).slice(0,3);
  assert.deepEqual(frames.map(b=>b.counts!.slice(-2)), actual.states);
  assert.deepEqual(BRAMBLEHORN_EXAMPLE.at(-1)!.counts, [1,1,2,3]);
  assert.ok(!JSON.stringify(BRAMBLEHORN_EXAMPLE).match(/plant|crumbl|victory/i));
});

test("the Seed payoff is boss-only; the mini quests' payoffs live in the Forest teaching data", () => {
  assert.deepEqual(Object.keys(FOREST_CLEAR_CAPTIONS), ['boss-old-bramblehorn']);
  assert.match(FOREST_CLEAR_CAPTIONS['boss-old-bramblehorn'], /You plant the Seed/);
});
