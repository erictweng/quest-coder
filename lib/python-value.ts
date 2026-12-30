/**
 * A value from the runner (JSON) the way Python prints it: None, True, False, [1, 2], {"k": 1}. Players write Python,
 * so results, replays and captions never say null or true. Strings keep double quotes, as in the rest of the game.
 */
export function pythonText(value: unknown): string {
  if (value === null || value === undefined) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(pythonText).join(", ")}]`;
  if (typeof value === "object") return `{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${pythonText(item)}`).join(", ")}}`;
  return String(value);
}
