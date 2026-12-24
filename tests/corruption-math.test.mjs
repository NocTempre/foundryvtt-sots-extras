import { test } from "node:test";
import assert from "node:assert/strict";
import { formulaOf, hurtFor, hurtIn } from "../scripts/rules/corruption-math.mjs";

void test("a cell is dice, a number, or nothing", () => {
  assert.deepEqual(hurtIn("+2 dice +7 damage"), { dice: 2, flat: 7 });
  assert.deepEqual(hurtIn("1 die – 1"), { dice: 1, flat: -1 });
  assert.deepEqual(hurtIn("3d6+2"), { dice: 3, flat: 2 });
  assert.deepEqual(hurtIn("5 damage"), { dice: 0, flat: 5 });
  for (const blank of ["", "-", "—", null, "none"]) assert.equal(hurtIn(blank), null);
  assert.deepEqual([{ dice: 2, flat: 7 }, { dice: 1, flat: -1 }, { dice: 0, flat: 5 }].map(formulaOf), ["2d6 + 7", "1d6 - 1", "5"]);
});

void test("the row for the points counts, a die more for each past its last, and a die a point without one", () => {
  const rows = [{ spend: 1, single: "1 die +7", point: "5", close: "-" }, { spend: 2, single: "2 dice +7", point: "1 die", close: "4" }];
  assert.deepEqual(hurtFor(rows, 2, 2, 0), { dice: 2, flat: 7 });
  assert.deepEqual(hurtFor(rows, 2, 9, 2), { dice: 7, flat: 4 });
  assert.deepEqual(hurtFor(rows, 2, 3, 0), { dice: 3, flat: 7 });
  // points between two rows are not past the last
  assert.deepEqual(hurtFor([rows[0], { ...rows[1], spend: 4 }], 2, 3, 0), { dice: 1, flat: 7 });
  assert.equal(hurtFor(rows, 2, 1, 2), null);
  assert.equal(hurtFor([{ spend: 1, close: "-" }], 2, 6, 2), null);
  assert.equal(hurtFor(rows, 2, 2, 4), null);
  assert.deepEqual(hurtFor([], 2, 3, 0), { dice: 3, flat: 6 });
  assert.equal(hurtFor([], undefined, 3, 0), null);
  assert.equal(hurtFor(rows, 2, 0, 0), null);
});
