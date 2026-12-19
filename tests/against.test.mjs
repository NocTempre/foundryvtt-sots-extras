import { test } from "node:test";
import assert from "node:assert/strict";
import { againstHeroes, stepAgainst } from "../scripts/rules/against.mjs";

const levels = [{ name: "Grim", repute: -2 }, { name: "Fair", repute: 0 }];
const foe = (/** @type {string} */ name, more = {}) => ({ name, side: "against", ...more });

test("Enemies and Grudges stand a line a faction, a cell a hero, with low Repute last", () => {
  const heroes = [
    { name: "Ash", allegiances: [foe("Rope makers", { id: "r", rating: 2, pool: 1 }), foe("Bakers", { id: "b", unranked: 1 }), { name: "Bakers", side: "for", rating: 1, pool: 1 }], lifestyle: 1, marks: [true, false] },
    { name: "Birch", allegiances: [foe("Rope makers", { id: "x", rating: 1, pool: 1, unranked: 2 })], lifestyle: 2 },
  ];
  assert.deepEqual(againstHeroes(heroes, levels), [
    { kind: "Enemy", faction: "Rope makers", cells: ["1 / 2", "1 / 1"], entries: ["r", "x"] },
    { kind: "Grudge", faction: "Bakers", cells: ["1", ""], entries: ["b", ""] },
    { kind: "Grudge", faction: "Rope makers", cells: ["", "2"], entries: ["", "x"] },
    { kind: "Repute", faction: "", cells: ["1 / 2", ""], entries: ["lifestyle", ""] },
  ]);
});

test("heroes nobody is against have no lines, with or without Lifestyle levels", () => {
  assert.deepEqual(againstHeroes([{ name: "Ash", allegiances: [{ name: "Bakers", side: "for", rating: 1, pool: 1 }], lifestyle: 2 }], levels), []);
  assert.deepEqual(againstHeroes([{ name: "Ash", lifestyle: 1 }], []), []);
});

test("a point is spent and given back, and never past what there is", () => {
  const sheet = { allegiances: [foe("Rope makers", { id: "r", rating: 2, pool: 1, unranked: 1 })], lifestyleMarks: [true, false] };
  assert.equal(stepAgainst(sheet, "Enemy", "r", -1)?.allegiances[0].pool, 0);
  assert.equal(stepAgainst(sheet, "Enemy", "r", 1)?.allegiances[0].pool, 2);
  assert.equal(stepAgainst({ allegiances: [foe("Rope makers", { id: "r", rating: 2, pool: 2 })] }, "Enemy", "r", 1), null);
  assert.equal(stepAgainst(sheet, "Grudge", "r", -1)?.allegiances[0].unranked, 0);
  assert.equal(stepAgainst({ allegiances: [foe("Bakers", { id: "b" })] }, "Grudge", "b", -1), null);
  assert.deepEqual(stepAgainst(sheet, "Repute", "lifestyle", -1, 2), { lifestyleMarks: [true, true] });
  assert.deepEqual(stepAgainst(sheet, "Repute", "lifestyle", 1, 2), { lifestyleMarks: [false, false] });
  assert.equal(stepAgainst({ lifestyleMarks: [true, true] }, "Repute", "lifestyle", -1, 2), null);
  assert.deepEqual(stepAgainst({}, "Repute", "lifestyle", -1, 2), { lifestyleMarks: [true, false] });
});
