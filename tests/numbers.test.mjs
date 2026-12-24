import { test } from "node:test";
import assert from "node:assert/strict";
import { int, whole } from "../scripts/numbers.mjs";

void test("a typed value counts as a whole number, and nothing as 0", () => {
  assert.deepEqual(["3", 2.9, "-2.9", "", null, undefined, "x"].map(int), [3, 2, -2, 0, 0, 0, 0]);
});

void test("whole never goes below 0", () => {
  assert.deepEqual(["3", -2, "", "x"].map(whole), [3, 0, 0, 0]);
});
