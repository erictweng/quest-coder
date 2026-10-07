import assert from "node:assert/strict";
import { test } from "node:test";
import { openingCode } from "../../lib/editor-open.ts";

const STARTER = "def f(x):\n    # ✏️ your line here\n";
const DRAFT = "def f(x):\n    return x  # last time\n";

test("opening a quest is a fresh attempt: the starter code, even when a draft is saved", () => {
  assert.equal(openingCode(STARTER, DRAFT, false), STARTER);
  assert.equal(openingCode(STARTER, undefined, false), STARTER);
});

test("Continue resumes the saved draft, or the starter code when there is none", () => {
  assert.equal(openingCode(STARTER, DRAFT, true), DRAFT);
  assert.equal(openingCode(STARTER, undefined, true), STARTER);
  assert.equal(openingCode(STARTER, "", true), "", "an emptied editor is still the player's draft");
});
