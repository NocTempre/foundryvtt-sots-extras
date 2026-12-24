import { test } from "node:test";
import assert from "node:assert/strict";
import { given, joined, refilled, released, takenBack } from "../scripts/rules/refresh-math.mjs";

void test("tokens earned in a chase wait apart, and join the others when it ends", () => {
  const pool = given(given({ value: 2 }, 3), 4, true);
  assert.deepEqual(pool, { value: 5, held: 4 });
  assert.deepEqual(released(pool), { value: 9, held: 0 });
});

void test("an award taken back leaves what is still there: a chase's from the held ones first", () => {
  assert.deepEqual(takenBack({ value: 5, held: 4 }, 3, true), { value: 5, held: 1 });
  assert.deepEqual(takenBack({ value: 5, held: 4 }, 3), { value: 2, held: 4 });
  assert.deepEqual(takenBack({ value: 5, held: 1 }, 3, true), { value: 3, held: 0 });
  assert.deepEqual(takenBack({ value: 1 }, 3), { value: 0, held: 0 });
});

void test("a token refills up to the rating, and is spent whole", () => {
  assert.deepEqual(refilled({ pool: 1, rating: 8 }, 3, 1), { take: 3, points: 3 });
  assert.deepEqual(refilled({ pool: 6, rating: 8 }, 5, 1), { take: 2, points: 2 });
  assert.deepEqual(refilled({ pool: 5, rating: 8 }, 5, 2), { take: 2, points: 3 });
  assert.deepEqual(refilled({ pool: 5, rating: 8 }, 5, undefined), { take: 0, points: 0 });
});

void test("two takes undo as one, counting only what each of them added", () => {
  const change = (was, now) => ({ uuid: "a", path: "system.pool", was, now });
  // a point was spent between them
  assert.deepEqual(joined([change(1, 2)], [change(1, 2)]), [change(1, 3)]);
  assert.deepEqual(joined([change(1, 2)], [{ uuid: "h", path: "flags.x", was: 2, now: 1 }]).length, 2);
});
