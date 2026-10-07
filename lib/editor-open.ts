/**
 * What the editor holds when a quest opens. Every open is a fresh attempt (the starter code); only resuming
 * (Continue, or going back to your own unfinished party quest) brings back the draft you left.
 * Pure so node unit tests can import it.
 */
export function openingCode(starterCode: string, savedDraft: string | undefined, resume: boolean): string {
  return resume && typeof savedDraft === "string" ? savedDraft : starterCode;
}
