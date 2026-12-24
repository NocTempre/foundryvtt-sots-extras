import { test } from "node:test";
import assert from "node:assert/strict";
import { aidLasts, bandBetween, coverPenalty, hasTag, isOut, pairKey, pierceTags, shotAt, tagNumber, tooNear } from "../scripts/rules/fight-math.mjs";

void test("a shot a band past its own is harder, and past that it does not reach", () => {
  const at = (/** @type {number[]} */ reach) => [1, 2, 3, 4, 5].map((n) => shotAt(reach, n, 2, 2)).map((s) => (s.out ? "out" : s.raise));
  assert.deepEqual(at([1]), [0, 0, "out", "out", "out"]);
  assert.deepEqual(at([2]), [0, 0, 2, "out", "out"]);
  assert.deepEqual(at([4]), [0, 0, 0, 0, 2]);
  assert.deepEqual(at([1, 3]), [0, 0, 0, 2, "out"]);
  // a thrown weapon never goes past the band it can be thrown to
  const thrown = (/** @type {number[]} */ reach, /** @type {number} */ most) => [1, 2, 3, 4, 5].map((n) => shotAt(reach, n, 2, 2, most)).map((s) => (s.out ? "out" : s.raise));
  assert.deepEqual(thrown([2], 3), [0, 0, 2, "out", "out"]);
  assert.deepEqual(thrown([2], 2), [0, 0, "out", "out", "out"]);
  assert.deepEqual(thrown([1, 3], 3), [0, 0, 0, "out", "out"]);
  // a rules value left blank judges no blow by hand, and a thrown weapon still by its own reach
  assert.deepEqual([2, 5].map((n) => shotAt([1], n, 2, 0)), [{ raise: 0, out: false }, { raise: 0, out: false }]);
  assert.deepEqual(shotAt([1, 3], 4, 2, 0), { raise: 2, out: false });
  assert.deepEqual(shotAt([4], 0, 2, 2), { raise: 0, out: false });
  assert.deepEqual(shotAt([], 5, 2, 2), { raise: 0, out: false });
  assert.deepEqual([tooNear([4], 1), tooNear([1, 3], 1), tooNear([4], 2), tooNear([], 1)], [true, false, false, false]);
});

void test("a distance is the same from either side", () => {
  assert.equal(pairKey("b", "a"), pairKey("a", "b"));
  assert.equal(bandBetween({ [pairKey("a", "b")]: 3 }, "b", "a"), 3);
  assert.equal(bandBetween(undefined, "b", "a"), 0);
});

void test("full cover hinders the attacks made from it", () => {
  assert.equal(coverPenalty({ health: 2 }, ["morale"]), 2);
  assert.equal(coverPenalty({ morale: 3 }, ["health"]), 0);
  assert.equal(coverPenalty({ health: 1, morale: 3 }, ["morale"]), 3);
  assert.equal(coverPenalty({ health: -1 }, ["health"]), 0);
});

void test("a weapon's tags are read by their word", () => {
  assert.equal(tagNumber(["Loud", "Armor-piercing 2"], "armor-piercing"), 2);
  assert.equal(tagNumber(["Loud"], "armor-piercing"), 0);
  assert.ok(hasTag(["Reload"], "reload") && !hasTag([], "reload"));
});

void test("help counts in the round it is given and the next", () => {
  assert.deepEqual([1, 2, 3, 4].map((now) => aidLasts(2, now)), [false, true, true, false]);
});

void test("an attack that pierces more keeps its other tags and adds to what it ignored", () => {
  assert.deepEqual(pierceTags(["Reload", "Armor-piercing 1"], 3, 0), ["Reload", "Armor-piercing 4"]);
  assert.deepEqual(pierceTags([], 0, 3), ["Grit-piercing 3"]);
  assert.equal(tagNumber(pierceTags([], 3, 3), "armor-piercing"), 3);
  assert.deepEqual(pierceTags(["Reload"], 0, 0), ["Reload"]);
});

void test("one track run out takes a foe down, unless it lingers", () => {
  assert.equal(isOut([true, false], false), true);
  assert.equal(isOut([true, false], true), false);
  assert.equal(isOut([true, true], true), true);
  // one that lacks a track lingers on the one it has
  assert.equal(isOut([true], true), true);
  assert.equal(isOut([], true), false);
});
