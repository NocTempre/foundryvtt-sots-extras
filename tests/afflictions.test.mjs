import { test } from "node:test";
import assert from "node:assert/strict";
import { affliction, ails, asPlayer, hiddenFields, isGear, resistOf, resisted } from "../scripts/sheet/afflictions.mjs";

const item = (/** @type {string} */ categoryId, fields = {}, flags = {}) => ({ id: "x", uuid: "u", name: "Thing", type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": flags } });

void test("a disease and a curse ail the hero who holds them; a poison once it is taken", () => {
  assert.deepEqual(["disease", "curse", "poison", "general", "sphere"].map((c) => ails(item(c))), [true, true, false, false, false]);
  assert.ok(ails(item("poison", {}, { taken: true })));
  assert.deepEqual(["disease", "poison", "general", "mine", "sphere"].map((c) => isGear(item(c))), [false, true, true, true, false]);
  assert.ok(!isGear(item("poison", {}, { taken: true })) && isGear({ type: "weapon" }));
  const weapon = { type: "sots-extras.ability", system: { kind: "attack" } };
  assert.ok(isGear(weapon) && !isGear({ ...weapon, flags: { "sots-extras": { imported: true } } }) && !isGear({ ...weapon, system: { kind: "talent" } }));
});

void test("the test to resist is read from a number and a track, or from a line of text", () => {
  assert.deepEqual(resistOf(7, "Health"), { track: "health", difficulty: 7 });
  assert.deepEqual(resistOf("Difficulty 5 Morale (Difficulty 2 if warned)"), { track: "morale", difficulty: 5 });
  assert.equal(resistOf("the GM says"), null);
  assert.equal(resistOf(0, "Health"), null);
});

void test("a disease's stage stays within the stages it has", () => {
  const sick = affliction(item("disease", { difficulty: 5, resist: "Morale", stage1: "Sneezing.", stage2: "Barking." }, { stage: 9 }));
  assert.deepEqual([sick.stages, sick.stage, sick.stageText, sick.resist?.difficulty], [2, 2, "Barking.", 5]);
  assert.deepEqual(affliction(item("disease")).stages, 0);
  assert.deepEqual(affliction(item("curse", { power: 3, effect: "Hops." })).lines, [{ field: "effect", text: "Hops." }]);
});

void test("what a stage takes as a scene starts comes off Health, or Morale where the item says so", () => {
  const takes = (/** @type {string|undefined} */ diceOn) => affliction(item("disease", { stage1: "Hums.", dice: "2", diceOn }, { stage: 1 }));
  assert.deepEqual([undefined, "", "Health", "Morale"].map((on) => takes(on).diceOn), ["health", "health", "health", "morale"]);
  assert.equal(takes("Morale").dice, 2);
});

void test("the test to resist moves a disease a stage, within the stages it has", () => {
  const sick = (/** @type {number} */ stage) => affliction(item("disease", { stage1: "Sneezing.", stage2: "Barking." }, { stage }));
  assert.deepEqual([resisted(sick(1), true), resisted(sick(1), false)], [{ stage: 0 }, { stage: 2 }]);
  assert.deepEqual([resisted(sick(0), true), resisted(sick(2), false)], [null, null]);
  assert.equal(resisted(affliction(item("disease")), false), null);
});

void test("a passed test only holds a disease that says so", () => {
  const fog = affliction(item("disease", { stage1: "Sneezing.", stage2: "Barking.", holds: true }, { stage: 1 }));
  assert.deepEqual([fog.holds, resisted(fog, true), resisted(fog, false)], [true, null, { stage: 2 }]);
});

void test("a curse has stages, and no test moves it", () => {
  const curse = affliction(item("curse", { effect: "Hops.", stage1: "Hops higher.", stage2: "Never lands.", holds: true }, { stage: 2 }));
  assert.deepEqual([curse.stages, curse.stageText, curse.holds, curse.resist], [2, "Never lands.", false, null]);
  assert.deepEqual([resisted(curse, true), resisted(curse, false)], [null, null]);
});

void test("a player reads a curse's stages and escape clause once the GM shows them, and no stage to come", () => {
  const curse = (/** @type {Record<string, unknown>} */ shows) => item("curse", { effect: "Hops.", stage1: "Hops higher.", stage2: "Never lands.", stage3: "Gone.", escape: "Apologize.", ...shows }, { stage: 2 });
  const read = (/** @type {Record<string, unknown>} */ shows) => {
    const { stages, stageText, lines } = asPlayer(affliction(curse(shows)));
    return [stages, stageText, lines.map((l) => l.field)];
  };
  assert.deepEqual(read({}), [0, "", ["effect"]]);
  assert.deepEqual(read({ showsStages: true, showsEscape: true }), [3, "Never lands.", ["effect", "escape"]]);
  assert.deepEqual(hiddenFields(curse({})), ["stage1", "stage2", "stage3", "stage4", "stage5", "escape", "showsStages", "showsEscape"]);
  assert.deepEqual(hiddenFields(curse({ showsStages: true, showsEscape: true })), ["stage3", "stage4", "stage5", "showsStages", "showsEscape"]);
  const sick = item("disease", { stage1: "Sneezing." }, { stage: 1 });
  assert.deepEqual([asPlayer(affliction(sick)).stages, hiddenFields(sick)], [1, []]);
});

void test("a poison settles into one effect, and shows only that", () => {
  const fields = { onset: "At once", test: "Difficulty 4 Morale", minor: "Hiccups.", severe: "Louder hiccups." };
  const taken = affliction(item("poison", fields));
  assert.deepEqual([resisted(taken, true), resisted(taken, false)], [{ effect: "minor" }, { effect: "severe" }]);
  const held = affliction(item("poison", fields, { effect: "severe" }));
  assert.deepEqual([held.resist, held.lines], [null, [{ field: "severe", text: "Louder hiccups." }]]);
  assert.equal(resisted(held, true), null);
  assert.equal(resisted(affliction(item("poison", { test: "Difficulty 4 Morale" })), true), null);
});
