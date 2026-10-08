import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {festivalPayoff,FESTIVAL_HANDOFFS} from "../../lib/island-festival-payoff.ts";
import {teachingValue,type TutorialWorkflow} from "../../lib/tutorial-workflow.ts";
const lessons=JSON.parse(readFileSync("content/teaching/tutorial-island.json","utf8")) as TutorialWorkflow[];
test("all28 payoffs are player-facing, include checked result branch, and never raw authoring instructions",()=>{
 assert.deepEqual(Object.keys(FESTIVAL_HANDOFFS).sort(),lessons.map(q=>q.id).sort());
 for(const q of lessons)for(const example of q.examples){
  const result={passed:true,execution:{mode:"submit"},replay:{actual:example.result}};
  const text=festivalPayoff(q,result)!;
  assert.ok(text.startsWith(`Returned ${teachingValue(example.result)}.`));
  assert.doesNotMatch(text,/offline|preview only|authoritative|provisional|keep the actual|after a passing Submit|Offer Snip next|A correct False|In the story|boss receives/i);
  assert.equal(festivalPayoff(q,{...result,execution:{mode:"run"}}),undefined);
  assert.equal(festivalPayoff(q,{...result,passed:false}),undefined);
 }
});
test("negative, empty and zero-index payoffs never invent a winner or override the actual result",()=>{
 const message=(id:string,value:unknown)=>festivalPayoff(lessons.find(q=>q.id===id),{passed:true,execution:{mode:"submit"},replay:{actual:value}})!;
 const away=message("boss-home-yet",false);assert.match(away,/away|not home|not at home/i);
 const winner=message("boss-prize-originality",0);assert.match(winner,/0/);
 const none=message("boss-prize-originality",-1);assert.match(none,/no .*winner|no .*guest|nobody|no .*unique|no original masks/i);
 const empty=message("masq-mirror-spell","");assert.match(empty,/no|none|empty/i);
 assert.doesNotMatch(message("boss-grand-tournament",0),/You are ready now|set you off|provisional/);
});

test("attendance messages resolve only the actual boolean branch",()=>{
 const q=lessons.find(q=>q.id==="masq-every-letter")!;
 const get=(actual:boolean)=>festivalPayoff(q,{passed:true,execution:{mode:"submit"},replay:{actual}})!;
 assert.match(get(true),/Every letter is present/);assert.doesNotMatch(get(true),/False|missing|uncast/);
 assert.match(get(false),/letter is missing/);assert.doesNotMatch(get(false),/Every letter is present|return to the tally/);
});

test("an empty score result establishes a fresh supplied record before cancellation",()=>{
 const q=lessons.find(q=>q.id==="joust-write-it-down")!;
 const text=festivalPayoff(q,{passed:true,execution:{mode:"submit"},replay:{actual:[]}})!;
 assert.match(text,/Returned \[\]/);assert.match(text,/fresh score record/);assert.doesNotMatch(text,/points at the latest score/);
});
