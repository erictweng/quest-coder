import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePartyState, type Party, type PartyState } from "../../lib/party.ts";
import { ownPartyQuest, partyLock } from "../../lib/party-lock.ts";

const VAULT = "spun-vault-binary-search";
const [Q1, Q2, Q3] = ["vault-keepers-ledger", "vault-find-the-seam", "vault-smooth-stretch"];
const BOSS = "boss-mimic-king";
const ELSEWHERE = "forest-first-steps";
const label = (q: string) => ({ [Q1]: "Q1", [Q2]: "Q2", [Q3]: "Q3" })[q] ?? q;

/** The shape /api/party returns (lib/party.ts normalizePartyState + the route's boss / assists). Ada = you (member 1). */
function state(over: Partial<Party> = {}, run: Party["run"] = { region: VAULT, claims: [] }): PartyState {
  const base = normalizePartyState({
    inbox: "k",
    party: {
      id: "p", region: VAULT, notice: null,
      members: [
        { id: "1", name: "Ada", xp: 30, leader: true, ready: false, online: true, you: true },
        { id: "2", name: "Bo", xp: 10, leader: false, ready: true, online: true, you: false }
      ],
      invites: [], run
    },
    incoming: []
  });
  return { ...base, party: base.party ? { ...base.party, ...over } : null };
}
const claim = (quest: string, memberId: string, cleared = false) => ({ quest, memberId, name: memberId === "1" ? "Ada" : "Bo", you: memberId === "1", cleared });

test("party lock: no party, no run, or after end_run / leave → everything opens", () => {
  assert.deepEqual(partyLock(null, Q1), { allowed: true });
  assert.deepEqual(partyLock(undefined, Q1), { allowed: true });
  assert.deepEqual(partyLock({ inbox: "k", party: null, incoming: [] }, ELSEWHERE), { allowed: true });
  // In a party lobby (region picked, nothing started): still free to roam.
  assert.deepEqual(partyLock(state({}, null), ELSEWHERE), { allowed: true });
  // end_run / leave: the run is gone from the state, so the lock is gone too.
  const during = state({}, { region: VAULT, claims: [claim(Q2, "1")] });
  assert.equal(partyLock(during, ELSEWHERE).allowed, false);
  assert.deepEqual(partyLock({ ...during, party: { ...during.party!, run: null } }, ELSEWHERE), { allowed: true });
  assert.deepEqual(partyLock({ ...during, party: null }, ELSEWHERE), { allowed: true });
});

test("party lock: during a run, your own claim (unfinished or cleared in this run) opens, the rest is locked", () => {
  const s = state({}, { region: VAULT, claims: [claim(Q1, "1", true), claim(Q2, "1"), claim(Q3, "2")] });
  assert.deepEqual(partyLock(s, Q2), { allowed: true }, "own unfinished claim: resume");
  assert.deepEqual(partyLock(s, Q1), { allowed: true }, "cleared in this run: Replay");
  assert.deepEqual(partyLock(s, Q3, undefined, label), { allowed: false, reason: "Party questline in progress: finish Q2, Assist a teammate or wait for the boss" }, "a teammate's quest");
  assert.deepEqual(partyLock(s, ELSEWHERE, undefined, label), { allowed: false, reason: "Party questline in progress: finish Q2, Assist a teammate or wait for the boss" }, "another region");
  assert.equal(partyLock(s, BOSS).allowed, false, "the boss before the fight");
  // Without a label function the reason names the quest id.
  assert.equal(partyLock(s, ELSEWHERE).reason, `Party questline in progress: finish ${Q2}, Assist a teammate or wait for the boss`);
});

test("party lock: quests cleared solo in other regions stay locked; unclaim keeps you locked", () => {
  // Nothing claimed (unclaimed, or the deal hasn't dealt you a quest yet): still in the run, still locked.
  const s = state({}, { region: VAULT, claims: [claim(Q3, "2")] });
  assert.deepEqual(partyLock(s, ELSEWHERE, undefined, label), { allowed: false, reason: "Party questline in progress: claim a quest, Assist a teammate or wait for the boss" });
  assert.equal(partyLock(s, Q1).allowed, false, "a free quest of the run must be claimed first");
  assert.equal(partyLock(s, Q3).allowed, false, "a teammate's quest without an Assist room");
});

test("party lock: an Assist room you are in opens (helper or owner), other rooms don't", () => {
  const assists = [
    { quest: Q3, owner: "2", ownerName: "Bo", helpers: [{ id: "1", name: "Ada", you: true }], you: "helper" as const },
    { quest: Q2, owner: "3", ownerName: "Cy", helpers: [], you: null }
  ];
  const s = state({ assists }, { region: VAULT, claims: [claim(Q1, "1", true), claim(Q3, "2"), claim(Q2, "3")] });
  assert.deepEqual(partyLock(s, Q3), { allowed: true }, "helping Bo");
  assert.equal(partyLock(s, Q2).allowed, false, "Cy's room without you");
  // Another member's view by id: Bo owns the Q3 room.
  assert.deepEqual(partyLock(s, Q3, "2"), { allowed: true });
  assert.equal(partyLock(s, Q1, "2").allowed, false, "Ada's cleared quest isn't Bo's to replay");
});

test("party lock: the run's boss opens while the fight is on, unless you were voted out", () => {
  const run = { region: VAULT, claims: [claim(Q1, "1", true), claim(Q2, "2", true), claim(Q3, "2", true)] };
  assert.equal(partyLock(state({}, run), BOSS).allowed, false, "gate open, no fight yet: the ready room enters it");
  assert.deepEqual(partyLock(state({ boss: { bossId: BOSS, region: VAULT, status: "fighting", you: "joined" } }, run), BOSS), { allowed: true });
  assert.deepEqual(partyLock(state({ boss: { bossId: BOSS, region: VAULT, status: "fighting", you: "left" } }, run), BOSS), { allowed: true }, "walked away: may rejoin");
  assert.deepEqual(partyLock(state({ boss: { bossId: BOSS, region: VAULT, status: "won" as const, you: "joined" } }, run), BOSS), { allowed: true });
  const out = partyLock(state({ boss: { bossId: BOSS, region: VAULT, status: "fighting", you: "out" } }, run), BOSS, undefined, label);
  assert.equal(out.allowed, false);
  assert.equal(out.reason, "Party questline in progress: claim a quest, Assist a teammate or wait for the boss");
  assert.equal(partyLock(state({ boss: { bossId: BOSS, region: VAULT, status: "fighting", you: "joined" } }, run), ELSEWHERE).allowed, false, "a fight doesn't unlock other quests");
});

test("ownPartyQuest: Continue's target while locked", () => {
  assert.equal(ownPartyQuest(null), null);
  assert.equal(ownPartyQuest(state({}, null)), null);
  assert.equal(ownPartyQuest(state({}, { region: VAULT, claims: [claim(Q3, "2")] })), null);
  assert.equal(ownPartyQuest(state({}, { region: VAULT, claims: [claim(Q1, "1", true), claim(Q2, "1")] })), Q2, "the unfinished one");
  assert.equal(ownPartyQuest(state({}, { region: VAULT, claims: [claim(Q1, "1", true), claim(Q3, "2")] })), Q1, "else the last cleared (Replay)");
});
