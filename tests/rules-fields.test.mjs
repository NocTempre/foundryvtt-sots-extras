import { test } from "node:test";
import assert from "node:assert/strict";
import { printedPages, ruleValue, splitFields } from "../scripts/importer/rules-fields.mjs";

void test("a single value keeps its key; a table cell lands in its row and column", () => {
  assert.deepEqual(splitFields({ "critMargin": 3, "difficulty.1.n": 5, "difficulty.0.name": "Light", "healthBands.2.edge": 4 }), {
    values: { critMargin: 3 },
    tables: { difficulty: [{ name: "Light" }, { n: 5 }], healthBands: [{}, {}, { edge: 4 }] },
  });
});

void test("a tick nothing said yes to is No, in the table that has it alone", () => {
  assert.deepEqual(splitFields({ "a.0.name": "One", "a.1.name": "Two", "a.1.ends": true, "b.0.name": "Three" }, { a: ["ends"], b: [] }).tables, { a: [{ name: "One", ends: false }, { name: "Two", ends: true }], b: [{ name: "Three" }] });
});

void test("words stay as printed, a name in capitals reads as a name, a broken line is whole", () => {
  assert.deepEqual(["LOST AT\nSEA", "a half-\nway house,\nor two", "Very Hard", "", 4, null, true, false].map(ruleValue), ["Lost At Sea", "a half-way house, or two", "Very Hard", null, 4, null, true, null]);
});

void test("each value's and table's printed page, by the book's short name", () => {
  assert.deepEqual(printedPages({ short: "AB", folio: 2 }, { "critMargin": { page: 5 }, "difficulty.0.n": { page: 9 }, "difficulty.0.name": { page: 9 } }), { critMargin: "AB p. 3", difficulty: "AB p. 7" });
});

void test("a row other things name by its key gets one by its place in the book", () => {
  assert.deepEqual(splitFields({ "a.0.name": "One", "a.1.name": "Two", "b.0.name": "Three" }, {}, ["a", "c"]).tables, { a: [{ name: "One", key: "a1" }, { name: "Two", key: "a2" }], b: [{ name: "Three" }] });
});
