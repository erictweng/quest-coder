"""Loading and structural validation for mounted private grading packs."""
from __future__ import annotations

import gzip
import io
import json
import os
from pathlib import Path
from typing import Any

from runner.quest_runner import SAFE_MODULES, contract_case_problem, grading_contract

PRIVATE_PACK_ENV = "QUEST_CODER_PRIVATE_PACK_PATH"
# Production: a read-only folder baked into the runner image with one gzipped pack per region (<slug>.json.gz).
PACK_DIR_ENV = "QUEST_CODER_PACK_DIR"
PACK_FILE_SUFFIX = ".json.gz"
MAX_PRIVATE_PACK_BYTES = 5_000_000
PACK_SCHEMA = "quest-private-pack.v1"
BUNDLE_SCHEMA = "quest-private-packs.v2"
# Every region the runner may grade, with its exact challenge ids. Requests for anything else are rejected.
# Keep in sync with content/server/*.json (runner/tests/test_pack_registry.py checks it). Hashbury errand packs are
# registered here like any region (one entry per errand, after the rest).
ALLOWED_PACKS: dict[str, frozenset[str]] = {
    "forest-of-patience-climbing-stairs": frozenset({
        "patience-pip-nests",
        "patience-ulla-moths",
        "patience-mallow-thorns",
        "boss-old-bramblehorn",
    }),
    "spun-vault-binary-search": frozenset({
        "vault-keepers-ledger",
        "vault-find-the-seam",
        "vault-smooth-stretch",
        "boss-mimic-king",
    }),
    # Tutorial Island · Questline 4 (preview until the island is released).
    "tutorial-island-royal-joust": frozenset({
        "joust-read-the-shout",
        "joust-write-it-down",
        "joust-doesnt-count",
        "joust-crowd-goes-wild",
        "joust-combo",
        "boss-grand-tournament",
    }),
    # Tutorial Island · Questline 1 (preview until the island is released).
    "tutorial-island-picky-dragon": frozenset({
        "dragon-chests-wanted",
        "dragon-count-one-chest",
        "dragon-ooh-shiny",
        "dragon-whole-queue",
        "boss-big-pick",
    }),
    # Tutorial Island · Questline 2 (preview until the island is released).
    "tutorial-island-wobblesworth": frozenset({
        "wobble-read-dance-card",
        "wobble-so-many-lefts",
        "wobble-one-step",
        "wobble-whole-dance",
        "boss-home-yet",
    }),
    # Tutorial Island · Questline 3 (preview until the island is released).
    "tutorial-island-masquerade": frozenset({
        "masq-mirror-spell",
        "masq-how-many-dukes",
        "masq-tally-book",
        "masq-every-letter",
        "masq-one-of-a-kind",
        "boss-prize-originality",
    }),
    # Tutorial Island · optional side boss after Questline 1 (preview until the island is released).
    "tutorial-island-numerology-goblin": frozenset({
        "goblin-peek-last-coin",
        "goblin-snip",
        "goblin-digit-stew",
        "goblin-tax-form",
        "goblin-digits-divide",
        "boss-shrinking-spell",
    }),
    # Hashbury errand 1 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-bramble": frozenset({
        "hashbury-bramble-771",
        "hashbury-bramble-1832",
        "hashbury-bramble-2351",
        "boss-bramble-217",
    }),
    # Hashbury errand 2 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-fizzwick": frozenset({
        "hashbury-fizzwick-1941",
        "hashbury-fizzwick-387",
        "hashbury-fizzwick-383",
        "boss-fizzwick-242",
    }),
    # Hashbury errand 3 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-pennywhistle": frozenset({
        "hashbury-pennywhistle-1512",
        "hashbury-pennywhistle-2006",
        "hashbury-pennywhistle-219",
        "boss-pennywhistle-1",
    }),
    # Hashbury errand 4 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-quill": frozenset({
        "hashbury-quill-2273",
        "hashbury-quill-1282",
        "boss-quill-49",
    }),
    # Hashbury errand 5 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-marta": frozenset({
        "hashbury-marta-169",
        "hashbury-marta-1051",
        "hashbury-marta-1207",
        "boss-marta-347",
    }),
    # Hashbury errand 6 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-coo": frozenset({
        "hashbury-coo-1678",
        "hashbury-coo-1309",
        "boss-coo-271",
    }),
    # Hashbury errand 7 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-pepperpot": frozenset({
        "hashbury-pepperpot-1822",
        "hashbury-pepperpot-1480",
        "hashbury-pepperpot-724",
        "boss-pepperpot-238",
    }),
    # Hashbury errand 8 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-rosalind": frozenset({
        "hashbury-rosalind-867",
        "hashbury-rosalind-566",
        "hashbury-rosalind-2133",
        "boss-rosalind-36",
    }),
    # Hashbury errand 9 (preview until Eric's playtest; docs/HASHBURY.md).
    "hashbury-ned": frozenset({
        "hashbury-ned-485",
        "hashbury-ned-268",
        "boss-ned-128",
    }),
    # Problem sets (no boss, no story; Quests page only): `"problemSet": {"category": ...}` in content/server.
    "problems-graphs": frozenset({
        "lc-200-number-of-islands",
    }),
    "problems-two-pointers": frozenset({
        "lc-125-valid-palindrome",
        "lc-11-container-with-most-water",
        "lc-15-three-sum",
        "lc-167-two-sum-ii-input-array-is-sorted",
        "lc-42-trapping-rain-water",
    }),
    "problems-sliding-window": frozenset({
        "lc-121-best-time-to-buy-and-sell-stock",
        "lc-3-longest-substring-without-repeating-characters",
        "lc-424-longest-repeating-character-replacement",
        "lc-567-permutation-in-string",
        "lc-76-minimum-window-substring",
        "lc-239-sliding-window-maximum",
    }),
    "problems-stack": frozenset({
        "lc-20-valid-parentheses",
        "lc-22-generate-parentheses",
        "lc-150-evaluate-reverse-polish-notation",
        "lc-739-daily-temperatures",
        "lc-853-car-fleet",
        "lc-84-largest-rectangle-in-histogram",
    }),
    "problems-binary-search": frozenset({
        "lc-74-search-a-2d-matrix",
        "lc-875-koko-eating-bananas",
        "lc-4-median-of-two-sorted-arrays",
    }),
    "problems-intervals": frozenset({
        "lc-252-meeting-rooms",
        "lc-56-merge-intervals",
        "lc-57-insert-interval",
        "lc-253-meeting-rooms-ii",
        "lc-435-non-overlapping-intervals",
        "lc-1851-minimum-interval-to-include-each-query",
    }),
    "problems-greedy": frozenset({
        "lc-45-jump-game-ii",
        "lc-53-maximum-subarray",
        "lc-55-jump-game",
        "lc-134-gas-station",
        "lc-678-valid-parenthesis-string",
        "lc-763-partition-labels",
        "lc-846-hand-of-straights",
        "lc-1899-merge-triplets-to-form-target-triplet",
    }),
    "problems-bit-manipulation": frozenset({
        "lc-136-single-number",
        "lc-190-reverse-bits",
        "lc-191-number-of-1-bits",
        "lc-268-missing-number",
        "lc-338-counting-bits",
        "lc-7-reverse-integer",
        "lc-371-sum-of-two-integers",
    }),
    "problems-math-geometry": frozenset({
        "lc-66-plus-one",
        "lc-202-happy-number",
        "lc-43-multiply-strings",
        "lc-54-spiral-matrix",
    }),
    "problems-heap": frozenset({
        "lc-1046-last-stone-weight",
        "lc-215-kth-largest-element-in-an-array",
        "lc-621-task-scheduler",
        "lc-973-k-closest-points-to-origin",
    }),
    "problems-backtracking": frozenset({
        "lc-17-letter-combinations-of-a-phone-number",
        "lc-39-combination-sum",
        "lc-40-combination-sum-ii",
        "lc-46-permutations",
        "lc-78-subsets",
        "lc-79-word-search",
        "lc-90-subsets-ii",
        "lc-131-palindrome-partitioning",
        "lc-51-n-queens",
    }),
    "problems-tries": frozenset({
        "lc-212-word-search-ii",
    }),
    "problems-1d-dp": frozenset({
        "lc-91-decode-ways",
        "lc-139-word-break",
        "lc-152-maximum-product-subarray",
        "lc-198-house-robber",
        "lc-213-house-robber-ii",
        "lc-300-longest-increasing-subsequence",
        "lc-322-coin-change",
        "lc-416-partition-equal-subset-sum",
        "lc-647-palindromic-substrings",
    }),
    "problems-2d-dp": frozenset({
        "lc-62-unique-paths",
        "lc-72-edit-distance",
        "lc-97-interleaving-string",
        "lc-309-best-time-to-buy-and-sell-stock-with-cooldown",
        "lc-494-target-sum",
        "lc-518-coin-change-ii",
        "lc-1143-longest-common-subsequence",
        "lc-10-regular-expression-matching",
        "lc-115-distinct-subsequences",
        "lc-312-burst-balloons",
        "lc-329-longest-increasing-path-in-a-matrix",
    }),
    "problems-graphs-pylearn": frozenset({
        "lc-207-course-schedule",
        "lc-261-graph-valid-tree",
        "lc-323-number-of-connected-components-in-an-undirected-graph",
        "lc-417-pacific-atlantic-water-flow",
        "lc-684-redundant-connection",
        "lc-695-max-area-of-island",
        "lc-994-rotting-oranges",
        "lc-127-word-ladder",
    }),
    "problems-advanced-graphs": frozenset({
        "lc-743-network-delay-time",
        "lc-787-cheapest-flights-within-k-stops",
        "lc-1584-min-cost-to-connect-all-points",
        "lc-332-reconstruct-itinerary",
        "lc-778-swim-in-rising-water",
    }),
}


# Test packs (CI/e2e only). With QUEST_CODER_TEST_PACKS=1 and a single mounted file (never the baked-in production
# folder), packs in that NON-PRODUCTION bundle whose slug ends in "-fixture" may be graded too, with their own ids.
# Without the flag they are ignored (dropped while loading), so CI's split-bundle and production never see them.
TEST_PACKS_ENV = "QUEST_CODER_TEST_PACKS"
TEST_PACK_SUFFIX = "-fixture"
FIXTURE_LABEL_PREFIX = "NON-PRODUCTION CI/E2E FIXTURE"


class PrivatePackError(ValueError):
    pass


def test_packs_enabled() -> bool:
    return os.environ.get(TEST_PACKS_ENV, "").strip() == "1" and not os.environ.get(PACK_DIR_ENV, "").strip()


def is_test_slug(slug: Any) -> bool:
    return isinstance(slug, str) and slug.endswith(TEST_PACK_SUFFIX) and slug not in ALLOWED_PACKS


def allowed_packs(path: Path | None = None) -> dict[str, frozenset[str]]:
    """The allowlist for this process: ALLOWED_PACKS, plus the mounted bundle's test packs when they are enabled."""
    if not test_packs_enabled():
        return ALLOWED_PACKS
    try:
        packs = load_private_packs(path)
    except PrivatePackError:
        return ALLOWED_PACKS
    extra = {slug: frozenset(c["id"] for c in pack["challenges"]) for slug, pack in packs.items() if is_test_slug(slug)}
    return {**ALLOWED_PACKS, **extra}


def private_pack_path() -> Path:
    raw = os.environ.get(PRIVATE_PACK_ENV, "").strip()
    if not raw:
        raise PrivatePackError(f"{PRIVATE_PACK_ENV} is required")
    path = Path(raw)
    if not path.is_absolute():
        raise PrivatePackError(f"{PRIVATE_PACK_ENV} must be an absolute path")
    return path


def load_private_packs(path: Path | None = None) -> dict[str, dict[str, Any]]:
    """The mounted grading packs by slug. Accepts one v1 pack or a v2 bundle of packs."""
    path = path or private_pack_path()
    try:
        size = path.stat().st_size
    except OSError as exc:
        raise PrivatePackError("private pack is not readable") from exc
    if size <= 0 or size > MAX_PRIVATE_PACK_BYTES:
        raise PrivatePackError("private pack has an invalid size")
    try:
        data = path.read_bytes()
        if data[:2] == b"\x1f\x8b":  # gzipped (production secret); cap the unpacked size too
            with gzip.GzipFile(fileobj=io.BytesIO(data)) as handle:
                data = handle.read(MAX_PRIVATE_PACK_BYTES + 1)
            if len(data) > MAX_PRIVATE_PACK_BYTES:
                raise PrivatePackError("private pack has an invalid size")
        raw = json.loads(data.decode("utf-8"))
    except (OSError, EOFError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PrivatePackError("private pack is not valid UTF-8 JSON") from exc
    return validate_private_bundle(raw)


def load_private_pack(pack_slug: str, path: Path | None = None) -> dict[str, Any]:
    packs = load_private_packs(path)
    if pack_slug not in packs:
        raise PrivatePackError("unknown pack")
    return packs[pack_slug]


def pack_dir_path() -> Path | None:
    raw = os.environ.get(PACK_DIR_ENV, "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise PrivatePackError(f"{PACK_DIR_ENV} must be an absolute path")
    return path


def region_pack_file(pack_dir: Path, pack_slug: str) -> Path:
    """The one file a run may read. The slug is checked against the allowlist before touching the filesystem."""
    if pack_slug not in ALLOWED_PACKS:
        raise PrivatePackError("unknown pack")
    return pack_dir / f"{pack_slug}{PACK_FILE_SUFFIX}"


def load_pack_dir(pack_dir: Path) -> dict[str, dict[str, Any]]:
    """Every registered region's pack from the folder. Fails closed if one is missing, misnamed or invalid."""
    packs: dict[str, dict[str, Any]] = {}
    for slug in sorted(ALLOWED_PACKS):
        path = region_pack_file(pack_dir, slug)
        if not path.is_file():
            raise PrivatePackError(f"hidden tests missing for region {slug}")
        loaded = load_private_packs(path)
        if list(loaded) != [slug]:
            raise PrivatePackError(f"{path.name} must hold exactly the {slug} pack")
        packs[slug] = loaded[slug]
    return packs


def validate_private_bundle(raw: Any) -> dict[str, dict[str, Any]]:
    """A v2 bundle holds one complete pack per region; a bare v1 pack is a bundle of one.
    Regions missing from the bundle can't be graded (their runs are rejected) until the pack is regenerated."""
    if isinstance(raw, dict) and raw.get("schemaVersion") == BUNDLE_SCHEMA:
        entries = raw.get("packs")
        if not isinstance(entries, list) or not entries:
            raise PrivatePackError("private pack bundle needs a non-empty packs array")
    elif isinstance(raw, dict) and raw.get("schemaVersion") == PACK_SCHEMA:
        entries = [raw]
    else:
        raise PrivatePackError(f"private pack schemaVersion must be {BUNDLE_SCHEMA} or {PACK_SCHEMA}")
    fixture_bundle = isinstance(raw, dict) and str(raw.get("fixtureLabel", "")).startswith(FIXTURE_LABEL_PREFIX)
    packs: dict[str, dict[str, Any]] = {}
    for entry in entries:
        if isinstance(entry, dict) and is_test_slug(entry.get("slug")):
            if not (test_packs_enabled() and fixture_bundle):
                continue  # a test pack is only ever graded from a labelled fixture bundle with the flag on
            ids = frozenset(c.get("id") for c in entry.get("challenges", []) if isinstance(c, dict))
            pack = validate_private_pack(entry, allowed_ids=ids)
            if any(c["tests"]["submit"] != c["tests"]["run"] for c in pack["challenges"]):
                raise PrivatePackError(f"test pack {pack['slug']} may hold only public Run cases")
        else:
            pack = validate_private_pack(entry)
        if pack["slug"] in packs:
            raise PrivatePackError("private pack bundle repeats a pack")
        packs[pack["slug"]] = pack
    return packs


def validate_private_pack(pack: Any, allowed_ids: frozenset[str] | None = None) -> dict[str, Any]:
    if not isinstance(pack, dict):
        raise PrivatePackError("private pack must be a JSON object")
    if pack.get("schemaVersion") != PACK_SCHEMA:
        raise PrivatePackError(f"private pack schemaVersion must be {PACK_SCHEMA}")
    if allowed_ids is None:
        if pack.get("slug") not in ALLOWED_PACKS:
            raise PrivatePackError("private pack slug is not allowed")
        allowed_ids = ALLOWED_PACKS[pack["slug"]]
    runtime = pack.get("runtime")
    if not isinstance(runtime, dict):
        raise PrivatePackError("private pack runtime is required")
    for key in ("timeLimitMs", "timelineEventCap"):
        value = runtime.get(key)
        if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
            raise PrivatePackError(f"private pack runtime.{key} must be a positive integer")
    imports = runtime.get("importsAllowed", [])
    if not isinstance(imports, list) or not all(isinstance(name, str) for name in imports) \
            or not set(imports) <= set(SAFE_MODULES) or len(set(imports)) != len(imports):
        raise PrivatePackError(f"private pack runtime.importsAllowed must list distinct modules from {sorted(SAFE_MODULES)}")
    found: dict[str, dict[str, Any]] = {}
    entries = pack.get("challenges")
    if not isinstance(entries, list):
        raise PrivatePackError("private pack challenges must be an array")
    for challenge in entries:
        if not isinstance(challenge, dict):
            raise PrivatePackError("private pack challenge must be an object")
        challenge_id = challenge.get("id")
        if challenge_id not in allowed_ids or challenge_id in found:
            raise PrivatePackError("private pack has an unknown or duplicate challenge")
        entrypoint = challenge.get("entrypoint")
        if not isinstance(entrypoint, str) or not entrypoint:
            raise PrivatePackError(f"private pack challenge {challenge_id} needs an entrypoint")
        tests = challenge.get("tests")
        if not isinstance(tests, dict):
            raise PrivatePackError(f"private pack challenge {challenge_id} needs tests")
        for mode in ("run", "submit"):
            cases = tests.get(mode)
            if not isinstance(cases, list) or not cases:
                raise PrivatePackError(f"private pack challenge {challenge_id} needs non-empty {mode} tests")
            _validate_cases(challenge_id, mode, cases)
        replay_case_id = tests.get("replayCaseId")
        submit_ids = {case["id"] for case in tests["submit"]}
        if not isinstance(replay_case_id, str) or replay_case_id not in submit_ids:
            raise PrivatePackError(f"private pack challenge {challenge_id} replayCaseId must name a submit test")
        run_by_id = {case["id"]: case for case in tests["run"]}
        submit_by_id = {case["id"]: case for case in tests["submit"]}
        if replay_case_id not in run_by_id or run_by_id[replay_case_id] != submit_by_id[replay_case_id]:
            raise PrivatePackError(f"private pack challenge {challenge_id} replayCaseId must name an identical public run case")
        budget = challenge.get("budget", {})
        if not isinstance(budget, dict):
            raise PrivatePackError(f"private pack challenge {challenge_id} budget must be an object")
        if budget.get("enabled") and budget.get("unit", "array_read") not in {"array_read", "array_open", "call"}:
            raise PrivatePackError(f"private pack challenge {challenge_id} budget unit must be array_read, array_open or call")
        if budget.get("enabled") and budget.get("unit") == "call":
            limit = budget.get("absoluteLimit")
            if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 1_000_000:
                raise PrivatePackError(f"private pack challenge {challenge_id} call budget needs an absoluteLimit from 1 to 1000000")
        validate_grading(challenge, f"private pack challenge {challenge_id}", [*tests["run"], *tests["submit"]])
        found[challenge_id] = challenge
    if set(found) != allowed_ids:
        raise PrivatePackError("private pack must define every allowed challenge exactly once")
    return pack


def validate_grading(challenge: dict[str, Any], where: str, cases: list[dict[str, Any]]) -> None:
    """The challenge's `grading` contract is well-formed and every case's expected value can be graded under it
    (shared with scripts/build_pack_projections.py for content/server). Fails closed: a bad contract never grades."""
    try:
        contract = grading_contract(challenge)
    except ValueError as exc:
        raise PrivatePackError(f"{where}: {exc}") from exc
    for case in cases:
        problem = contract_case_problem(contract, case)
        if problem is not None:
            raise PrivatePackError(f"{where} case {case.get('id')}: {problem}")


def _validate_cases(challenge_id: str, mode: str, cases: list[Any]) -> None:
    seen: set[str] = set()
    for case in cases:
        if not isinstance(case, dict) or set(case) != {"id", "input", "expected"}:
            raise PrivatePackError(f"{challenge_id} {mode} tests require only id, input, and expected")
        case_id = case.get("id")
        if not isinstance(case_id, str) or not case_id or case_id in seen:
            raise PrivatePackError(f"{challenge_id} {mode} tests need unique non-empty ids")
        if not isinstance(case.get("input"), dict):
            raise PrivatePackError(f"{challenge_id} {mode} test inputs must be objects")
        seen.add(case_id)
