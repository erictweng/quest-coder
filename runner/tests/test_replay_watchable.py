"""Every quest's animation replay must be watchable: a medium case that plays in about 20 seconds.

The replay case is the pack's replayCaseId, a public Run case: the last one in the older regions, the card's example
(the first) in Hashbury errands (scripts/private_pack.py). Bigger cases are still graded by Submit; they just can't
be the one the player watches step by step.
"""
from __future__ import annotations

import json
import unittest
from pathlib import Path

from runner.quest_runner import grading_contract, run_submission

ROOT = Path(__file__).resolve().parents[2]
MAX_STEPS = 12          # the staircase switches to the route scroll above this
MAX_EVENTS = 120        # ~20 s at the replay's pace, with the reference solution


def challenges():
    for path in sorted((ROOT / "content/server").glob("*.json")):
        pack = json.loads(path.read_text())
        for challenge in [*pack["quests"], *([pack["boss"]] if "boss" in pack else [])]:
            yield pack, challenge


def replay_case(challenge):
    tests = challenge["tests"]
    return next(case for case in tests["run"] if case["id"] == tests["replayCaseId"])


class ReplayWatchableTests(unittest.TestCase):
    def test_replay_case_is_the_last_public_run_case_or_a_hashbury_card_example(self):
        # Hashbury errands replay the card's example, which is their FIRST Run case (the worked example uses the same
        # input); every older region replays its last Run case. scripts/private_pack.py copies the pack's choice.
        for pack, challenge in challenges():
            tests = challenge["tests"]
            want = tests["run"][0 if "hashbury" in pack else -1]["id"]
            self.assertEqual(tests["replayCaseId"], want, challenge["id"])

    def test_replay_cases_are_medium_sized_and_short(self):
        for pack, challenge in challenges():
            case = replay_case(challenge)
            n = case["input"].get("n")
            # n is a staircase only in the stairs scene; elsewhere (the Numerology Goblin's digits) the event cap decides.
            if n is not None and pack["scene"].get("smallInputMode") == "stairs":
                self.assertLessEqual(n, MAX_STEPS, f"{challenge['id']} replays n={n}")
            contract = grading_contract(challenge)
            result = run_submission(
                challenge["solution"]["code"], [case], quest_id=challenge["id"], entrypoint=challenge["entrypoint"],
                mode="run", replay_test=case, contract=contract,
                isolate=contract["roundTrip"] is not None,  # a round trip only grades in the runner's fresh workers
                imports=tuple(pack["runtime"].get("importsAllowed") or ()),  # problem sets allow the standard modules
            )
            self.assertTrue(result["replay"]["passed"], challenge["id"])
            events = len(result["replay"]["events"])
            self.assertLessEqual(events, MAX_EVENTS, f"{challenge['id']} replay has {events} events")

    def test_recursion_records_calls_and_returns(self):
        pack, challenge = next((p, c) for p, c in challenges() if c["id"] == "patience-pip-nests")
        case = challenge["tests"]["run"][-1]
        events = run_submission(challenge["solution"]["code"], [case], quest_id=challenge["id"], entrypoint=challenge["entrypoint"], mode="run", replay_test=case)["replay"]["events"]
        calls = [event for event in events if event["kind"] == "call"]
        returns = [event for event in events if event["kind"] == "return"]
        self.assertEqual(len(calls), len(returns))
        self.assertEqual(returns[-1]["value"], case["expected"])


if __name__ == "__main__":
    unittest.main()
