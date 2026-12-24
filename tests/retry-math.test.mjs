import { test } from "node:test";
import assert from "node:assert/strict";
import { leastToRetry } from "../scripts/rules/retry-math.mjs";

void test("a failed test is tried again for more points than it spent, while the pool has them", () => {
  const failed = { total: 3, difficulty: 6, spent: 2, pool: 5 };
  assert.equal(leastToRetry(failed), 3);
  assert.equal(leastToRetry({ ...failed, spent: 0 }), 1);
  assert.equal(leastToRetry({ ...failed, pool: 3 }), 3);
  assert.equal(leastToRetry({ ...failed, pool: 2 }), 0);
  assert.equal(leastToRetry({ ...failed, total: 6 }), 0);
});
