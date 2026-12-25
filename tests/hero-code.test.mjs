import { test } from "node:test";
import assert from "node:assert/strict";
import { readCode } from "../scripts/importer/hero-code.mjs";
import { fromSheet } from "../scripts/importer/sheet-hero.mjs";

const CODE = "2.1|4bui331|A Hero`Cook``One`Two 2`Three`012_0|Loud`Kind|Guild A~Guild B~Guild A`Guild C|7b`a1228304|01211001`0100`1011`0002`0310|Smoke`Rope|A pot`A pan|";

void test("a hero's code gives every value to its own place", () => {
  const { hero, now, left } = fromSheet(readCode(CODE) ?? {});
  assert.equal(now, false);
  assert.deepEqual(left, []);
  assert.deepEqual(hero.said, { name: "A Hero", profession: "Cook", adjectives: "Loud, Kind", spheresHealth: false, spheresMorale: true, frailtyHealth: true, frailtyMorale: false });
  assert.deepEqual(hero.best, ["One", "Two 2", "Three"]);
  assert.deepEqual([hero.gear, hero.spheres], [["A pot", "A pan"], ["Smoke", "Rope"]]);
  assert.deepEqual(hero.allegiances, [{ name: "Guild A", side: "for", rating: 2 }, { name: "Guild B", side: "for", rating: 1 }, { name: "Guild C", side: "against", rating: 1 }]);
  const ranks = Object.fromEntries(Object.entries(hero.ranks).filter(([, p]) => p.rating).map(([key, p]) => [key, p.rating]));
  assert.deepEqual(ranks, {
    "health": 7, "morale": 11, "athletics": 10, "bind-wounds": 1, "burglary": 2, "preparedness": 2, "stealth": 8, "sorcery": 3, "warfare": 4,
    "command": 1, "intimidation": 2, "liars-tell": 1, "nobility": 1, "trustworthy": 1, "laws-and-traditions": 1, "corruption": 1, "leechcraft": 1, "prophecy": 1, "skulduggery": 2, "spot-frailty": 3, "tactics-of-death": 1,
  });
});

void test("Armor is read where the code has it, and a track only for an ability the hero has", () => {
  const values = readCode(CODE.replace("012_0", "01_20").replace("a1228304", "a1228004")) ?? {};
  assert.equal(values.armor, "2");
  assert.equal("spheresMorale" in values, false);
});

void test("half a code, another text or a version not known gives nothing", () => {
  for (const code of ["", "A hero", CODE.slice(0, 60), CODE.replace("2.1", "9.9"), CODE.replace("7b`a1228304", "7b`a12")]) assert.equal(readCode(code), null);
  assert.ok(readCode(CODE.replace("2.1", "2.0").slice(0, -1)));
});
