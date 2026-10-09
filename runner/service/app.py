#!/usr/bin/env python3
"""Credential-protected Quest Coder runner gateway."""
from __future__ import annotations

import hmac
import json
import os
import secrets
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from runner.bounded_subprocess import OutputLimitExceeded, run_bounded
from runner.private_pack import PRIVATE_PACK_ENV, TEST_PACKS_ENV, allowed_packs, load_pack_dir, load_private_packs, pack_dir_path, region_pack_file, test_packs_enabled
from runner.service.request_body import RequestBodyError, RequestBodyTooLarge, read_bounded_body

TOKEN = os.environ.get("QUEST_CODER_RUNNER_TOKEN", "")
HOST = os.environ.get("QUEST_CODER_RUNNER_HOST", "127.0.0.1")
PORT = int(os.environ.get("QUEST_CODER_RUNNER_PORT", "8787"))
MAX_BODY = 24_000 + 1024
MAX_OUTPUT = 1_000_000
MAX_ERROR_OUTPUT = 64_000
# Backstop only: the CLI enforces its own 5.5s whole-submission deadline.
TIMEOUT_SECONDS = 7
HIDDEN_ERROR_MESSAGES = {
    "compile_error": "The code did not compile.",
    "runtime_error": "The code raised an error on a hidden case.",
    "loop_guard": "The code did not finish in time on a hidden case.",
    "off_end_read": "The code read outside a list on a hidden case.",
    "repeated_work": "The code worked out the same values over and over on a hidden case.",
}
RUN_SLOTS_ENV = "QUEST_CODER_RUN_SLOTS"
DEFAULT_RUN_SLOTS = 2
MAX_RUN_SLOTS = 8


def run_slot_count(raw: str | None = None) -> int:
    """How many Submits this instance grades at once. Cloud Run's --concurrency must equal it.

    If Cloud Run may send more requests than there are slots, the extras get an instant 429 and Cloud Run
    never starts another instance for them. Equal numbers mean a full instance makes Cloud Run add one.
    A bad value stops the runner at startup instead of silently grading with the wrong capacity.
    """
    raw = os.environ.get(RUN_SLOTS_ENV, "") if raw is None else raw
    if not raw.strip():
        return DEFAULT_RUN_SLOTS
    if not raw.strip().isdigit():
        raise ValueError(f"{RUN_SLOTS_ENV} must be a whole number from 1 to {MAX_RUN_SLOTS}")
    value = int(raw.strip())
    if not 1 <= value <= MAX_RUN_SLOTS:
        raise ValueError(f"{RUN_SLOTS_ENV} must be a whole number from 1 to {MAX_RUN_SLOTS}")
    return value


RUN_SLOT_COUNT = run_slot_count()
RUN_SLOTS = threading.BoundedSemaphore(value=RUN_SLOT_COUNT)
# Random per-process label, sent on every reply so a load test can count how many instances served it.
# It identifies nothing but this process's lifetime.
INSTANCE_ID = secrets.token_hex(4)


class Handler(BaseHTTPRequestHandler):
    server_version = "QuestCoderRunner/1"
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        # /health and /ready are the canonical paths. Cloud Run's front end reserves paths
        # ending in "z" and answers them itself, so /healthz and /readyz are local-only aliases.
        if self.path not in {"/health", "/ready", "/healthz", "/readyz"}:
            return self.reply(404, {"error": "not found"})
        if self.path in {"/ready", "/readyz"} and not self.authorized():
            return self.reply(401, {"error": "unauthorized", "code": "unauthorized"})
        if self.path in {"/ready", "/readyz"}:
            # Which regions the mounted pack can grade (slugs only, no case data).
            return self.reply(200, {"status": "ok", "version": "runner-service-v1", "regions": loaded_regions(), "runSlots": RUN_SLOT_COUNT})
        self.reply(200, {"status": "ok", "version": "runner-service-v1"})

    def do_POST(self):
        if self.path != "/v1/runs":
            return self.reply(404, {"error": "not found"})
        if not self.authorized():
            return self.reply(401, {"error": "unauthorized", "code": "unauthorized"})
        try:
            payload = json.loads(read_bounded_body(self.rfile, self.headers, MAX_BODY))
            validate(payload)
            if not RUN_SLOTS.acquire(blocking=False):
                return self.reply(429, {"error": "runner is busy; retry shortly", "code": "queue_full"})
            try:
                proc = run_bounded(
                    [sys.executable, "runner/quest_runner_cli.py"],
                    cwd=str(ROOT),
                    input_bytes=json.dumps(payload).encode(),
                    timeout=TIMEOUT_SECONDS,
                    stdout_limit=MAX_OUTPUT,
                    stderr_limit=MAX_ERROR_OUTPUT,
                    env=worker_env(payload["packSlug"]),
                )
            finally:
                RUN_SLOTS.release()
            if proc.returncode != 0:
                return self.reply(422, {"error": safe_error(proc.stderr), "code": "runner_rejected"})
            result = json.loads(proc.stdout)
            self.reply(200, redact_hidden_cases(result, payload["mode"]))
        except RequestBodyTooLarge:
            self.reply(413, {"error": "request too large", "code": "request_too_large"})
        except OutputLimitExceeded:
            self.reply(502, {"error": "runner response too large", "code": "response_too_large"})
        except subprocess.TimeoutExpired:
            self.reply(504, {"error": "Execution timed out. Check for an infinite loop.", "code": "runner_timeout"})
        except (RequestBodyError, ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
            self.reply(400, {"error": str(exc), "code": "invalid_request"})
        except Exception:
            self.reply(500, {"error": "runner service failed", "code": "runner_error"})

    def authorized(self):
        supplied = self.headers.get("authorization") or ""
        return bool(TOKEN) and hmac.compare_digest(supplied.encode(), f"Bearer {TOKEN}".encode())

    def reply(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.close_connection = True
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.send_header("x-runner-instance", INSTANCE_ID)
        self.send_header("connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        sys.stderr.write("runner-service: " + format % args + "\n")


def validate(payload):
    if not isinstance(payload, dict):
        raise ValueError("request body must be an object")
    allowed = {"source", "packSlug", "challengeId", "mode"}
    unknown = set(payload) - allowed
    if unknown:
        raise ValueError(f"unknown field: {sorted(unknown)[0]}")
    source = payload.get("source")
    if not isinstance(source, str) or not source.strip():
        raise ValueError("source must be a non-empty Python string")
    if len(source.encode()) > 24_000:
        raise ValueError("source exceeds public limit")
    pack_slug = payload.get("packSlug")
    allowed = allowed_packs()
    if not isinstance(pack_slug, str) or pack_slug not in allowed:
        raise ValueError("unknown pack")
    if payload.get("challengeId") not in allowed[pack_slug]:
        raise ValueError("unknown challenge")
    # "check" runs no player code: only the challenge's source rules (the app's party boss checks a Submit first).
    if payload.get("mode") not in {"run", "submit", "check"}:
        raise ValueError("mode must be run, submit or check")


def loaded_regions():
    """Regions this runner can grade: every file in the baked-in folder, or the mounted pack file (CI, local)."""
    pack_dir = pack_dir_path()
    return sorted(load_pack_dir(pack_dir) if pack_dir else load_private_packs())


def worker_env(pack_slug: str):
    # With the baked-in folder, a run's process only ever sees its own region's hidden tests.
    pack_dir = pack_dir_path()
    pack_file = str(region_pack_file(pack_dir, pack_slug)) if pack_dir else os.environ.get(PRIVATE_PACK_ENV, "")
    return {
        "PATH": os.environ.get("PATH", ""),
        "PYTHONPATH": str(ROOT),
        "PYTHONSAFEPATH": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
        "QUEST_CODER_PUBLIC_HARDENED": "1",
        PRIVATE_PACK_ENV: pack_file,
        # Test packs (CI/e2e only) stay gradable in the worker; never set in production.
        **({TEST_PACKS_ENV: "1"} if test_packs_enabled() else {}),
    }


def safe_error(stderr: bytes):
    try:
        return json.loads(stderr.decode("utf-8")).get("error", "runner rejected submission")
    except Exception:
        return "runner rejected submission"


BLOCK_FIELDS = ("code", "message", "line", "col", "endLine", "endCol")


def source_blocked_reply(result):
    """Blocked code never ran, so the reply holds only the rule and where it was broken (no cases, no replay)."""
    block = result.get("block") if isinstance(result.get("block"), dict) else {}
    clean = {key: block[key] for key in BLOCK_FIELDS if key in block}
    if not isinstance(clean.get("code"), str) or not isinstance(clean.get("message"), str):
        raise ValueError("runner returned an unreadable block")
    if result.get("executed") is not False or result.get("attemptDelta") != 0 or result.get("passed") is not False or result.get("cases") != [] or result.get("replay") is not None:
        raise ValueError("runner returned a contradictory block")
    return {
        "schemaVersion": result.get("schemaVersion"), "kind": "source_blocked", "questId": result.get("questId"),
        "language": "python", "status": "source_blocked", "passed": False, "executed": False, "attemptDelta": 0,
        "mode": result.get("mode"), "block": clean, "cases": [], "replay": None,
    }


def redact_hidden_cases(result, mode):
    if result.get("kind") == "source_blocked":
        return source_blocked_reply(result)
    if mode == "check":
        if result.get("kind") != "source_ok" or result.get("executed") is not False:
            raise ValueError("runner returned an unreadable check")
        return {"schemaVersion": result.get("schemaVersion"), "kind": "source_ok", "questId": result.get("questId"), "executed": False}
    if mode != "submit":
        return result
    safe = dict(result)
    execution = dict(result.get("execution") or {})
    # A failed Submit replays the first case it failed on; that one case is shown in full (Eric's call: watching
    # where it failed beats keeping that input secret, and any solution that passes every case still counts).
    shown = execution.get("replayCaseIndex") if execution.get("replayFailed") is True else None
    cases = []
    for index, case in enumerate(result.get("cases", []), 1):
        if shown is not None and index - 1 == shown:
            cases.append({**case, "caseId": f"hidden-{index}", "revealed": True})
            continue
        cases.append({
            "caseId": f"hidden-{index}", "status": case.get("status"), "passed": case.get("passed"),
            "expected": None, "actual": None, "arguments": {}, "error": redact_hidden_error(case.get("error")),
            "budget": case.get("budget"), "summary": case.get("summary"), "input": None, "events": []
        })
    safe["cases"] = cases
    if shown is not None and isinstance(result.get("replay"), dict):
        safe["replay"] = {**result["replay"], "caseId": f"hidden-{shown + 1}"}
        execution["replayCaseId"] = f"hidden-{shown + 1}"
        safe["execution"] = execution
    else:
        # Otherwise the replay is the pack's replay case: the validator guarantees it's identical to a public Run case.
        safe["execution"] = {**execution, "replayFailed": False}
    return safe


def redact_hidden_error(error):
    if not isinstance(error, dict):
        return None
    kind = error.get("kind")
    if kind == "compile_error":
        # A syntax error happens before any hidden input is used: its message and position come only from the
        # player's own code, so they are safe to show (the editor marks the spot).
        safe = {"kind": kind, "message": str(error.get("message") or HIDDEN_ERROR_MESSAGES[kind])[:500]}
        for key in ("line", "col", "endCol"):
            value = error.get(key)
            if isinstance(value, int) and not isinstance(value, bool) and value > 0:
                safe[key] = value
        return safe
    return {"kind": kind, "message": HIDDEN_ERROR_MESSAGES.get(kind, "The code failed on a hidden case.")}


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("QUEST_CODER_RUNNER_TOKEN is required")
    loaded_regions()  # Fail closed before opening a socket (every registered region must have hidden tests).
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
