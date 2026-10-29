import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_QUEST_FILTERS, formatRoute, isNewEntry, parseRoute, resumesOnLoad, safeReturnPath } from "../../lib/route.ts";

test("every screen has an address that round-trips", () => {
  const routes = [
    { view: "hub" },
    { view: "profile" },
    { view: "campaigns", region: "forest-of-patience-climbing-stairs" },
    { view: "solve", quest: "patience-squirrel-chain" },
    { view: "questions", filters: EMPTY_QUEST_FILTERS },
    { view: "questions", filters: { query: "stairs & owls", status: "inProgress", region: "spun-vault", difficulty: 2, category: "all" } },
    { view: "questions", filters: { query: "", status: "all", region: "problem-set", difficulty: 2, category: "graphs" } }
  ] as const;
  for (const route of routes) {
    const path = formatRoute(route);
    const [p, s] = path.includes("?") ? [path.slice(0, path.indexOf("?")), path.slice(path.indexOf("?"))] : [path, ""];
    assert.deepEqual(parseRoute(p, s), route, path);
  }
});

test("paths the app knows", () => {
  assert.deepEqual(parseRoute("/"), { view: "hub" });
  assert.deepEqual(parseRoute("/quest/boss-old-bramblehorn"), { view: "solve", quest: "boss-old-bramblehorn" });
  assert.deepEqual(parseRoute("/quest/boss-old-bramblehorn/"), { view: "solve", quest: "boss-old-bramblehorn" }, "trailing slash");
  assert.deepEqual(parseRoute("/campaigns"), { view: "campaigns", region: null });
  assert.deepEqual(parseRoute("/profile"), { view: "profile" });
  assert.equal(formatRoute({ view: "campaigns", region: null }), "/campaigns");
});

test("old /?quest= links still open the quest, flagged as a link", () => {
  assert.deepEqual(parseRoute("/", "?quest=patience-owls-ledger"), { view: "solve", quest: "patience-owls-ledger", legacyLink: true });
  assert.deepEqual(parseRoute("/", "?preview=island"), { view: "hub" });
});

test("junk falls back to Home instead of breaking", () => {
  for (const path of ["/quest", "/quest/", "/quest/%E0%A4%A", "/quest/<script>", "/quest/a/b", "/profile/x", "/nope", "/campaigns/a/b"]) {
    assert.deepEqual(parseRoute(path), { view: "hub" }, path);
  }
  assert.deepEqual(parseRoute("/campaigns/..%2f"), { view: "campaigns", region: null });
  const q = parseRoute("/quests", "?status=evil&difficulty=9&region=%3Cx%3E&category=%3Cb%3E&q=" + "a".repeat(300));
  assert.deepEqual(q, { view: "questions", filters: { query: "a".repeat(100), status: "all", region: "all", difficulty: "all", category: "all" } });
});

test("a new screen or quest is a Back step; filters and region picks replace", () => {
  assert.equal(isNewEntry("/", "/quest/a"), true);
  assert.equal(isNewEntry("/quest/a", "/quest/b"), true, "next quest");
  assert.equal(isNewEntry("/quests", "/quests?q=owl"), false);
  assert.equal(isNewEntry("/campaigns/a", "/campaigns/b"), false);
  assert.equal(isNewEntry("/campaigns/a", "/quest/x"), true);
});

test("sign-in only returns to an app screen on this site", () => {
  assert.equal(safeReturnPath("/quest/patience-owls-ledger"), "/quest/patience-owls-ledger");
  assert.equal(safeReturnPath("/quests?status=cleared"), "/quests?status=cleared");
  for (const bad of [null, "", "/", "https://evil.example/quest/a", "//evil.example/quest/a", "/nope", "quest/a"]) assert.equal(safeReturnPath(bad), null, String(bad));
});

test("refresh and Back resume the attempt; a link starts fresh", () => {
  assert.equal(resumesOnLoad("reload"), true);
  assert.equal(resumesOnLoad("back_forward"), true);
  assert.equal(resumesOnLoad("navigate"), false);
  assert.equal(resumesOnLoad(undefined), false);
});
