/** A long live test goes on after a failure and starts again near it (Ben, 2026-12-30), which only the steps of tools/e2e/steps.mjs do: Playwright's own stop the test. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { filesIn } from "./source.mjs";

const HOME = "tools/e2e/steps.mjs";
const files = filesIn("tools/e2e", ".mjs").filter((f) => f.replaceAll("\\", "/") !== HOME).map((file) => ({ file, text: fs.readFileSync(file, "utf8") }));

void test("no live test has steps that stop it", () => {
  assert.deepEqual(files.filter(({ text }) => /\btest\.step\(/u.test(text)).map(({ file }) => file), [], `these use Playwright's own steps, not ${HOME}`);
});

void test("nothing is done between two steps, but what was listed is played", () => {
  const specs = files.filter(({ file, text }) => file.endsWith(".spec.mjs") && text.includes("steps.step("));
  assert.ok(specs.length > 10);
  // from the first step listed to the play, an await as deep as the play's own would run before all of them
  const between = specs.flatMap(({ file, text }) => text.split(/^test\(/mu).slice(1).flatMap((body) => {
    const from = body.indexOf("steps.step(");
    if (from < 0) return [];
    const to = body.indexOf("await steps.play()", from);
    if (to < 0) return [`${file}: listed, and not played`];
    const depth = " ".repeat(to - body.lastIndexOf("\n", to) - 1);
    return body.slice(from, to).split("\n").filter((line) => line.startsWith(`${depth}await `)).map((line) => `${file}: ${line.trim()}`);
  }));
  assert.deepEqual(between, []);
});
