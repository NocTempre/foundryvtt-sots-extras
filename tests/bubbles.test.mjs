import { test } from "node:test";
import assert from "node:assert/strict";
import { bubbles } from "../scripts/sheet/layout.mjs";

void test("a track's bubbles: one a point, the last numbered, darker by band below 0, one empty at 0", () => {
  assert.deepEqual(bubbles(3).map((b) => [b.n, b.band, b.last]), [[1, 0, false], [2, 0, false], [3, 0, true]]);
  assert.deepEqual(bubbles(0), [{ n: 0, band: 0, last: true, empty: true }]);
  assert.deepEqual(bubbles(-4, (n) => (n > -3 ? 0 : 2)).map((b) => [b.n, b.band]), [[-1, 1], [-2, 1], [-3, 2], [-4, 2]]);
});
