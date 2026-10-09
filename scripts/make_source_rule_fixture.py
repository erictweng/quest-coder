#!/usr/bin/env python3
"""Write an e2e-only copy of the non-production runner fixture where one challenge forbids division.

No released quest has a source rule yet, so tests/e2e/source-blocked.spec.ts runs against a runner started with
this copy. The output goes under .data/ (ignored, never tracked): it holds the same already-public Run cases as
runner/tests/fixtures/non-production-private-pack.json plus `grading.forbid: ["division"]` on the chosen challenge.

    python3 scripts/make_source_rule_fixture.py .data/e2e/source-rule-pack.json patience-pip-nests
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from runner.private_pack import validate_private_bundle  # noqa: E402

FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"


def main() -> int:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    target = Path(sys.argv[1]).resolve()
    challenge_id = sys.argv[2]
    if not target.is_relative_to((ROOT / ".data").resolve()):
        raise SystemExit("write the e2e fixture under .data/ (ignored by git)")
    bundle = json.loads(FIXTURE.read_text())
    bundle["fixtureLabel"] = bundle["fixtureLabel"] + " (e2e copy: no-division rule on " + challenge_id + ")"
    found = [c for pack in bundle["packs"] for c in pack["challenges"] if c["id"] == challenge_id]
    if len(found) != 1:
        raise SystemExit(f"no challenge {challenge_id} in the fixture")
    found[0]["grading"] = {**found[0].get("grading", {}), "forbid": ["division"]}
    validate_private_bundle(bundle)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(bundle))
    print(f"wrote {target.relative_to(ROOT)}: {challenge_id} forbids division")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
