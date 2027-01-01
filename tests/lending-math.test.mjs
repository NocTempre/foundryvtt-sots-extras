import assert from "node:assert/strict";
import { test } from "node:test";
import { afterPaying } from "../scripts/sheet/lending-math.mjs";

void test("a pool loses its own share of a spend, and gets it back", () => {
  // strained below 0, and put back
  assert.equal(afterPaying(-1, -2, { lent: 0, strains: true }), -3);
  assert.equal(afterPaying(-3, 2, { lent: 0, strains: true }), -1);
  // what another purse paid never touches it
  assert.equal(afterPaying(4, -5, { lent: 3, strains: false }), 2);
  assert.equal(afterPaying(2, 5, { lent: 3, strains: false }), 4);
  assert.equal(afterPaying(4, -3, { lent: 3, strains: false }), 4);
  // points gone in the meantime: only Health and Morale go below 0
  assert.equal(afterPaying(1, -3, { lent: 0, strains: false }), 0);
});
