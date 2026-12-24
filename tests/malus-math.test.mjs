import assert from "node:assert/strict";
import test from "node:test";
import { comesTo, eachMakes, usedOf } from "../scripts/rules/malus-math.mjs";

/** @type {Record<string, number>} */
const RATES = { malusGeneral: 2, malusAttack: 4, malusInvestigative: 5 };
const buys = (/** @type {import("../scripts/rules/malus-math.mjs").Buys} */ kind, /** @type {number} */ n, rules = RATES) => comesTo(n, eachMakes(kind, rules));

void test("a foe's points come to what the rules' rates say, and what is left over buys nothing", () => {
  assert.equal(buys("attack", 3), 12);
  assert.equal(buys("general", 5), 2);
  assert.deepEqual([4, 5, 14, 15].map((n) => buys("investigative", n)), [0, 1, 2, 3]);
});

void test("what buys nothing is not spent", () => {
  const used = (/** @type {import("../scripts/rules/malus-math.mjs").Buys} */ kind, /** @type {number} */ n) => usedOf(n, eachMakes(kind, RATES));
  assert.deepEqual([0, 4, 5, 9, 14].map((n) => used("investigative", n)), [0, 0, 5, 5, 10]);
  assert.equal(used("general", 5), 4);
  assert.equal(used("attack", 3), 3);
});

void test("a rate the rules do not hold is a point for a point", () => {
  for (const kind of /** @type {const} */ (["attack", "general", "investigative"])) assert.equal(buys(kind, 3, {}), 3);
  assert.equal(buys("general", -2), 0);
});
