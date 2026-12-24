import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, isCarried, withCategories } from "../scripts/gumshoe/categories.mjs";

void test("a world gains the missing categories and keeps the GM's own", () => {
  const now = { general: { name: "Belongings", fields: { cost: { name: "Price", type: /** @type {const} */ ("string"), default: "" } } }, mine: { name: "Boats", fields: {} } };
  const out = withCategories(now);
  assert.deepEqual([out.general.name, out.general.fields.cost.name, out.general.fields.kind.name, out.mine], ["Belongings", "Price", "Kind", now.mine]);
  assert.deepEqual(Object.keys(out).sort((x, y) => (x < y ? -1 : Number(x > y))), [...Object.keys(CATEGORIES), "mine"].sort((x, y) => (x < y ? -1 : Number(x > y))));
  // a second pass changes nothing, and the world's own object was not touched
  assert.deepEqual(withCategories(out), out);
  assert.deepEqual(Object.keys(now.general.fields), ["cost"]);
});

void test("what a hero carries is gear, poison and the GM's own categories", () => {
  assert.deepEqual(["general", "poison", "mine", "disease", "sphere"].map(isCarried), [true, true, true, false, false]);
});
