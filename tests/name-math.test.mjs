import { test } from "node:test";
import assert from "node:assert/strict";
import { glyphTests, knows } from "../scripts/rules/name-math.mjs";

void test("a true name is known when a line holds it whole, however it is written", () => {
  const known = "the miller: Óra-Vel Tann\nMoth";
  assert.equal(knows(known, "ora vel tann"), true);
  assert.equal(knows(known, "Moth"), true);
  assert.equal(knows(known, "Mot"), false);
  assert.equal(knows(known, "Moth Tann"), false);
  for (const none of ["", "  ", undefined]) assert.equal(knows(known, none), false);
});

void test("a glyph's Difficulties rise with its power, and an unset one is left out", () => {
  assert.deepEqual(glyphTests(2, { glyphSpot: 3, glyphBypass: 5, glyphDisarm: 9 }), [{ key: "spot", n: 3 }, { key: "bypass", n: 7 }, { key: "disarm", n: 11 }]);
  assert.deepEqual(glyphTests(2, { glyphDisarm: 9 }), [{ key: "disarm", n: 11 }]);
  assert.deepEqual([1, 3].map((n) => glyphTests(n, { glyphLevel: 1 })), [[{ key: "level", n: 0 }], [{ key: "level", n: 2 }]]);
});
