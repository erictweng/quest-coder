import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateFestivalStories, festivalDepartureEligible, FESTIVAL_DEPARTURE, type FestivalStory } from "../../lib/island-festival.ts";
import type { RunResult } from "../../lib/game-types.ts";
const rows = JSON.parse(readFileSync("content/teaching/island-festival/dragon.json", "utf8")) as FestivalStory[];
test("Dragon5 exact approved IDs and closed public schema", () => {
  assert.deepEqual(rows.map(q=>q.id), ["dragon-chests-wanted", "dragon-count-one-chest", "dragon-ooh-shiny", "dragon-whole-queue", "boss-big-pick"]);
  assert.doesNotThrow(()=>validateFestivalStories(rows));
  assert.throws(()=>validateFestivalStories([...rows, rows[0]]));
  assert.throws(()=>validateFestivalStories([{...rows[0], solution: "forbidden"} as FestivalStory]));
});
test("all28 registered with matching React primitives, no HTML or source fields", () => {
  const all = ["dragon", "wobblesworth", "masquerade", "joust-goblin"].flatMap(name=>JSON.parse(readFileSync(`content/teaching/island-festival/${name}.json`, "utf8")) as FestivalStory[]);
  validateFestivalStories(all);
  const expected = JSON.parse(readFileSync("content/teaching/tutorial-island.json", "utf8")).map((q:{id:string})=>q.id).sort();
  assert.deepEqual(all.map(q=>q.id).sort(), expected);
  const art = JSON.parse(readFileSync("content/teaching/island-festival-art.json", "utf8"));
  const walk = (node:{tag:string;attrs:Record<string,string>;children:unknown[]}) => {
    assert.ok(["g","rect","path","circle","polyline","text"].includes(node.tag));
    assert.ok(!Object.keys(node.attrs).some(k=>/^on|href|src|html/i.test(k)));
    node.children.forEach(child=>walk(child as typeof node));
  };
  for (const q of all) { assert.equal(art[q.id].length,q.openingScenes.length); art[q.id].flat().forEach(walk); }
});
test("departure requires final authoritative passing Submit, never Run or optional boss", () => {
  const response = (id:string,mode:string,passed:boolean,actual:unknown) => ({questId:id,passed,execution:{mode},replay:{actual}} as RunResult);
  for (const actual of [false,-1,0,"",[]]) assert.equal(festivalDepartureEligible(response("boss-grand-tournament","submit",true,actual)),true);
  assert.equal(festivalDepartureEligible(null),false);
  assert.equal(festivalDepartureEligible(response("boss-grand-tournament","run",true,5)),false);
  assert.equal(festivalDepartureEligible(response("boss-grand-tournament","submit",false,5)),false);
  assert.equal(festivalDepartureEligible(response("boss-shrinking-spell","submit",true,5)),false);
  assert.equal(FESTIVAL_DEPARTURE[1].caption,"You are ready now. It’s time to set you off.");
  assert.deepEqual(FESTIVAL_DEPARTURE.slice(2).map(s=>s.phase),["board","sailaway","harbour"]);
});
