/** What a player may ask the GM's client for: each kind of request names the document its asker must own, by Foundry's permissions. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { filesIn, parse, walk } from "./source.mjs";

/** Requests any user may make, with what the handler looks at in the document's place. */
const ANYONES = {
  "scripts/adventure/question.mjs": "every player at the table answers what the table is asked, where they see it",
  "scripts/dashboard/board.mjs": "every player writes on the board, and a clue is shown only by its finder",
  "scripts/rules/defeat.mjs": "whoever made the test may stop another's bleeding",
  "scripts/rules/diseases.mjs": "whoever made the test the card asked for",
  "scripts/rules/range-moves.mjs": "which of two coins moves says whose change it is",
  "scripts/sheet/card-acts.mjs": "each act's own row says who may",
  "scripts/sheet/told.mjs": "the GM answers in person",
};

void test("a request to the GM's client says whose word it takes", () => {
  /** @type {string[]} */
  const unsaid = [];
  /** @type {string[]} */
  const anyones = [];
  for (const file of filesIn("scripts", ".mjs")) {
    if (file === "scripts/relay.mjs") continue;
    walk(parse(file), (n) => {
      if (!ts.isCallExpression(n) || !["onRelay", "onAskGm"].includes(n.expression.getText())) return;
      if (n.arguments.length !== 3) unsaid.push(`${file}: ${n.arguments.map((a) => a.getText().split("\n")[0]).join(", ")}`);
      if (n.arguments.some((a) => a.getText() === "ANYONE")) anyones.push(file);
    });
  }
  assert.deepEqual(unsaid, []);
  assert.deepEqual(anyones.sort(), Object.keys(ANYONES).sort(), "one that anyone may ask is listed here with what it looks at instead");
});
