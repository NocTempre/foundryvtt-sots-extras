import { test } from "node:test";
import assert from "node:assert/strict";
import { cameIn } from "../tools/e2e/book-copy.mjs";

void test("a setting nobody touched since is as the import left it, and one the import left alone stays", () => {
  assert.deepEqual(cameIn({ a: 1 }, { a: 1 }, { a: 1, b: 2 }), { a: 1, b: 2 });
  assert.deepEqual(cameIn("new", "old", "old"), "new");
  assert.deepEqual(cameIn("then", "old", "then"), "then");
  assert.deepEqual(cameIn(undefined, undefined, { a: 1 }), { a: 1 });
});

void test("what another book put there stays beside what this one brings", () => {
  assert.deepEqual(cameIn({ other: 1 }, {}, { own: 2 }), { other: 1, own: 2 });
  assert.deepEqual(cameIn({ tables: { x: 1, y: 5 } }, { tables: { x: 1 } }, { tables: { x: 2 } }), { tables: { x: 2, y: 5 } });
  assert.deepEqual(cameIn([{ n: 9 }], [], [{ n: 1 }]), [{ n: 9 }, { n: 1 }]);
});

void test("what the import took away goes, unless it was written in since", () => {
  assert.deepEqual(cameIn({ a: 1, b: 2, c: 3 }, { a: 1, b: 2 }, { a: 1 }), { a: 1, c: 3 });
  assert.deepEqual(cameIn({ a: 1, b: 7 }, { a: 1, b: 2 }, { a: 1 }), { a: 1, b: 7 });
  assert.deepEqual(cameIn(["a", "b", "c"], ["a", "b"], ["a", "d"]), ["a", "c", "d"]);
});
