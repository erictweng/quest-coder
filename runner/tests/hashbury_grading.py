"""Shared grading proof for the Hashbury errand packs (docs/HASHBURY.md "Add an errand", step 6).

Each errand's test module (runner/tests/test_hashbury_<npc>.py) subclasses `ErrandGradingTests` with:

- `SLUG`: the pack slug;
- `WRONG`: {challenge id: {name: (source, statuses)}}: plausible wrong answers and the case statuses that may stop
  them (a wrong answer must FAIL Submit, and at least one failing case must have one of those statuses);
- `INPUTS`: {challenge id: checker(input) -> None}: the scene card's `inputs` (constraints), restated independently;
  every public and hidden case must pass it (assert inside).

Grading goes through the real runner path: the pack is freshly generated with `scripts/private_pack.py` (public Run
cases + the errand's hidden-case oracle), validated like the mounted pack, and every source runs in isolated worker
processes under the CLI's whole-submission deadline (runner/quest_runner_cli.py).
"""
from __future__ import annotations

import json
import re
import sys
import unittest
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from runner.private_pack import ALLOWED_PACKS, validate_private_bundle  # noqa: E402
from runner.quest_runner import run_challenge  # noqa: E402
from runner.quest_runner_cli import TOTAL_BUDGET_MS  # noqa: E402
from scripts.private_pack import check_region_size, generated_pack  # noqa: E402

FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"
REWARDS = {  # docs/HASHBURY.md "Add an errand": (xp, gold) per quest, then the boss's (xp, gold, shards)
    ("Easy", 3): ([(12, 4), (15, 5), (18, 6)], (105, 35, 1)),
    ("Medium", 3): ([(25, 8), (30, 10), (35, 12)], (210, 70, 1)),
    ("Medium", 2): ([(40, 13), (50, 17)], (210, 70, 1)),
}
SERVICE_MAX_OUTPUT = 1_000_000  # runner/service/app.py MAX_OUTPUT (worker stdout cap -> 502 response_too_large)
REFERENCE_OUTPUT_BUDGET = 500_000  # reference Submit result must stay under half the cap
WORST_OUTPUT_BUDGET = 900_000  # a wrong answer on the biggest case: 10% margin under the cap
WORST_WRONG = {bool: "not r", int: "r + 1", str: "r + 'x'", list: "(r[1:] if r else [0])"}
# The runner's builtins have no isinstance/type, so the wrapper is generated with the argument shapes baked in.
WORST_WRAP = """
class Solution:
    def {method}(self, *args):
        big = {sized} >= {threshold}
        counts = {{}}
        for i in {lists}:
            for x in args[i]:
                counts[0] = counts.get(0, 0) + 1
        r = _Reference().{method}(*args)
        return ({wrong}) if big else r
"""
CLASS = {1: "Easy", 2: "Easy", 3: "Easy", 4: "Medium", 5: "Medium", 6: "Medium", 7: "Medium", 8: "Medium", 9: "Medium"}


def server_pack(slug: str) -> dict[str, Any]:
    return json.loads((ROOT / f"content/server/{slug}.json").read_text())


class ErrandGradingTests(unittest.TestCase):
    SLUG = ""
    WRONG: dict[str, dict[str, tuple[str, set[str]]]] = {}
    INPUTS: dict[str, Callable[[dict[str, Any]], None]] = {}

    @classmethod
    def setUpClass(cls):
        if cls is ErrandGradingTests:
            raise unittest.SkipTest("base class")
        cls.server = server_pack(cls.SLUG)
        cls.by_id = {c["id"]: c for c in [*cls.server["quests"], cls.server["boss"]]}
        cls.pack = generated_pack(cls.SLUG)
        validate_private_bundle(cls.pack)  # the runner's own structural + grading-contract check
        cls.private = {c["id"]: c for c in cls.pack["challenges"]}

    def grade(self, source: str, challenge_id: str, mode: str) -> dict[str, Any]:
        challenge = self.private[challenge_id]
        tests = challenge["tests"][mode]
        replay = next(t for t in challenge["tests"]["submit"] if t["id"] == challenge["tests"]["replayCaseId"])
        return run_challenge(source, challenge, self.pack["runtime"], tests, replay_test=replay, mode=mode, isolate=True, total_budget_ms=TOTAL_BUDGET_MS)

    # ── pack shape (CONTRACT §3, §5, §6) ──────────────────────────────────────────────────────────────────────

    def test_pack_is_a_released_errand_with_in_errand_unlocks_and_table_rewards(self):
        pack = self.server
        n = pack["hashbury"]["n"]
        self.assertEqual(pack["status"], "validated")  # released 2026-10-12 (#118)
        self.assertEqual(set(pack["hashbury"]), {"n"})
        self.assertIn(self.SLUG, ALLOWED_PACKS)
        quests, boss = pack["quests"], pack["boss"]
        table, boss_reward = REWARDS[(CLASS[n], len(quests))]
        for i, quest in enumerate(quests):
            self.assertEqual(quest["unlock"]["requiresQuestIds"], [quests[i - 1]["id"]] if i else [], quest["id"])
            self.assertEqual((quest["rewards"]["xp"], quest["rewards"]["gold"], quest["rewards"].get("shards", 0)), (*table[i], 0), quest["id"])
        self.assertEqual(boss["unlock"]["requiresQuestIds"], [q["id"] for q in quests])
        self.assertEqual((boss["rewards"]["xp"], boss["rewards"]["gold"], boss["rewards"]["shards"]), boss_reward)

    def test_replay_is_the_first_run_case_and_every_quest_has_three_public_cases(self):
        for challenge in self.by_id.values():
            tests = challenge["tests"]
            self.assertGreaterEqual(len(tests["run"]), 3, challenge["id"])
            self.assertEqual(tests["replayCaseId"], tests["run"][0]["id"], challenge["id"])
            self.assertEqual(self.private[challenge["id"]]["tests"]["replayCaseId"], tests["run"][0]["id"], challenge["id"])

    def test_generated_region_fits_its_file_and_the_ci_fixture_holds_the_public_cases(self):
        check_region_size(self.pack)
        fixture = next(p for p in json.loads(FIXTURE.read_text())["packs"] if p["slug"] == self.SLUG)
        for challenge in fixture["challenges"]:
            server = self.by_id[challenge["id"]]
            self.assertEqual(challenge["tests"]["run"], server["tests"]["run"], challenge["id"])
            self.assertEqual(challenge["tests"]["submit"], server["tests"]["run"], challenge["id"])
            self.assertEqual(challenge["tests"]["replayCaseId"], server["tests"]["replayCaseId"], challenge["id"])
            self.assertEqual(challenge.get("grading"), server.get("grading"), challenge["id"])

    # ── cases stay inside the card's stated inputs (CONTRACT §4) ───────────────────────────────────────────────

    def test_every_public_and_hidden_case_is_within_the_card_inputs(self):
        self.assertEqual(set(self.INPUTS), set(self.by_id), "one constraint checker per challenge")
        for challenge_id, challenge in self.private.items():
            hidden = challenge["tests"]["submit"][len(challenge["tests"]["run"]):]
            self.assertGreaterEqual(len(hidden), 4, f"{challenge_id} needs hidden cases")
            for case in challenge["tests"]["submit"]:
                with self.subTest(challenge=challenge_id, case=case["id"]):
                    self.INPUTS[challenge_id](case["input"])

    # ── the reference passes, plausible wrong answers fail (the real runner, hidden cases included) ──────────────

    def test_reference_passes_run_and_submit(self):
        for challenge_id, challenge in self.by_id.items():
            for mode in ("run", "submit"):
                with self.subTest(challenge=challenge_id, mode=mode):
                    result = self.grade(challenge["solution"]["code"], challenge_id, mode)
                    self.assertTrue(result["passed"], [(c.get("caseId"), c["status"], c.get("mismatch")) for c in result["cases"] if not c["passed"]])
                    self.assertEqual(len(result["cases"]), len(self.private[challenge_id]["tests"][mode]))

    def test_reference_submit_result_leaves_room_under_the_service_output_cap(self):
        # The runner service caps the CLI worker's stdout (the unredacted result JSON) at MAX_OUTPUT bytes and turns
        # anything bigger into a 502 (runner/service/app.py MAX_OUTPUT; lib/runner-client.ts MAX_RESPONSE_BYTES).
        # Keeping the reference under half the cap leaves room for wrong answers that echo big inputs back.
        for challenge_id, challenge in self.by_id.items():
            with self.subTest(challenge=challenge_id):
                result = self.grade(challenge["solution"]["code"], challenge_id, "submit")
                self.assertLess(len(json.dumps(result, allow_nan=False)), REFERENCE_OUTPUT_BUDGET, challenge_id)

    def test_a_wrong_answer_on_the_biggest_case_still_grades_under_the_output_cap(self):
        # Worst plausible failure: the reference's answer, wrong only on the biggest Submit case, after touching every
        # list element. Submit then replays that big case traced (input, arguments and up to timelineEventCap events),
        # which is the largest result a pack's cases can produce. It must stay under the cap with a margin, or the
        # player gets a 502 instead of their failing case.
        for challenge_id, challenge in self.by_id.items():
            with self.subTest(challenge=challenge_id):
                submit = self.private[challenge_id]["tests"]["submit"]
                sizes = [sum(len(v) for v in t["input"].values() if isinstance(v, (list, str))) for t in submit]
                big = submit[sizes.index(max(sizes))]
                values = list(big["input"].values())
                sized = " + ".join(f"len(args[{i}])" for i, v in enumerate(values) if isinstance(v, (list, str))) or "0"
                lists = [i for i, v in enumerate(values) if isinstance(v, list)]
                wrong = WORST_WRONG.get(type(big["expected"]))
                if wrong is None or "roundTrip" in (challenge.get("grading") or {}):
                    continue  # Coo's codec boss grades a round trip, not a returned value: its WRONG list covers it
                method = re.search(r"def (\w+)\(self", challenge["solution"]["code"]).group(1)
                source = challenge["solution"]["code"].replace("class Solution", "class _Reference", 1) + WORST_WRAP.format(
                    method=method, sized=sized, threshold=max(sizes), lists=lists, wrong=wrong)
                result = self.grade(source, challenge_id, "submit")
                self.assertFalse(result["passed"], challenge_id)
                self.assertNotEqual(result["status"], "runtime_error", [c.get("error") for c in result["cases"] if c.get("error")][:1])
                self.assertLess(len(json.dumps(result, allow_nan=False)), WORST_OUTPUT_BUDGET, challenge_id)

    def test_plausible_wrong_answers_fail_submit(self):
        self.assertEqual(set(self.WRONG), set(self.by_id), "wrong answers for every challenge")
        for challenge_id, wrongs in self.WRONG.items():
            self.assertGreaterEqual(len(wrongs), 2, challenge_id)
            for name, (source, statuses) in wrongs.items():
                with self.subTest(challenge=challenge_id, wrong=name):
                    result = self.grade(source, challenge_id, "submit")
                    self.assertLess(len(json.dumps(result, allow_nan=False)), SERVICE_MAX_OUTPUT, f"{challenge_id} / {name} would 502")
                    self.assertFalse(result["passed"], f"{challenge_id} / {name} passed Submit")
                    seen = {c["status"] for c in result["cases"] if not c["passed"]} | {result["status"]}
                    self.assertTrue(seen & statuses, f"{challenge_id} / {name}: {seen}, want one of {statuses}")
