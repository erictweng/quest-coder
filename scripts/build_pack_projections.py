#!/usr/bin/env python3
"""Generate browser-safe projections from tracked server content.

`content/server/<slug>.json` is the tracked source for public content. It keeps
server-released solution and hint text plus public Run/replay cases, but never
contains private Submit fixtures. `content/public/<slug>.json` removes solution
and hint text before browser bundling.

Private grading packs are mounted only by the runner and are deliberately not an
input to this script. Run with `--check` to fail when public projections are stale.
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from runner.private_pack import validate_grading  # noqa: E402

SERVER_DIR = ROOT / "content" / "server"
PUBLIC_DIR = ROOT / "content" / "public"
PRIVATE_TEST_KEYS = ("submit", "fixed", "replayCaseIds", "random")
STORY_BEAT_KEYS = {"picture", "caption", "kind", "ms"}
STORY_PANEL_KEYS = {"picture", "caption"}


def validate_story(story: Any, where: str) -> None:
    """A challenge's optional `story` (intro beats + illustrated-statement panels); lib/story-beats.ts mirrors this."""
    if story is None:
        return
    if not isinstance(story, dict) or not set(story) <= {"intro", "panels", "example"}:
        raise ValueError(f"{where}: story must be an object with intro/panels/example")
    intro = story.get("intro")
    if intro is not None:
        beats = intro.get("beats") if isinstance(intro, dict) else None
        if not isinstance(beats, list) or not 1 <= len(beats) <= 10:
            raise ValueError(f"{where}: story.intro.beats must hold 1..10 beats")
        for i, beat in enumerate(beats):
            if not isinstance(beat, dict) or not set(beat) <= STORY_BEAT_KEYS or not {"picture", "caption", "ms"} <= set(beat):
                raise ValueError(f"{where}: story.intro.beats[{i}] needs picture, caption, ms (and optionally kind)")
            if not isinstance(beat["ms"], int) or not 1000 <= beat["ms"] <= 8000:
                raise ValueError(f"{where}: story.intro.beats[{i}].ms must be 1000..8000")
            if beat.get("kind") not in (None, "taunt", "thought"):
                raise ValueError(f"{where}: story.intro.beats[{i}].kind must be taunt or thought")
        total = sum(beat["ms"] for beat in beats)
        if not 10000 <= total <= 35000:
            raise ValueError(f"{where}: story.intro lasts {total} ms (want 10000..35000)")
    panels = story.get("panels")
    if panels is not None:
        if not isinstance(panels, list) or len(panels) > 5:
            raise ValueError(f"{where}: story.panels must hold at most 5 panels")
        for i, panel in enumerate(panels):
            if not isinstance(panel, dict) or set(panel) != STORY_PANEL_KEYS:
                raise ValueError(f"{where}: story.panels[{i}] needs exactly picture and caption")
    example = story.get("example")
    if example is not None:
        if not isinstance(example, list) or any(not isinstance(line, dict) or not {"call", "result"} <= set(line) <= {"call", "result", "note"} for line in example):
            raise ValueError(f"{where}: story.example lines need call and result (and optionally note)")


def challenges(pack: dict[str, Any]) -> list[dict[str, Any]]:
    return [*pack.get("quests", []), pack["boss"]]


def validate_hashbury(pack: dict[str, Any], where: str) -> None:
    """A Hashbury errand pack's marker: exactly {"n": 1..9}, never together with "island" (lib/hashbury-errands.ts)."""
    if "hashbury" not in pack:
        return
    marker = pack["hashbury"]
    n = marker.get("n") if isinstance(marker, dict) else None
    if not isinstance(marker, dict) or set(marker) != {"n"} or not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= 9:
        raise ValueError(f"{where}: hashbury must be exactly {{\"n\": 1..9}}")
    if "island" in pack:
        raise ValueError(f"{where}: a pack is either an island pack or a Hashbury errand")
    if pack.get("status") not in ("preview", "validated", "published"):
        raise ValueError(f"{where}: a Hashbury errand's status must be preview (hidden) or validated/published (released)")


def validate_server_source(pack: dict[str, Any], source: Path) -> None:
    validate_hashbury(pack, str(source.relative_to(ROOT)))
    for challenge in challenges(pack):
        tests = challenge.get("tests", {})
        leaked = [key for key in PRIVATE_TEST_KEYS if key in tests]
        if leaked:
            raise ValueError(f"{source.relative_to(ROOT)} contains private test keys: {', '.join(leaked)}")
        validate_story(challenge.get("story"), f"{source.relative_to(ROOT)} {challenge.get('id')}")
        # Same contract check the runner applies to its private pack; the browser's Run basic reads it from here.
        validate_grading(challenge, f"{source.relative_to(ROOT)} {challenge.get('id')}", tests.get("run", []))
    for variant in pack.get("review", {}).get("variants", []):
        if "tests" in variant:
            raise ValueError(f"{source.relative_to(ROOT)} contains private review tests")


def public_projection(pack: dict[str, Any]) -> dict[str, Any]:
    projected = copy.deepcopy(pack)
    for challenge in challenges(projected):
        challenge.pop("solution", None)
        challenge["hints"] = [{key: value for key, value in hint.items() if key != "text"} for hint in challenge.get("hints", [])]
    return projected


def render(pack: dict[str, Any]) -> str:
    return json.dumps(pack, indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    check = "--check" in sys.argv[1:]
    stale: list[str] = []
    sources = sorted(SERVER_DIR.glob("*.json"))
    expected_names = {source.name for source in sources}
    for source in sources:
        pack = json.loads(source.read_text())
        validate_server_source(pack, source)
        target = PUBLIC_DIR / source.name
        expected = render(public_projection(pack))
        if target.exists() and target.read_text() == expected:
            continue
        if check:
            stale.append(str(target.relative_to(ROOT)))
        else:
            PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
            target.write_text(expected)
            print(f"wrote {target.relative_to(ROOT)}")
    extras = sorted(path for path in PUBLIC_DIR.glob("*.json") if path.name not in expected_names)
    if extras:
        if check:
            stale.extend(str(path.relative_to(ROOT)) for path in extras)
        else:
            for path in extras:
                path.unlink()
                print(f"removed {path.relative_to(ROOT)}")
    if stale:
        print("stale public pack projections (run scripts/build_pack_projections.py): " + ", ".join(stale), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
