import { test } from "node:test";
import assert from "node:assert/strict";
import { comparedTo, levelOf, levelsOf } from "../scripts/rules/levels.mjs";

const levels = levelsOf([{ n: 9, name: "Sheer" }, { n: 2, name: "Light" }, { n: 5, name: "Steep" }, { n: 7, name: null }]);

void test("levels pair each number with its name, lowest first, and skip a half-set row", () => {
  assert.deepEqual(levels, [{ n: 2, name: "Light" }, { n: 5, name: "Steep" }, { n: 9, name: "Sheer" }]);
});

void test("a Difficulty names the highest level it reaches", () => {
  assert.equal(levelOf(5, levels), "Steep");
  assert.equal(levelOf(8, levels), "Steep");
  assert.equal(levelOf(12, levels), "Sheer");
  assert.equal(levelOf(1, levels), "");
});

void test("a Difficulty is put in words by how far above the usual one it reaches", () => {
  const levels = [{ n: 3 }, { n: 7 }, { n: 11 }, { n: 15 }];
  assert.deepEqual([5, 7, 9, 11, 14, 15, 20].map((n) => comparedTo(levels, 7, n)), ["easier", "normal", "harder", "harder", "harder", "much", "much"]);
  assert.equal(comparedTo([], 7, 30), "harder");
});
