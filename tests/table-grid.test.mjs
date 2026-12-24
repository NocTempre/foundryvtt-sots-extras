import assert from "node:assert/strict";
import { test } from "node:test";
import { putCell } from "../scripts/rules/table-grid.mjs";

void test("a typed cell goes into the rows as they stand, and touches no other", () => {
  const rows = [{ name: "One", n: 1, entries: [{ x: 1 }] }];
  putCell(rows, "tables.made.0.name", "");
  putCell(rows, "tables.made.0.entries.1.x", 5);
  putCell(rows, "tables.made.2.n", 7);
  assert.deepEqual(rows, [{ name: null, n: 1, entries: [{ x: 1 }, { x: 5 }] }, {}, { n: 7 }]);
});
