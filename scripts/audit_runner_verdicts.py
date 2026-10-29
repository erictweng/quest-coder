#!/usr/bin/env python3
"""Verdict audit: every content/server challenge, graded by a chosen copy of the engine, on Run and Submit.

Used to prove a grading change (exact return types, comparators) moves no existing verdict by accident:

    # 1. Draw one set of hidden Submit cases and keep it OUTSIDE the repo (never commit hidden cases).
    python3 scripts/audit_runner_verdicts.py --write-bundle /tmp/audit-bundle.json
    # 2. Grade the same bundle with the old engine (an extracted `runner/` from main) and the current one.
    python3 scripts/audit_runner_verdicts.py --bundle /tmp/audit-bundle.json --engine-root /tmp/main --out old.json
    python3 scripts/audit_runner_verdicts.py --bundle /tmp/audit-bundle.json --out new.json
    # 3. List every verdict that differs.
    python3 scripts/audit_runner_verdicts.py --compare old.json new.json

Variants per challenge: the reference solution, the starter code, and "type twins" of the reference that return the
same value under another Python type (bool <-> int, list <-> tuple, int -> float, str -> list of chars). The output
holds statuses and pass counts only, never inputs or expected values.
"""
from __future__ import annotations

import argparse
import importlib
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SERVER_DIR = ROOT / "content" / "server"
TOTAL_BUDGET_MS = 5_500


def load_engine(engine_root: Path):
    sys.path.insert(0, str(engine_root))
    for name in [key for key in sys.modules if key == "runner" or key.startswith("runner.")]:
        del sys.modules[name]
    engine = importlib.import_module("runner.quest_runner")
    if Path(engine.__file__).resolve().parent != (engine_root / "runner").resolve():
        raise SystemExit(f"loaded {engine.__file__}, not the engine under {engine_root}")
    return engine


def server_challenges() -> list[tuple[dict[str, Any], dict[str, Any]]]:
    out = []
    for path in sorted(SERVER_DIR.glob("*.json")):
        pack = json.loads(path.read_text())
        for challenge in [*pack["quests"], *([pack["boss"]] if "boss" in pack else [])]:
            out.append((pack, challenge))
    return out


def _wrap(entrypoint: str, convert: str) -> str | None:
    """Source appended to the reference so its entrypoint returns `convert(original result)`."""
    if entrypoint.startswith("Solution()."):
        method = entrypoint.split(".", 1)[1]
        return (
            f"\n_audit_original = Solution.{method}\n"
            f"def _audit_twin(self, *args):\n    return {convert.format('_audit_original(self, *args)')}\n"
            f"Solution.{method} = _audit_twin\n"
        )
    if entrypoint.isidentifier():
        return (
            f"\n_audit_original = {entrypoint}\n"
            f"def {entrypoint}(*args):\n    return {convert.format('_audit_original(*args)')}\n"
        )
    return None


# name -> (expected JSON type it applies to, expression template). Each keeps the value, changes only the type.
TYPE_TWINS = {
    "bool_as_int": ("bool", "int({})"),
    "int_as_bool_when_0_1": ("int01", "bool({})"),
    "int_as_float": ("int", "float({})"),
    "list_as_tuple": ("list", "tuple({})"),
    "tuple_as_list": ("tuple", "list({})"),
    "str_as_char_list": ("str", "list({})"),
}


def _promises_tuple(challenge: dict[str, Any]) -> bool:
    """The signature's return annotation is a tuple (`-> tuple[int, int]`): JSON shows it as a list."""
    return "->" in challenge.get("signature", "") and challenge["signature"].rsplit("->", 1)[1].strip().lower().startswith("tuple")


def _kind(value: Any) -> str:
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, int):
        return "int01" if value in (0, 1) else "int"
    if isinstance(value, list):
        return "list"
    if isinstance(value, str):
        return "str"
    return type(value).__name__


def variants(challenge: dict[str, Any]) -> dict[str, str]:
    reference = challenge["solution"]["code"]
    out = {"reference": reference, "starter": challenge["starterCode"]}
    exact_kinds = {_kind(case["expected"]) for case in challenge["tests"]["run"]}
    kinds = set(exact_kinds)
    if "int01" in kinds:
        kinds.add("int")
    if _promises_tuple(challenge):
        kinds = (kinds - {"list"}) | {"tuple"}
    for name, (applies, template) in TYPE_TWINS.items():
        if applies == "int01" and exact_kinds != {"int01"}:
            # Only when every public Run answer is 0 or 1, so bool(x) keeps the value there. Hidden Submit answers may
            # be other ints: then bool(x) changes the value too, and the audit reports those cases as they come out.
            continue
        if applies != "int01" and applies not in kinds:
            continue
        tail = _wrap(challenge["entrypoint"], template)
        if tail is not None:
            out[name] = reference + tail
    return out


def grade(engine, source: str, challenge: dict[str, Any], runtime: dict[str, Any], tests: list[dict[str, Any]], replay: dict[str, Any] | None, mode: str) -> dict[str, Any]:
    result = engine.run_challenge(source, challenge, runtime, tests, replay_test=replay, mode=mode, isolate=True, total_budget_ms=TOTAL_BUDGET_MS)
    cases = result.get("cases") or []
    return {"status": result["status"], "passed": result["passed"], "casesPassed": sum(1 for case in cases if case.get("passed")), "cases": len(cases), "caseStatuses": [case.get("status") for case in cases]}


def audit(engine_root: Path, bundle: dict[str, Any]) -> dict[str, Any]:
    engine = load_engine(engine_root)
    private = {pack["slug"]: {c["id"]: c for c in pack["challenges"]} for pack in bundle["packs"]}
    rows = []
    for pack, challenge in server_challenges():
        graded_challenge = private[pack["slug"]][challenge["id"]]
        runtime = {"timeLimitMs": pack["runtime"]["timeLimitMs"], "timelineEventCap": pack["runtime"]["timelineEventCap"]}
        spec = graded_challenge["tests"]
        replay = next((test for test in spec["submit"] if test["id"] == spec["replayCaseId"]), None)
        for name, source in variants(challenge).items():
            for mode in ("run", "submit"):
                rows.append({"pack": pack["slug"], "challenge": challenge["id"], "variant": name, "mode": mode, **grade(engine, source, graded_challenge, runtime, list(spec[mode]), replay, mode)})
    return {"engine": str(engine_root), "engineFile": engine.__file__, "rows": rows}


def compare(old: dict[str, Any], new: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, int]]:
    key = lambda row: (row["challenge"], row["variant"], row["mode"])  # noqa: E731
    before = {key(row): row for row in old["rows"]}
    changes = []
    counts = {"rows": len(new["rows"]), "same": 0, "changed": 0}
    for row in new["rows"]:
        prior = before.get(key(row))
        if prior is None or prior["status"] != row["status"] or prior["caseStatuses"] != row["caseStatuses"]:
            counts["changed"] += 1
            changes.append({"challenge": row["challenge"], "variant": row["variant"], "mode": row["mode"],
                            "before": None if prior is None else f"{prior['status']} {prior['casesPassed']}/{prior['cases']}",
                            "after": f"{row['status']} {row['casesPassed']}/{row['cases']}"})
        else:
            counts["same"] += 1
    return changes, counts


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--engine-root", type=Path, default=ROOT, help="folder holding the runner/ package to grade with")
    parser.add_argument("--bundle", type=Path, help="private bundle (quest-private-packs.v2) to grade against")
    parser.add_argument("--write-bundle", type=Path, help="draw fresh hidden cases into this file (keep it outside the repo)")
    parser.add_argument("--out", type=Path, help="write the audit JSON here")
    parser.add_argument("--compare", nargs=2, type=Path, metavar=("OLD", "NEW"))
    args = parser.parse_args()

    if args.compare:
        changes, counts = compare(json.loads(args.compare[0].read_text()), json.loads(args.compare[1].read_text()))
        print(json.dumps({"counts": counts, "changes": changes}, indent=2))
        return 0
    if args.write_bundle:
        sys.path.insert(0, str(ROOT))
        sys.path.insert(0, str(ROOT / "scripts"))
        from private_pack import generated_bundle  # type: ignore[import-not-found]

        if args.write_bundle.resolve().is_relative_to(ROOT.resolve()):
            raise SystemExit("write the bundle outside the repository: hidden cases are never tracked")
        args.write_bundle.write_text(json.dumps(generated_bundle()))
        print(f"wrote {args.write_bundle}")
        return 0
    if not args.bundle:
        raise SystemExit("--bundle is required (or --write-bundle / --compare)")
    result = audit(args.engine_root.resolve(), json.loads(args.bundle.read_text()))
    text = json.dumps(result, indent=1)
    if args.out:
        args.out.write_text(text + "\n")
    summary: dict[str, int] = {}
    for row in result["rows"]:
        summary[f"{row['variant']}:{row['status']}"] = summary.get(f"{row['variant']}:{row['status']}", 0) + 1
    print(json.dumps({"engineFile": result["engineFile"], "rows": len(result["rows"]), "byVariantStatus": dict(sorted(summary.items()))}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
