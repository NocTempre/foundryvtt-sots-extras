import { test } from "node:test";
import assert from "node:assert/strict";
import { airDifficulty, hazardFormula, hazardName } from "../scripts/rules/hazard-math.mjs";

void test("a hazard deals so much a story, or a die with its modifier and its least", () => {
  assert.equal(hazardFormula({ each: 4 }, 3, -4), "8");
  assert.equal(hazardFormula({ each: 4 }, 1, -4), "");
  assert.equal(hazardFormula({ modifier: -3, least: 2 }, 1, 0), "max(1d6 - 3, 2)");
  assert.equal(hazardFormula({ modifier: 0 }, 1, 0), "1d6");
  assert.equal(hazardFormula({ modifier: 3, least: 1 }, 1, 1), "1d6 + 4");
  assert.equal(hazardFormula({ name: "Nothing set" }, 1, 0), "");
  assert.equal(hazardName({ kind: "Acid", name: "a splash" }), "Acid: a splash");
});

void test("a test without air is harder each round, for the active and for the Dazed", () => {
  const rules = { airTest: 3, airRise: 2, airActive: 4, airDazed: 5 };
  assert.equal(airDifficulty(rules, { round: 1, fails: 0, tested: 0 }, false), 3);
  assert.equal(airDifficulty(rules, { round: 3, fails: 0, tested: 0 }, true), 11);
  assert.equal(airDifficulty(rules, { round: 2, fails: 1, tested: 1 }, false), 10);
  // breath still held
  assert.equal(airDifficulty(rules, { round: -1, fails: 0, tested: 0 }, false), 3);
  // the GM said what being Dazed adds this time
  assert.equal(airDifficulty(rules, { round: 2, fails: 1, tested: 1, dazed: 1 }, false), 6);
});
