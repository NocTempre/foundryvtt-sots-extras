import { test } from "node:test";
import assert from "node:assert/strict";
import { healWorking } from "../scripts/rules/heal-math.mjs";

const rules = { healOther: 3, healSelf: 2, healDivisor: 3 };

void test("a point heals another more than oneself", () => {
  assert.equal(healWorking({ points: 2, self: false, talent: false, band: 0 }, rules).n, 6);
  assert.equal(healWorking({ points: 2, self: true, talent: false, band: 0 }, rules).n, 4);
});

void test("the Talent heals oneself as well as another", () => {
  assert.equal(healWorking({ points: 2, self: true, talent: true, band: 0 }, rules).n, 6);
});

void test("the second band takes a fraction, rounded down", () => {
  assert.equal(healWorking({ points: 2, self: false, talent: false, band: 2 }, rules).n, 2);
  assert.equal(healWorking({ points: 2, self: false, talent: false, band: 1 }, rules).n, 6);
});

void test("the working says what each point gives and what it is divided by", () => {
  assert.deepEqual(healWorking({ points: 2, self: true, talent: false, band: 2 }, rules), { n: 1, points: 2, each: 2, divisor: 3 });
  assert.deepEqual(healWorking({ points: 2, self: false, talent: false, band: 1 }, rules), { n: 6, points: 2, each: 3, divisor: 1 });
});

void test("unset values heal nothing", () => {
  assert.equal(healWorking({ points: 2, self: false, talent: false, band: 0 }, {}).n, 0);
});
