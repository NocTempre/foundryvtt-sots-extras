import assert from "node:assert/strict";
import { test } from "node:test";
import { blank, judge, sameThings, steadyIds } from "../scripts/importer/keep-math.mjs";
import { print } from "../scripts/print.mjs";

void test("a value prints the same in any key order, and a missing one as none", () => {
  assert.equal(print({ b: [1, { d: 2, c: "x" }], a: null }), print({ a: null, b: [1, { c: "x", d: 2 }] }));
  assert.notEqual(print([1, 2]), print([2, 1]));
  assert.notEqual(print(1), print("1"));
  assert.equal(print(undefined), print(null));
  assert.equal(print({ a: 1, b: undefined }), print({ a: 1 }));
});

void test("only nothing is blank: a 0 and an unticked box are values", () => {
  assert.deepEqual([null, undefined, "", []].map(blank), [true, true, true, true]);
  assert.deepEqual([0, false, " ", [0], {}].map(blank), [false, false, false, false, false]);
});

void test("the book's word goes over what the last import left, never over the table's", () => {
  assert.equal(judge({ left: "a", now: "a", book: "b" }), "write");
  assert.equal(judge({ left: "a", now: "mine", book: "b" }), "keep");
  assert.equal(judge({ left: "a", now: "mine", book: "a" }), "keep");
  assert.equal(judge({ left: "a", now: "b", book: "b" }), "same");
});

void test("with no mark yet, a value that differs is the table's, and an empty one is filled", () => {
  assert.equal(judge({ left: undefined, now: "old", book: "b" }), "keep");
  assert.equal(judge({ left: undefined, now: "none", book: "b", empty: true }), "write");
  // emptied since the import noted it: that is an edit
  assert.equal(judge({ left: "a", now: "none", book: "b", empty: true }), "keep");
});

void test("what comes in again gets the id it had, and one in use is given to nobody", () => {
  const free = () => false;
  const [one, two, again] = steadyIds(["made.one", "made.two", "made.one"], free);
  assert.match(String(one._id), /^[a-zA-Z0-9]{16}$/u);
  assert.notEqual(one._id, two._id);
  assert.deepEqual(again, {});
  assert.deepEqual(steadyIds(["made.one"], free), [one]);
  assert.deepEqual(steadyIds(["made.one"], (id) => id === one._id), [{}]);
});

void test("two things of one name in a book are told apart by their page, and one alone by its name", () => {
  const list = [{ stamp: "coin", page: 3 }, { stamp: "rope", page: 4 }, { stamp: "coin", page: 9 }];
  const importOf = (/** @type {{id: string, page: number}} */ d) => d;
  const [third, ninth, rope] = [{ id: "coin", page: 3 }, { id: "coin", page: 9 }, { id: "rope", page: 5 }];
  assert.deepEqual(sameThings(list, [ninth, rope, third], importOf), [{ stamp: "coin", known: third }, { stamp: "rope", known: rope }, { stamp: "coin.9", known: ninth }]);
  assert.deepEqual(sameThings(list, [ninth], importOf).map((x) => x.known), [undefined, undefined, ninth]);
});
