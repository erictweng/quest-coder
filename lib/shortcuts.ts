/**
 * Single-key shortcuts must never fire while the player is typing: `q` is a normal letter in code
 * and in notes. Only a bare key (no Ctrl/Cmd/Alt) outside any text field counts.
 */
export type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean; isComposing?: boolean };
export type TargetLike = { tagName?: string; isContentEditable?: boolean; type?: string } | null;

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "password", "number"]);

export function isTypingTarget(target: TargetLike): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  return tag === "INPUT" && TEXT_INPUT_TYPES.has((target.type ?? "").toLowerCase());
}

export function isNotebookShortcut(event: KeyLike, target: TargetLike): boolean {
  if (event.key.toLowerCase() !== "q" || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return false;
  return !isTypingTarget(target);
}

/** F opens and closes the Friends book on the map; same typing rules as Q. */
export function isFriendsShortcut(event: KeyLike, target: TargetLike): boolean {
  if (event.key.toLowerCase() !== "f" || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return false;
  return !isTypingTarget(target);
}
