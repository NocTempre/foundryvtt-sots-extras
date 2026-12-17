import { test } from "node:test";
import assert from "node:assert/strict";
import { levelOf, levelsOf } from "../scripts/rules/levels.mjs";

const levels = levelsOf({ level1: 2, level1Name: "Light", level2: 5, level2Name: "Steep", level3: 9, level3Name: "Sheer", level4: 7 });

test("levels pair each number with its name, lowest first, and skip a half-set pair", () => {
  assert.deepEqual(levels, [{ n: 2, name: "Light" }, { n: 5, name: "Steep" }, { n: 9, name: "Sheer" }]);
});

test("a Difficulty names the highest level it reaches", () => {
  assert.equal(levelOf(5, levels), "Steep");
  assert.equal(levelOf(8, levels), "Steep");
  assert.equal(levelOf(12, levels), "Sheer");
  assert.equal(levelOf(1, levels), "");
});
