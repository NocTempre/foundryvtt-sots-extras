import { test } from "node:test";
import assert from "node:assert/strict";
import { mostOf, steppedRules } from "../scripts/rules/power-math.mjs";

void test("every die a 6, modifiers as they are", () => {
  assert.deepEqual(["1d6 + 2", "1d6min4 + 2d6 - 1", "1d6min6 + 2d6 + 3", "1d6"].map(mostOf), [8, 17, 21, 6]);
});

void test("a smaller Critical step lowers the margin and the step, never raises them", () => {
  assert.deepEqual(steppedRules({ critMargin: 7, critStep: 7 }, ["Critical step 3"]), { critMargin: 3, critStep: 3 });
  assert.deepEqual(steppedRules({ critMargin: 2 }, ["Critical step 3"]), { critMargin: 2 });
  assert.deepEqual(steppedRules({}, ["Critical step 3"]), {});
});
