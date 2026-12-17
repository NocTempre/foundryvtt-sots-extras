import { test } from "node:test";
import assert from "node:assert/strict";
import { healAmount } from "../scripts/rules/heal-math.mjs";

const rules = { healOther: 3, healSelf: 2, healDivisor: 3 };

test("a point heals another more than oneself", () => {
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 0 }, rules), 6);
  assert.equal(healAmount({ points: 2, self: true, talent: false, band: 0 }, rules), 4);
});

test("the Talent heals oneself as well as another", () => {
  assert.equal(healAmount({ points: 2, self: true, talent: true, band: 0 }, rules), 6);
});

test("the second band takes a fraction, rounded down", () => {
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 2 }, rules), 2);
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 1 }, rules), 6);
});

test("unset values heal nothing", () => {
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 0 }, {}), 0);
});
