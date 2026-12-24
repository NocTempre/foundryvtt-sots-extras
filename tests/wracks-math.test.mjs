import assert from "node:assert/strict";
import { test } from "node:test";
import { worn } from "../scripts/rules/wracks-math.mjs";

void test("points spent take as many ranks off a full track, and give both back", () => {
  const off = worn({ rating: 8, pool: 8, ranks: 0, points: 0 }, 2);
  assert.deepEqual(off, { rating: 6, pool: 6, ranks: 2, points: 2 });
  assert.ok(off);
  assert.deepEqual(worn(off, 0), { rating: 8, pool: 8, ranks: 0, points: 0 });
  assert.equal(worn(off, 2), null);
});

void test("a hurt hero loses no more than the ranks, and heals no more with them", () => {
  const off = worn({ rating: 8, pool: 4, ranks: 0, points: 0 }, 2);
  assert.deepEqual(off, { rating: 6, pool: 4, ranks: 2, points: 0 });
  assert.ok(off);
  assert.deepEqual(worn(off, 0), { rating: 8, pool: 4, ranks: 0, points: 0 });
});

void test("ranks come back one by one, and never fall below none", () => {
  const off = worn({ rating: 6, pool: 6, ranks: 2, points: 2 }, 1);
  assert.deepEqual(off, { rating: 7, pool: 7, ranks: 1, points: 1 });
  assert.deepEqual(worn({ rating: 2, pool: 2, ranks: 0, points: 0 }, 5), { rating: 0, pool: 0, ranks: 2, points: 2 });
});
