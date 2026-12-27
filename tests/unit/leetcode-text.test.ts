import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { leetcodeProblems, leetcodeUrl, parseInline, plainText } from "../../lib/leetcode-text.ts";

/** LeetCode problems shown word for word (`presentation: "interactive"` + `leetcode`): markup, validation, content. */
const load = (d: string) => readdirSync(d).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(`${d}/${f}`, "utf8")));
const challenges = (pack: any) => [...pack.quests, ...(pack.boss ? [pack.boss] : [])];
const interactive = (packs: any[]) => packs.flatMap((pack) => challenges(pack).filter((c: any) => c.presentation === "interactive").map((c: any) => ({ pack, c })));
const server = load("content/server");
const publicPacks = load("content/public");

test("inline markup: `code`, **strong**, _em_ (nested) and ^{sup}, unmatched marks stay literal", () => {
  assert.deepEqual(parseInline("Given `nums` and"), [{ kind: "text", text: "Given " }, { kind: "code", parts: [{ kind: "text", text: "nums" }] }, { kind: "text", text: " and" }]);
  assert.deepEqual(parseInline("`2 <= n <= 10^{4}`"), [{ kind: "code", parts: [{ kind: "text", text: "2 <= n <= 10" }, { kind: "sup", text: "4" }] }]);
  assert.deepEqual(parseInline("**_exactly_ one**"), [{ kind: "strong", parts: [{ kind: "em", parts: [{ kind: "text", text: "exactly" }] }, { kind: "text", text: " one" }] }]);
  assert.deepEqual(parseInline("return _x of `t`_."), [{ kind: "text", text: "return " }, { kind: "em", parts: [{ kind: "text", text: "x of " }, { kind: "code", parts: [{ kind: "text", text: "t" }] }] }, { kind: "text", text: "." }]);
  assert.equal(plainText(parseInline("snake_case and a ** lone pair")), "snake_case and a ** lone pair");
  assert.equal(plainText(parseInline("`'1'`s (land)")), "'1's (land)");
  assert.equal(leetcodeUrl("two-sum"), "https://leetcode.com/problems/two-sum/");
});

test("validation refuses raw HTML, unbalanced marks and missing parts (same rules as build_pack_projections.py)", () => {
  const ok = { number: 1, slug: "two-sum", title: "Two Sum", difficulty: "Easy", statement: ["a `b`"], examples: [{ input: "x", output: "y" }], constraints: ["`1 <= n`"] };
  assert.deepEqual(leetcodeProblems(ok), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, statement: ["<p>html</p>"] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, statement: ["a </p> b"] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, statement: ["<!-- x -->"] }), []);
  assert.deepEqual(leetcodeProblems({ ...ok, statement: ["positions [i, j] with `i < j`", "i < j and j > i"] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, statement: ["a `b"] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, constraints: ["10^{4"] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, slug: "Two Sum" }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, difficulty: "easy" }), []);
  const credit = { author: "Royce Kim", project: "pylearn", url: "https://github.com/roycekim99/pylearn", license: "MIT" };
  assert.deepEqual(leetcodeProblems({ ...ok, credit }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, credit: { ...credit, url: "http://x" } }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, credit: { ...credit, license: "" } }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, credit: { author: "Royce Kim" } }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, credit: { ...credit, extra: 1 } }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, examples: [] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, examples: [{ input: "x" }] }), []);
  assert.notDeepEqual(leetcodeProblems({ ...ok, extra: 1 }), []);
});

test("content: interactive challenges are LeetCode's text (Two Sum, Climbing Stairs, Number of Islands) or credited pylearn text, valid, and public", () => {
  const found = Object.fromEntries(interactive(server).map(({ c }) => [c.id, c.leetcode]));
  const leetcodeWording = Object.keys(found).filter((id) => !found[id].credit).sort();
  assert.deepEqual(leetcodeWording, ["boss-old-bramblehorn", "boss-pennywhistle-1", "lc-200-number-of-islands"]);
  assert.deepEqual([found["boss-pennywhistle-1"].number, found["boss-old-bramblehorn"].number, found["lc-200-number-of-islands"].number], [1, 70, 200]);
  // Everything else is Royce Kim's wording from pylearn (scripts/pylearn_import), credited on the statement.
  const pylearnSets = server.filter((p) => p.metadata?.sourceInspiredBy?.includes("roycekim99/pylearn"));
  assert.equal(pylearnSets.length, 15);
  const credited = Object.keys(found).filter((id) => found[id].credit).sort();
  assert.deepEqual(credited, pylearnSets.flatMap((p) => p.quests.map((q: any) => q.id)).sort());
  for (const id of credited) assert.deepEqual(found[id].credit, { author: "Royce Kim", project: "pylearn", url: "https://github.com/roycekim99/pylearn", license: "MIT" }, id);
  for (const [id, text] of Object.entries(found)) assert.deepEqual(leetcodeProblems(text), [], id);
  // The public projection carries the same text (it is browser content), with no solution or hint text.
  for (const { pack, c } of interactive(server)) {
    const pub = challenges(publicPacks.find((p) => p.slug === pack.slug)).find((x: any) => x.id === c.id);
    assert.deepEqual(pub.leetcode, c.leetcode, c.id);
    assert.equal(pub.presentation, "interactive");
    assert.equal(pub.solution, undefined);
  }
});

test("content: the statements read word for word as on LeetCode", () => {
  const text = (id: string) => interactive(server).find(({ c }) => c.id === id)!.c.leetcode;
  const say = (s: string) => plainText(parseInline(s));
  const twoSum = text("boss-pennywhistle-1");
  assert.equal(say(twoSum.statement[0]), "Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.");
  assert.equal(say(twoSum.statement[1]), "You may assume that each input would have exactly one solution, and you may not use the same element twice.");
  assert.equal(say(twoSum.statement[2]), "You can return the answer in any order.");
  assert.equal(say(twoSum.followUp), "Can you come up with an algorithm that is less than O(n^2) time complexity?");
  assert.deepEqual(twoSum.examples.map((e: any) => e.output), ["[0,1]", "[1,2]", "[0,1]"]);
  const stairs = text("boss-old-bramblehorn");
  assert.equal(say(stairs.statement.join(" ")), "You are climbing a staircase. It takes n steps to reach the top. Each time you can either climb 1 or 2 steps. In how many distinct ways can you climb to the top?");
  assert.equal(stairs.followUp, undefined);
  const islands = text("lc-200-number-of-islands");
  assert.equal(say(islands.statement[0]), "Given an m x n 2D binary grid grid which represents a map of '1's (land) and '0's (water), return the number of islands.");
  assert.equal(say(islands.statement[1]), "An island is surrounded by water and is formed by connecting adjacent lands horizontally or vertically. You may assume all four edges of the grid are all surrounded by water.");
  assert.deepEqual(islands.constraints.map(say), ["m == grid.length", "n == grid[i].length", "1 <= m, n <= 300", "grid[i][j] is '0' or '1'."]);
});
