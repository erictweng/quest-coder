import { parseSourceBlocked, type SourceBlock, type SourceBlockedResult } from "./grading.ts";
import type { RunRequest } from "./run-contract";

const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_000_000;
/** Wait before the one retry when every runner instance is full (spread so retries don't land together). */
const BUSY_RETRY_MS = { min: 800, max: 1_200 };
export const RUNNER_BUSY_MESSAGE = "The runner is busy right now. Wait a few seconds and Submit again; this attempt didn't count.";

export class RunnerBoundaryError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Trimmed so a pasted trailing newline or space in the Vercel value does not break auth. */
function runnerConfig() {
  const baseUrl = process.env.QUEST_CODER_RUNNER_URL?.trim().replace(/\/$/, "");
  const token = process.env.QUEST_CODER_RUNNER_TOKEN?.trim();
  return { baseUrl, token };
}

/**
 * Sends one Submit to the runner. If the runner says it is busy (every instance is full), waits about a
 * second and tries once more; the player only sees "busy" if the second try is busy too. Nothing else is
 * retried: a timeout or a rejected submission would just fail again and cost the player more time.
 */
export async function submitToRunner(payload: RunRequest | CheckRequest, options: { busyRetryMs?: number } = {}): Promise<Record<string, unknown>> {
  try {
    return await submitOnce(payload);
  } catch (error) {
    if (!(error instanceof RunnerBoundaryError) || error.code !== "queue_full") throw error;
    const wait = options.busyRetryMs ?? BUSY_RETRY_MS.min + Math.random() * (BUSY_RETRY_MS.max - BUSY_RETRY_MS.min);
    await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      return await submitOnce(payload);
    } catch (retryError) {
      if (retryError instanceof RunnerBoundaryError && retryError.code === "queue_full") {
        throw new RunnerBoundaryError(RUNNER_BUSY_MESSAGE, 429, "queue_full");
      }
      throw retryError;
    }
  }
}

/** Server-only: the runner checks the challenge's source rules and runs nothing. Never accepted from a browser
 *  request (lib/run-contract.ts allows only run and submit). */
type CheckRequest = Omit<RunRequest, "mode"> & { mode: "check" };

/**
 * The challenge's source rule check, before a party boss Submit counts: null when the code may be submitted, the
 * block when it may not. Throws a RunnerBoundaryError when the runner can't answer (callers fail closed).
 */
export async function preflightOnRunner(source: string, packSlug: string, challengeId: string): Promise<SourceBlock | null> {
  const reply = await submitToRunner({ source, packSlug, challengeId, mode: "check" });
  if (reply.kind === "source_blocked") return (reply as unknown as SourceBlockedResult).block;
  if (reply.kind === "source_ok" && reply.schemaVersion === "source_check.v1" && reply.executed === false && reply.questId === challengeId) return null;
  throw new RunnerBoundaryError("execution service returned an invalid check", 502, "invalid_runner_response");
}

async function submitOnce(payload: RunRequest | CheckRequest): Promise<Record<string, unknown>> {
  const { baseUrl, token } = runnerConfig();
  if (!baseUrl || !token) throw new RunnerBoundaryError("The execution service is not configured. Start the runner service, then try again.", 503, "runner_unavailable");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/v1/runs`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ source: payload.source, packSlug: payload.packSlug, challengeId: payload.challengeId, mode: payload.mode }),
      signal: controller.signal,
      cache: "no-store"
    });
    const text = await readCappedResponse(response);
    const parsed = safeJson(text);
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        // The app's runner credential was rejected. This is a server misconfiguration, never the
        // player's session: a 401 here would make the browser sign the player out.
        console.error(JSON.stringify({ event: "runner_auth_rejected", status: response.status }));
        throw new RunnerBoundaryError("The execution service is misconfigured. Try again later.", 503, "runner_misconfigured");
      }
      const message = typeof parsed.error === "string" ? parsed.error : `execution service returned ${response.status}`;
      const code = typeof parsed.code === "string" ? parsed.code : "runner_error";
      throw new RunnerBoundaryError(message, normalizeStatus(response.status), code);
    }
    // Code that broke the challenge's source rule never ran: a separate reply, checked strictly (a malformed one fails).
    let blocked: ReturnType<typeof parseSourceBlocked>;
    try { blocked = parseSourceBlocked(parsed); } catch { throw new RunnerBoundaryError("execution service returned an invalid result", 502, "invalid_runner_response"); }
    if (blocked) return blocked as unknown as Record<string, unknown>;
    if (payload.mode === "check") {
      if (parsed.kind !== "source_ok") throw new RunnerBoundaryError("execution service returned an invalid check", 502, "invalid_runner_response");
      return parsed;
    }
    if (!parsed || typeof parsed !== "object" || typeof parsed.status !== "string" || !Array.isArray(parsed.cases)) {
      throw new RunnerBoundaryError("execution service returned an invalid result", 502, "invalid_runner_response");
    }
    return parsed;
  } catch (error) {
    if (error instanceof RunnerBoundaryError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new RunnerBoundaryError("Execution timed out. Try again with a terminating solution.", 504, "runner_timeout");
    throw new RunnerBoundaryError("The execution service is unavailable. Try again shortly.", 503, "runner_unavailable");
  } finally { clearTimeout(timer); }
}

export async function runnerHealth(): Promise<{ available: boolean; mode: string; version?: string }> {
  const { baseUrl, token } = runnerConfig();
  if (!baseUrl || !token) return { available: false, mode: "external-service" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    // Not /readyz: Cloud Run reserves paths ending in "z".
    const response = await fetch(`${baseUrl}/ready`, { headers: { authorization: `Bearer ${token}` }, signal: controller.signal, cache: "no-store" });
    const value = response.ok ? safeJson(await readCappedResponse(response)) : {};
    return { available: response.ok, mode: "external-service", version: typeof value.version === "string" ? value.version : undefined };
  } catch { return { available: false, mode: "external-service" }; }
  finally { clearTimeout(timer); }
}

export async function readCappedResponse(response: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("runner response too large").catch(() => undefined);
        throw new RunnerBoundaryError("execution service response was too large", 502, "runner_response_too_large");
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } catch (error) {
    if (error instanceof RunnerBoundaryError) throw error;
    throw new RunnerBoundaryError("execution service returned an invalid response", 502, "invalid_runner_response");
  } finally {
    reader.releaseLock();
  }
}
function safeJson(text: string): Record<string, unknown> { try { return JSON.parse(text) as Record<string, unknown>; } catch { return {}; } }
// 401/403 are deliberately absent: those belong to the player's own session.
function normalizeStatus(status: number) { return [400, 404, 409, 422, 429, 503, 504].includes(status) ? status : 502; }
