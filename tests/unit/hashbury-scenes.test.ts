import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  HASHBURY_WORKED_MS, exampleLine, hashburyHandoff, hashburyPayoff, motionAt, pythonValue, sameValue, sceneRegistry, validateHashburyScene,
  type HashburyScene
} from "../../lib/hashbury-scenes.ts";
import { HASHBURY_FINALE_N, hashburyKeys, type HashburyErrand } from "../../lib/hashbury-errands.ts";

const FIXTURE_DIR = "tests/fixtures/hashbury-scenes";
const CONTENT_DIR = "content/teaching/hashbury";
const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as HashburyScene;
const fixtures = ["hashbury-fixture-a", "hashbury-fixture-b", "boss-hashbury-fixture"].map((id) => read(`${FIXTURE_DIR}/${id}.json`));
const clone = <T>(v: T): T => structuredClone(v);

test("the three fixture scenes validate against their file names and form a registry", () => {
  for (const scene of fixtures) validateHashburyScene(scene, scene.id);
  const registry = sceneRegistry(fixtures);
  assert.deepEqual([...registry.keys()], ["hashbury-fixture-a", "hashbury-fixture-b", "boss-hashbury-fixture"]);
  assert.throws(() => sceneRegistry([fixtures[0], fixtures[0]]), /duplicate id/);
  assert.throws(() => validateHashburyScene(fixtures[0], "hashbury-fixture-b"), /file says/);
});

test("every scene file in content/teaching/hashbury is valid and registered exactly once in index.ts", () => {
  const index = readFileSync(`${CONTENT_DIR}/index.ts`, "utf8");
  const files = readdirSync(CONTENT_DIR).filter((f) => f.endsWith(".json"));
  for (const file of files) {
    const id = file.replace(/\.json$/, "");
    validateHashburyScene(read(`${CONTENT_DIR}/${file}`), id);
    assert.equal(index.split(`./${file}"`).length - 1, 1, `${file} must be imported once in index.ts`);
  }
  // Every import in the registry names a file that exists (a typo fails here, not in the browser).
  for (const m of index.matchAll(/from "\.\/([a-z0-9-]+\.json)"/g)) assert.ok(files.includes(m[1]), `index.ts imports missing ${m[1]}`);
  // Production registry ships zero fixture scenes outside the env-gated branch.
  assert.ok(!/^import .*fixture/m.test(index), "fixture scenes are never statically imported");
});

test("unknown keys are rejected at every nesting level (fail closed: no private fields can ride along)", () => {
  const paths: (string | number)[][] = [[], ["card"], ["card", "example"], ["story", 0], ["story", 0, "drawing", 0], ["story", 0, "drawing", 0, "attrs"],
    ["worked"], ["worked", "frames", 0], ["payoff"], ["handoff"]];
  for (const path of paths) for (const key of ["solution", "source", "reference", "hidden", "innerHTML", "style"]) {
    const copy = clone(fixtures[2]) as unknown as Record<string | number, unknown>;
    let at: unknown = copy;
    for (const part of path) at = (at as Record<string | number, unknown>)[part];
    (at as Record<string, unknown>)[key] = "x";
    assert.throws(() => validateHashburyScene(copy), Error, `${path.join(".")}.${key}`);
  }
});

test("drawings: only allowlisted SVG tags/attributes; no urls, scripts or markup; motion never fights a transform", () => {
  const withNode = (node: unknown) => { const s = clone(fixtures[0]) as unknown as { story: { drawing: unknown[] }[] }; s.story[0].drawing.push(node); return s; };
  for (const tag of ["image", "foreignObject", "script", "use", "a", "style", "animate"]) assert.throws(() => validateHashburyScene(withNode({ tag, attrs: {} })), /not allowed/, tag);
  for (const attr of ["href", "xlink:href", "style", "onclick", "class", "filter", "clip-path"]) assert.throws(() => validateHashburyScene(withNode({ tag: "rect", attrs: { [attr]: "1" } })), /unknown key/, attr);
  for (const bad of ["url(#x)", "javascript:alert(1)", "data:text/html,x", "<script>", "a&#58;b"]) assert.throws(() => validateHashburyScene(withNode({ tag: "rect", attrs: { fill: bad } })), /unsafe/, bad);
  assert.throws(() => validateHashburyScene(withNode({ tag: "rect", attrs: { x: Number.NaN } })), /finite/);
  assert.throws(() => validateHashburyScene(withNode({ tag: "g", attrs: { transform: "scale(2)" }, motion: { from: [0, 0], to: [1, 1] } })), /nest a <g>/);
  assert.throws(() => validateHashburyScene(withNode({ tag: "g", attrs: {}, key: "bad key!" })), /key must match/);
  // Text is data (rendered as a text node), so markup-looking text is allowed and harmless.
  validateHashburyScene(withNode({ tag: "text", attrs: { x: 1, y: 1 }, text: "<b>not markup</b>" }));
  // Deep nesting / huge drawings are refused.
  let deep: Record<string, unknown> = { tag: "rect", attrs: {} };
  for (let i = 0; i < 14; i++) deep = { tag: "g", attrs: {}, children: [deep] };
  assert.throws(() => validateHashburyScene(withNode(deep)), /too deep/);
  assert.throws(() => validateHashburyScene(withNode({ tag: "g", attrs: {}, children: Array.from({ length: 2100 }, () => ({ tag: "rect", attrs: {} })) })), /too many/);
});

test("worked example: Forest pacing, the card's own example, and an exact final result (False is not 0)", () => {
  const s = clone(fixtures[1]); // expected False
  assert.equal(s.worked.expected, false);
  s.worked.frames[1].ms = 2600;
  assert.throws(() => validateHashburyScene(s), new RegExp(`${HASHBURY_WORKED_MS} ms`));
  const zero = clone(fixtures[1]); zero.worked.frames.at(-1)!.result = 0;
  assert.throws(() => validateHashburyScene(zero), /differs from expected False/);
  const none = clone(fixtures[1]); delete none.worked.frames.at(-1)!.result;
  assert.throws(() => validateHashburyScene(none), /must state the result/);
  const other = clone(fixtures[0]); other.card.example.input = { items: [1] };
  assert.throws(() => validateHashburyScene(other), /same public example/);
  const steps = clone(fixtures[0]); steps.card.steps = ["one", "two"];
  assert.throws(() => validateHashburyScene(steps), /3\.\.4/);
  const slow = clone(fixtures[0]); slow.story[0].ms = 9000;
  assert.throws(() => validateHashburyScene(slow), /1000\.\.8000/);
  const self = clone(fixtures[0]); self.handoff.nextId = self.id;
  assert.throws(() => validateHashburyScene(self), /itself/);
});

test("result badges use Python spelling", () => {
  const table: [unknown, string][] = [
    [true, "True"], [false, "False"], [null, "None"], [0, "0"], [-1, "-1"], [-0, "0"], [3, "3"], [2.5, "2.5"],
    ["b", "\"b\""], ["", "\"\""], ["a#b", "\"a#b\""], ["say \"hi\"", "\"say \\\"hi\\\"\""],
    [[0, 1], "[0, 1]"], [[], "[]"], [[["tea", "eat"], ["hat"]], "[[\"tea\", \"eat\"], [\"hat\"]]"], [[true, null], "[True, None]"],
    [{ k: 1 }, "{\"k\": 1}"], [{}, "{}"], [{ a: [false], b: { c: null } }, "{\"a\": [False], \"b\": {\"c\": None}}"]
  ];
  for (const [value, want] of table) assert.equal(pythonValue(value as never), want, JSON.stringify(value));
  assert.equal(exampleLine(fixtures[1].card), "{\"wall\": [4], \"x\": 5} → False");
  assert.ok(sameValue([1, { a: [true] }], [1, { a: [true] }]));
  assert.ok(!sameValue(false, 0) && !sameValue(1, true) && !sameValue([1], [1, 2]) && !sameValue({ a: 1 }, { b: 1 }) && !sameValue(null, {}));
});

test("motion: linear, complete at 90% of the frame, final at once under reduced motion", () => {
  const m = { from: [0, 10] as [number, number], to: [90, 100] as [number, number] };
  assert.deepEqual(motionAt(m, 0, false), [0, 10]);
  assert.deepEqual(motionAt(m, 0.45, false), [45, 55]);
  assert.deepEqual(motionAt(m, 0.9, false), [90, 100]);
  assert.deepEqual(motionAt(m, 1, false), [90, 100]);
  assert.deepEqual(motionAt(m, 0, true), [90, 100]);
});

const submit = (questId: string, passed = true, mode: "run" | "submit" = "submit") => ({ questId, passed, execution: { mode } });
const keys = (plates: number, townKey = false) => ({ plates, townKey });

test("payoff only after a real passing Submit of this quest: tick, boss stamp + plate, finale + Town Key", () => {
  const [a, , boss] = fixtures;
  assert.equal(hashburyPayoff(a, submit(a.id, true, "run"), { isBoss: false, errand: 1, keys: keys(0) }), null, "Run never pays off");
  assert.equal(hashburyPayoff(a, submit(a.id, false), { isBoss: false, errand: 1, keys: keys(0) }), null, "failed Submit");
  assert.equal(hashburyPayoff(a, submit("hashbury-fixture-b"), { isBoss: false, errand: 1, keys: keys(0) }), null, "another quest's result");
  assert.equal(hashburyPayoff(a, null, { isBoss: false, errand: 1, keys: keys(0) }), null);
  assert.equal(hashburyPayoff(undefined, submit(a.id), { isBoss: false, errand: 1, keys: keys(0) }), null, "no scene data");
  const tick = hashburyPayoff(a, submit(a.id), { isBoss: false, errand: 1, keys: keys(0) })!;
  assert.deepEqual([tick.kind, tick.plate, tick.townKey, tick.nextId, tick.caption], ["tick", undefined, false, "hashbury-fixture-b", a.payoff.caption]);
  const stamp = hashburyPayoff(boss, submit(boss.id), { isBoss: true, errand: 1, keys: keys(1) })!;
  assert.deepEqual([stamp.kind, stamp.plate, stamp.townKey], ["boss", 1, false]);
  assert.equal(hashburyPayoff(boss, submit(boss.id), { isBoss: true, errand: 4, keys: keys(4) })!.plate, 4);
  // Plates and the Town Key come only from the backend's hashburyKeys: nine synthetic errands, real rule.
  const errands: HashburyErrand[] = Array.from({ length: 9 }, (_, i) => ({ n: i + 1, packSlug: `e${i + 1}`, status: "released", title: `E${i + 1}`, lc: "", difficulty: "Easy",
    steps: [{ challengeId: `q${i + 1}`, title: "q", isBoss: false, xp: 0, gold: 0, shards: 0 }, { challengeId: `b${i + 1}`, title: "b", isBoss: true, xp: 0, gold: 0, shards: 0 }] }));
  const clearedUpTo = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`b${i + 1}`, true]));
  const ctxFor = (n: number) => { const cleared = clearedUpTo(n); return { isBoss: true, errand: n, keys: hashburyKeys(errands, cleared), keysWithout: hashburyKeys(errands, { ...cleared, [`b${n}`]: false }), finaleN: HASHBURY_FINALE_N }; };
  const kinds = Array.from({ length: 9 }, (_, i) => { const p = hashburyPayoff(boss, submit(boss.id), ctxFor(i + 1))!; return [p.kind, p.plate, p.townKey]; });
  assert.deepEqual(kinds, [
    ["boss", 1, false], ["boss", 2, false], ["boss", 3, false], ["boss", 4, false], ["boss", 5, false], ["boss", 6, false], ["boss", 7, false],
    ["key", 8, true],      // errand 8's boss earns the Town Key (Eric, 2026-10-09)
    ["finale", 9, false]   // errand 9: the 9th plate and Ned's beat; the key was already earned, not shown again
  ]);
  // Replaying errand 8's boss later still shows the key it earned; no keysWithout = never claim a key.
  assert.equal(hashburyPayoff(boss, submit(boss.id), ctxFor(8))!.townKey, true);
  assert.equal(hashburyPayoff(boss, submit(boss.id), { isBoss: true, errand: 8, keys: keys(8, true) })!.townKey, false);
  assert.equal(hashburyPayoff(boss, submit(boss.id), { isBoss: true, errand: 2, keys: keys(12, true) })!.plate, 9, "plate is clamped to 1..9");
});

test("practice: a passing practice Submit never pays off (no tick, stamp, plate, key or handoff)", () => {
  const [a, , boss] = fixtures;
  assert.equal(hashburyPayoff(a, { ...submit(a.id), practice: true }, { isBoss: false, errand: 1, keys: keys(0) }), null);
  assert.equal(hashburyPayoff(boss, { ...submit(boss.id), practice: true }, { isBoss: true, errand: 8, keys: keys(8, true), keysWithout: keys(7) }), null);
  assert.notEqual(hashburyPayoff(a, { ...submit(a.id), practice: false }, { isBoss: false, errand: 1, keys: keys(0) }), null);
});

test("handoff: nextId when released and playable, else back to the hub", () => {
  const playable = new Set(["hashbury-fixture-b"]);
  assert.deepEqual(hashburyHandoff("hashbury-fixture-b", (id) => playable.has(id)), { to: "quest", id: "hashbury-fixture-b" });
  assert.deepEqual(hashburyHandoff("hashbury-fixture-unreleased-next", (id) => playable.has(id)), { to: "hub" });
});

test("the scene player never parses data as markup", () => {
  for (const file of ["components/solve/hashbury-scene.tsx", "lib/hashbury-scenes.ts", "content/teaching/hashbury/index.ts"]) {
    const src = readFileSync(file, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
    assert.ok(!/innerHTML|dangerouslySetInnerHTML|insertAdjacentHTML|DOMParser|outerHTML/.test(src), file);
  }
});
