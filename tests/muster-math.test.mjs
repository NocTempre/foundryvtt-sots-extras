import assert from "node:assert/strict";
import { test } from "node:test";
import { fightsOf } from "../scripts/importer/clues.mjs";
import { countFor, freeSquares } from "../scripts/rules/muster-math.mjs";

void test("how many come: one unless said, by the heroes there, and never a crowd past the most", () => {
  assert.equal(countFor(null, 4), 1);
  assert.equal(countFor({ n: 3 }, 4), 3);
  assert.equal(countFor({ n: 3, perHero: true }, 4), 12);
  assert.equal(countFor({ n: 3, perHero: true }, 0), 3);
  assert.equal(countFor({ n: 30, perHero: true }, 4), 40);
});

void test("tokens take the squares nobody is on", () => {
  assert.deepEqual(freeSquares([{ x: 3, y: 2 }], 3, { x: 2, y: 2, wide: 2 }), [{ x: 2, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 3 }]);
});

void test("a fight is of the foes the world has, each as many as its row says", () => {
  const scene = /** @type {any} */ ({ n: 5, fights: [{ title: "Hall", foes: ["foe1", "foe2"] }, { title: "Attic", foes: ["foe3"] }] });
  const got = fightsOf(scene, new Map([["foe1", { uuid: "a", name: "Ogre", many: null }], ["foe2", { uuid: "b", name: "Rats", many: { n: 3 } }]]));
  assert.deepEqual(got.map((f) => [f.name, f.foes]), [["Hall", [{ uuid: "a", name: "Ogre", many: null }, { uuid: "b", name: "Rats", many: { n: 3 } }]]]);
  // those a table to roll on brings come one at a time, each in a fight with its own name
  const apart = fightsOf({ ...scene, fights: [{ title: "Table", foes: ["foe1", "foe2"], apart: true }] }, new Map([["foe1", { uuid: "a", name: "Ogre", many: null }], ["foe2", { uuid: "b", name: "Rats", many: null }]]));
  assert.deepEqual([apart.map((f) => [f.name, f.foes.length]), new Set(apart.map((f) => f.key)).size], [[["Ogre", 1], ["Rats", 1]], 2]);
});
