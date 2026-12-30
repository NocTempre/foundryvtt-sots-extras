import assert from "node:assert/strict";
import { test } from "node:test";
import { doubledKey, movedTo, moveRow, putCell } from "../scripts/rules/table-grid.mjs";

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

void test("a row changes places in its table, and an entry in its row's own list", () => {
  const rows = [{ key: "a", parts: ["x", "y", "z"] }, { key: "b" }];
  moveRow(rows, "made.0.parts", 0, 2);
  moveRow(rows, "made.1.parts", 0, 1);
  moveRow(rows, "made", 1, 0);
  assert.deepEqual(rows, [{ key: "b" }, { key: "a", parts: ["y", "z", "x"] }]);
});

void test("a row someone types in is followed where it was moved, and stays where only its own cells were saved", () => {
  const blank = ["", "", ""];
  // the second row's name was saved as its number was typed; the empty row below it, which its cells also fit, was there before
  const saved = { says: [["", ""], ["", "7"], ["", ""]], at: 1, others: [["One", "1", ""], blank], rows: [["One", "1", ""], ["Two", "", ""], blank], own: 1 };
  assert.equal(movedTo(saved), null);
  // moved to the top by another GM, with a cell of it typed and only now saved
  assert.equal(movedTo({ says: [["", "Two"], ["", "7"], ["b", "b"]], at: 1, others: [["One", "1", "a"]], rows: [["Two", "", "b"], ["One", "1", "a"]], own: 1 }), 0);
  // of two alike neither is known to be it, and a row taken away is nowhere
  assert.equal(movedTo({ says: [["Two", "Two"], ["", "7"]], at: 1, others: [["One", ""]], rows: [["Two", ""], ["One", ""], ["Two", ""]], own: 1 }), null);
  assert.equal(movedTo({ says: [["Two", "Two"], ["", "7"]], at: 1, others: [["One", ""]], rows: [["One", ""]], own: -1 }), null);
});
