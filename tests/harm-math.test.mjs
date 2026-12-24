import assert from "node:assert/strict";
import { test } from "node:test";
import { harmFormula, harmOf, namesIn } from "../scripts/rules/harm-math.mjs";

void test("a round's cost is a number or dice, in the book's words or Foundry's", () => {
  assert.deepEqual(["3", "1 die", "2 dice", "die", "1d6", "2d6 + 1", "2 dice -1", "", "a lot", "d+3"].map(harmFormula), ["3", "1d6", "2d6", "1d6", "1d6", "2d6 + 1", "2d6 -1", "", "", "1d6 +3"]);
});

void test("a printed list gives its names", () => {
  assert.deepEqual(namesIn("Stealth, Sway, or Bind Wounds"), ["Stealth", "Sway", "Bind Wounds"]);
  assert.deepEqual(namesIn(""), []);
});

void test("a poison's effect goes on only where its fields say how", () => {
  const fields = { minorHarm: "1", minorRounds: 4, severeMore: 3, severeLong: true };
  assert.deepEqual(harmOf(fields, "minor"), { formula: "1", rounds: 4, more: 0, lower: [], adds: 0, long: false });
  assert.deepEqual(harmOf(fields, "severe"), { formula: "", rounds: null, more: 3, lower: [], adds: 0, long: true });
  // rounds alone say how long, not what it does
  assert.equal(harmOf({ minorRounds: 4 }, "minor"), null);
});
