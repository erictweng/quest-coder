#!/usr/bin/env python3
"""Verify six public story projections against pinned packs and real Python execution.

Independent of scratch authoring files, npm, servers and sibling workers. This is
content/runner evidence, not a claim of browser playback or progression coverage.
"""
from __future__ import annotations

from collections import Counter
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from runner.quest_runner import (  # noqa: E402
    budget_limit, budget_unit, case_budget, execute_case, run_submission,
)

IDS = (
    "masq-mirror-spell", "masq-how-many-dukes", "masq-tally-book",
    "masq-every-letter", "masq-one-of-a-kind", "boss-prize-originality",
)
CONTENT = ROOT / "content/teaching/island-festival/masquerade.json"
MANIFEST = ROOT / "docs/evidence/island-festival/masquerade/manifest.json"
FIELDS = {"id", "title", "goal", "openingScenes", "example", "success", "handoff", "reviewNotes"}
SCENE_FIELDS = {"action", "caption", "ms", "stage", "animation", "props"}


def load(path):
    return json.loads(path.read_text())


def equal(actual, expected):
    """Value AND recursive type checks: False must not pass as integer zero."""
    assert type(actual) is type(expected), (actual, expected)
    assert actual == expected, (actual, expected)
    if isinstance(actual, dict):
        for key in actual:
            equal(actual[key], expected[key])
    elif isinstance(actual, list):
        for a, b in zip(actual, expected):
            equal(a, b)


def normalize(value):
    if isinstance(value, set):
        return sorted(value)
    if isinstance(value, (list, tuple)):
        return [normalize(v) for v in value]
    if isinstance(value, dict):
        return {k: normalize(v) for k, v in value.items()}
    return value


def execute_traced(question, inputs):
    """Privately capture complete locals to validate retained teaching checkpoints."""
    namespace = {}
    filename = "<masquerade-verification>"
    exec(compile(question["solution"]["code"], filename, "exec"), namespace)
    states = []

    def trace(frame, event, arg):
        if frame.f_code.co_filename == filename and event in ("line", "return"):
            states.append(normalize(deepcopy(dict(frame.f_locals))))
        return trace

    previous = sys.gettrace()
    sys.settrace(trace)
    try:
        actual = namespace[question["entrypoint"]](**deepcopy(inputs))
    finally:
        sys.settrace(previous)
    return actual, states


def verify():
    manifest = load(MANIFEST)
    for path, expected in manifest["protectedFiles"].items():
        assert hashlib.sha256((ROOT / path).read_bytes()).hexdigest() == expected, path
    lessons = load(CONTENT)
    assert [lesson["id"] for lesson in lessons] == list(IDS)
    assert manifest["ids"] == list(IDS)
    assert manifest["groups"] == [list(IDS[:3]), list(IDS[3:])]
    canonical = json.dumps(lessons, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    assert hashlib.sha256(canonical).hexdigest() == manifest["approvedProjectionSha256"]
    payload = CONTENT.read_text()
    pack = load(ROOT / "content/server/tutorial-island-masquerade.json")
    questions = {q["id"]: q for q in [*pack["quests"], pack["boss"]]}
    teaching = {l["id"]: l for l in load(ROOT / "content/teaching/tutorial-island.json")}
    totals = Counter()
    for index, lesson in enumerate(lessons):
        if index % 3 == 0:
            print(f"GROUP {index // 3 + 1}: {', '.join(IDS[index:index + 3])}")
        q = questions[lesson["id"]]
        assert set(lesson) == FIELDS
        assert set(lesson["example"]) == {"input", "expected"}
        for key in ("title", "goal", "success", "handoff"):
            assert isinstance(lesson[key], str) and lesson[key].strip()
        assert lesson["reviewNotes"] and all(isinstance(n, str) and n.strip() for n in lesson["reviewNotes"])
        assert len(lesson["openingScenes"]) == 5
        for scene in lesson["openingScenes"]:
            assert set(scene) == SCENE_FIELDS
            assert scene["stage"] == "masquerade"
            assert scene["animation"] in {"enter", "idle", "move", "point", "compare", "write", "count"}
            assert type(scene["ms"]) is int and 3000 <= scene["ms"] <= 5500
            assert all(isinstance(scene[k], str) and scene[k].strip() for k in ("action", "caption"))
            assert len(scene["caption"]) <= 100
            assert scene["props"] and all(isinstance(p, str) and p.strip() for p in scene["props"])
            totals["openingScenes"] += 1
        source = q["solution"]["code"]
        compact = lambda s: re.sub(r"\s+", "", s)
        assert source not in payload and json.dumps(source)[1:-1] not in payload
        assert compact(source) not in compact(payload)
        for line in source.splitlines():
            line = line.strip()
            if len(line) > 12 and not line.startswith(("def ", "class ", "#")):
                assert line not in payload, (q["id"], "solution line leak")
        public = q["tests"]["run"]
        equal(lesson["example"]["input"], public[0]["input"])
        equal(lesson["example"]["expected"], public[0]["expected"])
        replay = next(c for c in public if c["id"] == q["tests"]["replayCaseId"])
        grade = run_submission(source, public, quest_id=q["id"], entrypoint=q["entrypoint"],
                               budget_limit=budget_limit(q, public), budget_unit=budget_unit(q),
                               budget_for=case_budget(q), timeout_ms=2000, mode="run", replay_test=replay)
        assert grade["passed"], (q["id"], grade["status"])
        assert len(grade["cases"]) == len(public)
        for expected_case, actual_case in zip(public, grade["cases"]):
            assert actual_case["passed"]
            equal(actual_case["actual"], expected_case["expected"])
            totals["publicCases"] += 1
        assert grade["replay"]["caseId"] == replay["id"]
        for example in teaching[q["id"]]["examples"]:
            # Real product runner, then independent native-type / state evidence.
            result = execute_case(source, deepcopy(example["input"]), entrypoint=q["entrypoint"],
                                  trace=True, timeout_ms=2000, max_events=3000)
            assert result["error"] is None
            equal(result["actual"], example["result"])
            actual, states = execute_traced(q, example["input"])
            equal(actual, example["result"])
            assert type(actual).__name__ == example["resultType"]
            assert repr(actual) == example["resultText"]
            checkpoint = 0
            for i, frame in enumerate(example["frames"]):
                assert frame["final"] == (i == len(example["frames"]) - 1)
                state, visual = frame["state"], frame["visual"]
                if state:
                    matches = [j for j, event in enumerate(states) if j >= checkpoint
                               and all(k in event and event[k] == v for k, v in state.items())]
                    assert matches, (q["id"], i, state)
                    checkpoint = matches[0]
                    totals["stateCheckpoints"] += 1
                assert visual["kind"] == "masquerade"
                if visual["mode"] == "mirror" and "backwards" in visual:
                    assert visual["backwards"] == visual["word"][::-1]
                if frame["final"]:
                    assert frame["resultText"] == repr(actual)
                    if visual["mode"] == "mirror":
                        equal(visual["matched"], actual)
                    elif visual["mode"] == "alphabet":
                        assert set(visual["present"]) == set(example["input"]["sentence"])
                        equal(len(visual["present"]) == 26, actual)
                    elif "winner" in visual:
                        assert type(actual) is int
                        equal(visual["winner"], actual)
                        assert actual == -1 or 0 <= actual < len(visual["items"])
                    elif "positions" in visual:
                        equal(visual["positions"], actual)
                    elif type(actual) is dict:
                        equal(visual["counts"], actual)
                    elif type(actual) is int:
                        equal(visual["count"], actual)
                totals["workedFrames"] += 1
            totals["workedExamples"] += 1
        print(f"PASS {q['id']}: {len(public)} real runner public cases; opening {lesson['example']['expected']!r}")
    by_id = {l["id"]: l for l in lessons}
    mirror = by_id[IDS[0]]
    assert "empty result leaves it shut" in mirror["success"]
    assert "separately opens the ordinary side entrance" in mirror["handoff"]
    assert "nobody enters during this example" in mirror["openingScenes"][-1]["action"]
    letters = by_id[IDS[3]]
    assert "False leaves letters missing" in letters["success"]
    assert "True records readiness" in letters["success"]
    assert "wand stays down" in letters["success"] and "midnight, not this afternoon" in letters["success"]
    assert "marked: c d e l o t" in letters["openingScenes"][3]["props"]
    assert sorted(set(letters["example"]["input"]["sentence"])) == list("cdelot")
    assert "chair remains unawarded" in by_id[IDS[4]]["success"]
    boss = by_id[IDS[5]]
    assert "including position 0" in boss["success"]
    assert "For -1, nobody wins: the chair remains empty" in boss["success"]
    assert "Public example: aabb" in boss["openingScenes"][-1]["props"]
    assert "sunset joust" in boss["handoff"]
    print(f"PASS {len(manifest['protectedFiles'])} pinned files byte-identical; approved projection; strict public allowlist/privacy")
    print("PASS negative-result / zero-index / ordinary-entrance / afternoon-readiness narrative guards")
    print("TOTAL " + json.dumps(dict(totals), sort_keys=True))
    return dict(totals)


if __name__ == "__main__":
    verify()
