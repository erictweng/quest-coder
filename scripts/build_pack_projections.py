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
import re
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


LEETCODE_KEYS = {"number", "slug", "title", "difficulty", "statement", "examples", "constraints", "followUp", "credit"}
LEETCODE_REQUIRED = LEETCODE_KEYS - {"followUp", "credit"}
# `credit`: who wrote the wording when it is not LeetCode's own (pylearn's problems); absent = LeetCode's text.
CREDIT_KEYS = {"author", "project", "url", "license"}
LEETCODE_SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
# A tag starts with `<` right before a letter, `/` or `!` (browsers never read `i < j` as a tag).
HTML_TAG = re.compile(r"</?[A-Za-z!]")


def validate_markup(text: Any, where: str) -> None:
    """LeetCode text is structured, never raw HTML: `code`, **strong**, _em_ and ^{superscript} only (lib/leetcode-text.ts)."""
    if not isinstance(text, str) or not text.strip():
        raise ValueError(f"{where}: must be a non-empty string")
    if HTML_TAG.search(text):
        raise ValueError(f"{where}: raw HTML is not allowed (use `code`, **strong**, _em_, ^{{sup}})")
    if text.count("`") % 2:
        raise ValueError(f"{where}: unbalanced ` code marks")
    if text.count("^{") != len(re.findall(r"\^\{[^{}]*\}", text)):
        raise ValueError(f"{where}: every ^{{ needs its closing }}")


def validate_presentation(challenge: dict[str, Any], where: str) -> None:
    """`presentation: "interactive"` shows LeetCode's statement word for word (no story intro, no story card) from the
    challenge's structured `leetcode` text; lib/leetcode-text.ts mirrors this check."""
    presentation = challenge.get("presentation")
    if presentation not in (None, "interactive"):
        raise ValueError(f"{where}: presentation must be \"interactive\" when set")
    lc = challenge.get("leetcode")
    if (presentation == "interactive") != (lc is not None):
        raise ValueError(f"{where}: presentation \"interactive\" and leetcode go together")
    if lc is None:
        return
    if not isinstance(lc, dict) or not LEETCODE_REQUIRED <= set(lc) <= LEETCODE_KEYS:
        raise ValueError(f"{where}: leetcode needs {', '.join(sorted(LEETCODE_REQUIRED))} (and optionally followUp)")
    if not isinstance(lc["number"], int) or isinstance(lc["number"], bool) or lc["number"] < 1:
        raise ValueError(f"{where}: leetcode.number must be a positive integer")
    if not isinstance(lc["slug"], str) or not LEETCODE_SLUG.match(lc["slug"]):
        raise ValueError(f"{where}: leetcode.slug must be a LeetCode problem slug like two-sum")
    if not isinstance(lc["title"], str) or not lc["title"].strip():
        raise ValueError(f"{where}: leetcode.title must be a non-empty string")
    if lc["difficulty"] not in ("Easy", "Medium", "Hard"):
        raise ValueError(f"{where}: leetcode.difficulty must be Easy, Medium or Hard")
    for key in ("statement", "examples", "constraints"):
        if not isinstance(lc[key], list) or not lc[key]:
            raise ValueError(f"{where}: leetcode.{key} must be a non-empty list")
    for i, paragraph in enumerate(lc["statement"]):
        validate_markup(paragraph, f"{where}: leetcode.statement[{i}]")
    for i, example in enumerate(lc["examples"]):
        if not isinstance(example, dict) or not {"input", "output"} <= set(example) <= {"input", "output", "explanation"}:
            raise ValueError(f"{where}: leetcode.examples[{i}] needs input and output (and optionally explanation)")
        for key, value in example.items():
            if not isinstance(value, str) or not value.strip() or HTML_TAG.search(value):
                raise ValueError(f"{where}: leetcode.examples[{i}].{key} must be plain non-empty text")
    for i, line in enumerate(lc["constraints"]):
        validate_markup(line, f"{where}: leetcode.constraints[{i}]")
    if "followUp" in lc:
        validate_markup(lc["followUp"], f"{where}: leetcode.followUp")
    if "credit" in lc:
        credit = lc["credit"]
        if not isinstance(credit, dict) or set(credit) != CREDIT_KEYS:
            raise ValueError(f"{where}: leetcode.credit needs exactly {', '.join(sorted(CREDIT_KEYS))}")
        for key in sorted(CREDIT_KEYS):
            if not isinstance(credit[key], str) or not credit[key].strip() or HTML_TAG.search(credit[key]):
                raise ValueError(f"{where}: leetcode.credit.{key} must be plain non-empty text")
        if not re.fullmatch(r"https://\S+", credit["url"]):
            raise ValueError(f"{where}: leetcode.credit.url must be an https URL")


def validate_problem_set(pack: dict[str, Any], where: str) -> None:
    """A problem set (`"problemSet": {"category": ...}`): quests only, no boss, no story, never on the map or in
    Campaigns, every quest open from the start. Every other pack is a region with a boss."""
    if "problemSet" not in pack:
        if not isinstance(pack.get("boss"), dict):
            raise ValueError(f"{where}: a region needs a boss (or a problemSet marker)")
        return
    marker = pack["problemSet"]
    category = marker.get("category") if isinstance(marker, dict) else None
    if not isinstance(marker, dict) or set(marker) != {"category"} or not isinstance(category, str) or not category.strip():
        raise ValueError(f"{where}: problemSet must be exactly {{\"category\": \"...\"}}")
    for key in ("boss", "story", "island", "hashbury", "review"):
        if key in pack:
            raise ValueError(f"{where}: a problem set has no {key}")
    if not pack.get("quests"):
        raise ValueError(f"{where}: a problem set needs at least one quest")
    for quest in pack["quests"]:
        if quest.get("unlock", {}).get("requiresQuestIds"):
            raise ValueError(f"{where}: problem set quest {quest.get('id')} must be open from the start")
        if "story" in quest:
            raise ValueError(f"{where}: problem set quest {quest.get('id')} has no story")


def challenges(pack: dict[str, Any]) -> list[dict[str, Any]]:
    """Every gradable challenge: a region's quests then its boss; a problem set's quests (no boss)."""
    return [*pack.get("quests", []), *([pack["boss"]] if "boss" in pack else [])]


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
    validate_problem_set(pack, str(source.relative_to(ROOT)))
    for challenge in challenges(pack):
        tests = challenge.get("tests", {})
        leaked = [key for key in PRIVATE_TEST_KEYS if key in tests]
        if leaked:
            raise ValueError(f"{source.relative_to(ROOT)} contains private test keys: {', '.join(leaked)}")
        validate_story(challenge.get("story"), f"{source.relative_to(ROOT)} {challenge.get('id')}")
        validate_presentation(challenge, f"{source.relative_to(ROOT)} {challenge.get('id')}")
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
