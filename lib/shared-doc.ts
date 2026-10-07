import * as Y from "yjs";

/**
 * The shared editor's document on the server (party boss fight C4 and Assist): a Yjs doc with one Y.Text, stored
 * as a log of base64 updates. Both features use these helpers; each keeps its own log tables and rules.
 */
export const DOC_TEXT = "code";

export const toB64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
export const fromB64 = (data: string) => new Uint8Array(Buffer.from(data, "base64"));

/** The starting document: `code` in Y.Text "code". */
export function seedUpdate(code: string): string {
  const doc = new Y.Doc();
  doc.getText(DOC_TEXT).insert(0, code);
  return toB64(Y.encodeStateAsUpdate(doc));
}

/** Rebuild the document from the log (throws on a malformed update). */
export function docFrom(rows: Array<{ data: string }>): Y.Doc {
  const doc = new Y.Doc();
  for (const row of rows) Y.applyUpdate(doc, fromB64(row.data));
  return doc;
}

export function codeOf(rows: Array<{ data: string }>): string {
  return docFrom(rows).getText(DOC_TEXT).toString();
}

/**
 * Apply a browser's updates to the stored log. "bad_update" if any update is malformed, "too_long" if the code
 * would pass `maxChars`; otherwise the merged state (for compaction).
 */
export function applyIncoming(rows: Array<{ data: string }>, updates: string[], maxChars: number): { ok: true; merged: string } | { ok: false; result: "bad_update" | "too_long" } {
  let doc: Y.Doc;
  try {
    doc = docFrom(rows);
    for (const u of updates) Y.applyUpdate(doc, fromB64(u));
  } catch {
    return { ok: false, result: "bad_update" };
  }
  if (doc.getText(DOC_TEXT).length > maxChars) return { ok: false, result: "too_long" };
  return { ok: true, merged: toB64(Y.encodeStateAsUpdate(doc)) };
}
