import { test } from "node:test";
import assert from "node:assert/strict";
import { fitting, timeOf } from "../scripts/rules/reminder-math.mjs";

const item = (/** @type {string} */ categoryId, /** @type {any} */ fields, /** @type {any} */ flags = {}) => ({ type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": flags } });

void test("a disease reminds of the time it moves in, unless the table counts that already or it is over", () => {
  const ill = { moves: "day", difficulty: 5, resist: "Health", stage1: "You squeak." };
  assert.deepEqual(timeOf(item("disease", ill, { stage: 1 })), { field: "moves", icon: "fa-virus", time: "day", asks: true });
  assert.equal(timeOf(item("disease", ill)), null, "no stage of it left");
  for (const moves of ["Scene", "adventure", ""]) assert.equal(timeOf(item("disease", { ...ill, moves }, { stage: 1 })), null);
});

void test("a poison reminds of its onset once taken and until it takes hold, a curse of its length", () => {
  const poison = { onset: "2 hours", test: "Difficulty 4 Morale", minor: "Hiccups." };
  assert.equal(timeOf(item("poison", poison)), null, "only carried");
  assert.deepEqual(timeOf(item("poison", poison, { taken: true })), { field: "onset", icon: "fa-flask", time: "2 hours", asks: true });
  assert.equal(timeOf(item("poison", poison, { taken: true, effect: "minor" })), null);
  assert.deepEqual(timeOf(item("curse", { duration: "a week" })), { field: "duration", icon: "fa-eye", time: "a week", asks: false });
  assert.equal(timeOf(item("curse", { duration: "" })), null);
});

void test("as many fit as there is room for, with room kept for the button of the rest", () => {
  assert.equal(fitting([100, 100], 200, 50), 2);
  assert.equal(fitting([100, 100, 100], 250, 50), 2);
  assert.equal(fitting([100, 100, 100], 240, 50), 1);
  assert.equal(fitting([100], 90, 50), 0);
});
