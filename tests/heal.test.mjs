import { test } from "node:test";
import assert from "node:assert/strict";
import { healAmount, healWorking } from "../scripts/rules/heal-math.mjs";

const rules = { healOther: 3, healSelf: 2, healDivisor: 3 };

void test("a point heals another more than oneself", () => {
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 0 }, rules), 6);
  assert.equal(healAmount({ points: 2, self: true, talent: false, band: 0 }, rules), 4);
});

void test("the Talent heals oneself as well as another", () => {
  assert.equal(healAmount({ points: 2, self: true, talent: true, band: 0 }, rules), 6);
});

void test("the second band takes a fraction, rounded down", () => {
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 2 }, rules), 2);
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 1 }, rules), 6);
});

void test("the working says what each point gives and what it is divided by", () => {
  assert.deepEqual(healWorking({ points: 2, self: true, talent: false, band: 2 }, rules), { n: 1, points: 2, each: 2, divisor: 3 });
  assert.deepEqual(healWorking({ points: 2, self: false, talent: false, band: 1 }, rules), { n: 6, points: 2, each: 3, divisor: 1 });
});

void test("unset values heal nothing", () => {
  assert.equal(healAmount({ points: 2, self: false, talent: false, band: 0 }, {}), 0);
});
