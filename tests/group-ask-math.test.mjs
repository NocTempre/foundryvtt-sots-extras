import assert from "node:assert/strict";
import { test } from "node:test";
import { askFrom, asksFrom, countOf, isMet, leftIn, mayPay, mayTry, pricesOf, triesOf } from "../scripts/rules/group-ask-math.mjs";

/** @typedef {import("../scripts/rules/group-ask-math.mjs").Call} Call */

const heroes = [{ uuid: "a", name: "Ada" }, { uuid: "b", name: "Bo" }];
const call = (/** @type {Record<string, unknown>} */ ask, more = {}) => /** @type {Call} */ ({ ask: askFrom(ask), title: "A made-up floor", heroes, ...more });
const tried = (/** @type {number} */ at, /** @type {number} */ order, /** @type {boolean} */ passed) => ({ at, order, passed, name: "Athletics", total: 5 });
const paid = (/** @type {number} */ order, /** @type {string} */ round) => ({ at: 0, order, round, name: "Spirit Sight", n: 1 });

void test("askFrom: a value for everything, from whatever a form stored", () => {
  const ask = askFrom({ kind: "nonsense", keys: { 0: "athletics", 1: "" }, difficulty: "6", track: "morale", need: "0", leaves: "effect7" });
  assert.deepEqual([ask.kind, ask.keys, ask.difficulty, ask.track, ask.need, ask.leaves, ask.against], ["each", ["athletics"], 6, "morale", 1, "effect7", ""]);
  assert.deepEqual(asksFrom(undefined), []);
  assert.equal(asksFrom({ 0: { id: "one" } })[0].id, "one");
});

void test("askFrom: a chase keeps the rules on its board and who stands where, and nothing that has no place there", () => {
  const { chase } = askFrom({ kind: "chase", chase: {
    rules: { 0: { rule: "lead", on: "a", n: "15" }, 1: { rule: "rounds", on: "b", n: 3 }, 2: { rule: "back", on: "a", n: 10, tests: "" } },
    people: [{ id: "x", who: "Actor.x", side: "b", aboard: "y", skull: 1, difficulty: "5" }, { id: "z", who: "Actor.z", side: "" }],
  } });
  assert.deepEqual(chase?.rules.map((x) => [x.rule, x.on, x.n, x.tests]), [["lead", "a", 15, null], ["back", "a", 10, null]]);
  assert.deepEqual(chase.people, [{ id: "x", who: "Actor.x", side: "b", ride: "", aboard: "y", lit: false, skull: true, bolt: false, key: "", difficulty: 5 }]);
  assert.deepEqual(askFrom({ kind: "chase" }).chase, { one: false, rules: [], people: [] });
  const race = { rules: [{ rule: "rounds", on: "all", n: 3 }], people: [{ id: "x", who: "party", side: "b" }] };
  assert.deepEqual([askFrom({ kind: "chase", chase: race }).chase?.one, askFrom({ kind: "chase", chase: { ...race, one: false } }).chase?.one], [true, false], "one kept before the sides were asked is a race by its rounds");
  assert.equal("chase" in askFrom({ kind: "sum", chase: { rules: [] } }), false);
});

void test("a test from each hero is rolled once", () => {
  const each = call({ kind: "each" }, { tries: { x: tried(0, 0, false) } });
  assert.deepEqual([mayTry(each, 0), mayTry(each, 1), isMet(each)], [false, true, false]);
});

void test("tests that add up go round the table until enough have passed", () => {
  const ask = { kind: "sum", need: 2 };
  const once = call(ask, { tries: { x: tried(0, 0, true) } });
  assert.deepEqual([countOf(once), mayTry(once, 0), mayTry(once, 1)], [1, false, true]);
  const round = call(ask, { tries: { y: tried(1, 1, false), x: tried(0, 0, true) } });
  assert.deepEqual([mayTry(round, 0), mayTry(round, 1), triesOf(round).map((x) => x.at)], [true, true, [0, 1]]);
  const done = call(ask, { tries: { x: tried(0, 0, true), y: tried(1, 1, true) } });
  assert.deepEqual([isMet(done), mayTry(done, 0)], [true, false]);
});

void test("tests that add up don't wait for a hero with nothing to roll", () => {
  const failed = call({ kind: "sum", need: 1 }, { tries: { x: tried(0, 0, false) } });
  assert.deepEqual([mayTry(failed, 0), mayTry(failed, 0, (at) => at === 0), mayTry(failed, 0, () => false)], [false, true, true]);
});

void test("points: so many a round, and another ability at a worse rate", () => {
  const ask = { kind: "points", keys: ["spirit-sight"], need: 4, most: 1, orCount: 3, orKey: "bind-wounds" };
  const one = call(ask, { paid: { x: paid(0, "r1") } });
  assert.deepEqual([countOf(one), leftIn(one, "r1"), leftIn(one, "r2")], [1, 0, 1]);
  assert.equal(leftIn(call({ ...ask, most: 0 }), "r1"), 4);
  assert.deepEqual(pricesOf(one.ask), [{ key: "spirit-sight", n: 1 }, { key: "bind-wounds", n: 3 }]);
  assert.equal(pricesOf(askFrom({ ...ask, orCount: 0 })).length, 1);
});

void test("points for an effect of their own: each hero pays the whole price once, and it never adds up", () => {
  const one = call({ kind: "buy", keys: ["charm"], need: 2, orKey: "athletics", orCount: 3 }, { paid: { x: paid(0, "r1") } });
  assert.deepEqual([mayPay(one, 0, "r2"), mayPay(one, 1, "r1"), isMet(one)], [false, true, false]);
  assert.deepEqual(pricesOf(one.ask), [{ key: "charm", n: 2 }]);
});
