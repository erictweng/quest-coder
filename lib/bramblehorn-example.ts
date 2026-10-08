/** Public teaching input, never a replacement for the player's recorded execution. */
export const BRAMBLEHORN_ID = "boss-old-bramblehorn";
export const EXAMPLE_ROUTES = [[1, 1, 1], [1, 2], [2, 1]] as const;
export type ExampleBeat = { title: string; caption: string; ms: number; route?: readonly number[]; counts?: readonly number[]; slots?: readonly string[]; code?: string };
export const BRAMBLEHORN_EXAMPLE: readonly ExampleBeat[] = [
  { title: "Three steps to the shrine", caption: "Start on the ground. Climb 1 or 2 steps each move. Go upward only and land exactly on step 3. Return a count, not directions.", ms: 6000 },
  { title: "Journey 1: one, one, one", caption: "Three single steps reach the top. That is one complete journey.", ms: 3600, route: EXAMPLE_ROUTES[0] },
  { title: "Journey 2: one, then two", caption: "A single step followed by a two-step jump reaches the same top.", ms: 3600, route: EXAMPLE_ROUTES[1] },
  { title: "Journey 3: two, then one", caption: "Reversing the order makes another journey. There are 3 ways altogether. A jump past the top would not count.", ms: 4500, route: EXAMPLE_ROUTES[2] },
  { title: "Watch a correct program count them", caption: "Begin with 1 empty way to stand on the ground, and 1 way to reach step 1. Keep these two counts.", ms: 6000, counts: [1, 1], slots: ["a · ground: 1", "b · step 1: 1"], code: "a, b = 1, 1" },
  { title: "Step 2: add the two ways in", caption: "Arrive from step 1 with a single step, or from the ground with a two-step jump. Add their counts: 1 + 1 = 2.", ms: 6000, counts: [1, 1, 2], slots: ["a · step 1: 1", "b · step 2: 2"], code: "i = 2:  a, b = b, a + b" },
  { title: "Step 3: use the latest two counts", caption: "Arrive from step 2 with a single step, or from step 1 with a two-step jump. Their counts give 2 + 1 = 3.", ms: 6000, counts: [1, 1, 2, 3], slots: ["a · step 2: 2", "b · step 3: 3"], code: "i = 3:  a, b = b, a + b" },
  { title: "Return 3 — exactly the journeys we saw", caption: "Every journey comes from one or two steps below: different final moves, so add their counts. The program kept only the latest two counts. This is dynamic programming.", ms: 6500, counts: [1, 1, 2, 3], slots: ["a · step 2: 2", "b · step 3: 3"], code: "return b  # 3" },
];
export const workedExampleSeenKey = (id: string) => `quest-coder:worked-example-seen:${id}`;

/** Short payoff only in existing success surfaces, never in pre-solving story beats. */
export const FOREST_CLEAR_CAPTIONS: Readonly<Record<string, string>> = {
  "patience-squirrel-chain": "Pip checks the total. “The shrine? You’ll want Ulla. She knows Mallow’s cave; Mallow knows the passage under those roots.” The youngest starts counting again. “Once is plenty, dear.”",
  "patience-owls-ledger": "Ulla writes the count with an enormous flourish. “There. This way to Mallow’s.” She checks the sign and her notebook, then leads you onward with the Seed.",
  "patience-rows-of-roots": "Mallow checks the restored labels and points to a passage on the map. “That comes out beside the shrine.” She taps the Seed’s pouch. “Keep that dry. Bramblehorn tells the rain nobody gets past him.”",
  [BRAMBLEHORN_ID]: "Bramblehorn glances at the count. “Hm. Took your time.” You plant the Seed. Green shoots work between the old roots. He moves one enormous foot aside. “I was going to do that.”",
};
