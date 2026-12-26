"""CPython execution and grading engine for Quest Coder.

Submitted code is executed by ``execute_case`` and graded by ``run_one_case``.
With ``isolate=True`` (what the CLI uses) every case executes in a separate
worker process that receives only the source and the case inputs, so expected
values and the verdict never share an interpreter with submitted code.

The source checks and resource limits here are defense in depth. They are not
an OS isolation boundary; the runner service must still be deployed in a
locked-down container or microVM.
"""

from __future__ import annotations

import ast
import copy
import io
import json
import math
import re
import sys
import time
import tokenize
import traceback
from dataclasses import dataclass, field
from pathlib import Path
from types import FrameType
from typing import Any, Callable, Dict, Iterable, List as PyList, Optional, Set, Tuple

# The same engine runs on the server (CPython) and in the browser (Pyodide, for Run basic).
# The browser has no `resource`, no SIGALRM timer and no subprocesses, so those are optional:
# the server path is unchanged, and the browser stops runaway code with a tracer deadline instead.
try:
    import resource
except ImportError:  # Pyodide
    resource = None  # type: ignore[assignment]
try:
    import signal
except ImportError:  # pragma: no cover - every CPython has it
    signal = None  # type: ignore[assignment]

try:
    import subprocess

    from runner.bounded_subprocess import OutputLimitExceeded, run_bounded
except ImportError:  # the browser loads this file standalone and never isolates (public cases only)
    subprocess = None  # type: ignore[assignment]

HAS_ALARM = signal is not None and hasattr(signal, "setitimer") and hasattr(signal, "SIGALRM") and sys.platform != "emscripten"
DEADLINE_CHECK_EVERY = 256

USER_FILENAME = "<quest-user>"
WORKER_PATH = Path(__file__).resolve().parent / "case_worker.py"
WORKER_KILL_GRACE_MS = 500
MAX_WORKER_OUTPUT_BYTES = 2_000_000
MAX_WORKER_ERROR_BYTES = 64_000
# Larger integers cannot be converted to text on CPython 3.11+ and are never a correct answer here.
MAX_INT_BITS = 4096
EXECUTION_ERROR_KINDS = {"compile_error", "runtime_error", "loop_guard", "off_end_read", "repeated_work"}
# `call` budgets: how many times the player's own functions may be called on one case. Packs set `absoluteLimit`;
# this is only the fallback. Distinct argument tuples tracked for the "same value N times" count are capped so a
# huge search can't grow the tally without bound (calls past the cap are still counted).
DEFAULT_CALL_BUDGET = 10_000
MAX_TRACKED_CALL_KEYS = 4096
# Code objects that aren't a call the player wrote: comprehensions (frames before Python 3.12, inlined after) and
# the module body. Generator/coroutine frames fire a "call" event on every resume, so they are skipped as well.
_NOT_A_PLAYER_CALL_FLAGS = 0x20 | 0x80 | 0x200  # CO_GENERATOR | CO_COROUTINE | CO_ASYNC_GENERATOR
NOT_RUN_MESSAGE = "not run: the time limit was already used up by an earlier case"
BLOCKED_SOURCE_NAMES = {"open", "eval", "exec", "compile", "input", "globals", "locals", "vars", "dir", "getattr", "setattr", "delattr", "__import__"}
BLOCKED_ATTRIBUTE_ROOTS = {"os", "sys", "socket", "subprocess", "pathlib", "shutil"}
# Attributes that reach a frame, and through it real module globals (a library generator's gi_frame.f_globals has the
# full builtins). Never needed to solve a problem, so blocked by name like the dunders.
BLOCKED_ATTRIBUTES = {
    "gi_frame", "gi_code", "cr_frame", "cr_code", "ag_frame", "ag_code",
    "f_globals", "f_builtins", "f_locals", "f_back", "f_code", "tb_frame", "tb_next",
}
# Standard modules a pack may allow (runtime.importsAllowed; most packs allow none). Code never gets the real module:
# `import heapq` binds a stand-in that holds only these public names, so nothing reaches the module's own globals, sys
# or os. Every name is a C function or class, a constant, or plain Python with no generators; library generators
# (heapq.merge) are left out, and so is anything that looks attributes up by string (operator.attrgetter/methodcaller).
SAFE_MODULES: Dict[str, Tuple[str, ...]] = {
    "bisect": ("bisect", "bisect_left", "bisect_right", "insort", "insort_left", "insort_right"),
    "collections": ("Counter", "OrderedDict", "defaultdict", "deque", "namedtuple"),
    "functools": ("cache", "cmp_to_key", "lru_cache", "partial", "reduce"),
    "heapq": ("heapify", "heappop", "heappush", "heappushpop", "heapreplace", "nlargest", "nsmallest"),
    "itertools": (
        "accumulate", "chain", "combinations", "combinations_with_replacement", "count", "cycle", "dropwhile",
        "groupby", "islice", "pairwise", "permutations", "product", "repeat", "starmap", "takewhile", "zip_longest",
    ),
    "math": (
        "ceil", "comb", "copysign", "e", "exp", "fabs", "factorial", "floor", "gcd", "hypot", "inf", "isclose",
        "isinf", "isnan", "isqrt", "lcm", "log", "log10", "log2", "nan", "perm", "pi", "pow", "prod", "sqrt", "trunc",
    ),
    "operator": (
        "add", "and_", "eq", "floordiv", "ge", "gt", "itemgetter", "le", "lt", "mod", "mul", "ne", "neg", "or_", "pow",
        "sub", "truediv", "xor",
    ),
    "string": ("ascii_letters", "ascii_lowercase", "ascii_uppercase", "digits"),
    # LeetCode's signatures say `List[int]`; the names are no-op placeholders here, as without the import.
    "typing": ("Deque", "Dict", "List", "Optional", "Set", "Tuple"),
}
# Replays also record whole-number locals under ANY name (prev2/prev1, one/two...), so scenes can find the loop's
# values by behaviour instead of by a name list. Bounded per event: at most this many extra ints, each within what a
# browser number holds exactly (2**53 - 1); bigger ints are left out rather than rounded.
MAX_EXTRA_INT_VARS = 16
MAX_RECORDED_INT = 2**53 - 1
MAX_RECORDED_NAME_LENGTH = 32
# Whole-replay allowance for those extra ints, in JSON characters (`"name":value,`). A normal replay uses a few KB;
# a pathological one (16 long names on every one of 3,000 events) stops adding extra ints here instead of pushing the
# trace toward the worker's 2 MB output cap. TRACKED_NAMES are not counted against it.
MAX_EXTRA_INT_CHARS = 256_000
# Names recorded whatever their type (lists, dicts, pointers): the scenes look these up by name.
TRACKED_NAMES = {
    "a",
    "b",
    "i",
    "n",
    "ways",
    "dp",
    "memo",
    "l",
    "left",
    "lo",
    "low",
    "r",
    "right",
    "hi",
    "high",
    "mid",
    "m",
    "middle",
    "slow",
    "fast",
    "prev",
    "curr",
    "next",
    "target",
    # Forest of Patience · The Bet of Old Bramblehorn: the squirrel chain (acorns/rest), the Owl's forks (r, c) and the
    # root rows (row, j); memo and prev are above.
    "acorns",
    "rest",
    "c",
    "row",
    "j",
    # Tutorial Island · the Royal Joust: the player's scroll (a stack) and the call being handled, for the scroll scene.
    "scroll",
    "stack",
    "scores",
    "score_list",
    "record",
    "records",
    "points",
    "st",
    "res",
    "result",
    "ans",
    "call",
    "op",
    "operation",
    "score",
    "top",
    "second",
    # Tutorial Island · the Picky Dragon: the chest being counted and the richest so far.
    "richest",
    "total",
    "totals",
    "chest",
    "pouch",
    # Tutorial Island · Sir Wobblesworth: where he stands and the step being read.
    "x",
    "y",
    "step",
    "steps",
    "count",
    "letter",
    # Tutorial Island · the Masquerade Ball: the tally book, the mask being read, and what was found.
    "book",
    "mask",
    "masks",
    "word",
    "found",
    "g",
    # Tutorial Island · the Numerology Goblin: the number in the cauldron, the peeked digit and the running values.
    "num",
    "digit",
    "product",
    # Forest of Patience · Min Cost Climbing Stairs (LC 746): the thorn costs per step.
    "cost",
}

# Grading contracts. A challenge may declare `grading` in its pack (never in the request); absent means exact.
#   comparator  exact (default) | unordered_groups (groups in any order, items inside a group in any order) |
#               unordered_distinct (distinct answers in any order) | unordered_pair (two different indices, either
#               order) | group_partition (every person in exactly one group of the size they asked for; checked
#               against the input named by `sizesInput`, so any valid partition passes)
#   roundTrip   {encode, decode, input}: encode(input) in one process must return a str; decode(that str) runs in a
#               fresh process given only the str, and its result must equal the expected list exactly
#   forbid      ["division"]: `/`, `//`, `/=`, `//=` anywhere in the code blocks it before anything runs
# Every comparison is type-exact: True is not 1, 1 is not 1.0, a tuple is not a list.
COMPARATORS = ("exact", "unordered_groups", "unordered_distinct", "unordered_pair", "group_partition")
SOURCE_RULES = ("division",)
GRADING_KEYS = {"comparator", "sizesInput", "roundTrip", "forbid"}
ROUND_TRIP_KEYS = {"encode", "decode", "input"}
# The decoder's one argument is named like LeetCode 271's `decode(self, s)`.
ROUND_TRIP_DECODE_INPUT = "s"
ENTRYPOINT_PATTERN = re.compile(r"^(?:[A-Za-z_][A-Za-z0-9_]*\(\)\.)?[A-Za-z_][A-Za-z0-9_]*$")
EXACT_CONTRACT: Dict[str, Any] = {"comparator": "exact", "sizesInput": None, "roundTrip": None, "forbid": (), "returns": "any"}
SOURCE_BLOCKED_SCHEMA = "source_blocked.v1"
DIVISION_TOKENS = {"/", "//", "/=", "//="}


class RoundTripNeedsServer(ValueError):
    """A round-trip challenge asked to grade in one interpreter. Only the runner grades it (two fresh processes)."""


class RunnerTimeout(BaseException):
    """Raised when the wall-time guard fires.

    Derives from BaseException so a bare ``except Exception`` in submitted code
    cannot swallow the guard.
    """


class CallBudgetExceeded(BaseException):
    """Raised when the player's functions were called more often than the case's `call` budget allows.

    A BaseException for the same reason as RunnerTimeout. Code that swallows it anyway (a bare ``except:``) is still
    graded ``repeated_work``: the counter remembers that it tripped.
    """


@dataclass
class CallCounter:
    """Counts calls of the player's own functions on one case and which call (function + arguments) repeats most."""

    limit: int
    calls: int = 0
    tripped: bool = False
    tally: Dict[Tuple[Any, ...], int] = field(default_factory=dict)

    def on_call(self, frame: FrameType) -> None:
        code = frame.f_code
        if code.co_filename != USER_FILENAME or code.co_name.startswith("<") or code.co_flags & _NOT_A_PLAYER_CALL_FLAGS:
            return
        self.calls += 1
        key = call_key(frame)
        if key is not None and (key in self.tally or len(self.tally) < MAX_TRACKED_CALL_KEYS):
            self.tally[key] = self.tally.get(key, 0) + 1
        if self.calls > self.limit:
            self.tripped = True
            raise CallBudgetExceeded(f"more than {self.limit} calls")

    def most_repeated(self) -> Optional[Tuple[str, int]]:
        """The call made most often (first one wins a tie, so CPython and Pyodide agree) and how many times."""
        best: Optional[Tuple[Tuple[Any, ...], int]] = None
        for key, count in self.tally.items():
            if best is None or count > best[1]:
                best = (key, count)
        if best is None:
            return None
        fn, args = best[0][0], best[0][1:]
        shown = ", ".join("…" if arg is _SKIPPED_ARG else repr(arg) for arg in args)
        return f"{fn}({shown})"[:120], best[1]

    def error(self) -> Dict[str, Any]:
        error: Dict[str, Any] = {"kind": "repeated_work", "calls": self.calls, "limit": self.limit}
        repeated = self.most_repeated()
        if repeated is not None and repeated[1] > 1:
            error["repeatedCall"], error["repeatedCount"] = repeated
            error["message"] = f"{repeated[0]} was worked out {repeated[1]:,} times; stopped after {self.calls:,} calls (limit {self.limit:,})."
        else:
            error["message"] = f"Stopped after {self.calls:,} function calls (limit {self.limit:,})."
        return error


class _Skipped:
    def __repr__(self) -> str:
        return "…"


_SKIPPED_ARG = _Skipped()
_KEY_TYPES = (int, str, bool, float, type(None))


def call_key(frame: FrameType) -> Optional[Tuple[Any, ...]]:
    """(function name, *arguments) for the repeat tally. `self` is left out; lists, dicts and other objects show as
    "…" (a memo dict passed along doesn't make two calls different). None when nothing comparable is left."""
    code = frame.f_code
    count = code.co_argcount + code.co_kwonlyargcount + (1 if code.co_flags & 0x04 else 0)  # + *args
    local = frame.f_locals
    args: PyList[Any] = []
    for name in code.co_varnames[:count]:
        if name == "self":
            continue
        value = local.get(name)
        if isinstance(value, tuple) and len(value) <= 8 and all(isinstance(item, _KEY_TYPES) for item in value):
            args.append(value)
        elif isinstance(value, _KEY_TYPES) and not (isinstance(value, str) and len(value) > 64):
            args.append(value)
        else:
            args.append(_SKIPPED_ARG)
    if args and all(arg is _SKIPPED_ARG for arg in args):
        return None
    return (code.co_name, *args)


def call_budget_tracer(counter: CallCounter, inner: Optional[Callable[[FrameType, str, Any], Any]] = None) -> Callable[[FrameType, str, Any], Any]:
    """Counts player calls on "call" events. Without an inner tracer it asks for no line events (cheap); with one it
    forwards every event, so replays and the browser's deadline checks keep working."""

    def tracer(frame: FrameType, event: str, arg: Any):
        if event == "call":
            counter.on_call(frame)
        if inner is None:
            return None
        inner(frame, event, arg)
        return tracer

    return tracer


class DummySubscriptable:
    def __getitem__(self, _item: Any) -> "DummySubscriptable":
        return self


class ListNode:
    def __init__(self, val: int = 0, next: Optional["ListNode"] = None, recorder: Optional["Recorder"] = None, node_id: Optional[str] = None):
        object.__setattr__(self, "_val", val)
        object.__setattr__(self, "_next", next)
        object.__setattr__(self, "_recorder", recorder)
        object.__setattr__(self, "_node_id", node_id or f"node-{id(self)}")

    @property
    def val(self) -> int:
        recorder = object.__getattribute__(self, "_recorder")
        if recorder:
            recorder.node_read(object.__getattribute__(self, "_node_id"), "val", object.__getattribute__(self, "_val"))
        return object.__getattribute__(self, "_val")

    @val.setter
    def val(self, value: int) -> None:
        object.__setattr__(self, "_val", value)

    @property
    def next(self) -> Optional["ListNode"]:
        recorder = object.__getattribute__(self, "_recorder")
        nxt = object.__getattribute__(self, "_next")
        if recorder:
            recorder.node_read(object.__getattribute__(self, "_node_id"), "next", node_to_list(nxt, limit=20) if nxt else None)
        return nxt

    @next.setter
    def next(self, value: Optional["ListNode"]) -> None:
        object.__setattr__(self, "_next", value)


@dataclass
class Recorder:
    enabled: bool
    max_events: int = 3000
    events: PyList[Dict[str, Any]] = field(default_factory=list)
    read_count: int = 0
    # Distinct (list, index) pairs read: "chests opened" for array_open budgets. Re-reading is free.
    opened: Set[Tuple[str, int]] = field(default_factory=set)
    off_end_read: Optional[Dict[str, Any]] = None
    # What's left of the extra-int allowance for this replay (see MAX_EXTRA_INT_CHARS).
    extra_int_chars: int = 0

    def __post_init__(self) -> None:
        self.extra_int_chars = MAX_EXTRA_INT_CHARS

    @property
    def truncated(self) -> bool:
        return len(self.events) >= self.max_events

    @property
    def full(self) -> bool:
        return not self.enabled or len(self.events) >= self.max_events

    def add(self, event: Dict[str, Any]) -> None:
        if not self.enabled or len(self.events) >= self.max_events:
            return
        event = dict(event)
        event.setdefault("i", len(self.events))
        event.setdefault("t", len(self.events))
        self.events.append(event)

    def snapshot(self, frame: Optional[FrameType]) -> Dict[str, Any]:
        """Variables for one event; nothing when the recorder is off or already full (the event would be dropped)."""
        if frame is None or self.full:
            return {}
        values, used = capture_vars_counted(frame, self.extra_int_chars)
        self.extra_int_chars -= used
        return values

    def line(self, frame: FrameType) -> None:
        if self.full:
            return
        self.add({"kind": "line", "line": frame.f_lineno, "vars": self.snapshot(frame)})

    def read(self, name: str, index: int, value: Any = None, off_end: bool = False) -> None:
        self.read_count += 1
        if not off_end:
            self.opened.add((name, index))
            if self.full:
                # The counts above are all a budget needs. Without this, an untraced `matrix[r][c]` walk converted the
                # whole row to JSON on every read (an event nobody keeps), so a column walk cost rows x columns x n.
                # Off-end reads always continue: the error classification needs `off_end_read`.
                return
        frame = first_user_frame()
        event: Dict[str, Any] = {
            "kind": "read",
            "line": frame.f_lineno if frame else None,
            "ref": {"structure": "array", "name": name, "index": index},
            "readCount": self.read_count,
            "openedCount": len(self.opened),
            "offEnd": off_end,
            # Variables only matter to a traced replay; untraced cases (every hidden case) skip the frame walk.
            "vars": self.snapshot(frame),
        }
        if not off_end:
            event["value"] = make_jsonable(value)
        else:
            self.off_end_read = event
        self.add(event)

    def node_read(self, node_id: str, field: str, value: Any = None) -> None:
        self.read_count += 1
        frame = first_user_frame()
        self.add({
            "kind": "read",
            "line": frame.f_lineno if frame else None,
            "ref": {"structure": "linked_list", "name": "list", "nodeId": node_id, "field": field},
            "value": make_jsonable(value),
            "readCount": self.read_count,
            "vars": self.snapshot(frame),
        })


class CountingList:
    """List wrapper that counts algorithm reads for budget enforcement."""

    def __init__(self, values: Iterable[Any], recorder: Recorder, name: str = "nums"):
        self._values = list(values)
        self._recorder = recorder
        self._name = name

    def __len__(self) -> int:
        return len(self._values)

    def __getitem__(self, index: Any) -> Any:
        if isinstance(index, slice):
            result = self._values[index]
            start, stop, step = index.indices(len(self._values))
            for i in range(start, stop, step):
                self._recorder.read(self._name, i, self._values[i])
            return result
        if index < 0:
            normalized = len(self._values) + index
        else:
            normalized = index
        if normalized < 0 or normalized >= len(self._values):
            self._recorder.read(self._name, int(index), off_end=True)
            raise IndexError("list index out of range")
        value = self._values[index]
        self._recorder.read(self._name, int(index), value)
        return value

    def __iter__(self):
        for i, value in enumerate(self._values):
            self._recorder.read(self._name, i, value)
            yield value

    def __contains__(self, item: Any) -> bool:
        for i, value in enumerate(self._values):
            self._recorder.read(self._name, i, value)
            if value == item:
                return True
        return False

    def index(self, item: Any) -> int:
        for i, value in enumerate(self._values):
            self._recorder.read(self._name, i, value)
            if value == item:
                return i
        raise ValueError(f"{item!r} is not in list")

    def count(self, item: Any) -> int:
        total = 0
        for i, value in enumerate(self._values):
            self._recorder.read(self._name, i, value)
            if value == item:
                total += 1
        return total

    # Writing works like a plain list (Tutorial Island's scroll quests append and pop the list they're given).
    # Writes aren't reads, so they never cost budget; reading the result back still counts.
    def append(self, value: Any) -> None:
        self._values.append(value)

    def extend(self, values: Iterable[Any]) -> None:
        self._values.extend(values.raw() if isinstance(values, CountingList) else values)

    def insert(self, index: int, value: Any) -> None:
        self._values.insert(index, value)

    def pop(self, index: int = -1) -> Any:
        return self._values.pop(index)

    def remove(self, value: Any) -> None:
        self._values.remove(value)

    def clear(self) -> None:
        self._values.clear()

    def reverse(self) -> None:
        self._values.reverse()

    def sort(self, *, key: Any = None, reverse: bool = False) -> None:
        self._values.sort(key=key, reverse=reverse)

    def copy(self) -> PyList[Any]:
        return list(self._values)

    def __setitem__(self, index: Any, value: Any) -> None:
        self._values[index] = value

    def __delitem__(self, index: Any) -> None:
        del self._values[index]

    def __add__(self, other: Any) -> PyList[Any]:
        return list(self._values) + (other.raw() if isinstance(other, CountingList) else list(other))

    def __radd__(self, other: Any) -> PyList[Any]:
        return list(other) + list(self._values)

    def __iadd__(self, other: Any) -> "CountingList":
        self.extend(other)
        return self

    def __eq__(self, other: Any) -> bool:
        return self._values == (other.raw() if isinstance(other, CountingList) else other)

    __hash__ = None  # type: ignore[assignment]  # unhashable, like a list

    def raw(self) -> PyList[Any]:
        return list(self._values)

    def __repr__(self) -> str:
        return repr(self._values)


def make_jsonable(value: Any) -> Any:
    if isinstance(value, CountingList):
        return value.raw()
    if isinstance(value, ListNode):
        return node_to_list(value)
    if isinstance(value, float) and not math.isfinite(value):
        # JSON has no inf/nan; show them as text so the result stays valid JSON.
        return repr(value)
    if isinstance(value, int) and not isinstance(value, bool) and value.bit_length() > MAX_INT_BITS:
        return f"<integer with {value.bit_length()} bits>"
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if isinstance(value, (list, tuple)):
        return [make_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {str(k): make_jsonable(v) for k, v in value.items()}
    return repr(value)


_TYPE_WORDS = {bool: "a bool (True/False)", int: "an int", float: "a float", str: "a str", list: "a list", dict: "a dict", type(None): "None"}


def _type_word(value: Any) -> str:
    return _TYPE_WORDS.get(type(value)) or f"a {type(value).__name__}"


def _annotation_shape(node: ast.AST) -> Any:
    """Container shape of one return annotation: "any", ["list", item], ["dict", value], ["tuple", [items]],
    ["tuple*", item] (tuple[int, ...]) or ["union", [shapes]]. Only tuples need it (see return_shape)."""
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        return ["union", [_annotation_shape(node.left), _annotation_shape(node.right)]]
    base = node.value if isinstance(node, ast.Subscript) else node
    name = base.id if isinstance(base, ast.Name) else base.attr if isinstance(base, ast.Attribute) else None
    name = name.lower() if isinstance(name, str) else None
    args: PyList[ast.AST] = []
    if isinstance(node, ast.Subscript):
        inner = node.slice
        inner = getattr(inner, "value", inner) if type(inner).__name__ == "Index" else inner  # Python 3.8
        args = list(inner.elts) if isinstance(inner, ast.Tuple) else [inner]
    if name == "tuple":
        if not args:
            return ["tuple*", "any"]
        if len(args) == 2 and isinstance(args[1], ast.Constant) and args[1].value is Ellipsis:
            return ["tuple*", _annotation_shape(args[0])]
        return ["tuple", [_annotation_shape(arg) for arg in args]]
    if name == "list" and args:
        return ["list", _annotation_shape(args[0])]
    if name == "dict" and len(args) == 2:
        return ["dict", _annotation_shape(args[1])]
    if name == "optional" and args:
        return ["union", [_annotation_shape(args[0]), "any"]]
    if name == "union":
        return ["union", [_annotation_shape(arg) for arg in args]]
    return "any"


def _has_tuple(shape: Any) -> bool:
    if not isinstance(shape, list):
        return False
    kind, part = shape
    if kind in ("tuple", "tuple*"):
        return True
    if kind == "union":
        return any(_has_tuple(option) for option in part)
    return _has_tuple(part)


def return_shape(challenge: Dict[str, Any]) -> Any:
    """Where the pack's own signature promises a tuple (`-> tuple[int, int]`), or "any".

    JSON writes a tuple as a list, so the expected value alone can't say which one the quest wants. The signature
    already does: there a tuple is required (and a list is wrong); everywhere else a tuple is wrong. Signatures without
    a tuple change nothing. Public data, so it may go to the worker.
    """
    signature = challenge.get("signature")
    if not isinstance(signature, str) or "->" not in signature:
        return "any"
    text = signature.rsplit("->", 1)[1].strip().rstrip(":").strip()
    try:
        shape = _annotation_shape(ast.parse(text, mode="eval").body)
    except SyntaxError:
        return "any"
    return shape if _has_tuple(shape) else "any"


def exact_type_issue(value: Any, shape: Any = "any") -> Optional[str]:
    """Why the raw return value is not a plain JSON value, or None when it is.

    Plain means exactly bool, int, float, str, None, list and dict with str keys, all the way down (the input list
    the runner handed in counts as a list), with a tuple exactly where ``shape`` (return_shape) promises one.
    make_jsonable erases the difference between a tuple and a list (and turns sets, objects and non-finite floats
    into text), so this runs on the raw value in the process that produced it, before serialization. Call it only
    after make_jsonable succeeded: that rules out cyclic values.
    """
    stack: PyList[Tuple[Any, bool, Any]] = [(value, True, shape)]
    while stack:
        item, top, want = stack.pop()
        kind = type(item)
        where = "the answer is" if top else "an item inside the answer is"
        want_kind = want[0] if isinstance(want, list) else "any"
        if want_kind == "union":
            if not any(exact_type_issue(item, option) is None for option in want[1]):
                return exact_type_issue(item, want[1][0])
            continue
        if want_kind in ("tuple", "tuple*"):
            if kind is tuple:
                items = want[1] if want_kind == "tuple" else []
                stack.extend((inner, False, items[index] if index < len(items) else (want[1] if want_kind == "tuple*" else "any")) for index, inner in enumerate(item))
                continue
            if kind is list or isinstance(item, CountingList):
                return f"{where} a list, but this quest wants a tuple"
        item_shape = want[1] if want_kind in ("list", "dict") else "any"
        if isinstance(item, CountingList):
            stack.extend((inner, False, item_shape) for inner in item.raw())
        elif kind is list:
            stack.extend((inner, False, item_shape) for inner in item)
        elif kind is dict:
            for key, inner in item.items():
                if type(key) is not str:
                    return f"a dict key inside the answer is {_type_word(key)}, not a str"
                stack.append((inner, False, item_shape))
        elif kind is float:
            if not math.isfinite(item):
                return f"{where} {item!r}, which has no exact value"
        elif kind is int:
            if item.bit_length() > MAX_INT_BITS:
                return f"{where} an int too large to check"
        elif kind not in (bool, str, type(None)):
            return f"{where} {_type_word(item)}"
    return None


def strict_equal(actual: Any, expected: Any) -> bool:
    """`actual == expected` with exact types at every level: True != 1, 1 != 1.0, and dicts/lists compare deeply."""
    if type(actual) is not type(expected):
        return False
    if type(actual) is list:
        return len(actual) == len(expected) and all(strict_equal(a, e) for a, e in zip(actual, expected))
    if type(actual) is dict:
        return actual.keys() == expected.keys() and all(strict_equal(actual[key], expected[key]) for key in actual)
    return actual == expected


def _type_difference(actual: Any, expected: Any) -> Optional[Tuple[Any, Any]]:
    """The first pair of values with equal value but different type, for a "right value, wrong type" note."""
    if type(actual) is not type(expected):
        return actual, expected
    if type(actual) is list:
        for a, e in zip(actual, expected):
            found = _type_difference(a, e)
            if found:
                return found
    if type(actual) is dict:
        for key in actual:
            if key in expected:
                found = _type_difference(actual[key], expected[key])
                if found:
                    return found
    return None


def _value_key(value: Any) -> str:
    """Canonical text for a plain JSON value; keeps True, 1 and 1.0 apart (json writes true, 1, 1.0)."""
    return json.dumps(value, sort_keys=True, ensure_ascii=False)


def _item_type_note(actual_items: Iterable[Any], expected_items: Iterable[Any]) -> Optional[str]:
    """For an any-order answer: an item that equals an expected one only by value (True for 1, 1.0 for 1)."""
    wanted = list(expected_items)
    keys = {_value_key(item) for item in wanted}
    for item in actual_items:
        if _value_key(item) in keys:
            continue
        twin = next((want for want in wanted if want == item and type(want) is not type(item)), None)
        if twin is not None:
            return f"Right value, wrong type: the answer has {_type_word(item)} where this quest wants {_type_word(twin)}."
    return None


def _compare_exact(actual: Any, expected: Any, _inputs: Dict[str, Any], _contract: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    if strict_equal(actual, expected):
        return True, None
    if actual == expected:
        found = _type_difference(actual, expected)
        if found:
            return False, f"Right value, wrong type: the answer has {_type_word(found[0])} where this quest wants {_type_word(found[1])}."
    return False, None


def _compare_unordered_groups(actual: Any, expected: Any, _inputs: Dict[str, Any], _contract: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    """Same groups, any group order, any order inside a group. Sorting canonical keys keeps it O(n log n)."""
    if type(actual) is not list:
        return False, f"The answer must be a list of groups, not {_type_word(actual)}."
    groups = []
    for group in actual:
        if type(group) is not list:
            return False, f"Every group must be a list, not {_type_word(group)}."
        groups.append(tuple(sorted(_value_key(item) for item in group)))
    wanted = sorted(tuple(sorted(_value_key(item) for item in group)) for group in expected)
    if sorted(groups) == wanted:
        return True, None
    return False, _item_type_note((item for group in actual for item in group), (item for group in expected for item in group))


def _compare_unordered_distinct(actual: Any, expected: Any, _inputs: Dict[str, Any], _contract: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    if type(actual) is not list:
        return False, f"The answer must be a list, not {_type_word(actual)}."
    keys = [_value_key(item) for item in actual]
    if len(set(keys)) != len(keys):
        return False, "The same answer appears more than once."
    if sorted(keys) == sorted(_value_key(item) for item in expected):
        return True, None
    return False, _item_type_note(actual, expected)


def _compare_unordered_pair(actual: Any, expected: Any, _inputs: Dict[str, Any], _contract: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    if type(actual) is not list or len(actual) != 2:
        return False, "The answer must be a list of exactly two indices."
    if any(type(index) is not int for index in actual):
        return False, "Both indices must be ints."
    if actual[0] == actual[1]:
        return False, "The two indices must be different."
    return sorted(actual) == sorted(expected), None


def _compare_group_partition(actual: Any, _expected: Any, inputs: Dict[str, Any], contract: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    """LeetCode 1282: every person 0..n-1 in exactly one non-empty group whose size is the size they asked for.
    Checked against the input, so any valid grouping passes; the expected value is only one witness."""
    sizes = inputs[contract["sizesInput"]]
    if type(actual) is not list:
        return False, f"The answer must be a list of groups, not {_type_word(actual)}."
    placed: Set[int] = set()
    for group in actual:
        if type(group) is not list or not group:
            return False, "Every group must be a non-empty list."
        for person in group:
            if type(person) is not int:
                return False, f"Every person must be an int, not {_type_word(person)}."
            if not 0 <= person < len(sizes):
                return False, f"{person} is not one of the people (0 to {len(sizes) - 1})."
            if person in placed:
                return False, f"Person {person} is in more than one group."
            placed.add(person)
            if sizes[person] != len(group):
                return False, f"Person {person} asked for a group of {sizes[person]} but is in a group of {len(group)}."
    if len(placed) != len(sizes):
        return False, f"{len(sizes) - len(placed)} of the people are not in any group."
    return True, None


COMPARE = {
    "exact": _compare_exact,
    "unordered_groups": _compare_unordered_groups,
    "unordered_distinct": _compare_unordered_distinct,
    "unordered_pair": _compare_unordered_pair,
    "group_partition": _compare_group_partition,
}


def grade_answer(contract: Dict[str, Any], actual: Any, expected: Any, inputs: Dict[str, Any], type_issue: Optional[str]) -> Tuple[bool, Optional[str]]:
    """(passed, note). Runs in the trusted grader on the worker's JSON answer plus the worker's raw-type report."""
    if type_issue is not None:
        return False, f"Wrong type: {type_issue}."
    if contract["roundTrip"] is not None:
        if type(actual) is not list:
            return False, f"decode must return a list of str, not {_type_word(actual)}."
        odd = next((item for item in actual if type(item) is not str), None)
        if odd is not None or any(type(item) is not str for item in actual):
            return False, f"decode must return a list of str; one item is {_type_word(odd)}."
    return COMPARE[contract["comparator"]](actual, expected, inputs, contract)


def grading_contract(challenge: Dict[str, Any]) -> Dict[str, Any]:
    """The challenge's validated `grading` contract (see COMPARATORS). Raises ValueError on anything unknown, so a
    malformed pack fails closed instead of silently grading exactly."""
    raw = challenge.get("grading")
    if raw is None:
        return {**EXACT_CONTRACT, "returns": return_shape(challenge)}
    if not isinstance(raw, dict):
        raise ValueError("grading must be an object")
    unknown = set(raw) - GRADING_KEYS
    if unknown:
        raise ValueError(f"grading has an unknown field: {sorted(unknown)[0]}")
    comparator = raw.get("comparator", "exact")
    if comparator not in COMPARATORS:
        raise ValueError(f"grading.comparator must be one of {', '.join(COMPARATORS)}")
    sizes_input = raw.get("sizesInput")
    if comparator == "group_partition":
        if not isinstance(sizes_input, str) or not sizes_input.isidentifier():
            raise ValueError("grading.sizesInput must name the group-size input for group_partition")
    elif sizes_input is not None:
        raise ValueError("grading.sizesInput is only for group_partition")
    round_trip = raw.get("roundTrip")
    if round_trip is not None:
        if not isinstance(round_trip, dict) or set(round_trip) != ROUND_TRIP_KEYS:
            raise ValueError("grading.roundTrip needs exactly encode, decode and input")
        for key in ("encode", "decode"):
            if not isinstance(round_trip[key], str) or not ENTRYPOINT_PATTERN.match(round_trip[key]):
                raise ValueError(f"grading.roundTrip.{key} must be an entrypoint like Codec().{key}")
        if not isinstance(round_trip["input"], str) or not round_trip["input"].isidentifier() or round_trip["input"] == ROUND_TRIP_DECODE_INPUT:
            raise ValueError(f"grading.roundTrip.input must name the encoder's input (not {ROUND_TRIP_DECODE_INPUT!r})")
        if comparator != "exact":
            raise ValueError("grading.roundTrip compares the decoded list exactly; leave comparator out")
        if challenge.get("entrypoint") != round_trip["encode"]:
            raise ValueError("grading.roundTrip.encode must be the challenge entrypoint")
        round_trip = {key: round_trip[key] for key in ("encode", "decode", "input")}
    forbid = raw.get("forbid", [])
    if not isinstance(forbid, list) or any(rule not in SOURCE_RULES for rule in forbid) or len(set(forbid)) != len(forbid):
        raise ValueError(f"grading.forbid must list distinct rules from: {', '.join(SOURCE_RULES)}")
    # A round trip checks its own types (encode -> str, decode -> list of str); the signature names only encode.
    returns = "any" if round_trip is not None else return_shape(challenge)
    return {"comparator": comparator, "sizesInput": sizes_input, "roundTrip": round_trip, "forbid": tuple(forbid), "returns": returns}


def contract_case_problem(contract: Dict[str, Any], case: Dict[str, Any]) -> Optional[str]:
    """Pack check: why this case's expected value can't be graded under the contract, or None. The expected value must
    itself pass (so it is well-formed: a real pair, distinct answers, a valid partition...)."""
    inputs = case.get("input")
    expected = case.get("expected")
    if not isinstance(inputs, dict):
        return "input must be an object"
    if exact_type_issue(expected) is not None:
        return "expected must be plain JSON"
    if contract["comparator"] == "group_partition":
        sizes = inputs.get(contract["sizesInput"])
        if type(sizes) is not list or any(type(size) is not int for size in sizes):
            return f"input {contract['sizesInput']} must be a list of ints"
    if contract["comparator"] in ("unordered_groups", "unordered_distinct", "unordered_pair") and type(expected) is not list:
        return "expected must be a list"
    if contract["comparator"] == "unordered_groups" and any(type(group) is not list for group in expected):
        return "expected must be a list of lists"
    round_trip = contract["roundTrip"]
    if round_trip is not None:
        original = inputs.get(round_trip["input"])
        if set(inputs) != {round_trip["input"]} or not strict_equal(original, expected):
            return f"a round trip's expected value must equal input {round_trip['input']} (its only input)"
    passed, note = grade_answer(contract, copy.deepcopy(expected), expected, inputs, None)
    return None if passed else (note or "the expected value does not pass its own comparator")


def _char_col(line_text: str, byte_offset: int) -> int:
    """AST columns are UTF-8 byte offsets; the editor counts characters."""
    return len(line_text.encode("utf-8")[:byte_offset].decode("utf-8", errors="ignore"))


def source_block(source: str, contract: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """The challenge's source rule this code breaks, before ANY of it runs (module-level code included), or None.

    `forbid: ["division"]` blocks the `/`, `//`, `/=` and `//=` operators anywhere in executable code: dead branches,
    helpers and f-string expressions too. Slashes in strings, comments and docstrings are not operators and pass. Code
    that doesn't parse is left to the normal compile_error path. Columns are 1-based UTF-16 code units (the editor's
    JavaScript string positions: `é` is 1, `😀` is 2), endCol exclusive; AST byte offsets are converted.
    """
    if "division" not in contract["forbid"]:
        return None
    try:
        tree = ast.parse(source, filename=USER_FILENAME)
    except (SyntaxError, ValueError):
        return None
    hits = []
    for node in ast.walk(tree):
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Div, ast.FloorDiv)):
            hits.append((node, node.left, node.right))
        elif isinstance(node, ast.AugAssign) and isinstance(node.op, (ast.Div, ast.FloorDiv)):
            hits.append((node, node.target, node.value))
    if not hits:
        return None
    lines = re.split(r"\r\n|\r|\n", source)

    def where(line: int, byte_col: int) -> Tuple[int, int]:
        return line, _char_col(lines[line - 1], byte_col) if 0 < line <= len(lines) else byte_col

    # The operator token itself, for an exact underline. Tokens skip strings and comments by construction.
    operators: PyList[Tuple[Tuple[int, int], Tuple[int, int], str]] = []
    try:
        for token in tokenize.generate_tokens(io.StringIO(source).readline):
            if token.type == tokenize.OP and token.string in DIVISION_TOKENS:
                operators.append((token.start, token.end, token.string))
    except (tokenize.TokenError, IndentationError, SyntaxError):
        operators = []
    spans = []
    for node, left, right in hits:
        after = where(left.end_lineno, left.end_col_offset)
        before = where(right.lineno, right.col_offset)
        token = next(((start, end, text) for start, end, text in operators if after <= (start[0], start[1]) < before), None)
        if token is not None:
            (line, col), (end_line, end_col), text = token
        else:  # inside an f-string before Python 3.12 there are no operator tokens: underline the expression
            (line, col), (end_line, end_col) = where(node.lineno, node.col_offset), where(node.end_lineno, node.end_col_offset)
            text = "//" if isinstance(node.op, ast.FloorDiv) else "/"
            text += "=" if isinstance(node, ast.AugAssign) else ""
        spans.append((line, col, end_line, end_col, text))
    line, col, end_line, end_col, text = min(spans)

    def utf16(at_line: int, char_col: int) -> int:
        """Editor columns count UTF-16 code units, like JavaScript strings (an emoji such as 😀 is 2)."""
        line_text = lines[at_line - 1] if 0 < at_line <= len(lines) else ""
        return len(line_text[:char_col].encode("utf-16-le")) // 2

    return {
        "code": "division_forbidden",
        "message": f"No dividing on this quest: `{text}` on line {line}. Nothing ran and no attempt was used.",
        "line": line,
        "col": utf16(line, col) + 1,
        "endLine": end_line,
        "endCol": utf16(end_line, end_col) + 1,
    }


SOURCE_CHECK_SCHEMA = "source_check.v1"


def check_source(source: str, challenge: Dict[str, Any]) -> Dict[str, Any]:
    """Only the challenge's source rules, nothing executed (the party boss checks a Submit before it counts): the
    `source_blocked` reply, or `source_ok`."""
    block = source_block(source, grading_contract(challenge))
    if block is not None:
        return source_blocked_result(challenge["id"], "check", block)
    return {"schemaVersion": SOURCE_CHECK_SCHEMA, "kind": "source_ok", "questId": challenge["id"], "executed": False}


def source_blocked_result(quest_id: str, mode: str, block: Dict[str, Any]) -> Dict[str, Any]:
    """The reply for blocked code: not a timeline and not an attempt. Nothing executed, so it carries no cases."""
    return {
        "schemaVersion": SOURCE_BLOCKED_SCHEMA,
        "kind": "source_blocked",
        "questId": quest_id,
        "language": "python",
        "status": "source_blocked",
        "passed": False,
        "executed": False,
        "attemptDelta": 0,
        "mode": mode,
        "block": block,
        "cases": [],
        "replay": None,
    }


def list_to_nodes(values: PyList[Any], recorder: Recorder, prefix: str = "node", cycle_pos: Optional[int] = None) -> Optional[ListNode]:
    nodes = [ListNode(value, None, recorder, f"{prefix}-{index}") for index, value in enumerate(values)]
    for left, right in zip(nodes, nodes[1:]):
        object.__setattr__(left, "_next", right)
    if nodes and cycle_pos is not None and 0 <= cycle_pos < len(nodes):
        object.__setattr__(nodes[-1], "_next", nodes[cycle_pos])
    return nodes[0] if nodes else None


def node_to_list(node: Optional[ListNode], limit: int = 100) -> PyList[Any]:
    values: PyList[Any] = []
    seen: set[int] = set()
    current = node
    while current is not None and len(values) < limit:
        identity = id(current)
        if identity in seen:
            values.append("cycle")
            break
        seen.add(identity)
        values.append(object.__getattribute__(current, "_val"))
        current = object.__getattribute__(current, "_next")
    return values


def _recordable_int(name: str, value: Any) -> bool:
    """A plain whole number in one of the player's own local names (any name: `prev2`, `one`, `x`...).

    bool is an int subclass but never a count; private/dunder names, very long names and values a browser can't hold
    exactly are left out. Lists, dicts, functions, classes and modules are never picked up this way (only
    TRACKED_NAMES records those).
    """
    return (
        type(value) is int
        and -MAX_RECORDED_INT <= value <= MAX_RECORDED_INT
        and not name.startswith("_")
        and len(name) <= MAX_RECORDED_NAME_LENGTH
        and name.isidentifier()
        and name != "self"
    )


def capture_vars_counted(frame: FrameType, extra_chars_left: int) -> Tuple[Dict[str, Any], int]:
    """The variables a replay event carries, and how much of the extra-int allowance they used.

    Every TRACKED_NAMES local (lists, dicts, pointers the scenes know by name), plus up to MAX_EXTRA_INT_VARS other
    whole-number locals so a scene can follow the player's own names. Extra ints are taken in the code object's own
    variable order (parameters first, then locals as the compiler numbered them), which is the same on CPython 3.11 and
    Pyodide, so the browser and the runner record the same names. Once a replay has spent its allowance
    (``extra_chars_left``) only TRACKED_NAMES are recorded, so the extra ints can never blow up a trace.

    Only the replay case is traced (the recorder is off for every other case), and the frame only ever holds the
    player's own values: the expected answer never reaches the executing process.
    """
    local_values = frame.f_locals
    values: Dict[str, Any] = {}
    for name, value in local_values.items():
        if name in TRACKED_NAMES:
            values[name] = make_jsonable(value)
    extra = 0
    used = 0
    code = frame.f_code
    for name in (*code.co_varnames, *code.co_cellvars, *code.co_freevars):
        if extra >= MAX_EXTRA_INT_VARS:
            break
        if name in values or name in TRACKED_NAMES or name not in local_values:
            continue
        value = local_values[name]
        if not _recordable_int(name, value):
            continue
        cost = len(name) + len(str(value)) + 4  # "name":value, in JSON
        if used + cost > extra_chars_left:
            break
        values[name] = value
        used += cost
        extra += 1
    return values, used


def capture_vars(frame: Optional[FrameType]) -> Dict[str, Any]:
    """One event's variables with a fresh allowance (see capture_vars_counted)."""
    if frame is None:
        return {}
    return capture_vars_counted(frame, MAX_EXTRA_INT_CHARS)[0]


def first_user_frame() -> Optional[FrameType]:
    frame = sys._getframe()
    while frame:
        if frame.f_code.co_filename == USER_FILENAME:
            return frame
        frame = frame.f_back
    return None


def trace_factory(recorder: Recorder) -> Callable[[FrameType, str, Any], Any]:
    """Records each executed user line, plus call/return around user functions.

    Call and return events let a replay draw recursion honestly: which call made which,
    and what each one returned. A frame that exits by raising records ``raised`` instead
    of a value.
    """
    raising: set[int] = set()

    def tracer(frame: FrameType, event: str, arg: Any):
        if frame.f_code.co_filename != USER_FILENAME:
            return tracer
        if event == "line":
            recorder.line(frame)
        elif event == "call":
            recorder.add({"kind": "call", "line": frame.f_lineno, "fn": frame.f_code.co_name, "vars": recorder.snapshot(frame)})
        elif event == "exception":
            raising.add(id(frame))
        elif event == "return":
            if id(frame) in raising:
                raising.discard(id(frame))
                recorder.add({"kind": "return", "line": frame.f_lineno, "fn": frame.f_code.co_name, "raised": True})
            else:
                recorder.add({"kind": "return", "line": frame.f_lineno, "fn": frame.f_code.co_name, "value": make_jsonable(arg)})
        return tracer

    return tracer


def _timeout_handler(_signum: int, _frame: Optional[FrameType]) -> None:
    raise RunnerTimeout("execution exceeded wall-time guard")


def guarded_call(fn: Callable[[], Any], timeout_ms: int) -> Any:
    old_handler = signal.getsignal(signal.SIGALRM)
    signal.signal(signal.SIGALRM, _timeout_handler)
    signal.setitimer(signal.ITIMER_REAL, timeout_ms / 1000)
    try:
        return fn()
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, old_handler)


def deadline_tracer(timeout_ms: int, inner: Optional[Callable[[FrameType, str, Any], Any]] = None) -> Callable[[FrameType, str, Any], Any]:
    """No SIGALRM (browser): check the clock every few hundred traced events and stop with RunnerTimeout.

    Code stuck inside one builtin call (e.g. ``sum(range(10**12))``) emits no events; the browser
    worker's hard timeout covers that by terminating the worker.
    """
    deadline = time.monotonic() + timeout_ms / 1000
    ticks = [0]

    def tracer(frame: FrameType, event: str, arg: Any):
        ticks[0] += 1
        if ticks[0] % DEADLINE_CHECK_EVERY == 0 and time.monotonic() > deadline:
            raise RunnerTimeout("execution exceeded wall-time guard")
        if inner is not None:
            inner(frame, event, arg)
        return tracer

    return tracer


def allowed_imports(names: Iterable[str]) -> Tuple[str, ...]:
    """A pack's runtime.importsAllowed, checked against SAFE_MODULES (a name outside it is a pack error, not ignored)."""
    out = tuple(names)
    unknown = sorted(set(out) - set(SAFE_MODULES))
    if unknown:
        raise ValueError(f"importsAllowed has modules the runner does not offer: {unknown}")
    return out


def _import_problem(module: str, imports: Tuple[str, ...]) -> str:
    if not imports:
        return "imports are disabled in the public runner"
    return f"import {module} is not available here (you can import {', '.join(sorted(imports))})"


def validate_public_source(source: str, imports: Tuple[str, ...] = ()) -> None:
    """Block public-unsafe Python capabilities before compilation. ``imports``: the modules this pack allows."""
    if len(source.encode("utf-8")) > 24_000:
        raise ValueError("source exceeds public size limit")
    tree = ast.parse(source, filename=USER_FILENAME)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name not in imports:
                    raise ValueError(_import_problem(alias.name, imports))
        if isinstance(node, ast.ImportFrom):
            if node.level or node.module not in imports:
                raise ValueError(_import_problem("." * node.level + (node.module or ""), imports))
            for alias in node.names:
                if alias.name not in SAFE_MODULES[node.module]:
                    raise ValueError(f"{node.module}.{alias.name} is not available here")
        if isinstance(node, ast.Attribute) and node.attr in BLOCKED_ATTRIBUTES:
            raise ValueError(f"{node.attr} access is disabled in the public runner")
        if isinstance(node, ast.Name) and node.id in BLOCKED_SOURCE_NAMES:
            raise ValueError(f"{node.id} is disabled in the public runner")
        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise ValueError("dunder attribute access is disabled in the public runner")
        if isinstance(node, ast.Name) and node.id in BLOCKED_ATTRIBUTE_ROOTS:
            raise ValueError(f"{node.id} access is disabled in the public runner")


def apply_resource_limits(timeout_ms: int) -> None:
    """Best-effort per-process CPU and memory guard for local CPython."""
    if resource is None:
        return
    cpu_seconds = math.ceil(timeout_ms / 1000) + 2
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds + 1))
    except (ValueError, OSError):
        pass
    try:
        memory_bytes = 256 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (memory_bytes, memory_bytes))
    except (ValueError, OSError):
        pass


def _stand_in(module: str) -> Any:
    """What `import <module>` binds: a plain object with the listed public names only (never the module itself)."""
    import importlib
    import types

    if module == "typing":
        return types.SimpleNamespace(**{name: DummySubscriptable() for name in SAFE_MODULES["typing"]})
    real = importlib.import_module(module)
    return types.SimpleNamespace(**{name: getattr(real, name) for name in SAFE_MODULES[module] if hasattr(real, name)})


def _safe_importer(imports: Tuple[str, ...]) -> Callable[..., Any]:
    stand_ins: Dict[str, Any] = {}

    def safe_import(name: str, globals: Any = None, locals: Any = None, fromlist: Any = (), level: int = 0) -> Any:
        if level or name not in imports:
            raise ImportError(_import_problem(name, imports))
        if name not in stand_ins:
            stand_ins[name] = _stand_in(name)
        return stand_ins[name]

    return safe_import


def build_namespace(source: str, imports: Tuple[str, ...] = ()) -> Dict[str, Any]:
    validate_public_source(source, imports)
    namespace: Dict[str, Any] = {
        "List": DummySubscriptable(),
        "Optional": DummySubscriptable(),
        "ListNode": ListNode,
        "__name__": "quest_user_submission",
        "__builtins__": {
            "__build_class__": __build_class__,
            "abs": abs,
            "all": all,
            "any": any,
            "bool": bool,
            "dict": dict,
            "enumerate": enumerate,
            "float": float,
            "int": int,
            "len": len,
            "list": list,
            "max": max,
            "min": min,
            "ord": ord,
            "range": range,
            "reversed": reversed,
            "set": set,
            "sorted": sorted,
            "str": str,
            "sum": sum,
            "tuple": tuple,
            "zip": zip,
            "ValueError": ValueError,
            "IndexError": IndexError,
            # Everyday LeetCode builtins (pure functions of their arguments; nothing reaches the interpreter).
            "bin": bin,
            "chr": chr,
            "divmod": divmod,
            "filter": filter,
            "frozenset": frozenset,
            "isinstance": isinstance,
            "iter": iter,
            "map": map,
            "next": next,
            "pow": pow,
            "round": round,
            "KeyError": KeyError,
            "StopIteration": StopIteration,
        },
    }
    if imports:
        namespace["__builtins__"]["__import__"] = _safe_importer(imports)
    compiled = compile(source, USER_FILENAME, "exec")
    exec(compiled, namespace)
    return namespace


def resolve_entrypoint(namespace: Dict[str, Any], entrypoint: str) -> Callable[..., Any]:
    if entrypoint == "Solution().search":
        return namespace["Solution"]().search
    value = namespace
    current: Any = value
    for part in entrypoint.split("."):
        if part.endswith("()"):
            current = current[part[:-2]]() if isinstance(current, dict) else getattr(current, part[:-2])()
        else:
            current = current[part] if isinstance(current, dict) else getattr(current, part)
    return current


def wrap_inputs(inputs: Dict[str, Any], recorder: Recorder) -> Dict[str, Any]:
    wrapped: Dict[str, Any] = {}
    for name, value in inputs.items():
        if name == "pos":
            continue
        if name in {"head", "list1", "list2"} and isinstance(value, list):
            cycle_pos = inputs.get("pos") if name == "head" and isinstance(inputs.get("pos"), int) else None
            wrapped[name] = list_to_nodes(value, recorder, name, cycle_pos)
        elif isinstance(value, list):
            wrapped[name] = CountingList(value, recorder, name)
        else:
            wrapped[name] = copy.deepcopy(value)
    return wrapped


def replay_input_from_test(test: Dict[str, Any]) -> Dict[str, Any]:
    inputs = test.get("input", {})
    if "head" in inputs or "list1" in inputs or "list2" in inputs:
        values = inputs.get("head", inputs.get("list1", []))
        return {
            "structure": "linked_list",
            "values": make_jsonable(values),
            "target": make_jsonable(inputs.get("pos")),
            "expectedIndex": make_jsonable(test.get("expected")),
        }
    values = inputs.get("nums", [])
    return {
        "structure": "array",
        "values": make_jsonable(values),
        "target": make_jsonable(inputs.get("target")),
        "expectedIndex": make_jsonable(test.get("expected")),
    }


def _span(line: Optional[int], start: Optional[int], end: Optional[int], end_line: Optional[int]) -> Dict[str, Any]:
    """Error position for the editor: 1-based `line`, 1-based `col`, exclusive 1-based `endCol` (same line only)."""
    where: Dict[str, Any] = {"line": line}
    if line is None or start is None or start < 1:
        return where
    where["col"] = start
    if end is not None and end > start and (end_line is None or end_line == line):
        where["endCol"] = end
    return where


def syntax_error_position(exc: SyntaxError) -> Dict[str, Any]:
    """Where Python points for a syntax error (offsets are already 1-based)."""
    return _span(exc.lineno, exc.offset, getattr(exc, "end_offset", None), getattr(exc, "end_lineno", None))


def user_error_position(exc: BaseException) -> Dict[str, Any]:
    """The innermost frame of the user's code in the traceback, with the failing expression's columns (Python 3.11+)."""
    for entry in reversed(traceback.extract_tb(exc.__traceback__)):
        if entry.filename == USER_FILENAME:
            col = getattr(entry, "colno", None)
            end = getattr(entry, "end_colno", None)
            return _span(entry.lineno, col + 1 if col is not None else None, end + 1 if end is not None else None, getattr(entry, "end_lineno", None))
    return {"line": None}


def execute_case(
    source: str,
    inputs: Dict[str, Any],
    *,
    entrypoint: str,
    trace: bool,
    timeout_ms: int,
    max_events: int,
    call_limit: Optional[int] = None,
    returns: Any = "any",
    imports: Tuple[str, ...] = (),
) -> Dict[str, Any]:
    """Execute submitted code on one input and report what it did.

    This function never sees the expected value: grading happens in the caller. With ``call_limit`` the player's
    functions may be called at most that many times; one call more stops the case with ``repeated_work``.
    ``typeIssue`` reports a raw return value that JSON would change (a tuple, a set, an object...), checked here
    because the caller only ever sees the JSON.
    """
    recorder = Recorder(enabled=trace, max_events=max_events)
    counter = CallCounter(limit=call_limit) if call_limit is not None else None
    started = time.time()
    actual: Any = None
    type_issue: Optional[str] = None
    error: Optional[Dict[str, Any]] = None

    try:
        namespace = build_namespace(source, imports)
        fn = resolve_entrypoint(namespace, entrypoint)
        arg_values = list(wrap_inputs(inputs, recorder).values())

        tracer = trace_factory(recorder) if trace else None
        if counter is not None:
            tracer = call_budget_tracer(counter, tracer)
        if not HAS_ALARM:
            tracer = deadline_tracer(timeout_ms, tracer)

        def invoke() -> Any:
            if tracer is not None:
                sys.settrace(tracer)
            try:
                return fn(*arg_values)
            finally:
                if tracer is not None:
                    sys.settrace(None)

        raw = guarded_call(invoke, timeout_ms) if HAS_ALARM else invoke()
        actual = make_jsonable(raw)
        type_issue = exact_type_issue(raw, returns)
        if counter is not None and counter.tripped:  # the player's code caught the stop and carried on
            actual, type_issue, error = None, None, counter.error()
    except SyntaxError as exc:
        error = {"kind": "compile_error", "message": exc.msg, **syntax_error_position(exc)}
    except CallBudgetExceeded:
        error = counter.error() if counter is not None else {"kind": "repeated_work", "message": "too many calls"}
    except RunnerTimeout as exc:
        # A swallowed call-budget stop that then ran into the time guard is still repeated work.
        error = counter.error() if counter is not None and counter.tripped else {"kind": "loop_guard", "message": str(exc)}
    except Exception as exc:  # noqa: BLE001 - runner must classify arbitrary user errors.
        where = user_error_position(exc)
        if counter is not None and counter.tripped:
            error = counter.error()
        elif recorder.off_end_read is not None or isinstance(exc, IndexError):
            read_line = recorder.off_end_read.get("line") if recorder.off_end_read else None
            if read_line is not None and read_line != where.get("line"):
                where = {"line": read_line}
            error = {"kind": "off_end_read", "message": str(exc), **where}
        else:
            error = {"kind": "runtime_error", "message": f"{type(exc).__name__}: {exc}", **where}
    finally:
        sys.settrace(None)

    return {
        "actual": actual,
        "typeIssue": type_issue,
        "error": error,
        "readCount": recorder.read_count,
        "openedCount": len(recorder.opened),
        "callCount": counter.calls if counter is not None else 0,
        "events": recorder.events,
        "truncated": recorder.truncated,
        "durationMs": int((time.time() - started) * 1000),
        "memoryKb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss if resource is not None else 0,
    }


def _failed_execution(kind: str, message: str, duration_ms: int = 0) -> Dict[str, Any]:
    return {"actual": None, "typeIssue": None, "error": {"kind": kind, "message": message}, "readCount": 0, "openedCount": 0, "callCount": 0, "events": [], "truncated": False, "durationMs": duration_ms, "memoryKb": 0}


def execute_case_isolated(
    source: str,
    inputs: Dict[str, Any],
    *,
    entrypoint: str,
    trace: bool,
    timeout_ms: int,
    max_events: int,
    call_limit: Optional[int] = None,
    returns: Any = "any",
    imports: Tuple[str, ...] = (),
) -> Dict[str, Any]:
    """Run ``execute_case`` in a throwaway worker process.

    The worker gets the source and inputs only. It is killed if it outlives the
    in-process guard, and its output is treated as untrusted data.
    """
    payload: Dict[str, Any] = {"source": source, "inputs": inputs, "entrypoint": entrypoint, "trace": trace, "timeoutMs": timeout_ms, "maxEvents": max_events}
    if call_limit is not None:
        payload["callLimit"] = call_limit  # a count, never an expected value
    if returns != "any":
        payload["returns"] = returns  # from the public signature, never from an expected value
    if imports:
        payload["imports"] = list(imports)  # the pack's importsAllowed (module names, already checked)
    request = json.dumps(payload)
    started = time.time()
    try:
        proc = run_bounded(
            [sys.executable, str(WORKER_PATH)],
            input_bytes=request.encode(),
            timeout=(timeout_ms + WORKER_KILL_GRACE_MS) / 1000,
            stdout_limit=MAX_WORKER_OUTPUT_BYTES,
            stderr_limit=MAX_WORKER_ERROR_BYTES,
            env={"PATH": "/usr/bin:/bin", "PYTHONSAFEPATH": "1", "PYTHONDONTWRITEBYTECODE": "1"},
        )
    except subprocess.TimeoutExpired:
        return _failed_execution("loop_guard", "execution exceeded wall-time guard", int((time.time() - started) * 1000))
    except OutputLimitExceeded:
        return _failed_execution("runtime_error", "execution produced too much output", int((time.time() - started) * 1000))
    duration_ms = int((time.time() - started) * 1000)
    if proc.returncode != 0:
        return _failed_execution("runtime_error", "execution stopped: the program exceeded its memory or CPU limit", duration_ms)
    try:
        return _sanitize_execution(json.loads(proc.stdout.decode("utf-8"), parse_constant=_reject_constant))
    except (ValueError, TypeError, KeyError):
        return _failed_execution("runtime_error", "execution produced an unreadable result", duration_ms)


def _reject_constant(name: str) -> Any:
    raise ValueError(f"non-standard JSON constant {name}")


def _sanitize_execution(raw: Any) -> Dict[str, Any]:
    """Coerce worker output into the execute_case shape without trusting it."""
    if not isinstance(raw, dict):
        raise ValueError("worker result must be an object")
    error = raw.get("error")
    if error is not None:
        if not isinstance(error, dict):
            raise ValueError("worker error must be an object")
        kind = error.get("kind")
        line = error.get("line")
        col = error.get("col")
        end_col = error.get("endCol")
        clean = {
            "kind": kind if kind in EXECUTION_ERROR_KINDS else "runtime_error",
            "message": str(error.get("message", ""))[:2000],
            "line": line if isinstance(line, int) and not isinstance(line, bool) else None,
        }
        # Columns for the editor squiggle: positive ints on a known line only, end after start.
        if clean["line"] is not None and isinstance(col, int) and not isinstance(col, bool) and 0 < col <= 10_000:
            clean["col"] = col
            if isinstance(end_col, int) and not isinstance(end_col, bool) and col < end_col <= 10_000:
                clean["endCol"] = end_col
        if clean["kind"] == "repeated_work":
            # The counts the combat log shows ("worked out the same value N times").
            for key in ("calls", "limit", "repeatedCount"):
                value = error.get(key)
                if isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 10**9:
                    clean[key] = value
            if isinstance(error.get("repeatedCall"), str):
                clean["repeatedCall"] = error["repeatedCall"][:120]
        error = clean
    events = raw.get("events")
    type_issue = raw.get("typeIssue")
    if type_issue is not None and not isinstance(type_issue, str):
        raise ValueError("worker typeIssue must be text")
    return {
        "actual": raw.get("actual"),
        # Untrusted text, shown only next to this player's own answer; the answer's value is still compared in the parent.
        "typeIssue": type_issue[:300] if type_issue is not None else None,
        "error": error,
        "readCount": int(raw.get("readCount", 0)),
        "openedCount": int(raw.get("openedCount", 0)),
        "callCount": int(raw.get("callCount", 0)),
        "events": [event for event in events if isinstance(event, dict)] if isinstance(events, list) else [],
        "truncated": bool(raw.get("truncated")),
        "durationMs": int(raw.get("durationMs", 0)),
        "memoryKb": int(raw.get("memoryKb", 0)),
    }


def run_one_case(
    source: str,
    test: Dict[str, Any],
    *,
    entrypoint: str,
    trace: bool,
    budget_limit: Optional[int],
    timeout_ms: int,
    max_events: int,
    isolate: bool = False,
    skip_reason: Optional[str] = None,
    budget_unit: str = "array_read",
    contract: Optional[Dict[str, Any]] = None,
    time_left_ms: Optional[Callable[[], Optional[int]]] = None,
    imports: Tuple[str, ...] = (),
) -> Dict[str, Any]:
    """Execute one case and grade the outcome against the expected value (with the challenge's grading contract).

    ``time_left_ms`` (from run_submission) gives a round trip's second phase what is left of the submission deadline.
    """
    contract = contract or EXACT_CONTRACT
    expected = test.get("expected")
    inputs = test.get("input", {})
    # `call` budgets are enforced while the code runs (stopped at limit + 1); the others are counted, then compared.
    call_limit = budget_limit if budget_unit == "call" else None
    # An input-driven comparator reads the trusted input; in one interpreter (the browser) keep a copy the code can't touch.
    grading_inputs = copy.deepcopy(inputs) if contract["comparator"] == "group_partition" and not isolate else inputs

    def run(case_inputs: Dict[str, Any], case_entrypoint: str, limit_ms: int, returns: Any = "any") -> Dict[str, Any]:
        options = dict(entrypoint=case_entrypoint, trace=trace, timeout_ms=limit_ms, max_events=max_events, call_limit=call_limit, returns=returns, imports=imports)
        if isolate:
            return execute_case_isolated(source, case_inputs, **options)
        # Same cleaning as the isolated path, so in-process runs (the browser's Run) have the identical shape.
        return _sanitize_execution(execute_case(source, case_inputs, **options))

    if skip_reason is not None:
        execution = _failed_execution("loop_guard", skip_reason)
    elif contract["roundTrip"] is not None:
        if not isolate:
            # Encode and decode must run in two fresh processes; one interpreter (the browser) can't promise that.
            raise RoundTripNeedsServer("a round trip is graded only by the runner, in two fresh worker processes")
        execution = _run_round_trip(run, contract["roundTrip"], inputs, timeout_ms, max_events, time_left_ms)
    else:
        execution = run(inputs, entrypoint, timeout_ms, returns=contract.get("returns", "any"))

    error = execution["error"]
    actual = execution["actual"]
    note: Optional[str] = execution.get("note")
    if error is None and note is None:
        passed, note = grade_answer(contract, actual, expected, grading_inputs, execution["typeIssue"])
    else:
        passed = False
    # array_read: every nums[i] counts. array_open: each distinct index counts once (a lockpick per chest).
    # call: every call of the player's own functions counts.
    if budget_unit == "call":
        read_count = execution["callCount"]
        over_budget = error is not None and error["kind"] == "repeated_work"
    else:
        read_count = execution["openedCount"] if budget_unit == "array_open" else execution["readCount"]
        over_budget = budget_limit is not None and read_count > budget_limit
    if error is not None:
        status = error["kind"]
    elif not passed:
        status = "wrong_answer"
    elif over_budget:
        status = "over_budget"
    else:
        status = "passed"

    events = execution["events"][:max_events]
    if trace and len(events) < max_events:
        message = error["message"] if error else (note if status == "wrong_answer" and note else status)
        outcome: Dict[str, Any] = {"kind": "outcome", "status": status, "message": message}
        if expected is not None:
            outcome["expected"] = make_jsonable(expected)
        if actual is not None:
            outcome["actual"] = actual
        outcome["i"] = outcome["t"] = len(events)
        events.append(outcome)

    case: Dict[str, Any] = {
        "caseId": test.get("id", "case"),
        "status": status,
        "passed": status == "passed",
        "expected": make_jsonable(expected),
        "actual": actual,
        "error": error,
    }
    if status == "wrong_answer" and note:
        case["mismatch"] = note  # why it is wrong beyond the values (a type, a duplicate, a missing person...)
    if execution.get("phase"):
        case["phase"] = execution["phase"]  # round trip: which call (encode/decode) the verdict is about
    case.update({
        "budget": {
            "enabled": budget_limit is not None,
            "limit": budget_limit,
            "used": read_count,
            "unit": budget_unit,
            "exceeded": over_budget,
        },
        "summary": {
            "durationMs": execution["durationMs"],
            "eventCount": len(events),
            "truncated": execution["truncated"] or len(events) >= max_events,
            "memoryKb": execution["memoryKb"],
        },
        "input": replay_input_from_test(test),
        "arguments": make_jsonable(inputs),
        "events": events,
    })
    return case


def _run_round_trip(
    run: Callable[..., Dict[str, Any]],
    round_trip: Dict[str, Any],
    inputs: Dict[str, Any],
    timeout_ms: int,
    max_events: int,
    time_left_ms: Optional[Callable[[], Optional[int]]],
) -> Dict[str, Any]:
    """encode in one worker process, then decode in a NEW worker process (only ever isolated: run_one_case refuses
    otherwise). The decoder gets only the encoded str: never the original list, the expected value or anything the
    encoder made. The parent (the caller) compares the decoded list."""
    original = inputs.get(round_trip["input"])
    encoded = run({round_trip["input"]: copy.deepcopy(original)}, round_trip["encode"], timeout_ms)
    encoded["phase"] = "encode"
    if encoded["error"] is not None:
        return encoded
    if encoded["typeIssue"] is not None or type(encoded["actual"]) is not str:
        issue = encoded["typeIssue"] or f"the answer is {_type_word(encoded['actual'])}"
        encoded["note"] = f"encode must return a str: {issue}. decode did not run."
        return encoded
    limit = time_left_ms() if time_left_ms is not None else timeout_ms
    if limit is None:
        skipped = _failed_execution("loop_guard", NOT_RUN_MESSAGE)
        skipped.update(phase="decode", durationMs=encoded["durationMs"])
        return skipped
    decoded = run({ROUND_TRIP_DECODE_INPUT: encoded["actual"]}, round_trip["decode"], min(limit, timeout_ms))
    events = list(encoded["events"])
    if events or decoded["events"]:
        events.append({"kind": "note", "message": "decode", "phase": "decode", "value": encoded["actual"][:4000]})
        events.extend(decoded["events"])
        events = [dict(event, i=index, t=index) for index, event in enumerate(events[:max_events])]
    return {
        **decoded,
        "phase": "decode",
        "readCount": encoded["readCount"] + decoded["readCount"],
        "openedCount": encoded["openedCount"] + decoded["openedCount"],
        "callCount": encoded["callCount"] + decoded["callCount"],
        "events": events,
        "truncated": encoded["truncated"] or decoded["truncated"] or len(events) >= max_events,
        "durationMs": encoded["durationMs"] + decoded["durationMs"],
        "memoryKb": max(encoded["memoryKb"], decoded["memoryKb"]),
    }


def choose_replay_case(cases: PyList[Dict[str, Any]], tests: PyList[Dict[str, Any]], replay_case_id: Optional[str] = None) -> int:
    if replay_case_id:
        for idx, test in enumerate(tests):
            if test.get("id") == replay_case_id:
                return idx
    for idx, case in enumerate(cases):
        if case["status"] != "passed":
            return idx
    return 0 if tests else -1


def run_submission(
    source: str,
    tests: PyList[Dict[str, Any]],
    *,
    quest_id: str = "quest",
    entrypoint: str = "Solution().search",
    budget_limit: Optional[int] = None,
    budget_unit: str = "array_read",
    budget_for: Optional[Callable[[Dict[str, Any]], Optional[int]]] = None,
    timeout_ms: int = 1000,
    max_events: int = 3000,
    mode: str = "submit",
    replay_test: Optional[Dict[str, Any]] = None,
    isolate: bool = False,
    total_budget_ms: Optional[int] = None,
    contract: Optional[Dict[str, Any]] = None,
    imports: Tuple[str, ...] = (),
) -> Dict[str, Any]:
    """Run source against tests, then replay one case with tracing enabled.

    ``total_budget_ms`` bounds the whole submission, so a caller with its own
    deadline always gets a classified result back. Once a case hits the loop
    guard the remaining fast cases are reported as not run instead of each
    burning a full time limit. A round trip's two phases share that one deadline.
    """
    started_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    deadline = None if total_budget_ms is None else time.monotonic() + total_budget_ms / 1000

    def case_timeout_ms() -> Optional[int]:
        """Time limit for the next case, or None when the total budget is spent."""
        if deadline is None:
            return timeout_ms
        remaining_ms = int((deadline - time.monotonic()) * 1000) - WORKER_KILL_GRACE_MS
        return min(timeout_ms, remaining_ms) if remaining_ms >= 50 else None

    def run_case(test: Dict[str, Any], trace: bool, skip_reason: Optional[str] = None) -> Dict[str, Any]:
        limit = case_timeout_ms()
        if limit is None and skip_reason is None:
            skip_reason = NOT_RUN_MESSAGE
        return run_one_case(
            source,
            test,
            entrypoint=entrypoint,
            trace=trace,
            budget_limit=budget_for(test) if budget_for is not None else budget_limit,
            budget_unit=budget_unit,
            timeout_ms=limit or timeout_ms,
            max_events=max_events,
            isolate=isolate,
            skip_reason=skip_reason,
            contract=contract,
            time_left_ms=case_timeout_ms,
            imports=imports,
        )

    fast_cases: PyList[Dict[str, Any]] = []
    guard_tripped = False
    for test in tests:
        case = run_case(test, trace=False, skip_reason=NOT_RUN_MESSAGE if guard_tripped else None)
        guard_tripped = guard_tripped or case["status"] == "loop_guard"
        fast_cases.append(case)

    # Submit that fails: replay the first case it failed on, so the player watches where it went wrong (the service
    # sends that one case unredacted). A syntax error never ran anything, so it keeps the usual replay case.
    failed_index = next((idx for idx, case in enumerate(fast_cases) if case["status"] != "passed"), None)
    replay_failed = mode == "submit" and failed_index is not None and fast_cases[failed_index]["status"] != "compile_error"
    if replay_failed:
        replay_source = tests[failed_index]
        replay_index = failed_index
    else:
        replay_source = replay_test or (tests[choose_replay_case(fast_cases, tests)] if tests else None)
        replay_index = choose_replay_case(fast_cases, tests, replay_source.get("id") if replay_source else None)
    replay_case = run_case(replay_source, trace=True) if replay_source is not None else None

    first_bad = next((case for case in fast_cases if case["status"] != "passed"), None)
    if first_bad:
        top_status = first_bad["status"]
    else:
        top_status = "passed" if fast_cases else "internal_error"

    return {
        "schemaVersion": "timeline.v0",
        "questId": quest_id,
        "language": "python",
        "status": top_status,
        "passed": top_status == "passed",
        "startedAt": started_at,
        "execution": {"passes": ["fast", "traced_replay"], "mode": mode, "suiteSize": len(tests), "replayCaseIndex": replay_index, "replayCaseId": replay_case.get("caseId") if replay_case else None, "replayFailed": replay_failed},
        "cases": fast_cases,
        "replay": replay_case,
        "limits": {"maxEvents": max_events, "maxDurationMs": timeout_ms, "maxReads": budget_limit},
    }


def default_rotated_budget(n: int) -> int:
    return 4 * math.ceil(math.log2(n + 1)) + 16


def default_open_budget(n: int) -> int:
    """Lockpicks for an array_open budget: enough for a one-pass binary search that also opens lo/hi."""
    return 2 * math.ceil(math.log2(n + 1)) + 2


# Budget rules and the challenge-level entry point, shared by the runner CLI (Run and Submit) and the browser (Run).
def budget_unit(challenge: dict[str, Any]) -> str:
    unit = challenge.get("budget", {}).get("unit")
    return unit if unit in {"array_open", "call"} else "array_read"


def budget_limit(challenge: dict[str, Any], tests: list[dict[str, Any]]) -> int | None:
    """One limit for the whole suite (array_read budgets), or per case for `call` budgets (each case may call the
    player's functions this many times)."""
    budget = challenge.get("budget", {})
    if not budget.get("enabled"):
        return None
    if "absoluteLimit" in budget:
        return int(budget["absoluteLimit"])
    if budget_unit(challenge) == "call":
        return DEFAULT_CALL_BUDGET
    max_n = max((len(test.get("input", {}).get("nums", [])) for test in tests), default=1)
    return default_rotated_budget(max_n)


def case_budget(challenge: dict[str, Any]):
    """array_open budgets are per case: a 12-chest vault gets fewer lockpicks than a 1,000-chest one."""
    budget = challenge.get("budget", {})
    if not budget.get("enabled") or budget_unit(challenge) != "array_open" or "absoluteLimit" in budget:
        return None
    return lambda test: default_open_budget(max(1, len(test.get("input", {}).get("nums", []))))


def run_challenge(
    source: str,
    challenge: Dict[str, Any],
    runtime: Dict[str, Any],
    tests: PyList[Dict[str, Any]],
    *,
    replay_test: Optional[Dict[str, Any]],
    mode: str,
    isolate: bool,
    total_budget_ms: Optional[int],
) -> Dict[str, Any]:
    """Grade one challenge from its trusted pack data. Code that breaks the challenge's source rule (`grading.forbid`)
    is blocked before anything runs: the reply is `source_blocked`, not a timeline, and costs no attempt."""
    contract = grading_contract(challenge)
    if contract["roundTrip"] is not None and not isolate:
        raise RoundTripNeedsServer("a round trip is graded only by the runner, in two fresh worker processes")
    block = source_block(source, contract)
    if block is not None:
        return source_blocked_result(challenge["id"], mode, block)
    return run_submission(
        source,
        tests,
        quest_id=challenge["id"],
        entrypoint=challenge["entrypoint"],
        budget_limit=budget_limit(challenge, tests),
        budget_unit=budget_unit(challenge),
        budget_for=case_budget(challenge),
        timeout_ms=int(runtime["timeLimitMs"]),
        max_events=int(runtime["timelineEventCap"]),
        mode=mode,
        replay_test=replay_test,
        isolate=isolate,
        total_budget_ms=total_budget_ms,
        contract=contract,
        imports=allowed_imports(runtime.get("importsAllowed") or ()),
    )

