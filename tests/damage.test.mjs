import { test } from "node:test";
import assert from "node:assert/strict";
import { TRACKS_FOR, damageTaken, hits, attackOutcome, damageFormula } from "../scripts/sheet/damage-math.mjs";

test("Armor or Grit takes points off the damage, never below 0", () => {
  assert.equal(damageTaken(5, 2), 3);
  assert.equal(damageTaken(1, 3), 0);
  assert.equal(damageTaken(4, Number.NaN), 4);
});

test("Warfare hurts Health, Sway Morale, Sorcery either", () => {
  assert.deepEqual([TRACKS_FOR.warfare, TRACKS_FOR.sway, TRACKS_FOR.sorcery], [["health"], ["morale"], ["health", "morale"]]);
});

test("an attack that reaches the Threshold hits", () => {
  assert.equal(hits(4, 4), true);
  assert.equal(hits(3, 4), false);
});

test("a critical and extra targets come from the margin, as the rules values set them", () => {
  // made-up values; the book's come by import
  const rules = { critMargin: 4, cleaveRank: 6, cleaveStep: 2 };
  assert.deepEqual(attackOutcome(3, 4, 9, rules), { hit: false, crit: false, extra: 0 });
  assert.deepEqual(attackOutcome(7, 4, 2, rules), { hit: true, crit: false, extra: 0 });
  assert.deepEqual(attackOutcome(8, 4, 2, rules), { hit: true, crit: true, extra: 0 });
  // rated high enough: one more foe for every full step over
  assert.deepEqual(attackOutcome(9, 4, 6, rules), { hit: true, crit: true, extra: 2 });
  // no rules values: a hit and nothing more
  assert.deepEqual(attackOutcome(20, 4, 9, {}), { hit: true, crit: false, extra: 0 });
});

test("damage dice: the spend sets the first die's floor, a critical and spends add dice", () => {
  assert.equal(damageFormula({ spent: 0, crit: false, extraDice: 0, modifier: 1 }), "1d6 + 1");
  assert.equal(damageFormula({ spent: 3, crit: true, extraDice: 1, modifier: 1 }), "1d6min3 + 2d6 + 1");
  assert.equal(damageFormula({ spent: 9, crit: false, extraDice: 0, modifier: -1 }), "1d6min6 - 1");
});
