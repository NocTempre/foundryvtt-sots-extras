import assert from "node:assert/strict";
import { test } from "node:test";
import { carried, paidOn } from "../scripts/rules/form-math.mjs";

void test("damage taken in one form is taken in the other", () => {
  assert.deepEqual(carried({ value: 6, max: 10 }, { value: 20, max: 20, min: -5 }), { value: 16, max: 20, min: -5 });
  assert.equal(carried({ value: -4, max: 20 }, { value: 3, max: 3, min: -5 }).value, -5);
  assert.equal(carried({ value: 12, max: 10 }, { value: 20, max: 20 }).value, 22);
  // at its lowest it may have lost more than this form can: turned back, it is not healed
  assert.equal(carried({ value: 0, max: 8, min: 0 }, { value: 5, max: 20, min: 0 }).value, 5);
  assert.equal(carried({ value: 3, max: 8, min: 0 }, { value: 5, max: 20, min: 0 }).value, 15);
  assert.equal(carried(undefined, { value: 7, max: 9 }).value, 7);
});

void test("points paid in one form are paid in the other", () => {
  const pool = (id, value, max) => ({ id, value, max });
  assert.deepEqual(paidOn([pool("a", 4, 10)], [pool("a", 12, 12), pool("b", 3, 5)]), [pool("a", 6, 12), pool("b", 3, 5)]);
  assert.deepEqual(paidOn([pool("a", 0, 10)], [pool("a", 6, 6)]), [pool("a", 0, 6)]);
  assert.deepEqual(paidOn([pool("a", 0, 6)], [pool("a", 2, 12)]), [pool("a", 2, 12)]);
  assert.deepEqual(paidOn([pool("a", 4, 0)], [pool("a", 9, 0)]), [pool("a", 4, 0)]);
});
