import type { ReplayCase } from "./game-types";
import { pythonText } from "./python-value.ts";

export function formatValue(value: unknown) { return value === undefined ? "—" : pythonText(value); }
export function formatCaseArguments(testCase: ReplayCase) {
  const args = testCase.arguments;
  if (args && Object.keys(args).length > 0) return Object.entries(args).map(([name, value]) => `${name}=${formatValue(value)}`).join(", ");
  const parts: string[] = [];
  if (testCase.input?.values?.length) parts.push(`${testCase.input.structure === "linked_list" ? "list" : "nums"}=${formatValue(testCase.input.values)}`);
  if (testCase.input?.target !== undefined && testCase.input?.target !== null) parts.push(`target=${formatValue(testCase.input.target)}`);
  // A function that takes nothing (Tutorial Island · Questline 1, Quest 1) says so instead of a bare "input".
  if (!parts.length && args && Object.keys(args).length === 0) return "no input";
  return parts.length ? parts.join(", ") : "input";
}
export function formatTime(value: string) { try { return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); } catch { return value; } }
export function lineNumbers(code: string) { return code.split("\n").map((_, index) => index + 1).join("\n"); }
