import { test } from "node:test";
import assert from "node:assert/strict";
import { after } from "../scripts/points-math.mjs";

const at = (/** @type {number} */ value) => ({ value, min: -12, max: 10 });

void test("a loss stops at the least, a gain at the most, and one already past either stays there", () => {
  assert.deepEqual([after(at(10), { lose: 3 }), after(at(-10), { lose: 5 }), after(at(-14), { lose: 1 })], [7, -12, -14]);
  assert.deepEqual([after(at(4), { gain: 3 }), after(at(8), { gain: 5 }), after(at(13), { gain: 2 })], [7, 10, 13]);
});

void test("a loss never gives points, nor a gain takes them", () => {
  assert.deepEqual([after(at(5), { lose: -2 }), after(at(5), { gain: -2 })], [5, 5]);
});

void test("a number set by hand is kept above the most, and not under the least", () => {
  assert.deepEqual([after(at(5), { set: 15 }), after(at(5), { set: -20 })], [15, -12]);
});

void test("a pool with no most gets nothing given, and spends no more than it has", () => {
  const pool = (/** @type {number} */ value, max = 0) => ({ value, min: 0, max });
  assert.deepEqual([after(pool(0), { gain: 3 }), after(pool(4), { gain: 3 }), after(pool(4), { lose: 9 })], [0, 4, 0]);
  assert.deepEqual([after(pool(12, 9), { gain: 1 }), after(pool(8, 9), { gain: 3 }), after(pool(2, 9), { set: 11 })], [12, 9, 11]);
});
