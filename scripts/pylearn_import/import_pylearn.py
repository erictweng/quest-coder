"""Import roycekim99/pylearn's interview problems as Quest Coder problem sets.

    uv run --python 3.13 scripts/pylearn_import/import_pylearn.py --src ~/path/to/pylearn [--pattern "Two pointers"]
    uv run --python 3.13 scripts/pylearn_import/import_pylearn.py --src ... --check   # exit 1 if anything would change

pylearn needs Python 3.12+. The checkout must be at overrides.PYLEARN_SHA. For each pattern in overrides.PATTERNS it
writes content/server/<slug>.json (run `npm run build:packs` afterwards) and scripts/hidden_cases/<slug_>.py.

How a problem is read (nothing is guessed: anything unexpected stops the import with the problem's name):
- The statement, examples and constraints come from the problem's docstring (Royce's wording, credited in
  `leetcode.credit`). The hints and the solution text come from the worked solution's docstring.
- The cases come from running pylearn's own `tests(solve)` with `check` / `check_fast` replaced by a recorder, and
  `solve` replaced by a proxy around the worked solution, so every check yields the exact arguments `solve` got and
  pylearn's hand-written expected value. The worked solution must pass each one under the declared grading.
- Public Run cases are the docstring examples (the ones the statement shows) plus one small check, the replay case.
  Every other check is a hidden Submit case. Expected values are pylearn's, never computed by the reference.
- Large inputs are written as the Python expression pylearn builds them with (found with `ast`, re-evaluated and
  compared with the recorded value), or the `shrink` override's expression when they are over the size cap.
"""
from __future__ import annotations

import argparse
import ast
import builtins
import copy
import json
import re
import runpy
import subprocess
import sys
import textwrap
from pathlib import Path
from typing import Any

if sys.version_info < (3, 12):
    sys.exit("pylearn needs Python 3.12+: run with `uv run --python 3.13 scripts/pylearn_import/import_pylearn.py ...`")

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import overrides  # noqa: E402
from runner.quest_runner import SAFE_MODULES, build_namespace, grade_answer, grading_contract, run_submission  # noqa: E402
from scripts.build_pack_projections import validate_presentation  # noqa: E402

MAX_CASE_BYTES = 150_000   # one case's input as JSON. A failed Submit echoes it twice plus trace events under the
                           # runner's 1 MB cap: 140 KB measured fine (M0), 210 KB did not
LITERAL_BYTES = 2_000      # above this a case is written as pylearn's expression, not a literal
MAX_CASES = 15             # public + hidden: each case is its own worker process (docs/ADDING_A_REGION.md)
REPLAY_BYTES = 300         # the replay case stays small (it is traced event by event)
MAX_REPLAY_EVENTS = 120    # runner/tests/test_replay_watchable.py MAX_EVENTS: about 20 s of animation
SENTENCE_VERBS = ("Return", "Find", "Count", "Decide", "Pick", "Check", "Build", "Merge", "Remove")


# Problem sets allow every module the runner offers (LeetCode's Python has them all); regions keep allowing none.
IMPORTS = tuple(sorted(SAFE_MODULES))


class ImportProblem(Exception):
    pass


# ----------------------------------------------------------------------------------------------- reading pylearn ---

def pylearn_sha(src: Path) -> str:
    return subprocess.check_output(["git", "-C", str(src), "rev-parse", "HEAD"], text=True).strip()


def parse_problem_doc(path: Path) -> dict[str, Any]:
    doc = ast.get_docstring(ast.parse(path.read_text(encoding="utf-8")), clean=True) or ""
    lines = doc.splitlines()
    head = re.fullmatch(r"(.+) \(LeetCode (\d+)\)", lines[0].strip())
    pattern = re.fullmatch(r"Pattern: (.+)", lines[1].strip())
    if not head or not pattern:
        raise ImportProblem(f"{path}: docstring must start with 'Title (LeetCode N)' and 'Pattern: X'")
    body = "\n".join(lines[2:])
    parts = re.split(r"^(Examples?|Constraints|Follow-up):\s*$", body, flags=re.M)
    statement, sections = parts[0], dict(zip(parts[1::2], parts[2::2]))
    if "Examples" not in sections and "Example" not in sections or "Constraints" not in sections:
        raise ImportProblem(f"{path}: docstring needs Examples: and Constraints: sections")
    return {
        "title": head.group(1), "number": int(head.group(2)), "pattern": pattern.group(1),
        "statement": [" ".join(p.split()) for p in re.split(r"\n\s*\n", statement.strip()) if p.strip()],
        "examples": [line.strip() for line in (sections.get("Examples") or sections["Example"]).strip().splitlines() if line.strip()],
        "constraints": [line.strip() for line in sections["Constraints"].strip().splitlines() if line.strip()],
    }


def parse_solution_doc(path: Path) -> dict[str, str]:
    doc = ast.get_docstring(ast.parse(path.read_text(encoding="utf-8")), clean=True) or ""
    fields: dict[str, str] = {}
    for block in re.split(r"\n\s*\n", doc):
        flat = " ".join(block.split())
        if flat.startswith("Time and space:"):  # one shared bound ("proportional to the answers times n")
            both = flat[len("Time and space:"):].strip().rstrip(".")
            fields["Time"] = f"{both}. Space: {both}."
            continue
        for key in ("Idea", "Usual mistake", "Time"):
            if flat.startswith(key + ":"):
                fields[key] = flat[len(key) + 1:].strip()
    if set(fields) != {"Idea", "Usual mistake", "Time"}:
        raise ImportProblem(f"{path}: solution docstring needs Idea:, Time: and Usual mistake: paragraphs")
    time_space = re.fullmatch(r"(.+?)\.\s*Space:\s*(.+?)\.?", fields["Time"])
    if not time_space:
        raise ImportProblem(f"{path}: expected 'Time: X. Space: Y.'")
    fields["time"], fields["space"] = time_space.group(1), time_space.group(2)
    return fields


def problem_files(src: Path, pattern: str) -> list[Path]:
    found = []
    for path in sorted(src.glob("[0-9][0-9]_*/problems/*.py")):
        if re.search(rf"^Pattern: {re.escape(pattern)}$", path.read_text(encoding="utf-8"), re.M):
            found.append(path)
    return found


# ------------------------------------------------------------------------------------------- recording the checks ---

class Recorder:
    """Stands in for pylearn's check / check_fast / run_problem while one problem's tests run."""

    def __init__(self, solution):
        self.solution = solution
        self.records: list[dict[str, Any]] = []
        self.current: dict[str, Any] | None = None
        self.proxy = self._proxy  # one bound method, so `fn is self.proxy` can tell a direct check from a wrapper

    def _proxy(self, *args, **kwargs):
        if kwargs or self.current is None:
            raise ImportProblem("solve was called with keywords or outside a check")
        self.current["calls"].append(copy.deepcopy(args))
        raw = self.solution(*args)
        self.current["raw"] = copy.deepcopy(raw)
        return raw

    def check(self, name, fn, expected, *args, timed=False, limit=None):
        # A predicate check ("any valid answer", "about 1e-5 away") or one that calls solve several times has no single
        # expected value: it is recorded with its problem, and build_problem needs a reviewed `oracle` or `drop` for it.
        predicate = callable(expected) and not isinstance(expected, type)
        record = {"name": name, "expected": None if predicate else expected, "check_args": copy.deepcopy(args),
                  "calls": [], "timed": timed, "direct": fn is self.proxy, "problem": None}
        self.current = record
        got = fn(*args)
        self.current = None
        if not (expected(got) if predicate else got == expected):
            raise ImportProblem(f"check {name!r}: pylearn's worked solution gives {got!r}, which pylearn rejects")
        if predicate:
            record["problem"] = "checks a property (a predicate), not a value"
        elif len(record["calls"]) != 1:
            record["problem"] = f"calls solve {len(record['calls'])} times"
        self.records.append(record)

    def check_fast(self, name, fn, expected, *args, limit=1.0):
        self.check(name, fn, expected, *args, timed=True, limit=limit)


def record_problem(src: Path, problem: Path) -> tuple[list[dict[str, Any]], Any, str]:
    """(records, the worked solution function, its source) for one pylearn problem file."""
    if str(src) not in sys.path:
        sys.path.insert(0, str(src))
    import toolkit  # pylearn's own toolkit

    registered: dict[str, Any] = {}
    saved = (toolkit.check, toolkit.check_fast, toolkit.run_problem)
    toolkit.run_problem = lambda tests, fn: registered.update(tests=tests, fn=fn)
    try:
        runpy.run_path(str(problem), run_name="pylearn_problem")
        name = registered["fn"].__name__
        solution_path = problem.parent.parent / "solutions" / problem.name
        solution = runpy.run_path(str(solution_path), run_name="pylearn_solution")[name]
        recorder = Recorder(solution)
        toolkit.check, toolkit.check_fast = recorder.check, recorder.check_fast
        # tests() looked up check/check_fast when the problem module was loaded: run it again with the recorder in place.
        runpy.run_path(str(problem), run_name="pylearn_problem")
        registered["tests"](recorder.proxy)
    finally:
        toolkit.check, toolkit.check_fast, toolkit.run_problem = saved
    return recorder.records, solution, solution_path.read_text(encoding="utf-8")


# ---------------------------------------------------------------------------------------- expressions for big inputs ---

def evaluate(expr: str) -> Any:
    return eval(compile(expr, "<pylearn expression>", "eval"), {"__builtins__": builtins}, {})  # noqa: S307


def check_call_expressions(problem: Path, name: str) -> tuple[list[str], str] | None:
    """Source of the positional arguments and the expected value of the check called `name`, with local names
    resolved to their assignment in tests(). None when it is not one plain expression per value."""
    source = problem.read_text(encoding="utf-8")
    tests = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == "tests")
    assigned: dict[str, str] = {}
    for node in ast.walk(tests):
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            assigned[node.targets[0].id] = ast.get_source_segment(source, node.value) or ""
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("check", "check_fast") \
                and node.args and isinstance(node.args[0], ast.Constant) and node.args[0].value == name:
            def text(arg):
                return assigned.get(arg.id, arg.id) if isinstance(arg, ast.Name) else ast.get_source_segment(source, arg)
            return [text(a) for a in node.args[3:]], text(node.args[2])
    return None


def jsonable(value: Any) -> Any:
    """What the pack stores: JSON round trip (tuples become lists, as in the runner's input)."""
    return json.loads(json.dumps(value))


# ----------------------------------------------------------------------------------------------- building a quest ---

def lc_signature(entry: dict, fn_params: list[str]) -> tuple[str, str, list[str]]:
    sig = entry["sig"]
    m = re.fullmatch(r"def (\w+)\(self(?:, (.*))?\)( -> .+)?:", sig)
    if not m:
        raise ImportProblem(f"sig {sig!r} must look like 'def name(self, a: T) -> R:'")
    params = [p.split(":")[0].strip() for p in (m.group(2) or "").split(",") if p.strip()]
    renamed = [entry.get("args", {}).get(p, p) for p in fn_params]
    if params != renamed:
        raise ImportProblem(f"sig parameters {params} differ from pylearn's {fn_params} (use `args` to rename)")
    return f"class Solution:\n    {sig}", m.group(1), params


def solution_code(solution_source: str, fn_name: str, signature: str, renames: dict[str, str] | None = None) -> str:
    """pylearn's worked solution as a LeetCode class: helpers and imports stay at module level, the function becomes
    the method (same body). A parameter LeetCode names differently gets one alias line (`word_dict = wordDict`), so
    Royce's body stays word for word."""
    tree = ast.parse(solution_source)
    lines = solution_source.splitlines()
    out: list[str] = []
    method = None
    for node in tree.body:
        if isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            continue  # module docstring
        segment = "\n".join(lines[(node.decorator_list[0].lineno if getattr(node, "decorator_list", None) else node.lineno) - 1:node.end_lineno])
        if isinstance(node, ast.FunctionDef) and node.name == fn_name:
            if any(isinstance(n, ast.Name) and n.id == fn_name for n in ast.walk(node)):
                raise ImportProblem(f"{fn_name} calls itself by name; needs an override")
            def start(stmt):  # a decorated statement starts at its first decorator (`@cache` above `def match`)
                return min([stmt.lineno, *[d.lineno for d in getattr(stmt, "decorator_list", [])]])

            statements = node.body
            if isinstance(statements[0], ast.Expr) and isinstance(statements[0].value, ast.Constant) and len(statements) > 1:
                statements = statements[1:]  # the function's docstring
            body = "\n".join(lines[start(statements[0]) - 1:node.end_lineno])
            decorators = sum(len(getattr(n, "decorator_list", [])) for n in ast.walk(node)) - len(node.decorator_list)
            if sum(len(getattr(n, "decorator_list", [])) for n in ast.walk(ast.parse(textwrap.dedent(body)))) != decorators:
                raise ImportProblem(f"{fn_name}: a decorator inside the function was lost when it became the method")
            aliases = "".join(f"{old} = {new}\n" for old, new in (renames or {}).items())
            method = signature + "\n" + textwrap.indent(aliases + textwrap.dedent(body), " " * 8)
        else:
            out.append(segment)
    if method is None:
        raise ImportProblem(f"worked solution has no function {fn_name}")
    code = "\n\n".join([*out, method]).strip() + "\n"
    allowed = set(build_namespace("")["__builtins__"]) | set(build_namespace(""))
    tree = ast.parse(code)
    defined = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and not isinstance(n.ctx, ast.Load)} \
        | {n.name for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.ClassDef))} \
        | {a.arg for n in ast.walk(tree) if isinstance(n, ast.arguments) for a in [*n.args, *n.posonlyargs, *n.kwonlyargs, *([n.vararg] if n.vararg else []), *([n.kwarg] if n.kwarg else [])]} \
        | {(a.asname or a.name).split(".")[0] for n in ast.walk(tree) if isinstance(n, (ast.Import, ast.ImportFrom)) for a in n.names}
    missing = sorted({n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)} - allowed - defined)
    if missing:
        raise ImportProblem(f"the worked solution uses {missing}, which the runner does not provide (skip it)")
    build_namespace(code, IMPORTS)  # the runner's own source rules: allowed imports only, no dunders, no blocked names
    return code


def code_comparisons(text: str) -> str:
    """`i < j`-style comparisons outside code marks become code (a bare `<` reads as HTML to the pack validator)."""
    parts = text.split("`")
    for i in range(0, len(parts), 2):  # even parts are outside code spans
        operand = r"[\w\[\]()]+(?:\.[\w\[\]()]+)*"  # a.b[i] is one operand; a sentence's full stop is not
        parts[i] = re.sub(rf"({operand})\s*(<=|>=|<|>)\s*({operand})", r"`\1 \2 \3`", parts[i])
    return "`".join(parts)


def constraint_markup(line: str, params: list[str]) -> str:
    if re.search(r"<=|>=|==|<|>", line):
        return f"`{line}`"
    return re.sub(rf"\b({'|'.join(map(re.escape, params))})\b", r"`\1`", line) if params else line


def sentence(text: str) -> str:
    text = text.strip()
    text = text[0].upper() + text[1:]
    return text if text.endswith((".", "!", "?")) else text + "."


def parse_example(line: str, params: list[str]) -> tuple[dict, Any, dict[str, str]]:
    m = re.fullmatch(r"(?P<lhs>.+?)\s*->\s*(?P<rhs>.+?)(?:\s{2,}\((?P<why>.+)\))?", line)
    if not m:
        raise ImportProblem(f"example {line!r} is not 'name = value -> result'")
    call = ast.parse(f"f({m.group('lhs')})", mode="eval").body
    shown_input = m.group("lhs").strip()
    if len(call.args) == 1 and not call.keywords and len(params) == 1:
        # One parameter, written bare ("[3, 4] -> 6"): shown the way LeetCode does ("heights = [3, 4]").
        inputs = {params[0]: ast.literal_eval(call.args[0])}
        shown_input = f"{params[0]} = {shown_input}"
    else:
        inputs = {kw.arg: ast.literal_eval(kw.value) for kw in call.keywords}
        if list(inputs) != params or call.args:
            raise ImportProblem(f"example {line!r} names {list(inputs)}, the function takes {params}")
    shown_input = re.sub(r",\s{2,}(?=\w+ = )", ", ", shown_input)  # column alignment in the docstring
    shown = {"input": shown_input, "output": m.group("rhs").strip()}
    if m.group("why"):
        shown["explanation"] = sentence(m.group("why"))
    return inputs, ast.literal_eval(m.group("rhs")), shown


def rename_in(text: str, renames: dict[str, str]) -> str:
    """pylearn's parameter names -> LeetCode's in public text: `code marks` and `name =` always, bare names only when
    they cannot be English (word_dict), never a plain word like "words"."""
    for old, new in renames.items():
        text = text.replace(f"`{old}`", f"`{new}`")
        text = re.sub(rf"\b{re.escape(old)}(?= = )", new, text)
        if "_" in old:
            text = re.sub(rf"\b{re.escape(old)}\b", new, text)
    return text


def renamed_text(quest: dict, renames: dict[str, str]) -> None:
    if not renames:
        return
    lc = quest["leetcode"]
    lc["statement"] = [rename_in(p, renames) for p in lc["statement"]]
    lc["constraints"] = [rename_in(c, renames) for c in lc["constraints"]]
    lc["examples"] = [{k: rename_in(v, renames) for k, v in ex.items()} for ex in lc["examples"]]
    quest["brief"] = rename_in(quest["brief"], renames)
    for hint in quest["hints"]:
        hint["text"] = rename_in(hint["text"], renames)
    quest["solution"]["explanation"] = rename_in(quest["solution"]["explanation"], renames)


def learning_goal(pattern: str, time: str) -> str:
    """Public one-liner: the pattern and the target bound only (the Idea text is hint material, kept server-side)."""
    big_o = re.match(r"O\([^()]*(?:\([^()]*\)[^()]*)*\)", time)
    return f"Practice {pattern}" + (f" in {big_o.group(0)} time." if big_o else ".")


def show(value: Any) -> str:
    """A value the way the statement shows it: Python literals with double-quoted strings, like Royce's examples."""
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ", ".join(show(v) for v in value) + "]"
    return repr(value)


def example_override(example: dict, params: list[str]) -> tuple[dict, Any, dict[str, str]]:
    """An `examples` override entry: {"args": {param: value}, "expected": value, "why"?: explanation}. Used when the
    docstring's examples are not one `name = value -> result` line each (multi-line grids, shorthand names)."""
    if list(example["args"]) != params:
        raise ImportProblem(f"examples override gives {list(example['args'])}, the method takes {params}")
    shown = {"input": ", ".join(f"{p} = {show(v)}" for p, v in example["args"].items()), "output": show(example["expected"])}
    if example.get("why"):
        shown["explanation"] = sentence(example["why"])
    return dict(example["args"]), example["expected"], shown


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def brief_of(statement: list[str]) -> str:
    """The statement's task sentence: the first one starting with Find, then Return, then another task verb."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", " ".join(statement)) if s.strip()]
    for verbs in (("Find",), ("Return",), SENTENCE_VERBS):
        for s in sentences:
            if s.startswith(verbs):
                return s
    return sentences[0]


def build_problem(src: Path, problem: Path) -> tuple[dict, list[tuple[str, str, str]]] | str:
    """(server quest, hidden cases as (input source, expected source, comment)), or the reason it is skipped."""
    head = re.match(r'\s*"""\s*(.+?) \(LeetCode (\d+)\)', problem.read_text(encoding="utf-8"))
    if head and overrides.PROBLEMS.get(int(head.group(2)), {}).get("skip"):  # skipped before its docstring is read
        return f"LC {head.group(2)} {head.group(1)}: {overrides.PROBLEMS[int(head.group(2))]['skip']}"
    doc = parse_problem_doc(problem)
    number = doc["number"]
    entry = overrides.PROBLEMS.get(number)
    if entry is None:
        raise ImportProblem(f"LC {number} {doc['title']}: no entry in overrides.PROBLEMS")
    sol_doc = parse_solution_doc(problem.parent.parent / "solutions" / problem.name)
    records, solution, solution_source = record_problem(src, problem)
    for old, (new, _why) in entry.get("rewrite", {}).items():
        # A line the runner refuses (a dunder, a blocked name) gets a reviewed equivalent; the PR lists every rewrite.
        if solution_source.count(old) != 1:
            raise ImportProblem(f"LC {number} rewrite: {old!r} must appear exactly once in the worked solution")
        solution_source = solution_source.replace(old, new)
    for name in entry.get("drop", {}):
        if name not in [r["name"] for r in records]:
            raise ImportProblem(f"LC {number} drop names no check {name!r}")
    records = [r for r in records if r["name"] not in entry.get("drop", {})]
    for name, picks in entry.get("split", {}).items():
        # A check that calls solve once per item and expects one value per call (a sweep): chosen calls become cases.
        record = next((r for r in records if r["name"] == name), None)
        if record is None or not isinstance(record["expected"], (list, tuple)) or len(record["expected"]) != len(record["calls"]):
            raise ImportProblem(f"LC {number} split {name!r}: needs a check whose expected list matches its calls")
        at = records.index(record)
        records[at:at + 1] = [{**record, "name": f"{name} ({i + 1} of {len(record['calls'])})", "calls": [record["calls"][i]],
                               "expected": record["expected"][i], "problem": None, "direct": True, "check_args": record["calls"][i]}
                              for i in picks]
    if entry.get("cast") == "float":
        # LeetCode's answer is a float (a median): pylearn's == accepts 2 for 2.0, the runner's exact types do not.
        for record in records:
            if isinstance(record["expected"], int) and not isinstance(record["expected"], bool):
                record["expected"] = float(record["expected"])
    for record in records:
        if record["problem"] and record["name"] not in entry.get("oracle", {}):
            raise ImportProblem(f"LC {number} check {record['name']!r} {record['problem']}: needs an `oracle` or a `drop`")
    for name, oracle in entry.get("oracle", {}).items():
        record = next((r for r in records if r["name"] == name), None)
        if record is None:
            raise ImportProblem(f"LC {number} oracle names no check {name!r}")
        # pylearn checks a property here (e.g. "all valid and different"), so the expected answer comes from the
        # override's brute-force oracle, never from the worked solution.
        record["expected"] = oracle(*copy.deepcopy(record["calls"][0]))
    import inspect
    fn_params = list(inspect.signature(solution).parameters)
    signature, method, params = lc_signature(entry, fn_params)
    challenge_id = f"lc-{number}-{slugify(doc['title'])}"
    grading = entry.get("grading")
    contract = grading_contract({"grading": grading} if grading else {})

    def graded(actual, expected, inputs, where):
        ok, why = grade_answer(contract, jsonable(actual), jsonable(expected), inputs, None)
        if not ok:
            raise ImportProblem(f"LC {number} {where}: the worked solution fails under {contract['comparator']}: {why}")

    # Public Run cases: the statement's examples, then the replay case.
    def case_input(record):
        return {params[j]: v for j, v in enumerate(record["calls"][0])}

    run, shown_examples = [], []
    if entry.get("examples") == "checks":
        # The docstring's examples are multi-line or use shorthand names: show pylearn's own "example: ..." checks
        # (the same inputs, Royce's expected values) LeetCode's way, with the check's wording as the explanation.
        example_rows = [example_override({"args": case_input(r), "expected": r["expected"], "why": r["name"].partition(": ")[2]}, params)
                        for r in records if r["name"].startswith("example")]
        if not example_rows:
            raise ImportProblem(f"LC {number}: examples = 'checks', but pylearn has no 'example: ...' checks")
    elif "examples" in entry:
        example_rows = [example_override(x, params) for x in entry["examples"]]
    else:
        example_rows = [parse_example(line, fn_params) for line in doc["examples"]]
    for i, (inputs, expected, shown) in enumerate(example_rows, 1):
        inputs = {params[j]: v for j, v in enumerate(inputs.values())}
        if entry.get("cast") == "float" and isinstance(expected, int) and not isinstance(expected, bool):
            expected = float(expected)
        graded(solution(*copy.deepcopy(list(inputs.values()))), expected, inputs, f"example {i}")
        run.append({"id": f"example-{i}", "input": jsonable(inputs), "expected": jsonable(expected)})
        shown_examples.append(shown)

    for record in records:
        if not record["direct"] and entry.get("wrapper") != "reviewed":
            raise ImportProblem(f"LC {number} check {record['name']!r}: pylearn wraps solve; review it and set wrapper")
        if record["name"] not in entry.get("shrink", {}):
            raw = solution(*copy.deepcopy(record["calls"][0])) if "(" in record["name"] and record["name"].rsplit("(", 1)[0].strip() in entry.get("split", {}) else record["raw"]
            graded(raw, record["expected"], jsonable(case_input(record)), f"check {record['name']!r}")

    code = solution_code(solution_source, solution.__name__, signature, entry.get("args"))
    entrypoint = f"Solution().{method}"

    def replay_events(case: dict) -> int | None:
        """How many events the reference's traced replay of this case has (None if it does not pass)."""
        result = run_submission(code, [case], quest_id=challenge_id, entrypoint=entrypoint, mode="run", replay_test=case,
                                contract=contract, imports=IMPORTS)
        return len(result["replay"]["events"]) if result["replay"] and result["replay"]["passed"] else None

    def watchable(case: dict) -> bool:
        events = replay_events(case)
        return events is not None and events <= MAX_REPLAY_EVENTS

    # The replay case is the last Run case: the first small check whose replay fits the watchable cap, else the first
    # statement example that does (moved to the end of Run). `replay` names one instead.
    replay = None
    if (entry.get("replay") or "").startswith("example-"):
        run.append(run.pop([c["id"] for c in run].index(entry["replay"])))
    else:
        names = [entry["replay"]] if entry.get("replay") else [
            r["name"] for r in records if not r["name"].startswith("example")
            and len(json.dumps(case_input(r))) <= REPLAY_BYTES and jsonable(case_input(r)) not in [c["input"] for c in run]]
        for name in names:
            record = next((r for r in records if r["name"] == name), None)
            if record is None:
                raise ImportProblem(f"LC {number}: replay names no check {name!r}")
            case = {"id": slugify(name), "input": jsonable(case_input(record)), "expected": jsonable(record["expected"])}
            if entry.get("replay") or watchable(case):
                replay = record
                run.append(case)
                break
        else:
            fits = next((c for c in run if watchable(c)), None)
            if fits is None:
                raise ImportProblem(f"LC {number}: no small check or example replays in {MAX_REPLAY_EVENTS} events (set `replay`)")
            run.append(run.pop(run.index(fits)))
    events = replay_events(run[-1])
    if events is None or events > MAX_REPLAY_EVENTS:
        raise ImportProblem(f"LC {number}: the replay case {run[-1]['id']!r} has {events} events (cap {MAX_REPLAY_EVENTS})")

    hidden: list[tuple[str, str, str]] = []
    public_inputs = [c["input"] for c in run]
    for record in records:
        if record is replay:
            continue
        inputs = jsonable(case_input(record))
        if inputs in public_inputs:
            continue
        size = len(json.dumps(inputs))
        shrink = entry.get("shrink", {}).get(record["name"])
        if shrink:
            if set(shrink["args"]) != set(params):
                raise ImportProblem(f"LC {number} shrink {record['name']!r} must give {params}")
            values = {p: evaluate(shrink["args"][p]) for p in params}
            if len(json.dumps(values)) > MAX_CASE_BYTES:
                raise ImportProblem(f"LC {number} shrink {record['name']!r} is still over {MAX_CASE_BYTES} bytes")
            graded(solution(*copy.deepcopy([values[p] for p in params])), evaluate(shrink["expected"]), jsonable(values), f"shrunk {record['name']!r}")
            source = "{" + ", ".join(f"{json.dumps(p)}: {shrink['args'][p]}" for p in params) + "}"
            hidden.append((source, shrink["expected"], f"{record['name']} (smaller than pylearn's: {shrink['why']})"))
        elif size > MAX_CASE_BYTES:
            raise ImportProblem(f"LC {number} check {record['name']!r}: input is {size} bytes (cap {MAX_CASE_BYTES}); add a shrink")
        elif size > LITERAL_BYTES:
            found = check_call_expressions(problem, record["name"])
            if not found or not record["direct"] and record["check_args"] != record["calls"][0] \
                    or record["name"] in entry.get("oracle", {}):
                # pylearn builds this input in its wrapper (text.split(), ...): no expression gives solve's argument.
                hidden.append((render(inputs), render(jsonable(record["expected"])), record["name"]))
                continue
            arg_sources, expected_source = found
            try:
                rebuilt = [evaluate(a) for a in arg_sources], evaluate(expected_source)
            except NameError:  # built with a seeded random.Random or a helper: no builtins-only expression
                hidden.append((render(inputs), render(jsonable(record["expected"])), record["name"]))
                continue
            if rebuilt[0] != list(record["check_args"]) or rebuilt[1] != record["expected"]:
                raise ImportProblem(f"LC {number} check {record['name']!r}: pylearn's expressions do not rebuild the recorded case")
            source = "{" + ", ".join(f"{json.dumps(p)}: {a}" for p, a in zip(params, arg_sources)) + "}"
            hidden.append((source, expected_source, record["name"]))
        else:
            hidden.append((render(inputs), render(jsonable(record["expected"])), record["name"]))
    if len(run) + len(hidden) > MAX_CASES:
        raise ImportProblem(f"LC {number}: {len(run) + len(hidden)} cases, over {MAX_CASES} per Submit")

    difficulty = entry["difficulty"]
    idea = sol_doc["Idea"]
    first, _, rest = idea.partition(". ")
    quest: dict[str, Any] = {
        "id": challenge_id, "order": 0, "title": doc["title"],
        "brief": entry.get("brief") or brief_of(doc["statement"]),
        # Public text: never the Idea (that is the solution explanation and the hints, which stay server-side).
        "learningGoal": learning_goal(overrides.PATTERNS[doc["pattern"]]["category"], sol_doc["time"]),
        "signature": signature, "entrypoint": entrypoint, "starterCode": signature + "\n        pass\n",
        "presentation": "interactive",
        "leetcode": {
            "number": number, "slug": entry.get("slug") or slugify(doc["title"]), "title": doc["title"], "difficulty": difficulty,
            "statement": [code_comparisons(p) for p in doc["statement"]], "examples": shown_examples,
            "constraints": [constraint_markup(c, params) for c in doc["constraints"]],
            "credit": overrides.CREDIT,
        },
        "hints": [
            {"id": "h1", "text": sentence(first), "cost": "free"},
            {"id": "h2", "text": " ".join(x for x in (sentence(rest) if rest else "", "The usual mistake: " + sol_doc["Usual mistake"][0].lower() + sol_doc["Usual mistake"][1:]) if x), "cost": "free"},
            {"id": "h3", "text": f"Time {sol_doc['time']}, space {sol_doc['space']}.", "cost": "free"},
        ],
        "solution": {"code": code, "explanation": sentence(idea),
                     "complexity": {"time": sol_doc["time"], "space": sol_doc["space"]}},
        "tests": {"run": run, "replayCaseId": run[-1]["id"]},
        "budget": {"enabled": False}, "unlock": {"requiresQuestIds": [], "requiresPassed": True},
        "rewards": overrides.REWARDS[difficulty], "difficulty": overrides.DIFFICULTY_LEVEL[difficulty],
    }
    if grading:
        quest["grading"] = grading
    renamed_text(quest, entry.get("args", {}))
    validate_presentation(quest, f"LC {number}")  # the projection script's own check, so bad text fails here
    return quest, hidden


def render(value: Any) -> str:
    """A Python literal for a JSON value (repr of the JSON round trip: dicts, lists, str, int, float, bool, None)."""
    return repr(value)


# --------------------------------------------------------------------------------------------------- writing files ---

def pack_for(pattern: str, quests: list[dict], sha: str) -> dict:
    meta = overrides.PATTERNS[pattern]
    first = quests[0]
    return {
        "schemaVersion": "quest-pack.v0", "id": meta["slug"], "slug": meta["slug"], "title": meta["category"],
        "status": "validated", "problemSet": {"category": meta["category"]},
        "metadata": {
            "displayName": f"{meta['category']} problem set",
            "shortDescription": f"{meta['category']} interview problems from pylearn by Royce Kim (MIT). Not part of a region: find them on the Quests page.",
            "difficulty": "medium",
            "sourceInspiredBy": f"LeetCode; statements, tests and hints from {overrides.PYLEARN_REPO} (MIT, (c) 2026 Royce Kim) at {sha[:7]}",
            "authors": ["Royce Kim (pylearn)", "Eric Weng", "Hermes"],
            "createdAt": "2026-12-26T00:00:00.000Z", "updatedAt": "2026-12-26T00:00:00.000Z",
            "category": meta["category"], "topic": meta["category"],
        },
        "concepts": meta["concepts"],
        "runtime": {"language": "python", "signature": first["signature"], "entrypoint": first["entrypoint"],
                    "importsAllowed": list(IMPORTS), "timeLimitMs": 2000, "timelineEventCap": 3000},
        "scene": {"type": "array", "renderer": "generic"},
        "rewards": {"xp": {"solutionAssistedMultiplier": 0.5}},
        "quests": quests,
    }


def hidden_module(pattern: str, cases: dict[str, list[tuple[str, str, str]]], sha: str) -> str:
    meta = overrides.PATTERNS[pattern]
    out = [f'"""Hidden Submit cases for the {meta["category"]} problem set ({meta["slug"]}). GENERATED: do not edit.',
           "",
           "Written by scripts/pylearn_import/import_pylearn.py from roycekim99/pylearn (MIT, (c) 2026 Royce Kim) at",
           f"{sha[:7]}: every pylearn check that is not a public Run case, with pylearn's hand-written expected values (an",
           "independent oracle: they come from the problem's tests, never from the reference solution). Large inputs are",
           "pylearn's own expressions, or a smaller version (noted on the case) where pylearn's is over the runner's size cap.",
           'Re-run the importer to change them; edit scripts/pylearn_import/overrides.py for anything hand-made."""',
           "from __future__ import annotations", "", "CASES = {"]
    for challenge_id, rows in cases.items():
        out.append(f"    {json.dumps(challenge_id)}: [")
        for source, expected, comment in rows:
            out.append(f"        # {comment}")
            out.append(f"        ({source}, {expected}),")
        out.append("    ],")
    out += ["}", "", "",
            "def hidden_cases(challenge_id: str, public_inputs: list[dict], rng) -> list[tuple[dict, object]]:",
            "    if challenge_id not in CASES:",
            f"        raise ValueError(f\"unknown {meta['slug']} challenge {{challenge_id}}\")",
            "    return [(dict(case), expected) for case, expected in CASES[challenge_id]]", ""]
    return "\n".join(out)


def import_pattern(src: Path, pattern: str, sha: str) -> dict[Path, str]:
    quests, cases = [], {}
    for problem in problem_files(src, pattern):
        built = build_problem(src, problem)
        if isinstance(built, str):
            print(f"skipped: {built}")
            continue
        quest, hidden = built
        quests.append(quest)
        cases[quest["id"]] = hidden
    quests.sort(key=lambda q: (q["difficulty"], q["leetcode"]["number"]))
    for order, quest in enumerate(quests, 1):
        quest["order"] = order
    meta = overrides.PATTERNS[pattern]
    pack = pack_for(pattern, quests, sha)
    return {
        ROOT / "content/server" / f"{meta['slug']}.json": json.dumps(pack, indent=2, ensure_ascii=False) + "\n",
        ROOT / "scripts/hidden_cases" / f"{meta['slug'].replace('-', '_')}.py": hidden_module(pattern, {q["id"]: cases[q["id"]] for q in quests}, sha),
        **synced_registries(pack),
    }


FIXTURE = ROOT / "runner/tests/fixtures/non-production-private-pack.json"
RUN_CONTRACT = ROOT / "lib/run-contract.ts"
PRIVATE_PACK = ROOT / "runner/private_pack.py"


def synced_registries(pack: dict) -> dict[Path, str]:
    """The CI fixture (public cases only) and the two challenge-id allowlists, updated for this pack. The pack must be
    registered already (docs/ADDING_A_REGION.md § Problem sets); this keeps its id lists in step with the import."""
    slug, ids = pack["slug"], [q["id"] for q in pack["quests"]]
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    entry = {"schemaVersion": "quest-private-pack.v1", "slug": slug,
             "runtime": {"timeLimitMs": pack["runtime"]["timeLimitMs"], "timelineEventCap": pack["runtime"]["timelineEventCap"],
                         "importsAllowed": pack["runtime"]["importsAllowed"]},
             "challenges": [{"id": q["id"], "entrypoint": q["entrypoint"], "budget": q["budget"], "signature": q["signature"],
                             **({"grading": q["grading"]} if "grading" in q else {}),
                             "tests": {"run": q["tests"]["run"], "submit": q["tests"]["run"], "replayCaseId": q["tests"]["replayCaseId"]}}
                            for q in pack["quests"]]}
    slugs = [p["slug"] for p in fixture["packs"]]
    if slug not in slugs:
        raise ImportProblem(f"{slug} is not registered yet: add it by hand once (docs/ADDING_A_REGION.md § Problem sets)")
    fixture["packs"][slugs.index(slug)] = entry
    contract = RUN_CONTRACT.read_text(encoding="utf-8")
    line = re.compile(rf'^(  "{re.escape(slug)}": )\[[^\]]*\](,?)$', re.M)
    if not line.search(contract):
        raise ImportProblem(f"{slug} is not in {RUN_CONTRACT.relative_to(ROOT)} PACK_CHALLENGE_IDS")
    contract = line.sub(lambda m: m.group(1) + "[" + ", ".join(json.dumps(i) for i in ids) + "]" + m.group(2), contract)
    private = PRIVATE_PACK.read_text(encoding="utf-8")
    block = re.compile(rf'^(    "{re.escape(slug)}": frozenset\(\{{\n)(?:        "[^"]+",\n)*(    \}}\),)$', re.M)
    if not block.search(private):
        raise ImportProblem(f"{slug} is not in {PRIVATE_PACK.relative_to(ROOT)} ALLOWED_PACKS")
    private = block.sub(lambda m: m.group(1) + "".join(f'        "{i}",\n' for i in ids) + m.group(2), private)
    return {FIXTURE: json.dumps(fixture, indent=2, ensure_ascii=False) + "\n", RUN_CONTRACT: contract, PRIVATE_PACK: private}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--src", type=Path, required=True, help="a pylearn checkout at overrides.PYLEARN_SHA")
    parser.add_argument("--pattern", action="append", help="pylearn Pattern to import (default: every one in overrides.PATTERNS)")
    parser.add_argument("--check", action="store_true", help="write nothing; exit 1 if a file would change")
    args = parser.parse_args(argv)
    src = args.src.expanduser().resolve()
    sha = pylearn_sha(src)
    if not sha.startswith(overrides.PYLEARN_SHA):
        print(f"pylearn checkout is at {sha[:7]}, overrides.PYLEARN_SHA is {overrides.PYLEARN_SHA}", file=sys.stderr)
        return 2
    stale = []
    for pattern in args.pattern or list(overrides.PATTERNS):
        try:
            files = import_pattern(src, pattern, sha)
        except (ImportProblem, ValueError) as exc:
            print(f"{pattern}: {exc}", file=sys.stderr)
            return 1
        for path, text in files.items():
            old = path.read_text(encoding="utf-8") if path.exists() else None
            if old != text:
                stale.append(path)
                if not args.check:
                    path.write_text(text, encoding="utf-8")
            print(f"{'would change' if args.check and old != text else 'wrote' if old != text else 'unchanged'}: {path.relative_to(ROOT)}")
    return 1 if args.check and stale else 0


if __name__ == "__main__":
    raise SystemExit(main())
