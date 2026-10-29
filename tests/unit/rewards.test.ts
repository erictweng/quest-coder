import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { applyClear, emptyProgress, normalizeProgress } from "../../lib/progress.ts";
import { ISLAND_QUESTLINE_REWARDS } from "../../lib/tutorial-island.ts";

type Challenge = { id: string; title: string; difficulty?: number; rewards?: { xp?: number; gold?: number; shards?: number } };
type Pack = { slug: string; island?: { kind: string; order?: number; finale?: boolean }; problemSet?: { category: string }; quests: Challenge[]; boss: Challenge; rewards: { questline: { xp: number; gold: number; questShare: number }; skill: { id: string; name: string } } };

const allPacks: Pack[] = readdirSync("content/server").filter((name) => name.endsWith(".json")).map((name) => JSON.parse(readFileSync(`content/server/${name}`, "utf8")));
/** Questline packs (quests + boss). Problem sets have no questline split: tested on their own below. */
const packs = allPacks.filter((pack) => !pack.problemSet);

test("problem sets pay each quest on its own: 40 XP / 15 Gold for a Medium, never a Shard", () => {
  const sets = allPacks.filter((pack) => pack.problemSet);
  assert.ok(sets.length > 0);
  for (const pack of sets) {
    assert.equal((pack as { boss?: unknown }).boss, undefined);
    for (const quest of pack.quests) {
      assert.equal(quest.rewards?.shards ?? 0, 0, `${quest.id} gives no Shard`);
      if (quest.difficulty === 2) assert.deepEqual(quest.rewards, { xp: 40, gold: 15 }, quest.id);
    }
  }
});

test("every questline pays 30% across its quests and 70% to the boss", () => {
  assert.ok(packs.length > 0);
  for (const pack of packs) {
    const { questline } = pack.rewards;
    for (const kind of ["xp", "gold"] as const) {
      const quests = pack.quests.reduce((sum, quest) => sum + (quest.rewards?.[kind] ?? 0), 0);
      const boss = pack.boss.rewards?.[kind] ?? 0;
      assert.equal(quests + boss, questline[kind], `${pack.slug} ${kind} total`);
      // Within one unit per quest of the exact split, to allow for rounding.
      assert.ok(Math.abs(quests - questline[kind] * questline.questShare) <= pack.quests.length, `${pack.slug} ${kind}: quests get ${quests} of ${questline[kind]}`);
    }
  }
});

test("harder quests pay more, every quest pays a different amount, and shards only come from the boss", () => {
  for (const pack of packs) {
    for (const quest of pack.quests) {
      assert.ok(Number.isInteger(quest.difficulty) && quest.difficulty! >= 1, `${quest.id} needs a difficulty`);
      assert.equal(quest.rewards?.shards ?? 0, 0, `${quest.id} must not give shards`);
    }
    const byDifficulty = [...pack.quests].sort((a, b) => a.difficulty! - b.difficulty!);
    for (let i = 1; i < byDifficulty.length; i += 1) {
      const [easier, harder] = [byDifficulty[i - 1], byDifficulty[i]];
      if (harder.difficulty! > easier.difficulty!) {
        assert.ok(harder.rewards!.xp! > easier.rewards!.xp!, `${harder.id} XP should beat ${easier.id}`);
        assert.ok(harder.rewards!.gold! > easier.rewards!.gold!, `${harder.id} Gold should beat ${easier.id}`);
      }
    }
    assert.equal(new Set(pack.quests.map((quest) => quest.rewards?.xp)).size, pack.quests.length, `${pack.slug} quest XP values must differ`);
    // Campaign regions: every boss gives a Shard. Tutorial Island: only the island's finale boss does (exactly one).
    if (!pack.island) assert.ok((pack.boss.rewards?.shards ?? 0) >= 1, `${pack.slug} boss gives a shard`);
    else assert.equal(pack.boss.rewards?.shards ?? 0, pack.island.finale ? 1 : 0, `${pack.slug}: only the island finale boss gives a Shard`);
    assert.match(pack.rewards.skill.id, /^[a-z0-9-]+$/);
  }
});

test("Tutorial Island questlines pay the smaller island scale (60/80/100/120 XP), below any campaign region", () => {
  const campaignMin = Math.min(...packs.filter((pack) => !pack.island).map((pack) => pack.rewards.questline.xp));
  for (const pack of packs.filter((pack) => pack.island)) {
    assert.ok(pack.rewards.questline.xp < campaignMin, `${pack.slug} pays less than the campaign regions`);
    if (pack.island!.kind === "questline") assert.deepEqual({ xp: pack.rewards.questline.xp, gold: pack.rewards.questline.gold }, ISLAND_QUESTLINE_REWARDS[pack.island!.order!], `${pack.slug} questline ${pack.island!.order} rewards`);
  }
  const finales = packs.filter((pack) => pack.island?.finale);
  assert.ok(finales.length <= 1, "one island finale");
});

test("a first clear grants XP, Gold and skill XP once; help scales Gold and skill XP like XP", () => {
  const clean = applyClear(emptyProgress(), { challengeId: "q1", baseXp: 15, gold: 5, shards: 0, skill: "dynamic-programming" });
  assert.deepEqual({ xp: clean.grant?.xp, gold: clean.grant?.gold, skill: clean.grant?.skill, skillXp: clean.grant?.skillXp }, { xp: 15, gold: 5, skill: "dynamic-programming", skillXp: 15 });
  assert.equal(clean.progress.rewards.gold, 5);
  assert.deepEqual(clean.progress.rewards.skills, { "dynamic-programming": 15 });

  const repeat = applyClear(clean.progress, { challengeId: "q1", baseXp: 15, gold: 5, shards: 0, skill: "dynamic-programming" });
  assert.equal(repeat.grant, null);
  assert.equal(repeat.progress.rewards.gold, 5);

  const assisted = applyClear({ ...clean.progress, solutionOpened: { q2: true } }, { challengeId: "q2", baseXp: 30, gold: 10, shards: 0, skill: "dynamic-programming", solutionMultiplier: 0.5 });
  assert.equal(assisted.grant?.gold, 5);
  assert.equal(assisted.progress.rewards.skills["dynamic-programming"], 30);
});

test("the 5 XP floor never lifts a small quest above its own XP (island quests pay 4)", () => {
  const small = applyClear(emptyProgress(), { challengeId: "q-small", baseXp: 4, gold: 1, shards: 0 });
  assert.equal(small.grant?.xp, 4);
  const helped = applyClear({ ...emptyProgress(), solutionOpened: { q: true } }, { challengeId: "q", baseXp: 15, gold: 5, shards: 0, solutionMultiplier: 0.2 });
  assert.equal(helped.grant?.xp, 5, "bigger quests keep the floor");
});

test("old saves without Gold or skills load as zero", () => {
  const progress = normalizeProgress({ rewards: { xp: 210, shards: 1, grants: [] } });
  assert.equal(progress.rewards.gold, 0);
  assert.deepEqual(progress.rewards.skills, {});
  assert.equal(progress.rewards.xp, 210);
});
