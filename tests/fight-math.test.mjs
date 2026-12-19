import { test } from "node:test";
import assert from "node:assert/strict";
import { aidLasts, bandBetween, coverPenalty, hasTag, pairKey, shotAt, tagNumber, tooNear } from "../scripts/rules/fight-math.mjs";

test("a shot a band past its own is harder, and past that it does not reach", () => {
  const at = (/** @type {number[]} */ reach) => [1, 2, 3, 4, 5].map((n) => shotAt(reach, n, 2)).map((s) => (s.out ? "out" : s.raise));
  assert.deepEqual(at([1]), [0, 0, "out", "out", "out"]);
  assert.deepEqual(at([2]), [0, 0, 2, "out", "out"]);
  assert.deepEqual(at([4]), [0, 0, 0, 0, 2]);
  assert.deepEqual(at([1, 3]), [0, 0, 0, 2, "out"]);
  assert.deepEqual(shotAt([4], 0, 2), { raise: 0, out: false });
  assert.deepEqual(shotAt([], 5, 2), { raise: 0, out: false });
  assert.deepEqual([tooNear([4], 1), tooNear([1, 3], 1), tooNear([4], 2), tooNear([], 1)], [true, false, false, false]);
});

test("a distance is the same from either side", () => {
  assert.equal(pairKey("b", "a"), pairKey("a", "b"));
  assert.equal(bandBetween({ [pairKey("a", "b")]: 3 }, "b", "a"), 3);
  assert.equal(bandBetween(undefined, "b", "a"), 0);
});

test("full cover hinders the attacks made from it", () => {
  assert.equal(coverPenalty({ health: 2 }, ["morale"]), 2);
  assert.equal(coverPenalty({ morale: 3 }, ["health"]), 0);
  assert.equal(coverPenalty({ health: 1, morale: 3 }, ["morale"]), 3);
  assert.equal(coverPenalty({ health: -1 }, ["health"]), 0);
});

test("a weapon's tags are read by their word", () => {
  assert.equal(tagNumber(["Loud", "Armor-piercing 2"], "armor-piercing"), 2);
  assert.equal(tagNumber(["Loud"], "armor-piercing"), 0);
  assert.ok(hasTag(["Reload"], "reload") && !hasTag([], "reload"));
});

test("help counts in the round it is given and the next", () => {
  assert.deepEqual([1, 2, 3, 4].map((now) => aidLasts(2, now)), [false, true, true, false]);
});
