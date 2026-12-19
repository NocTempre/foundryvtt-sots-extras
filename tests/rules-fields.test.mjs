import { test } from "node:test";
import assert from "node:assert/strict";
import { printedPages, ruleValue, splitFields } from "../scripts/importer/rules-fields.mjs";

test("a single value keeps its key; a table cell lands in its row and column", () => {
  assert.deepEqual(splitFields({ critMargin: 3, "difficulty.1.n": 5, "difficulty.0.name": "Light", "healthBands.2.edge": 4 }), {
    values: { critMargin: 3 },
    tables: { difficulty: [{ name: "Light" }, { n: 5 }], healthBands: [{}, {}, { edge: 4 }] },
  });
});

test("words stay as printed, a name in capitals reads as a name, a broken line is whole", () => {
  assert.deepEqual(["LOST AT\nSEA", "a half-\nway house,\nor two", "Very Hard", "", 4, null].map(ruleValue), ["Lost At Sea", "a half-way house, or two", "Very Hard", null, 4, null]);
});

test("each value's and table's printed page, by the book's short name", () => {
  assert.deepEqual(printedPages({ short: "AB", folio: 2 }, { critMargin: { page: 5 }, "difficulty.0.n": { page: 9 }, "difficulty.0.name": { page: 9 } }), { critMargin: "AB p. 3", difficulty: "AB p. 7" });
});
