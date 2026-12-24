/** The budgets CLAUDE.md sets for what is written down. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, filesIn, read } from "./source.mjs";

/** A line a test walks, or a picture: a numbered step in a guide and what hangs under it. */
const WALKED = /^(?:\d+\. | {3,}\S|\s*!\[)/u;
const lines = (/** @type {string} */ file) => read(file).trimEnd().split("\n").filter((l) => !(file.startsWith("docs/guides/") && WALKED.test(l))).length;

void test("the docs stay within 1,000 lines, the steps a test walks and pictures aside", () => {
  const all = filesIn("docs", ".md").reduce((sum, f) => sum + lines(f), 0);
  assert.ok(all <= 1000, `${all} lines`);
});

void test("the style guide names every colour row, and only files and classes that exist", () => {
  const guide = read("docs/guides/style-guide.md");
  const rows = [
    ...read("scripts/rules/table-store.mjs").matchAll(/^ {2}\["(?<key>\w+)", "#/gmu),
    ...(/GROUP_COLORS = .*/u.exec(read("scripts/sheet/layout.mjs"))?.[0] ?? "").matchAll(/(?<key>\w+): "#/gu),
  ].map((m) => m[1]);
  assert.ok(rows.length > 20, "the colour rows were read");
  assert.deepEqual(rows.filter((key) => !guide.includes(`\`${key}\``)), [], "colour rows it leaves out");
  const files = [...guide.matchAll(/`(?<file>(?:scripts|styles)\/[\w./-]+)`/gu)].map((m) => m[1]);
  assert.deepEqual(files.filter((f) => !fs.existsSync(path.join(ROOT, f))), [], "files that are gone");
  const styles = filesIn("styles", ".css").map(read).join("\n");
  const classes = [...guide.matchAll(/`\.(?<name>sots-[\w-]+)`/gu)].map((m) => m[1]);
  assert.deepEqual(classes.filter((c) => !new RegExp(String.raw`\.${c}(?![\w-])`, "u").test(styles)), [], "classes no style has");
});
