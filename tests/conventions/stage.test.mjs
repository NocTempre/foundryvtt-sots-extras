/** The stage is run with its pen off and changed with it on: a control either runs the scene, named here, or stands in a block drawn with the pen on alone. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { filesIn, read } from "./source.mjs";

/** What runs a scene: where the table is, who is there, what is shown, found, asked and noted. */
const RUNS = new Set(`
  action:beatBack action:beatNext action:beatRead action:beatGo action:beatShow action:pathOpen action:pathClose action:holdRead action:editStage action:fold action:importer action:manage action:mapKind
  action:castOpen action:castAdd action:unseat action:eye action:spirit action:cross action:endEffect
  action:state action:clueRead action:clueOpen action:earlier action:look action:lookWith action:hints action:cores action:freeLeads
  action:montageAdd action:montageRemove action:montageAsk action:scarEnter action:scarCleanse
  action:picture action:questions action:show action:unshow action:say action:speak action:speakAs action:page
  opening:answer
`.trim().split(/\s+/u));

/** The controls of a template drawn with the pen off, each by its kind and name. */
function withoutPen(/** @type {string} */ file) {
  /** @type {boolean[]} whether each open block is drawn with the pen on alone */
  const open = [];
  const found = [];
  for (const { groups } of read(file).matchAll(/\{\{#(?<block>[\w*]+)(?<asks>[^}]*)\}\}|\{\{(?<other>else)[^}]*\}\}|\{\{\/(?<shut>\w+)\}\}|data-(?<kind>action|beat-field|montage-part|opening|path-set)="(?<name>[^"]+)"/gu)) {
    const { block, asks = "", other, shut, kind, name } = groups ?? {};
    if (block) open.push(["if", "with", "each"].includes(block) && !/\b(?:or|not)\b/u.test(asks) && /(?:^|[\s(.])(?:editing|edit)(?:\.\w+)*(?=[\s)]|$)/u.test(asks));
    else if (other) open.splice(-1, 1, false);
    else if (shut) open.pop();
    else if (!open.includes(true)) found.push(`${kind}:${name}`);
  }
  return found;
}

void test("nothing on the stage changes a scene with the pen off", () => {
  const files = [...filesIn("templates", ".hbs").filter((f) => /\/screen-(?!board)[\w-]+\.hbs$/u.test(f)), "templates/questions.hbs"];
  assert.ok(files.length > 8, "the stage's templates were read");
  // the first beat of a scene without one is the way in
  const first = ["templates/screen-notes.hbs action:beatAdd"];
  assert.deepEqual(files.flatMap((f) => withoutPen(f).filter((name) => !RUNS.has(name)).map((name) => `${f} ${name}`)).filter((x) => !first.includes(x)), [], "put it in {{#if editing}}, or name it above if it runs the scene");
});
