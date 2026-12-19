import { test } from "node:test";
import assert from "node:assert/strict";
import { againstHeroes } from "../scripts/rules/against.mjs";

const levels = [{ name: "Grim", repute: -2 }, { name: "Fair", repute: 0 }];
const foe = (/** @type {string} */ name, more = {}) => ({ name, side: "against", ...more });

test("Enemies and Grudges stand a line a faction, a cell a hero, with low Repute last", () => {
  const heroes = [
    { name: "Ash", allegiances: [foe("Rope makers", { rating: 2, pool: 1 }), foe("Bakers", { unranked: 1 }), { name: "Bakers", side: "for", rating: 1, pool: 1 }], lifestyle: 1 },
    { name: "Birch", allegiances: [foe("Rope makers", { rating: 1, pool: 1, unranked: 2 })], lifestyle: 2 },
  ];
  assert.deepEqual(againstHeroes(heroes, levels), [
    { kind: "Enemy", faction: "Rope makers", cells: ["1 / 2", "1 / 1"] },
    { kind: "Grudge", faction: "Bakers", cells: ["1", ""] },
    { kind: "Grudge", faction: "Rope makers", cells: ["", "2"] },
    { kind: "Repute", faction: "", cells: ["2", ""] },
  ]);
});

test("heroes nobody is against have no lines, with or without Lifestyle levels", () => {
  assert.deepEqual(againstHeroes([{ name: "Ash", allegiances: [{ name: "Bakers", side: "for", rating: 1, pool: 1 }], lifestyle: 2 }], levels), []);
  assert.deepEqual(againstHeroes([{ name: "Ash", lifestyle: 1 }], []), []);
});
