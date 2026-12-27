# Quest Pack Schema Draft

Quest packs are content bundles that define one teachable problem as a sequence of quests plus a boss fight. This is the Sprint 0 draft; Sprint 3 will formalize it as JSON Schema and add a validator.

## Goals

A pack should let the app load a question without code changes:

- Library metadata.
- Original story and problem framing.
- 2-8 quests.
- Fixed and generated tests.
- Read/time budgets.
- Boss fight.
- Scene spec.
- Review variants.
- Reference solutions for validation and hidden solution scrolls.

## Top-level shape

```ts
type QuestPack = {
  schemaVersion: "quest-pack.v0";
  id: string;
  slug: string;
  title: string;
  status: "draft" | "preview" | "validated" | "published";
  metadata: PackMetadata;
  story: StorySpec;
  concepts: ConceptTag[];
  runtime: RuntimeSpec;
  scene: SceneSpec;
  quests: QuestSpec[];
  boss: BossSpec;
  review: ReviewSpec;
  rewards: RewardSpec;
  validation: ValidationSpec;
  /** Tutorial Island packs only: { kind: "questline", order, finale? } | { kind: "side", after } (docs/TUTORIAL_ISLAND.md). */
  island?: IslandSlot;
  /** Hashbury errand packs only (see below). Never together with `island`. */
  hashbury?: { n: number };
  /** Problem sets only (see below): quests only, no `boss`, `story`, `island`, `hashbury` or `review`. */
  problemSet?: { category: string };
};
```

`status: "preview"` keeps a pack off the map, Campaigns and Quests while the API still grades it (tests); any other
status is released.

### Problem set marker

```ts
problemSet?: { category: string };   // exactly this one key, e.g. { "category": "Graphs" }
```

A problem set is LeetCode problems shown word for word, without a story: `quests` only, **no `boss`**. It is not a
region: it never appears on the map, in Campaigns or as a party region; the Quests page lists its quests (Region cell
"Problem set", Category = `category`). Every quest is open from the start (`unlock.requiresQuestIds: []`) and pays its own
`rewards` on a passing Submit (no Shard, no review). `scripts/build_pack_projections.py` `validate_problem_set` enforces
this; every other pack must have a `boss`. Code that walks a pack's challenges uses `[*quests, *boss?]`
(`packChallenges` in `lib/quests.ts`, `challenges` in the Python scripts).

### LeetCode text (`presentation: "interactive"`)

```ts
// On any quest or boss:
presentation?: "interactive";
leetcode?: {
  number: number; slug: string; title: string; difficulty: "Easy" | "Medium" | "Hard";
  statement: string[];                     // paragraphs
  examples: { input: string; output: string; explanation?: string }[];   // plain text, shown in <pre>
  constraints: string[];
  followUp?: string;
  credit?: { author: string; project: string; url: string; license: string };  // wording that is not LeetCode's
};
```

`credit` marks text someone else wrote for a LeetCode problem (the pylearn imports: `{ "author": "Royce Kim", "project":
"pylearn", "url": "https://github.com/roycekim99/pylearn", "license": "MIT" }`). The source line then reads "Problem text
by Royce Kim (pylearn, MIT), based on LeetCode N." with both links, instead of "Problem text is LeetCode's, word for
word." Exactly those four keys, plain text, `url` https.

The two go together. The solve screen then shows LeetCode's statement word for word where the question card goes (the
combat log before the first Run, and above stale results) and in the Quest Notebook's Question tab, from this one field
(`components/solve/leetcode-statement.tsx`). There is no story intro, story card or boss intro card; grading, rewards and
a boss's finale are unchanged. Text is structured, never HTML: inline marks are `` `code` ``, `**strong**`, `_em_` and
`^{superscript}` (`lib/leetcode-text.ts`; the projection script refuses raw HTML and unbalanced marks). It is public
text and reaches `content/public` unchanged.

### Hashbury errand marker

```ts
hashbury?: { n: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 };   // exactly this one key
```

A pack with `hashbury` is one of Hashbury's nine errands (Region 1), not a map region: it never joins the region chain
(`discoveredRegions` drops it) and Hashbury's town map shows it at boss `n` (`lib/hashbury.ts` `HASHBURY_BOSSES[n − 1]`).
Rules (checked by `scripts/build_pack_projections.py` and `registryProblems` in `lib/hashbury-errands.ts`):

- `n` is an integer 1-9, unique across packs; status is `preview`, `validated` or `published`.
- `unlock.requiresQuestIds` names only quests of the same pack. The server adds the cross-errand link itself: errand
  n's first quest needs errand n−1's boss (`requiredQuestIds`). Every referenced id must exist.
- Per-challenge `rewards` follow the approved split by class (Easy / Medium, from `HASHBURY_BOSSES[n − 1].difficulty`)
  and quest count; the boss alone carries the Shard. See docs/HASHBURY.md "Add an errand".
- Releasing errand 9 (the finale) flips the Spun Vault switch (docs/HASHBURY.md).

## Metadata

```ts
type PackMetadata = {
  displayName: string;
  shortDescription: string;
  difficulty: "easy" | "medium" | "hard";
  sourceInspiredBy?: string;
  originalTextConfirmed: boolean;
  authors: string[];
  createdAt: string;
  updatedAt: string;
};
```

Rules:

- `sourceInspiredBy` may say things like `Search in Rotated Sorted Array`, but copied problem statements are not allowed.
- `originalTextConfirmed` must be true before publishing.

## Concepts

```ts
type ConceptTag =
  | "binary_search"
  | "two_pointers"
  | "linked_list"
  | "stack"
  | "queue"
  | "tree"
  | "graph"
  | "recursion"
  | "dynamic_programming"
  | "sliding_window"
  | string;
```

## Runtime spec

```ts
type RuntimeSpec = {
  language: "python";
  signature: string;
  entrypoint: string;
  importsAllowed: string[];
  timeLimitMs: number;
  memoryLimitMb?: number;
  timelineEventCap: number;
};
```

Initial MVP supports Python only.

`importsAllowed` lists the standard modules player code may import; `[]` (most packs) refuses every import. Only
modules in `runner/quest_runner.py` `SAFE_MODULES` are accepted (`bisect`, `collections`, `functools`, `heapq`,
`itertools`, `math`, `operator`, `string`, `typing`), and an import binds a stand-in with the listed public names
only, never the module itself. A budgeted quest (`budget.enabled`) should allow none: library code reads the input
without the player's read count seeing it. The runner gets the list from its private pack (`runtime.importsAllowed`),
the browser from the public pack, and both refuse a module outside `SAFE_MODULES`. Every pack also gets the
everyday builtins: `abs all any bin bool chr dict divmod enumerate filter float frozenset int isinstance iter len
list map max min next ord pow range reversed round set sorted str sum tuple zip`.

## Story spec

```ts
type StorySpec = {
  worldName: string;
  premise: string;
  playerRole: string;
  dataMetaphor: string;
  targetMetaphor?: string;
  readMetaphor?: string;
  victoryText: string;
  failureText: string;
};
```

All worlds must be original. Do not use real-game characters, logos, maps, or UI.

## Scene spec

```ts
type SceneSpec = {
  type: "array" | "linked_list" | "tree" | "graph" | "custom";
  renderer: string;
  smallInputMode?: string;
  largeInputMode?: string;
  visualTokens: Record<string, string>;
  trackedVariables: string[];
  outcomeVisuals: Record<RunStatus, string>;
};
```

What a replay records (`capture_vars_counted` in `runner/quest_runner.py`, same engine in the browser): every local
named in the runner's `TRACKED_NAMES` (lists, dicts, pointers the scenes look up by name), plus every other
whole-number local under any name (`prev2`, `one`, `x`...): `bool` excluded, `_private`/dunder names, `self` and
names over 32 characters skipped, ints beyond ±(2^53 − 1) left out, at most 16 extra ints per event (in the code's own
variable order) and a 256,000-character allowance per replay. Only the traced replay case records anything. Scenes
must find what they draw by name or by behaviour (the castle staircase finds its pair by how two numbers shift each
pass) and ignore names they don't know; `lib/replay-names.ts` mirrors `TRACKED_NAMES` for scenes that need the
by-name list.

Required outcome visuals:

- `passed`
- `wrong_answer`
- `compile_error`
- `runtime_error`
- `over_budget`
- `loop_guard`
- `off_end_read`

## Quest spec

```ts
type QuestSpec = {
  id: string;
  order: number;
  title: string;
  brief: string;
  learningGoal: string;
  signature: string;
  starterCode: string;
  hints: HintSpec[];
  solution: SolutionSpec;
  tests: TestSuiteSpec;
  budget: BudgetSpec;
  unlock: UnlockSpec;
  rewards: RewardGrantSpec;
};
```

Rules:

- A pack must have 2-8 quests.
- Starter code should contain only the signature, a short docstring/comment, and `pass`.
- Hints should be questions, not answers.
- The final quest should bridge cleanly into the boss signature.

## Hints

```ts
type HintSpec = {
  id: string;
  text: string;
  cost?: "free" | "reduces_reward";
};
```

## Solution

```ts
type SolutionSpec = {
  code: string;
  explanation: string;
  complexity: {
    time: string;
    space: string;
  };
};
```

Opening a solution before clearing the boss marks the clear as `solution_assisted` and reduces rewards/stats credit.

## Tests

```ts
type TestSuiteSpec = {
  fixed: TestCaseSpec[];
  random?: RandomTestSpec;
  replayCaseIds: string[];
};

type TestCaseSpec = {
  id: string;
  name: string;
  input: Record<string, JsonValue>;
  expected: JsonValue;
  hidden?: boolean;
  tags?: string[];
};

type RandomTestSpec = {
  generator: string;
  count: number;
  seed?: string;
  sizeRange?: [number, number];
};
```

Fixed edge cases come first. Random large tests catch complexity shortcuts.

## Grading contract

A challenge may declare how its answers are compared and which source rules apply. It lives in the pack
(`content/server` → `content/public` for Run basic, and the runner's private pack, copied by `scripts/private_pack.py`),
never in a request. Absent means `exact`. Rules and checks: `runner/quest_runner.py` (`grading_contract`,
`grade_answer`, `source_block`); app types: `lib/grading.ts`.

```ts
type GradingContract = {
  comparator?: "exact" | "unordered_groups" | "unordered_distinct" | "unordered_pair" | "group_partition";
  sizesInput?: string;            // group_partition only: the input with each person's group size
  roundTrip?: { encode: string; decode: string; input: string };
  forbid?: Array<"division">;
};
```

- **Exact types everywhere.** The worker checks the raw return value before JSON erases types: `True` is not `1`,
  `1` is not `1.0`, a tuple is not a list, and sets, objects, `str`/`list` subclasses and non-finite floats are wrong
  types. The input list the runner handed in (a counted list) counts as a list. A tuple is required exactly where the
  challenge's `signature` return annotation promises one (`-> tuple[int, int]`); everywhere else it is wrong. A
  wrong-type case is `wrong_answer` with a `mismatch` note ("Wrong type: the answer is a tuple.").
- `exact` (default): equal values with equal types, all the way down.
- `unordered_groups` (LC 49): the same groups, in any order, with any order inside each group. Repeats inside a group
  count. Compared by sorting canonical keys, never by trying orders.
- `unordered_distinct` (LC 347): the same answers in any order; an answer given twice is wrong.
- `unordered_pair` (LC 1 indices): exactly two different int indices, either order.
- `group_partition` (LC 1282): checked against the input, not one expected grouping: every person `0..n-1` in exactly
  one non-empty group whose size is the size they asked for. The expected value is one witness.
- `roundTrip` (LC 271 Codec): `encode(input)` runs in one worker and must return a `str`; `decode(that str)` runs in a
  **fresh** worker given only the str (not the original list, the expected value or anything encode made), and its
  result must be a list of `str` equal to the expected list (order and repeats matter). Encode's input must be the
  case's only input and equal its expected value. `roundTrip.encode` must equal the challenge `entrypoint`, and
  `comparator` must be left out. Both calls share the submission deadline; a failed or wrongly typed encode never runs
  decode, and the case's `phase` says which call failed. Any wire format that round-trips passes. Only the runner
  grades a round trip: Run basic for such a quest goes to the server (see `docs/BROWSER_RUN.md`).
- `forbid: ["division"]`: code containing the `/`, `//`, `/=` or `//=` operator (anywhere: dead branches, helpers,
  f-string expressions) is blocked before anything runs, module body included. Slashes in strings, comments and
  docstrings are fine. The reply is `source_blocked` (see `docs/timeline-format.md`), not a timeline and not an
  attempt. Code that doesn't parse keeps the normal `compile_error` path.

Pack checks (`npm run test:packs`, `runner/private_pack.py`) reject unknown fields and any case whose expected value
does not pass its own comparator (a "pair" that repeats an index, duplicate distinct answers, an invalid partition...).

## Budgets

```ts
type BudgetSpec = {
  enabled: boolean;
  unit: "array_read" | "array_open" | "call" | "node_read" | "field_read";
  formula?: string;
  absoluteLimit?: number;
  referenceHeadroomMultiplier?: number;
  failureMode: "hard_fail" | "badge_only";
};
```

For budgeted binary-search style quests, a linear scan should fail large tests on reads even if it returns the correct answer.

- `array_read`: every `nums[i]` read counts. One limit for the whole suite (`absoluteLimit`, else `4·⌈log2(n+1)⌉+16` for the largest `n`).
- `array_open` (Spun Vault lockpicks): each **distinct** index counts once; reading an opened chest again is free. The limit is per case: `absoluteLimit`, else `2·⌈log2(n+1)⌉+2` for that case's `n` (12 chests → 10, 1,000 → 22). Read events carry `openedCount`.
- `call` (Forest boss): every call of a function the player wrote counts (comprehensions, generator resumes and the module body don't). The limit is per case (`absoluteLimit`, required; 10,000 for the Forest boss). The case stops at limit + 1, right away instead of at the wall-time guard, with status `repeated_work`; its error carries `calls`, `limit` and the most repeated call (`repeatedCall`, e.g. `climbStairs(2)`, with `repeatedCount`). Lists, dicts and objects among the arguments show as `…`, so a memo passed along doesn't make two calls different.

## Unlocks

```ts
type UnlockSpec = {
  requiresQuestIds: string[];
  requiresPassed: boolean;
};
```

Quests unlock in order for MVP.

The server computes the effective requirements (`requiredQuestIds` in `lib/hashbury-errands.ts`, used by `/api/run`): the challenge's own `requiresQuestIds`; for a Hashbury errand n > 1, its first quest also needs errand
n−1's boss; once Hashbury's finale is released, a requirement on a side quest's boss (the Vault's Old Bramblehorn)
becomes the finale's boss. A challenge the player already cleared stays playable. Every referenced id must exist
(`tests/unit/pack-registry.test.ts`). A question with unmet requirements is not refused: `/api/run` grades it as
practice (`practice: true` + `missing`) and credits nothing until it unlocks (`lib/progress-practice.ts`).

## Boss spec

```ts
type BossSpec = {
  id: string;
  title: string;
  brief: string;
  signature: string;
  starterCode: string;
  tests: TestSuiteSpec;
  budget: BudgetSpec;
  solution: SolutionSpec;
  unlock: UnlockSpec;
  retryPolicy: {
    failedAttempts: "free_retry_with_history";
  };
  rewards: RewardGrantSpec;
};
```

Boss failures are free retries. Failed attempts are saved for replay/debugging.

## Review spec

```ts
type ReviewSpec = {
  enabled: boolean;
  defaultSchedule: number[];
  variants: ReviewVariantSpec[];
  rules: {
    failedReviewIntervalDays: number;
    solutionAssistedIntervalDays: number;
    heavyHintMaxIntervalDays: number;
    snoozeAllowed: boolean;
  };
};

type ReviewVariantSpec = {
  id: string;
  title: string;
  mutation: string;
  tests: TestSuiteSpec;
};
```

Initial schedule: 1, 3, 7, 14, 30 days. Failures and solution-assisted clears return tomorrow.

## Rewards

```ts
type RewardSpec = {
  xp: {
    questClear: number;
    bossClear: number;
    solutionAssistedMultiplier: number;
    /** Share of XP kept after opening any hint. Optional; hints are free when it is absent. */
    hintAssistedMultiplier?: number;
  };
  currency: {
    name: string;
    bossClear: number;
    shopEnabled: false;
  };
};

type RewardGrantSpec = {
  xp: number;
  currency?: number;
};
```

MVP uses XP plus a cosmetic placeholder currency. No shop is required.

## Validation spec

```ts
type ValidationSpec = {
  referenceMustPass: boolean;
  linearScanShouldFailBudget?: boolean;
  requiredOutcomeFixtures: RunStatus[];
  maxTimelineEvents: number;
};
```

Validator requirements:

- Required fields are present.
- IDs are unique.
- Quest count is 2-8.
- Reference solutions pass fixed and random tests.
- Budgeted packs include at least one complexity trap where a slower correct approach exceeds budget.
- Required outcome fixtures exist for renderer smoke checks.
- Original-content checklist is complete.

## Minimal example skeleton

```json
{
  "schemaVersion": "quest-pack.v0",
  "id": "timequake-search-rotated-array",
  "slug": "timequake-search-rotated-array",
  "title": "Timequake: Search the Rotated Vault",
  "status": "draft",
  "metadata": {
    "displayName": "Timequake",
    "shortDescription": "Find a target in a shifted sorted array by reading as few rooms as possible.",
    "difficulty": "medium",
    "sourceInspiredBy": "Search in Rotated Sorted Array",
    "originalTextConfirmed": true,
    "authors": ["Eric Weng", "Hermes"],
    "createdAt": "2026-09-30T00:00:00.000Z",
    "updatedAt": "2026-09-30T00:00:00.000Z"
  },
  "story": {
    "worldName": "Timequake Vault",
    "premise": "A sorted vault hallway has been cracked and rotated by a timequake.",
    "playerRole": "Pathfinder",
    "dataMetaphor": "rooms",
    "targetMetaphor": "target relic level",
    "readMetaphor": "chrono peek",
    "victoryText": "The vault stabilizes around the found relic.",
    "failureText": "The hallway keeps shifting. Replay the path and fix the search."
  },
  "concepts": ["binary_search"],
  "runtime": {
    "language": "python",
    "signature": "class Solution:\n    def search(self, nums: List[int], target: int) -> int:",
    "entrypoint": "Solution().search",
    "importsAllowed": [],
    "timeLimitMs": 2000,
    "timelineEventCap": 3000
  },
  "scene": {
    "type": "array",
    "renderer": "array-doors-v0",
    "smallInputMode": "doors",
    "largeInputMode": "skyline",
    "visualTokens": { "read": "chrono-peek", "target": "relic" },
    "trackedVariables": ["l", "left", "r", "right", "mid"],
    "outcomeVisuals": {
      "passed": "gold_relic_glow",
      "wrong_answer": "red_wrong_room_green_expected",
      "compile_error": "broken_spell_scroll",
      "runtime_error": "spark_burst",
      "over_budget": "empty_chrono_meter",
      "loop_guard": "spinning_pathfinder",
      "off_end_read": "ghost_room_fall"
    }
  },
  "quests": [],
  "boss": {
    "id": "boss-search",
    "title": "Boss: Stabilize the Rotated Vault",
    "brief": "Return the index of the target relic, or -1 if it is absent.",
    "signature": "class Solution:\n    def search(self, nums: List[int], target: int) -> int:",
    "starterCode": "class Solution:\n    def search(self, nums: List[int], target: int) -> int:\n        # Find target in the rotated sorted hallway.\n        pass\n",
    "tests": { "fixed": [], "replayCaseIds": [] },
    "budget": { "enabled": true, "unit": "array_read", "formula": "4 * ceil(log2(n + 1)) + 8", "failureMode": "hard_fail" },
    "solution": { "code": "", "explanation": "", "complexity": { "time": "O(log n)", "space": "O(1)" } },
    "unlock": { "requiresQuestIds": [], "requiresPassed": true },
    "retryPolicy": { "failedAttempts": "free_retry_with_history" },
    "rewards": { "xp": 100, "currency": 1 }
  },
  "review": {
    "enabled": true,
    "defaultSchedule": [1, 3, 7, 14, 30],
    "variants": [],
    "rules": {
      "failedReviewIntervalDays": 1,
      "solutionAssistedIntervalDays": 1,
      "heavyHintMaxIntervalDays": 3,
      "snoozeAllowed": true
    }
  },
  "rewards": {
    "xp": { "questClear": 20, "bossClear": 100, "solutionAssistedMultiplier": 0.5 },
    "currency": { "name": "Shards", "bossClear": 1, "shopEnabled": false }
  },
  "validation": {
    "referenceMustPass": true,
    "linearScanShouldFailBudget": true,
    "requiredOutcomeFixtures": ["passed", "wrong_answer", "compile_error", "runtime_error", "over_budget", "loop_guard", "off_end_read"],
    "maxTimelineEvents": 3000
  }
}
```