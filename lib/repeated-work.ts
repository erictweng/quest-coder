/**
 * Plain-words message for a `repeated_work` result: the runner stopped the case because the player's functions were
 * called more often than the quest's call budget allows (e.g. recursion without a memo). The code may well compute
 * the right answer; it just keeps recomputing values it already worked out.
 */
export type RepeatedWorkError = { repeatedCount?: number; repeatedCall?: string; calls?: number; limit?: number } | null | undefined;

const SAVE = "Save answers you've already worked out.";

function count(value: number): string {
  return value.toLocaleString("en-US");
}

export function repeatedWorkMessage(error: RepeatedWorkError): string {
  if (error?.repeatedCount && error.repeatedCount > 1) {
    return `Too much repeated work: your answer logic may be right, but it recomputed the same value ${count(error.repeatedCount)} times. ${SAVE}`;
  }
  if (error?.calls && error.calls > 0) {
    return `Too much repeated work: your answer logic may be right, but it made ${count(error.calls)} function calls. ${SAVE}`;
  }
  return `Too much repeated work: your answer logic may be right, but it keeps recomputing the same values. ${SAVE}`;
}
