/** An update keeps a world whole: whatever name a world of an earlier version keeps its things under is still there. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "./source.mjs";
import { worldKept } from "./world-kept.mjs";

const kept = JSON.parse(read("tests/conventions/world.json"));
const now = worldKept();

for (const kind of Object.keys(kept)) {
  const [had, has] = [kept, now].map((w) => (kind === "tables" ? Object.entries(w.tables).flatMap(([id, columns]) => columns.map((/** @type {string} */ c) => `${id} ${c}`)) : w[kind]));
  void test(`every name of the ${kind} a world keeps is still read, and a new one is on the list`, () => {
    assert.deepEqual(had.filter((/** @type {string} */ x) => !has.includes(x)), [], "worlds hold these: go on reading them, and never drop or rename one");
    assert.deepEqual(has.filter((/** @type {string} */ x) => !had.includes(x)), [], "add these with: node tools/world-kept.mjs");
  });
}
