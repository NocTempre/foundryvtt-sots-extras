import assert from "node:assert/strict";
import { test } from "node:test";
import { doubledKey, putCell } from "../scripts/rules/table-grid.mjs";

void test("a typed cell goes into the rows as they stand, and touches no other", () => {
  const rows = [{ name: "One", n: 1, entries: [{ x: 1 }] }];
  putCell(rows, "tables.made.0.name", "");
  putCell(rows, "tables.made.0.entries.1.x", 5);
  putCell(rows, "tables.made.2.n", 7);
  assert.deepEqual(rows, [{ name: null, n: 1, entries: [{ x: 1 }, { x: 5 }] }, {}, { n: 7 }]);
});

void test("a key two rows have is found at the second, and rows with none are no pair", () => {
  assert.equal(doubledKey([{ key: "a" }, {}, { key: "" }, { key: "b" }, { key: null }]), -1);
  assert.equal(doubledKey([{ key: "a" }, { key: "b" }, { key: " a" }, { key: "b" }]), 2);
});
