import { test } from "node:test";
import assert from "node:assert/strict";
import { damageTaken, hits, attackOutcome, damageFormula, drainSteps, liftOf, saidFormula } from "../scripts/sheet/damage-math.mjs";

void test("Armor or Grit takes points off the damage, never below 0", () => {
  assert.equal(damageTaken(5, 2), 3);
  assert.equal(damageTaken(1, 3), 0);
  assert.equal(damageTaken(4, Number.NaN), 4);
});

void test("an attack that reaches the Threshold hits", () => {
  assert.equal(hits(4, 4), true);
  assert.equal(hits(3, 4), false);
});

void test("a critical and extra targets come from the margin, as the rules values set them", () => {
  // made-up values; the book's come by import
  const rules = { critMargin: 4, cleaveRank: 6, cleaveStep: 2 };
  assert.deepEqual(attackOutcome(3, 4, 9, rules), { hit: false, crit: 0, extra: 0 });
  assert.deepEqual(attackOutcome(7, 4, 2, rules), { hit: true, crit: 0, extra: 0 });
  assert.deepEqual(attackOutcome(8, 4, 2, rules), { hit: true, crit: 1, extra: 0 });
  // and a die more for each step beyond it
  assert.equal(attackOutcome(13, 4, 2, { ...rules, critStep: 3 }).crit, 2);
  assert.equal(attackOutcome(14, 4, 2, { ...rules, critStep: 3 }).crit, 3);
  // rated high enough: one more foe for every full step over
  assert.deepEqual(attackOutcome(9, 4, 6, rules), { hit: true, crit: 1, extra: 2 });
  // no rules values: a hit and nothing more
  assert.deepEqual(attackOutcome(20, 4, 9, {}), { hit: true, crit: 0, extra: 0 });
});

void test("damage dice: the spend sets the first die's floor, a critical and spends add dice", () => {
  assert.equal(damageFormula({ spent: 0, crit: 0, extraDice: 0, modifier: 1 }), "1d6 + 1");
  assert.equal(damageFormula({ spent: 3, crit: 1, extraDice: 1, modifier: 1 }), "1d6min3 + 2d6 + 1");
  assert.equal(damageFormula({ spent: 9, crit: 0, extraDice: 0, modifier: -1 }), "1d6min6 - 1");
  // dice typed in place of the ordinary one: the first takes the floor, a plain number has none
  assert.equal(damageFormula({ spent: 3, crit: 0, extraDice: 0, modifier: 1, base: "2d8 + 1" }), "1d8min3 + 1d8 + 1 + 1");
  assert.equal(damageFormula({ spent: 3, crit: 1, extraDice: 0, modifier: 0, base: "4" }), "4 + 1d6");
});

void test("a die's floor is said in words", () => {
  assert.equal(saidFormula("1d6min4 + 1d6 + 1", (n) => `(at least ${n})`), "1d6 (at least 4) + 1d6 + 1");
  assert.equal(saidFormula("1d6 + 1", (n) => n), "1d6 + 1");
});

void test("a hit drains the fullest General pool, then the named one, before the track", () => {
  const pools = [
    { id: "a", key: "athletics", pool: 2, general: true },
    { id: "f", key: "fighting", pool: 3, general: true },
    { id: "s", key: "sorcery", pool: 1, general: false },
  ];
  assert.deepEqual(drainSteps(4, ["highest-general"], pools), { steps: [{ id: "f", n: 3 }], rest: 1 });
  assert.deepEqual(drainSteps(7, ["highest-general", "highest-general", "sorcery"], pools), { steps: [{ id: "f", n: 3 }, { id: "a", n: 2 }, { id: "s", n: 1 }], rest: 1 });
  assert.deepEqual(drainSteps(2, ["sorcery", "highest-general"], pools), { steps: [{ id: "s", n: 1 }, { id: "f", n: 1 }], rest: 0 });
  assert.deepEqual(drainSteps(3, [], pools), { steps: [], rest: 3 });
  assert.deepEqual(drainSteps(3, ["nothing"], pools), { steps: [], rest: 3 });
});

void test("points spent raise the lowest die, never past its highest side", () => {
  const dice = [{ shows: 5, faces: 6 }, { shows: 2, faces: 6 }];
  assert.equal(liftOf(dice, 4), 2);
  assert.equal(liftOf(dice, 9), 4);
  assert.equal(liftOf(dice, 1), 0);
  assert.equal(liftOf([], 3), 0);
});
