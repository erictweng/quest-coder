/** Fill-in starters mark each line the player still has to write with this comment. */
export const FILL_IN_MARK = "✏️ your line here";

/**
 * Python can't run a function with nothing in it, so running a quest before writing its line is a syntax error. That is
 * the player's turn, not a mistake: the screen says what to do instead of showing the error.
 * "fill-in": a ✏️ line is still there. "blank": the starter is just the def line, untouched.
 */
export type Unfinished = "fill-in" | "blank";
export function unfinishedStarter(result: { cases: readonly { status: string }[] } | null | undefined, source: string, starter: string): Unfinished | null {
  if (!result?.cases.some((item) => item.status === "compile_error")) return null;
  if (source.trimEnd() === starter.trimEnd()) return starter.includes(FILL_IN_MARK) ? "fill-in" : "blank";
  return source.includes(FILL_IN_MARK) ? "fill-in" : null;
}
