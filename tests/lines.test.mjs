import { test } from "node:test";
import assert from "node:assert/strict";
import { canGrow, grown, linesOf } from "../scripts/importer/lines.mjs";

void test("each line that says something is one, a row of a table too", () => {
  assert.deepEqual(linesOf(" One \r\n\n\t\nA role\tA player\tA mask\nTwo"), ["One", "A role: A player, A mask", "Two"]);
});

void test("lines go on at the end of a plain list, and nowhere else", () => {
  const had = [{ range: /** @type {[number, number]} */ ([1, 2]) }, { range: /** @type {[number, number]} */ ([3, 3]) }];
  assert.deepEqual([canGrow("1d3", had), canGrow("1D 3", had), canGrow("2d6", had), canGrow("1d6", had), canGrow("", [])], [true, true, false, false, true]);
  const { formula, results } = grown(["a", "b"], had);
  assert.equal(formula, "1d5");
  assert.deepEqual(results.map((r) => r.range), [[4, 4], [5, 5]]);
  assert.equal(grown(["a"], []).formula, "1d1");
});
