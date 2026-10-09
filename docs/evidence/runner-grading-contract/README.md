# Grading contract: verdict audit of every existing pack

`scripts/audit_runner_verdicts.py` graded every challenge in `content/server` (36 challenges, 7 packs: Forest, Spun
Vault and the five Tutorial Island packs) on Run and on Submit with two engines, on **one shared set of hidden Submit
cases**: a bundle drawn with `scripts/private_pack.py generated_bundle()` and kept outside the repo (hidden cases are
never tracked). Workers were isolated, as in production. Final run: Python 3.11 (the production runner's version) for
both engines, after fixing the audit helper's twin selection (below).

- Baseline: `runner/` from `origin/main` 306e6ff → `audit-baseline-306e6ff.json`
- This branch → `audit-this-branch.json`
- Differences → `audit-compare.json`

Each file holds statuses and pass counts only, no inputs or expected values.

Variants per challenge: the reference solution, the untouched starter code, and "type twins" of the reference that
return the same value under another Python type (`bool_as_int`, `int_as_bool_when_0_1`, `int_as_float`,
`list_as_tuple`, `tuple_as_list`, `str_as_char_list`). Twins are chosen from the exact kinds of the public Run answers;
`int_as_bool_when_0_1` only when every public answer is 0 or 1 (so `bool(x)` keeps the value on Run; hidden Submit
answers could be other ints, which is why statuses below are measured per case, not assumed). 216 rows
(challenge × variant × mode).

| Variant | Baseline | This branch |
|---|---|---|
| reference (72 rows) | 72 passed | 72 passed |
| starter (72 rows) | 36 compile_error, 2 runtime_error, 34 wrong_answer | identical, case by case |
| bool_as_int (4) | 4 passed | 4 wrong_answer |
| int_as_bool_when_0_1 (2) | 2 passed | 2 wrong_answer |
| int_as_float (46) | 46 passed | 46 wrong_answer |
| list_as_tuple (12) | 12 passed | 12 wrong_answer |
| tuple_as_list (4) | 4 passed | 4 wrong_answer |
| str_as_char_list (4) | 4 wrong_answer | 4 wrong_answer |

**148 rows unchanged, 68 changed, all of them type twins** that the old engine passed only because JSON erased the
type (an `int` for a `bool`, a `bool` for an `int`, a `float` for an `int`, a `tuple` for a `list`, a `list` for the
promised `tuple`). No reference or starter verdict moved, and no pack data changed.

## Every changed row

Measured per case from `caseStatuses` in the two JSON files: in all 68 changed rows the baseline passed every case and
this branch fails every case (459 case verdicts, each `passed` → `wrong_answer`; no row changed only partly). Each
challenge listed changed on both Run and Submit (2 rows each).

- **int_as_float (46 rows, 23 challenges):** patience-pip-nests, patience-ulla-moths, patience-mallow-thorns,
  boss-old-bramblehorn, vault-keepers-ledger, vault-find-the-seam, boss-mimic-king, masq-how-many-dukes,
  boss-prize-originality, goblin-peek-last-coin, goblin-snip, goblin-digit-stew, goblin-tax-form, goblin-digits-divide,
  boss-shrinking-spell, dragon-chests-wanted, dragon-count-one-chest, dragon-ooh-shiny, boss-big-pick,
  joust-read-the-shout, boss-grand-tournament, wobble-read-dance-card, wobble-so-many-lefts.
- **bool_as_int (4 rows):** masq-every-letter, boss-home-yet.
- **int_as_bool_when_0_1 (2 rows):** dragon-chests-wanted (public answer `1`; its Submit suite is the same single
  case, so `True` for `1` on Run 1/1 → 0/1 and Submit 1/1 → 0/1).
- **list_as_tuple (12 rows):** masq-one-of-a-kind, dragon-whole-queue, joust-write-it-down, joust-doesnt-count,
  joust-crowd-goes-wild, joust-combo.
- **tuple_as_list (4 rows):** wobble-one-step, wobble-whole-dance: a list returned where the signature promises
  `tuple[int, int]`.

Not changed: every reference (72 rows) and every starter (72 rows, per-case statuses identical); `str_as_char_list`
(4 rows, wrong on both engines); `vault-smooth-stretch` and `masq-mirror-spell` (str answers) and `masq-tally-book`
(dict answer) have no applicable twin besides `str_as_char_list`. Per-row counts, before and after:
`audit-compare.json`.

Correction: an earlier version of this audit (214 rows) never generated `int_as_bool_when_0_1`, because the helper
compared the widened kind set (0/1 answers also counted as `int`) instead of the exact one, and this README wrongly said
no challenge qualified. Fixed in `variants()`, pinned by `runner/tests/test_audit_variants.py`; the other 66 changed
rows are identical to that earlier run.

## The one decision the audit forced

Sir Wobblesworth's `take_step` and `walk_path` return `(x, y)` by design: their signatures say
`-> tuple[int, int]` and their cards say "It is not a list". JSON can't show a tuple, so a list-only exact rule
failed both references (first audit run). The engine now reads the pack's existing `signature` return annotation:
a tuple is required exactly where it is promised, and is wrong everywhere else. Learner-facing consequence: a
`[x, y]` list answer for those two quests, which the old engine passed, is now `wrong_answer` with the note "Wrong
type: the answer is a list, but this quest wants a tuple" (the `tuple_as_list` rows). `runner/tests/test_wobblesworth.py`
was updated to match (it had listed `[x + dx, y + dy]` as an accepted style).

Rerun: see the docstring at the top of `scripts/audit_runner_verdicts.py`.
