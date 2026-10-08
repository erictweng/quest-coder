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
import json
import math
import sys
import time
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


def validate_public_source(source: str) -> None:
    """Block public-unsafe Python capabilities before compilation."""
    if len(source.encode("utf-8")) > 24_000:
        raise ValueError("source exceeds public size limit")
    tree = ast.parse(source, filename=USER_FILENAME)
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            raise ValueError("imports are disabled in the public runner")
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


def build_namespace(source: str) -> Dict[str, Any]:
    validate_public_source(source)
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
            "range": range,
            "reversed": reversed,
            "set": set,
            "str": str,
            "sum": sum,
            "tuple": tuple,
            "ValueError": ValueError,
            "IndexError": IndexError,
        },
    }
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
) -> Dict[str, Any]:
    """Execute submitted code on one input and report what it did.

    This function never sees the expected value: grading happens in the caller. With ``call_limit`` the player's
    functions may be called at most that many times; one call more stops the case with ``repeated_work``.
    """
    recorder = Recorder(enabled=trace, max_events=max_events)
    counter = CallCounter(limit=call_limit) if call_limit is not None else None
    started = time.time()
    actual: Any = None
    error: Optional[Dict[str, Any]] = None

    try:
        namespace = build_namespace(source)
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

        actual = make_jsonable(guarded_call(invoke, timeout_ms) if HAS_ALARM else invoke())
        if counter is not None and counter.tripped:  # the player's code caught the stop and carried on
            actual, error = None, counter.error()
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
    return {"actual": None, "error": {"kind": kind, "message": message}, "readCount": 0, "openedCount": 0, "callCount": 0, "events": [], "truncated": False, "durationMs": duration_ms, "memoryKb": 0}


def execute_case_isolated(
    source: str,
    inputs: Dict[str, Any],
    *,
    entrypoint: str,
    trace: bool,
    timeout_ms: int,
    max_events: int,
    call_limit: Optional[int] = None,
) -> Dict[str, Any]:
    """Run ``execute_case`` in a throwaway worker process.

    The worker gets the source and inputs only. It is killed if it outlives the
    in-process guard, and its output is treated as untrusted data.
    """
    payload: Dict[str, Any] = {"source": source, "inputs": inputs, "entrypoint": entrypoint, "trace": trace, "timeoutMs": timeout_ms, "maxEvents": max_events}
    if call_limit is not None:
        payload["callLimit"] = call_limit  # a count, never an expected value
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
    return {
        "actual": raw.get("actual"),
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
) -> Dict[str, Any]:
    """Execute one case and grade the outcome against the expected value."""
    expected = test.get("expected")
    inputs = test.get("input", {})
    # `call` budgets are enforced while the code runs (stopped at limit + 1); the others are counted, then compared.
    call_limit = budget_limit if budget_unit == "call" else None
    if skip_reason is not None:
        execution = _failed_execution("loop_guard", skip_reason)
    else:
        if isolate:
            execution = execute_case_isolated(source, inputs, entrypoint=entrypoint, trace=trace, timeout_ms=timeout_ms, max_events=max_events, call_limit=call_limit)
        else:
            # Same cleaning as the isolated path, so in-process runs (the browser's Run) have the identical shape.
            execution = _sanitize_execution(execute_case(source, inputs, entrypoint=entrypoint, trace=trace, timeout_ms=timeout_ms, max_events=max_events, call_limit=call_limit))

    error = execution["error"]
    actual = execution["actual"]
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
    elif actual != make_jsonable(expected):
        status = "wrong_answer"
    elif over_budget:
        status = "over_budget"
    else:
        status = "passed"

    events = execution["events"][:max_events]
    if trace and len(events) < max_events:
        outcome: Dict[str, Any] = {"kind": "outcome", "status": status, "message": error["message"] if error else status}
        if expected is not None:
            outcome["expected"] = make_jsonable(expected)
        if actual is not None:
            outcome["actual"] = actual
        outcome["i"] = outcome["t"] = len(events)
        events.append(outcome)

    return {
        "caseId": test.get("id", "case"),
        "status": status,
        "passed": status == "passed",
        "expected": make_jsonable(expected),
        "actual": actual,
        "error": error,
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
) -> Dict[str, Any]:
    """Run source against tests, then replay one case with tracing enabled.

    ``total_budget_ms`` bounds the whole submission, so a caller with its own
    deadline always gets a classified result back. Once a case hits the loop
    guard the remaining fast cases are reported as not run instead of each
    burning a full time limit.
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
    )

