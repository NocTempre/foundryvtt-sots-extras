import { test } from "node:test";
import assert from "node:assert/strict";
import { specialAt } from "../scripts/importer/special-list.mjs";

const says = (/** @type {any} */ value) => /** @type {any} */ ({ says: value });
const read = (/** @type {any} */ op) => op.says;

void test("a row of the list is its name, its price and what it does, a number none is read for the GM's to set", () => {
  const row = { key: "special1", page: 9, fields: { name: says("Hoot"), cost: says(3), orCost: says(6), note: says("3 or 6"), text: says("It hoots, well-\nknown.") }, does: [{ stat: "armor", lasts: "always", n: says(2) }, { stat: "half", lasts: "round" }], uses: { most: says(1), back: "fight" } };
  const special = specialAt(row, read);
  assert.deepEqual([special.name, special.cost, special.orCost, special.note, special.text, special.asks], ["Hoot", 3, 6, "3 or 6", "It hoots, well-known.", false]);
  assert.deepEqual([special.does.map((d) => [d.stat, d.lasts, d.n]), special.uses], [[["armor", "always", 2], ["half", "round", null]], { most: 1, back: "fight" }]);
});

void test("one that prints no price asks for it, and is free until then", () => {
  const special = specialAt({ key: "special2", page: 9, fields: { name: says("Dive"), text: says("It dives.") }, asks: true }, read);
  assert.deepEqual([special.cost, special.orCost, special.uses, special.asks], [0, null, null, true]);
});
