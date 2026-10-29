import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

// app/page.tsx picks a quest's opening story from, in order: its Hashbury scene, the Spun Vault lesson, the island
// festival story, the pack's `story.intro`, then the Tutorial Island / Forest lesson. Since the island stories (Oct 8)
// every public quest has one, so the solve screen's no-story empty state is no longer reachable with real content
// (story-intro.spec.ts dropped its "quest without a story" test for that reason). This keeps that true: a new quest
// without a story fails here, and then the empty state needs its browser test back.
// Exception (Eric, 2026-10-29): `presentation: "interactive"` challenges show LeetCode's statement word for word instead
// of any story (lib/leetcode-text.ts); their empty state is that statement (tests/e2e/problem-set.spec.ts, story-intro).
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const dir = (path: string) => readdirSync(path).filter((name) => name.endsWith(".json")).map((name) => `${path}/${name}`);

function questsWithAStory(): Set<string> {
  const ids = new Set<string>();
  for (const file of ["content/teaching/tutorial-island.json", "content/teaching/forest-of-patience.json"]) {
    for (const lesson of read(file)) if (lesson.story?.length) ids.add(lesson.id);
  }
  for (const file of dir("content/teaching/island-festival")) {
    const stories = read(file);
    if (Array.isArray(stories)) for (const story of stories) if (story.openingScenes?.length) ids.add(story.id);
  }
  for (const file of dir("content/teaching/spun-vault")) {
    const lesson = read(file);
    if (lesson.opening?.length) ids.add(lesson.id);
  }
  for (const file of dir("content/teaching/hashbury")) {
    const scene = read(file);
    if (scene.story?.length) ids.add(scene.id);
  }
  return ids;
}

test("every public quest and boss opens with a story", () => {
  const withStory = questsWithAStory();
  const missing: string[] = [];
  for (const file of dir("content/public")) {
    const pack = read(file);
    for (const item of [...(pack.quests ?? []), ...(pack.boss ? [pack.boss] : [])]) {
      if (item.presentation === "interactive") {
        assert.ok(item.leetcode?.statement?.length, `${pack.slug}/${item.id}: interactive needs the LeetCode text`);
        continue;
      }
      if (!withStory.has(item.id) && !item.story?.intro?.beats?.length) missing.push(`${pack.slug}/${item.id}`);
    }
  }
  assert.deepEqual(missing, []);
});
