import { test } from "node:test";
import assert from "node:assert/strict";
import { ignores } from "../scripts/rules/frailty-math.mjs";

const rules = { each: 1, both: 3 };

void test("a rank ignores Armor, or Grit where that was picked; from the rank for both, both", () => {
  assert.deepEqual(ignores(1, "", rules), { health: 1, morale: 0 });
  assert.deepEqual(ignores(2, "morale", rules), { health: 0, morale: 2 });
  assert.deepEqual(ignores(3, "morale", rules), { health: 3, morale: 3 });
});

void test("with the rules unset nothing is ignored, and no rank counts for both", () => {
  assert.deepEqual(ignores(3, "health", { each: 0, both: 0 }), { health: 0, morale: 0 });
  assert.deepEqual(ignores(4, "health", { each: 2, both: 0 }), { health: 8, morale: 0 });
});
