import assert from "node:assert/strict";
import { test } from "node:test";
import { filledIn, levelsOf, lifeAt, paidOf, paidWith, prefill, reached, reputeFrom, reputeOf, sumOf } from "../scripts/sheet/life-math.mjs";

const levels = levelsOf([{ name: "Low", cost: 2, repute: -2 }, { name: "" }, { name: " Middle ", cost: 4, repute: 0 }, { name: "Free text", cost: null }, { name: "High", cost: 7, repute: 1 }]);

void test("a level is a named row of the table and keeps its row's number", () => {
  assert.deepEqual(levels.map((l) => [l.n, l.name, l.cost, l.repute]), [[1, "Low", 2, -2], [3, "Middle", 4, 0], [4, "Free text", null, 0], [5, "High", 7, 1]]);
  assert.deepEqual(levelsOf(undefined), []);
});

void test("points reach the dearest level they cover, and none below the cheapest", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 6, 7, 20].map((n) => reached(levels, n)), [0, 0, 1, 1, 3, 3, 5, 5]);
  assert.equal(reached([], 5), 0);
});

void test("free points pay first, and Wealth only what is missing and there", () => {
  assert.deepEqual(prefill(7, { free: 2, wealth: 9 }), { free: 2, wealth: 5 });
  assert.deepEqual(prefill(7, { free: 0, wealth: 3, others: 4 }), { free: 0, wealth: 3 });
  assert.deepEqual(prefill(2, { free: 5, wealth: 5 }), { free: 2, wealth: 0 });
  assert.deepEqual(prefill(2, { free: 1, wealth: 1, others: 4 }), { free: 0, wealth: 0 });
});

void test("Repute is the hero's own, and an older sheet's comes from its level and its marks", () => {
  assert.deepEqual(reputeFrom(-2), { kind: "low", most: 2, now: 2 });
  assert.deepEqual(reputeOf({ repute: { kind: "high", most: 2, now: 5 }, lifestyleLevel: 1 }, levels), { kind: "high", most: 2, now: 2 });
  assert.deepEqual(reputeOf({ repute: { kind: "", most: 3, now: 3 } }, levels), { kind: "", most: 0, now: 0 });
  assert.deepEqual(reputeOf({ lifestyleLevel: "1", lifestyleMarks: [true, false, true] }, levels), { kind: "low", most: 2, now: 1 });
  assert.deepEqual(reputeOf({ lifestyleLevel: 3 }, levels), { kind: "", most: 0, now: 0 });
  assert.deepEqual(reputeOf(undefined, levels), { kind: "", most: 0, now: 0 });
});

void test("a Repute saved without all of its parts takes the rest from the level", () => {
  assert.deepEqual(reputeOf({ lifestyleLevel: "1", repute: { most: 2, now: 1 } }, levels), { kind: "low", most: 2, now: 1 });
  assert.deepEqual(reputeOf({ lifestyleLevel: "5", repute: { kind: "high" } }, levels), { kind: "high", most: 1, now: 1 });
});

void test("a level is led with its Repute, and none or one of the hero's own with none", () => {
  assert.deepEqual(lifeAt(1, levels), { lifestyleLevel: 1, repute: { kind: "low", most: 2, now: 2 } });
  assert.deepEqual(lifeAt("5", levels), { lifestyleLevel: "5", repute: { kind: "high", most: 1, now: 1 } });
  for (const n of [0, "custom"]) assert.deepEqual(lifeAt(n, levels), { lifestyleLevel: n, repute: { kind: "", most: 0, now: 0 } });
});

void test("what a form says of a life is filled in to a whole Repute", () => {
  const high = { lifestyleLevel: "5", repute: { kind: "high", most: 1, now: 0 } };
  // another level brings its own, whatever stood there
  assert.deepEqual(filledIn({ lifestyleLevel: "1" }, high, levels), { lifestyleLevel: "1", repute: { kind: "low", most: 2, now: 2 } });
  // typed over, the rest stays as it was
  assert.deepEqual(filledIn({ repute: { most: 3 } }, high, levels), { repute: { kind: "high", most: 3, now: 0 } });
  assert.deepEqual(filledIn({ repute: { now: 1 } }, { lifestyleLevel: "1" }, levels), { repute: { kind: "low", most: 2, now: 1 } });
  // left typed before most is, now is not cut down
  assert.deepEqual(filledIn({ repute: { most: 4 } }, { repute: { kind: "high", most: 1, now: 4 } }, levels), { repute: { kind: "high", most: 4, now: 4 } });
  assert.deepEqual(filledIn({ wealth: 2 }, high, levels), { wealth: 2 });
});

void test("what was paid keeps only payments of something", () => {
  const paid = paidOf([{ by: "wealth", n: 3 }, { by: "free", n: 0 }, { n: 2 }, { by: "abc", n: "2" }]);
  assert.deepEqual(paid, [{ by: "wealth", n: 3 }, { by: "abc", n: 2 }]);
  assert.equal(sumOf(paid), 5);
});

void test("Wealth on a test stays Wealth: what the test does not need is not spent", () => {
  assert.deepEqual(paidWith({ asked: 4, pool: 5, wealth: 1, each: 3 }), { spend: 4, own: 1, wealth: 1 });
  assert.deepEqual(paidWith({ asked: 3, pool: 5, wealth: 2, each: 3 }), { spend: 3, own: 0, wealth: 1 });
  assert.deepEqual(paidWith({ asked: 0, pool: 5, wealth: 2, each: 3 }), { spend: 0, own: 0, wealth: 0 });
  assert.deepEqual(paidWith({ asked: 99, pool: 5, wealth: 2, each: 3 }), { spend: 11, own: 5, wealth: 2 });
  assert.deepEqual(paidWith({ asked: 4, pool: 5, wealth: 0, each: 0 }), { spend: 4, own: 4, wealth: 0 });
});
