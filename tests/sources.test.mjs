import assert from "node:assert/strict";
import { test } from "node:test";
import { changesOf, pageIn, saidBy } from "../scripts/rules/sources.mjs";

const fixed = (/** @type {string} */ id) => id === "bands";
const same = (/** @type {unknown} */ a, /** @type {unknown} */ b) => JSON.stringify(a) === JSON.stringify(b);
const lf = { values: { a: 1, b: 2 }, tables: { bands: [{ name: "One", edge: 4 }], levels: [{ n: 1 }, { n: 2 }] }, pages: { a: "LF p. 1", bands: "LF p. 2" } };
const core = { values: { a: 5, c: 3 }, tables: { bands: [{ edge: 6 }], levels: [{ n: 9 }] }, pages: { a: "SotS p. 10" } };

void test("the core book stands over another, whichever came first; a fixed table is made of both", () => {
  assert.deepEqual(saidBy({ lf, core }, fixed), { values: { a: 5, b: 2, c: 3 }, tables: { bands: [{ name: "One", edge: 6 }], levels: [{ n: 9 }] } });
  assert.deepEqual(saidBy({ core, lf }, fixed), saidBy({ lf, core }, fixed));
  assert.deepEqual([pageIn({ lf, core }, "a"), pageIn({ lf, core }, "b"), pageIn({ lf }, "bands"), pageIn({}, "a")], ["SotS p. 10", "", "LF p. 2", ""]);
});

void test("a cell one book leaves blank in a fixed table is another's", () => {
  const blank = { ...core, tables: { bands: [{ name: null, edge: 6 }, { name: null, edge: null }] } };
  const more = { ...lf, tables: { bands: [{ name: "One", edge: 4 }, { name: "Two", edge: 8 }] } };
  assert.deepEqual(saidBy({ lf: more, core: blank }, fixed).tables.bands, [{ name: "One", edge: 6 }, { name: "Two", edge: 8 }]);
});

void test("a book's own rows, their keys begun with its id, stand beside another's table", () => {
  const own = { key: "xyz-effect1" };
  const xyz = { values: {}, tables: { levels: [own, { key: "effect1" }] } };
  assert.deepEqual(saidBy({ xyz, core }, fixed).tables.levels, [{ n: 9 }, own]);
  assert.deepEqual(saidBy({ xyz }, fixed).tables.levels, xyz.tables.levels);
});

void test("a first import writes what the book says, over what was typed before it", () => {
  assert.deepEqual(changesOf({ values: { a: 8 }, tables: {} }, {}, { lf }, fixed, same), { values: lf.values, tables: lf.tables });
});

void test("a value the GM changed since the import stays; one the GM blanked is filled again", () => {
  const now = { values: { a: 7 }, tables: { bands: lf.tables.bands, levels: [{ n: 3 }] } };
  assert.deepEqual(changesOf(now, { lf }, { lf, core }, fixed, same), { values: { b: 2, c: 3 }, tables: { bands: [{ name: "One", edge: 6 }] } });
});

void test("a book taken away gives the other's values back and leaves the GM's", () => {
  const now = { values: { a: 5, b: 2, c: 4 }, tables: { levels: [{ n: 9 }] } };
  assert.deepEqual(changesOf(now, { lf, core }, { lf }, fixed, same), { values: { a: 1, b: 2 }, tables: { bands: lf.tables.bands, levels: lf.tables.levels } });
  assert.deepEqual(changesOf({ values: { a: 1, b: 9 }, tables: {} }, { lf }, {}, fixed, same).values, { a: null });
});
