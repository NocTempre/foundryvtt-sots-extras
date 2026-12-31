/** A live test imports a book only to ask something of the import (owner, 2026-12-31): any other has it by `haveBook`, which imports it once a run. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { filesIn } from "./source.mjs";

/** The tests that ask what an import does, by what they ask. */
const ABOUT_THE_IMPORT = new Map([
  ["antagonist-questions.spec.mjs", "a second one keeps what the GM changed of a question"],
  ["book-art.spec.mjs", "a book taken out and brought in again, and a map beside the book it goes with"],
  ["btl-import.spec.mjs", "a second one makes nothing twice"],
  ["dashboard.spec.mjs", "a second one keeps what is found, and a link the GM emptied"],
  ["handouts.spec.mjs", "a second one finds each page the GM renamed"],
  ["pbos-import.spec.mjs", "a second one makes nothing twice"],
  ["setting.spec.mjs", "one where the book is already, after a map of its own"],
  ["take-out-core.spec.mjs", "one book over another, taken out again"],
]);
/** The helper itself, and the one import a run makes. */
const HOMES = new Set(["lf.mjs", "books.mjs"]);
const files = filesIn("tools/e2e", ".mjs").map((file) => ({ name: path.basename(file), text: fs.readFileSync(file, "utf8") }));

void test("no live test imports a book it only needs to have", () => {
  const importing = files.filter(({ name, text }) => !HOMES.has(name) && /\bimportBook\(/u.test(text)).map(({ name }) => name);
  assert.deepEqual(importing.sort(), [...ABOUT_THE_IMPORT.keys()].sort(), "have it by haveBook (tools/e2e/books.mjs), or say here what is asked of the import");
});
