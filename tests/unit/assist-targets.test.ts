import assert from "node:assert/strict";
import { test } from "node:test";
import { assistTargets } from "../../lib/assist-targets.ts";
import type { Party } from "../../lib/party.ts";

const member = (id: string, name: string, you = false) => ({ id, name, xp: 0, leader: id === "1", ready: true, online: true, you });
const party = (claims: Array<[string, string, boolean]>, assists: Party["assists"] = []): Party => ({
  id: "p", region: "forest", notice: null, invites: [],
  members: [member("1", "Ann", true), member("2", "Ben"), member("3", "Cy")],
  run: { region: "forest", claims: claims.map(([quest, memberId, cleared]) => ({ quest, memberId, name: memberId === "1" ? "Ann" : memberId === "2" ? "Ben" : "Cy", you: memberId === "1", cleared })) },
  assists
});

test("chips appear only once your own quest is done, one per teammate still solving", () => {
  assert.deepEqual(assistTargets(null), []);
  assert.deepEqual(assistTargets(party([["q1", "1", false], ["q2", "2", false]])), [], "still solving your own quest");
  const t = assistTargets(party([["q1", "1", true], ["q2", "2", false], ["q3", "3", false]]));
  assert.deepEqual(t.map((x) => [x.name, x.quest, x.index, x.helping, x.full]), [["Ben", "q2", 1, false, false], ["Cy", "q3", 2, false, false]]);
  assert.deepEqual(assistTargets(party([["q1", "1", true], ["q2", "2", true], ["q3", "3", true]])), [], "everyone done: the boss gate takes over");
  assert.equal(assistTargets(party([["q2", "2", false]])).length, 1, "no claim of your own (e.g. none left) also counts as done");
});

test("rooms: back to the one you're in; full rooms say so", () => {
  const room = (quest: string, owner: string, helpers: number, you: "helper" | null) => ({ quest, owner, ownerName: "x", helpers: Array.from({ length: helpers }, (_, i) => ({ id: `h${i}`, name: "h", you: false })), you });
  const t = assistTargets(party([["q1", "1", true], ["q2", "2", false], ["q3", "3", false]], [room("q2", "2", 1, "helper"), room("q3", "3", 2, null)]));
  assert.deepEqual(t.map((x) => [x.name, x.helping, x.full]), [["Ben", true, false], ["Cy", false, true]]);
});
