import assert from "node:assert/strict";
import { test } from "node:test";
import { fightsOf } from "../scripts/importer/clues.mjs";
import { countFor, countIn, freeSquares, perHeroIn } from "../scripts/rules/muster-math.mjs";

test("a number printed in a foe's name is read and leaves the name", () => {
  assert.deepEqual(countIn("Rat Folk (four of them)"), { many: { n: 4 }, name: "Rat Folk" });
  assert.deepEqual(countIn("Rat Folk (12 total)"), { many: { n: 12 }, name: "Rat Folk" });
  assert.deepEqual(countIn("Ogre (GM's choice)"), { many: null, name: "Ogre (GM's choice)" });
});

test("a number for each hero is read from the sentence that gives it", () => {
  assert.deepEqual(perHeroIn("They wait. Two hungry rats sit in the hall for every Hero.", "Rats aplenty"), { n: 2, perHero: true });
  assert.equal(perHeroIn("Two rats sit here. There is a chair for every Hero.", "Rats aplenty"), null);
  assert.equal(perHeroIn("Two ogres per Hero.", "Ogre"), null);
});

test("how many come: one unless said, by the heroes there, and never a crowd past the most", () => {
  assert.equal(countFor(null, 4), 1);
  assert.equal(countFor({ n: 3 }, 4), 3);
  assert.equal(countFor({ n: 3, perHero: true }, 4), 12);
  assert.equal(countFor({ n: 3, perHero: true }, 0), 3);
  assert.equal(countFor({ n: 30, perHero: true }, 4), 40);
});

test("tokens take the squares nobody is on", () => {
  assert.deepEqual(freeSquares([{ x: 3, y: 2 }], 3, { x: 2, y: 2, wide: 2 }), [{ x: 2, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 3 }]);
});

test("a beat's foes stand together, and the rest have the scene's own fight", () => {
  const scene = { n: 5, title: "Scene 5", from: 1, sections: [], fights: [{ title: "Hall", foes: ["Ogre", "Rats (three of them)"] }, { title: "Attic", foes: ["Owl"] }] };
  const got = fightsOf(scene, [{ uuid: "a", name: "Ogre" }, { uuid: "b", name: "Rats (three of them)" }, { uuid: "c", name: "Owl" }, { uuid: "d", name: "Witch" }], "");
  assert.deepEqual(got.map((f) => [f.name, f.foes.map((x) => [x.uuid, x.name, x.many?.n ?? 0])]), [["Hall", [["a", "Ogre", 0], ["b", "Rats", 3]]], ["Attic", [["c", "Owl", 0]]], ["Scene 5", [["d", "Witch", 0]]]]);
});
