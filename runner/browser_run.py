"""Run basic in the player's browser (Pyodide).

Grades only the public Run cases that every player can already see, with the same engine and
budget rules the runner uses (``run_challenge``), so Run in the browser and Run on the runner give
the same verdict and replay. Its result is advisory: rewards and the streak come only from Submit,
which the runner grades on the server with the hidden cases.
"""

from __future__ import annotations

import json
from typing import Any, Dict

from runner.quest_runner import run_challenge

# Same whole-run deadline as the runner CLI (runner/quest_runner_cli.py TOTAL_BUDGET_MS).
TOTAL_BUDGET_MS = 5_500


def run_public(source: str, challenge_json: str, runtime_json: str) -> str:
    challenge: Dict[str, Any] = json.loads(challenge_json)
    runtime: Dict[str, Any] = json.loads(runtime_json)
    grading = challenge.get("grading")
    if isinstance(grading, dict) and grading.get("roundTrip") is not None:
        # A round trip (encode, then decode in a fresh process) can't be graded in one interpreter: nothing runs here,
        # and the page asks the runner instead (lib/browser-runner.ts never sends one; this is the backstop).
        return json.dumps({"kind": "server_required", "reason": "round_trip", "executed": False})
    tests = list(challenge["tests"]["run"])
    replay_id = challenge["tests"].get("replayCaseId")
    replay_test = next((test for test in tests if test.get("id") == replay_id), None)
    result = run_challenge(source, challenge, runtime, tests, replay_test=replay_test, mode="run", isolate=False, total_budget_ms=TOTAL_BUDGET_MS)
    return json.dumps(result, allow_nan=False)
