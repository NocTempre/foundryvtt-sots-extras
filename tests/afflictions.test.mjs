import { test } from "node:test";
import assert from "node:assert/strict";
import { affliction, ails, isGear, resistOf } from "../scripts/sheet/afflictions.mjs";

const item = (/** @type {string} */ categoryId, fields = {}, flags = {}) => ({ id: "x", uuid: "u", name: "Thing", type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": flags } });

test("a disease and a curse ail the hero who holds them; a poison once it is taken", () => {
  assert.deepEqual(["disease", "curse", "poison", "general", "sphere"].map((c) => ails(item(c))), [true, true, false, false, false]);
  assert.ok(ails(item("poison", {}, { taken: true })));
  assert.deepEqual(["disease", "poison", "general", "mine", "sphere"].map((c) => isGear(item(c))), [false, true, true, true, false]);
  assert.ok(!isGear(item("poison", {}, { taken: true })) && isGear({ type: "weapon" }));
  const weapon = { type: "sots-extras.ability", system: { kind: "attack" } };
  assert.ok(isGear(weapon) && !isGear({ ...weapon, flags: { "sots-extras": { imported: true } } }) && !isGear({ ...weapon, system: { kind: "talent" } }));
});

test("the test to resist is read from a number and a track, or from a line of text", () => {
  assert.deepEqual(resistOf(7, "Health"), { track: "health", difficulty: 7 });
  assert.deepEqual(resistOf("Difficulty 5 Morale (Difficulty 2 if warned)"), { track: "morale", difficulty: 5 });
  assert.equal(resistOf("the GM says"), null);
  assert.equal(resistOf(0, "Health"), null);
});

test("a disease's stage stays within the stages it has", () => {
  const sick = affliction(item("disease", { difficulty: 5, resist: "Morale", stage1: "Sneezing.", stage2: "Barking." }, { stage: 9 }));
  assert.deepEqual([sick.stages, sick.stage, sick.stageText, sick.resist?.difficulty], [2, 2, "Barking.", 5]);
  assert.deepEqual(affliction(item("disease")).stages, 0);
  assert.deepEqual(affliction(item("curse", { power: 3, effect: "Hops." })).lines, [{ field: "effect", text: "Hops." }]);
});
