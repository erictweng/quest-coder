import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { applyClear, emptyProgress, normalizeProgress } from "../../lib/progress.ts";

type Challenge = { id: string; title: string; difficulty?: number; rewards?: { xp?: number; gold?: number; shards?: number } };
type Pack = { slug: string; quests: Challenge[]; boss: Challenge; rewards: { questline: { xp: number; gold: number; questShare: number }; skill: { id: string; name: string } } };

const packs: Pack[] = readdirSync("content/server").filter((name) => name.endsWith(".json")).map((name) => JSON.parse(readFileSync(`content/server/${name}`, "utf8")));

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
    assert.ok((pack.boss.rewards?.shards ?? 0) >= 1, `${pack.slug} boss gives a shard`);
    assert.match(pack.rewards.skill.id, /^[a-z0-9-]+$/);
  }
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

test("old saves without Gold or skills load as zero", () => {
  const progress = normalizeProgress({ rewards: { xp: 210, shards: 1, grants: [] } });
  assert.equal(progress.rewards.gold, 0);
  assert.deepEqual(progress.rewards.skills, {});
  assert.equal(progress.rewards.xp, 210);
});
