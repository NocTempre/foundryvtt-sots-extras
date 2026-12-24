import assert from "node:assert/strict";
import { test } from "node:test";
import { changesIn, mark, percentOf, replaced, untouched, updateOf, wayBack } from "../scripts/importer/report-math.mjs";

void test("only what differs is noted, as deep as both go, a list as a whole", () => {
  assert.deepEqual(changesIn({ a: { b: 1, c: 2 }, l: [1], s: "x", _stats: 1 }, { a: { b: 1, c: 3 }, l: [1, 2], s: "x", _stats: 2 }), [{ path: ["a", "c"], value: 2, is: mark(3) }, { path: ["l"], value: [1], is: mark([1, 2]) }]);
  assert.deepEqual(changesIn({}, { a: { "k.x": 1 } }), [{ path: ["a"], is: mark({ "k.x": 1 }) }]);
});

void test("the way back restores values, items changed, made and deleted", () => {
  const before = { name: "mine", items: [{ _id: "a", n: 1 }, { _id: "b", n: 2 }, { _id: "c", n: 3 }] };
  const after = { name: "book", items: [{ _id: "a", n: 9 }, { _id: "c", n: 3 }, { _id: "d", n: 4 }] };
  const back = wayBack(before, after);
  assert.deepEqual(back.set, [{ path: ["name"], value: "mine", is: mark("book") }]);
  assert.deepEqual(back.items, [{ id: "a", set: [{ path: ["n"], value: 1, is: mark(9) }] }]);
  assert.deepEqual([back.made.map((i) => i.id), back.gone], [["d"], [{ _id: "b", n: 2 }]]);
  assert.deepEqual(untouched(back, after), back);
});

void test("what was written over since has no way back", () => {
  const back = wayBack({ name: "mine", items: [{ _id: "a", n: 1, m: 1 }] }, { name: "book", items: [{ _id: "a", n: 9, m: 9 }, { _id: "d", n: 4 }] });
  assert.deepEqual(untouched(back, { name: "typed since", items: [{ _id: "a", n: 9, m: 7 }, { _id: "d", n: 5 }] }), { set: [], items: [{ id: "a", set: [{ path: ["n"], value: 1, is: mark(9) }] }], made: [], gone: [] });
});

void test("a key with a dot stays one key, and a new one goes again", () => {
  assert.deepEqual(updateOf([{ path: ["flags", "a.b", "c"], value: 1 }, { path: ["flags", "x"] }], () => "gone"), { flags: { "a.b": { c: 1 }, "x": "gone" } });
});

void test("importing one source again leaves the other sources' rows, and names a thing once", () => {
  const old = [{ id: "x", source: "a", n: 1 }, { id: "y", source: "b", n: 1 }, { id: "rules", source: "b", n: 1 }];
  const fresh = [{ id: "rules", source: "a", n: 2 }, { id: "rules", source: "a", n: 3 }];
  assert.deepEqual(replaced(old, ["a"], fresh), [{ id: "y", source: "b", n: 1 }, { id: "rules", source: "a", n: 3 }]);
  assert.deepEqual(replaced(old, ["b"], []), [{ id: "x", source: "a", n: 1 }]);
});

void test("the bar goes from 0 to 100 and never past either", () => {
  assert.equal(percentOf([10, 30], 0, 0), 0);
  assert.equal(percentOf([10, 30], 1, 0.5), 62);
  assert.equal(percentOf([10, 30], 1, 4), 100);
  assert.equal(percentOf([10, 30], 2, 0), 100);
  assert.equal(percentOf([], 0, 0), 100);
});
