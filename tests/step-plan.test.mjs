import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedBy, leftOf, namedIn, planOf } from "../tools/e2e/step-plan.mjs";

const plain = (/** @type {string[]} */ ...names) => names.map((name) => ({ name }));
const played = (/** @type {{name: string}[]} */ steps, /** @type {boolean[]} */ plan) => steps.filter((_, i) => plan[i]).map((s) => s.name).join("");

void test("all steps are played, or those asked for with the three before each", () => {
  const steps = plain("a", "b", "c", "d", "e", "f", "g", "h", "i", "j");
  assert.equal(played(steps, planOf(steps, null)), "abcdefghij");
  assert.equal(played(steps, planOf(steps, ["f"])), "cdef");
  assert.equal(played(steps, planOf(steps, ["a", "i"])), "afghi");
  assert.throws(() => planOf(steps, ["z"]), /no such step: z/u);
});

void test("what a step needs is played too, and what that needs; what adds all up is not", () => {
  const steps = [...plain("a"), { name: "b", needs: ["a"] }, ...plain("c", "d", "e", "f"), { name: "g", needs: ["b"] }, { name: "h", whole: true }];
  assert.equal(played(steps, planOf(steps, ["g"])), "abdefg");
  assert.equal(played(steps, planOf(steps, ["g", "h"])), "abdefg");
  assert.throws(() => planOf([{ name: "a", needs: ["gone"] }], ["a"]), /no such step/u);
});

void test("a step is blocked by what it needs, unless that passed; one that adds all up by any", () => {
  const states = /** @type {Map<string, import("../tools/e2e/step-plan.mjs").State>} */ (new Map([["a", "passed"], ["b", "failed"], ["c", "jumped over"]]));
  assert.equal(blockedBy({ name: "x" }, states), "");
  assert.equal(blockedBy({ name: "x", needs: ["a"] }, states), "");
  assert.equal(blockedBy({ name: "x", needs: ["a", "b", "c"] }, states), "b, c");
  assert.equal(blockedBy({ name: "x", whole: true }, states), "b, c");
});

void test("what a run left is what failed, was blocked or never came; with nothing left it is all of them", () => {
  const steps = /** @type {{name: string, state: import("../tools/e2e/step-plan.mjs").State, whole?: boolean}[]} */ ([{ name: "a", state: "passed" }, { name: "b", state: "failed" }, { name: "c", state: "blocked" }, { name: "d", state: "not reached" }, { name: "e", state: "jumped over" }, { name: "f", state: "blocked", whole: true }]);
  assert.deepEqual(leftOf(steps), ["b", "c", "d"]);
  assert.equal(leftOf(steps.filter((s) => s.state === "passed" || s.whole)), null);
  assert.equal(leftOf([]), null);
});

void test("steps are asked for by name, or by a part of it", () => {
  const steps = plain("scene 1: its clues", "scene 1: its fight", "scene 10: its clues", "scene 1");
  assert.deepEqual(namedIn(steps, "scene 1"), ["scene 1"]);
  assert.deepEqual(namedIn(steps, "Scene 1: | 10"), ["scene 1: its clues", "scene 1: its fight", "scene 10: its clues"]);
  assert.equal(namedIn(steps, ""), null);
  assert.throws(() => namedIn(steps, "scene 2"), /no step is called scene 2/u);
});
