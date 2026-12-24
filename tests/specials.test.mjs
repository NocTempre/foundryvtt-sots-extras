import { test } from "node:test";
import assert from "node:assert/strict";
import { poolOf, specialRows, specialsOf } from "../scripts/rules/specials.mjs";

void test("a list of specials splits on commas outside brackets", () => {
  assert.deepEqual(specialsOf("Glow (cost 2), Hover, Leap (cost 0 - lands softly, twice)"), [
    { name: "Glow", cost: 2, note: "" },
    { name: "Hover", cost: null, note: "" },
    { name: "Leap", cost: 0, note: "lands softly, twice" },
  ]);
});

void test("a list broken over lines reads as one", () => {
  assert.deepEqual(specialsOf("Glow\n(cost 2), Long\nName (cost 1)").map((s) => [s.name, s.cost]), [["Glow", 2], ["Long Name", 1]]);
});

void test("an empty list has no specials", () => {
  assert.deepEqual(specialsOf(""), []);
});

void test("a pool line gives the pool's name and size", () => {
  assert.deepEqual(poolOf("Pool: Reserve 9"), { name: "Reserve", value: 9 });
  assert.equal(poolOf("nothing here"), null);
});

void test("specialRows gives each special its cost, note and paying pool", () => {
  assert.deepEqual(specialRows("Glow (cost 2 - bright), Hover", "p"), [
    { name: "Glow", cost: 2, pool: "p", note: "bright" },
    { name: "Hover", cost: 0, pool: "p", note: "" },
  ]);
  assert.deepEqual(specialRows("", ""), []);
});
