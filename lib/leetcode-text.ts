/**
 * LeetCode problem text shown word for word (`presentation: "interactive"` + `leetcode` on a challenge). Structured,
 * never raw HTML: statement paragraphs, examples, constraints and an optional follow-up, with a tiny inline markup:
 *
 *   `code`      monospace (ligatures off), e.g. `nums`, `'1'`
 *   **strong**  bold
 *   _em_        italic
 *   ^{4}        superscript, inside or outside code: `10^{4}`
 *
 * scripts/build_pack_projections.py validates the same shape (validate_presentation). Pure: unit tests import it.
 */

export type LeetCodeExample = { input: string; output: string; explanation?: string };
export type LeetCodeText = {
  number: number;
  slug: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard";
  statement: string[];
  examples: LeetCodeExample[];
  constraints: string[];
  followUp?: string;
  /** Who wrote the wording when it is not LeetCode's own (e.g. pylearn's problems). Absent = LeetCode's text, word for word. */
  credit?: LeetCodeCredit;
};
export type LeetCodeCredit = { author: string; project: string; url: string; license: string };
export const CREDIT_KEYS = ["author", "project", "url", "license"] as const;

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "sup"; text: string }
  | { kind: "code"; parts: Inline[] }
  | { kind: "strong"; parts: Inline[] }
  | { kind: "em"; parts: Inline[] };

export const leetcodeUrl = (slug: string) => `https://leetcode.com/problems/${slug}/`;

/** Text with superscripts only (what a code span may hold). */
function plainWithSup(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\^\{([^{}]*)\}/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    out.push({ kind: "sup", text: m[1] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

/**
 * Parse one line of LeetCode markup. Code spans are opaque (only ^{} inside); **strong** and _em_ nest. An unmatched
 * mark is kept as literal text, so a stray `_` or `*` in the prose never swallows the rest of the line.
 */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const flush = () => { if (buffer) { out.push(...plainWithSup(buffer)); buffer = ""; } };
  let i = 0;
  while (i < text.length) {
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i) { flush(); out.push({ kind: "code", parts: plainWithSup(text.slice(i + 1, end)) }); i = end + 1; continue; }
    } else if (text.startsWith("**", i)) {
      const end = findClose(text, "**", i + 2);
      if (end > i) { flush(); out.push({ kind: "strong", parts: parseInline(text.slice(i + 2, end)) }); i = end + 2; continue; }
    } else if (text[i] === "_" && (i === 0 || !/[A-Za-z0-9]/.test(text[i - 1]))) {
      const end = findClose(text, "_", i + 1);
      if (end > i) { flush(); out.push({ kind: "em", parts: parseInline(text.slice(i + 1, end)) }); i = end + 1; continue; }
    }
    buffer += text[i];
    i += 1;
  }
  flush();
  return out;
}

/** The closing mark at or after `from`, skipping code spans (a mark inside `code` doesn't close). */
function findClose(text: string, mark: string, from: number): number {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end < 0) return -1;
      i = end;
      continue;
    }
    if (text.startsWith(mark, i) && (mark !== "_" || i + 1 >= text.length || !/[A-Za-z0-9]/.test(text[i + 1]))) return i;
  }
  return -1;
}

/** The words a reader sees (marks dropped, superscripts as ^n): for search, tests and the phone strip's summary line. */
export function plainText(parts: Inline[]): string {
  return parts.map((part) => part.kind === "text" ? part.text : part.kind === "sup" ? `^${part.text}` : plainText(part.parts)).join("");
}

/** A tag starts with `<` right before a letter, `/` or `!` (browsers never read `i < j` as a tag). */
const HTML_TAG = /<\/?[A-Za-z!]/;

/** Same rules as scripts/build_pack_projections.py validate_presentation; [] = valid. */
export function leetcodeProblems(lc: unknown): string[] {
  const problems: string[] = [];
  if (!lc || typeof lc !== "object") return ["leetcode must be an object"];
  const t = lc as Record<string, unknown>;
  const allowed = new Set(["number", "slug", "title", "difficulty", "statement", "examples", "constraints", "followUp", "credit"]);
  for (const key of Object.keys(t)) if (!allowed.has(key)) problems.push(`unknown key ${key}`);
  if (!Number.isInteger(t.number) || (t.number as number) < 1) problems.push("number must be a positive integer");
  if (typeof t.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.slug)) problems.push("slug must look like two-sum");
  if (typeof t.title !== "string" || !t.title.trim()) problems.push("title is required");
  if (!["Easy", "Medium", "Hard"].includes(t.difficulty as string)) problems.push("difficulty must be Easy, Medium or Hard");
  const markup = (value: unknown, where: string) => {
    if (typeof value !== "string" || !value.trim()) return problems.push(`${where} must be non-empty text`);
    if (HTML_TAG.test(value)) problems.push(`${where} holds raw HTML`);
    if ((value.match(/`/g) ?? []).length % 2) problems.push(`${where} has an unbalanced \``);
    if ((value.match(/\^\{/g) ?? []).length !== (value.match(/\^\{[^{}]*\}/g) ?? []).length) problems.push(`${where} has an unclosed ^{`);
  };
  for (const key of ["statement", "examples", "constraints"] as const) {
    if (!Array.isArray(t[key]) || !(t[key] as unknown[]).length) problems.push(`${key} must be a non-empty list`);
  }
  (Array.isArray(t.statement) ? t.statement : []).forEach((p, i) => markup(p, `statement[${i}]`));
  (Array.isArray(t.constraints) ? t.constraints : []).forEach((p, i) => markup(p, `constraints[${i}]`));
  (Array.isArray(t.examples) ? t.examples : []).forEach((e, i) => {
    const ex = e as Record<string, unknown>;
    if (!ex || typeof ex !== "object" || typeof ex.input !== "string" || typeof ex.output !== "string") problems.push(`examples[${i}] needs input and output`);
    for (const [key, value] of Object.entries(ex ?? {})) {
      if (!["input", "output", "explanation"].includes(key)) problems.push(`examples[${i}].${key} is not allowed`);
      else if (typeof value !== "string" || !value.trim() || HTML_TAG.test(value)) problems.push(`examples[${i}].${key} must be plain text`);
    }
  });
  if (t.followUp !== undefined) markup(t.followUp, "followUp");
  if (t.credit !== undefined) {
    const c = t.credit as Record<string, unknown>;
    const keys = c && typeof c === "object" ? Object.keys(c).sort() : [];
    if (keys.join() !== [...CREDIT_KEYS].sort().join()) problems.push(`credit needs exactly ${CREDIT_KEYS.join(", ")}`);
    else {
      for (const key of CREDIT_KEYS) if (typeof c[key] !== "string" || !(c[key] as string).trim() || HTML_TAG.test(c[key] as string)) problems.push(`credit.${key} must be plain text`);
      if (typeof c.url === "string" && !/^https:\/\/[^\s]+$/.test(c.url)) problems.push("credit.url must be an https URL");
    }
  }
  return problems;
}
