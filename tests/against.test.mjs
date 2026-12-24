import { test } from "node:test";
import assert from "node:assert/strict";
import { againstHeroes, stepAgainst } from "../scripts/rules/against.mjs";

const foe = (/** @type {string} */ name, more = {}) => ({ name, side: "against", ...more });

test("Enemies and Grudges stand a line a faction, a cell a hero, with Repute last", () => {
  const heroes = /** @type {import("../scripts/rules/against.mjs").Hero[]} */ ([
    { name: "Ash", allegiances: [foe("Rope makers", { id: "r", rating: 2, pool: 1 }), foe("Bakers", { id: "b", unranked: 1 }), { name: "Bakers", side: "for", rating: 1, pool: 1 }], repute: { kind: "low", most: 2, now: 1 } },
    { name: "Birch", allegiances: [foe("Rope makers", { id: "x", rating: 1, pool: 1, unranked: 2 })], repute: { kind: "high", most: 1, now: 1 } },
  ]);
  assert.deepEqual(againstHeroes(heroes), [
    { kind: "Enemy", faction: "Rope makers", cells: ["1 / 2", "1 / 1"], entries: ["r", "x"], all: "2 / 3" },
    { kind: "Grudge", faction: "Bakers", cells: ["1", ""], entries: ["b", ""], all: "1" },
    { kind: "Grudge", faction: "Rope makers", cells: ["", "2"], entries: ["", "x"], all: "2" },
    { kind: "Repute", faction: "", cells: ["1 / 2", ""], entries: ["repute", ""], all: "1 / 2" },
    { kind: "HighRepute", faction: "", cells: ["", "1 / 1"], entries: ["", "repute"], all: "1 / 1" },
  ]);
});

test("heroes nobody is against have no lines", () => {
  assert.deepEqual(againstHeroes([{ name: "Ash", allegiances: [{ name: "Bakers", side: "for", rating: 1, pool: 1 }] }]), []);
  assert.deepEqual(againstHeroes([{ name: "Ash", repute: { kind: "", most: 0, now: 0 } }]), []);
});

test("a point is spent and given back, and never past what there is", () => {
  const sheet = { allegiances: [foe("Rope makers", { id: "r", rating: 2, pool: 1, unranked: 1 })] };
  assert.equal(stepAgainst(sheet, "Enemy", "r", -1)?.allegiances[0].pool, 0);
  assert.equal(stepAgainst(sheet, "Enemy", "r", 1)?.allegiances[0].pool, 2);
  assert.equal(stepAgainst({ allegiances: [foe("Rope makers", { id: "r", rating: 2, pool: 2 })] }, "Enemy", "r", 1), null);
  assert.equal(stepAgainst(sheet, "Grudge", "r", -1)?.allegiances[0].unranked, 0);
  assert.equal(stepAgainst({ allegiances: [foe("Bakers", { id: "b" })] }, "Grudge", "b", -1), null);
  const low = /** @type {const} */ ({ kind: "low", most: 2, now: 1 });
  assert.deepEqual(stepAgainst(sheet, "Repute", "repute", -1, low), { repute: { ...low, now: 0 } });
  assert.deepEqual(stepAgainst(sheet, "HighRepute", "repute", 1, { ...low, kind: "high" }), { repute: { kind: "high", most: 2, now: 2 } });
  assert.equal(stepAgainst(sheet, "Repute", "repute", -1, { ...low, now: 0 }), null);
  assert.equal(stepAgainst(sheet, "Repute", "repute", 1, { ...low, now: 2 }), null);
});
