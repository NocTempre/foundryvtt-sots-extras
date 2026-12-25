import { test } from "node:test";
import assert from "node:assert/strict";
import { changesOf, costOf, EVERY, fixedId, LEAST, NOW, readyMade, spiritSide } from "../scripts/rules/effect-math.mjs";

void test("an effect changes what its row says, by its number or the rules value it names", () => {
  const row = { key: "armor", name: "Armor", icon: "i", stat: "armor", how: "least", n: null, rule: "someValue", lasts: "round" };
  assert.equal(readyMade(row, {}), null, "no number yet: not offered");
  const made = readyMade(row, { someValue: 7 });
  assert.deepEqual(made && changesOf(made), [{ key: `${NOW}.armor`, type: LEAST, value: 7 }]);
  assert.equal(readyMade({ ...row, n: 0 }, { someValue: 7 })?.n, 0, "a number typed in the row wins, zero too");
  assert.deepEqual(changesOf({ stat: "thresholds", how: "add", n: -1 }).map((c) => [c.key, c.type, c.value]), [[`${NOW}.hitThreshold`, "add", -1], [`${NOW}.moraleThreshold`, "add", -1]]);
  assert.deepEqual(changesOf({ stat: "half", how: "", n: null }), [{ key: `${NOW}.half`, type: "override", value: true }]);
});

void test("bleeding carries its loss and the minutes between two, or the loss alone while nobody said them", () => {
  const row = { key: "b", name: "Bleeding", stat: "bleeds", how: "least", rule: "each" };
  const changes = (/** @type {any} */ rules) => changesOf(/** @type {any} */ (readyMade(row, rules))).map((c) => [c.key, c.value]);
  assert.deepEqual(changes({ each: 3, bleedEvery: 10 }), [[`${NOW}.bleeds`, 3], [EVERY, 10]]);
  assert.deepEqual(changes({ each: 3 }), [[`${NOW}.bleeds`, 3]]);
  assert.equal(readyMade(row, { bleedEvery: 10 }), null, "no loss yet: only the mark");
});

void test("a row with no key goes by its name, and one with no name is none", () => {
  assert.equal(readyMade({ name: "Watched", stat: "note" }, {})?.id, "Watched");
  assert.equal(readyMade({ key: "x", stat: "note" }, {}), null);
});

void test("an effect's id is Foundry's shape, its own, and always the same", () => {
  const ids = ["armor", "grit", "hitThreshold", "moraleThreshold", "Grit, held longer", "Grit, held", "ß"].map(fixedId);
  for (const id of ids) assert.match(id, /^[a-zA-Z0-9]{16}$/u);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(fixedId("armor"), ids[0]);
});

void test("a purchase of the spirit world leaves its hero there, or only seeing it", () => {
  assert.deepEqual(["crosses", "crossesAll", "gaze", "told", "solid"].map(spiritSide), ["spirit", "spirit", "spiritSeen", "", ""]);
});

void test("a poison that hurts each round has a number and changes nothing by itself", () => {
  const made = readyMade({ key: "p", name: "Slow", stat: "hurts", how: "least", rule: "each" }, { each: 5 });
  assert.equal(made?.n, 5);
  assert.deepEqual(changesOf(/** @type {any} */ (made)), []);
});

void test("an effect with no number costs what the rules value it names says", () => {
  assert.equal(costOf({ stat: "healsNone", rule: "stops" }, { stops: 4 }), 4);
  assert.equal(costOf({ stat: "healsLess", rule: null }, {}), 1);
  assert.equal(costOf({ stat: "healsNone", rule: "stops" }, {}), null, "not offered while the value is blank");
});
