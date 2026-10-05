import assert from "node:assert/strict";
import { test } from "node:test";
import { isNotebookShortcut } from "../../lib/shortcuts.ts";

const key = (k: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; repeat: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...extra });

test("Q toggles the notebook only when the player isn't typing", () => {
  assert.equal(isNotebookShortcut(key("q"), { tagName: "BODY" }), true);
  assert.equal(isNotebookShortcut(key("Q"), { tagName: "BUTTON" }), true);
  assert.equal(isNotebookShortcut(key("q"), { tagName: "TEXTAREA" }), false, "code editor and notes");
  assert.equal(isNotebookShortcut(key("q"), { tagName: "INPUT", type: "text" }), false, "user name field");
  assert.equal(isNotebookShortcut(key("q"), { tagName: "INPUT", type: "checkbox" }), true);
  assert.equal(isNotebookShortcut(key("q"), { tagName: "DIV", isContentEditable: true }), false);
});

test("modifiers, held keys and other letters are ignored", () => {
  assert.equal(isNotebookShortcut(key("q", { metaKey: true }), null), false, "Cmd+Q quits the browser");
  assert.equal(isNotebookShortcut(key("q", { ctrlKey: true }), null), false);
  assert.equal(isNotebookShortcut(key("q", { repeat: true }), null), false, "holding Q doesn't flicker");
  assert.equal(isNotebookShortcut(key("w"), null), false);
});
