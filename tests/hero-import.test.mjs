import { test } from "node:test";
import assert from "node:assert/strict";
import { heroPlan } from "../scripts/importer/hero.mjs";

void test("a filled sheet's values land on the hero sheet's fields, lists and ratings", () => {
  const plan = heroPlan({
    "name": "A Hero",
    "profession": "A trade",
    "adjectives": "Quick, risk-\ntaking,\nquiet",
    "best": ["First thing", "Second thing that\nwraps"],
    "health": 9,
    "hitThreshold": 4,
    "ability.charm": 2,
    "ability.warfare": 0,
    "allegiance1": "Friends",
    "allegiance1Rating": 1,
    "allegiance2": "Foes",
    "allegiance2Against": true,
    "allegiance2Rating": 2,
    "allegiance3": null,
    "allegiance3Rating": 0,
    "gear": ["a hat, a coat", "a stick (old; Damage +1)"],
    "weapon1": "a stick",
    "weapon1Modifier": 1,
    "spheres": ["One", "Two"],
    "sorceryModifier": 1,
    "spheresHealth": false,
    "spheresMorale": true,
  });
  assert.deepEqual(plan.update, { "name": "A Hero", "flags.sots-extras.sheet.adjectives": "Quick, risk-taking, quiet", "system.stats.hitThreshold": 4 });
  assert.equal(plan.profession, "A trade");
  assert.deepEqual(plan.ratings, { charm: 2, warfare: 0 });
  assert.deepEqual(plan.tracks, { health: 9 });
  assert.deepEqual(plan.best, [{ text: "First thing" }, { text: "Second thing that wraps" }]);
  assert.deepEqual(plan.allegiances, [{ name: "Friends", side: "for", rating: 1 }, { name: "Foes", side: "against", rating: 2 }]);
  assert.deepEqual(plan.gear, ["a hat, a coat", "a stick (old; Damage +1)"]);
  assert.deepEqual(plan.spheres, ["One", "Two"]);
  assert.deepEqual(plan.weapons, [{ ability: "warfare", name: "a stick", modifier: 1 }, { ability: "sorcery", name: "", modifier: 1 }]);
  assert.deepEqual(plan.affects, { health: false, morale: true });
  assert.deepEqual(plan.misses, []);
});

void test("a rating or track the page did not yield is reported", () => {
  const plan = heroPlan({ "ability.charm": null, "morale": null, "armor": null });
  assert.deepEqual(plan.misses, ["ability.charm", "morale"]);
  assert.deepEqual(plan.ratings, {});
});

void test("Wealth, Lifestyle and a Sway modifier land on the sheet, and an empty one is not missed", () => {
  const plan = heroPlan({ wealth: 3, lifestyle: "0 Plain", swayModifier: 1 });
  assert.deepEqual(plan.weapons, [{ ability: "sway", name: "", modifier: 1 }]);
  assert.deepEqual(plan.update, { "flags.sots-extras.sheet.wealth": 3, "flags.sots-extras.sheet.lifestyle": "0 Plain" });
  assert.deepEqual(heroPlan({ wealth: null, lifestyle: null }).misses, []);
});

void test("another ability printed in Corruption's place has its circles, and Corruption none", () => {
  const plan = heroPlan({ "sorcerer": "Made-up craft", "ability.corruption": 3 });
  assert.deepEqual([plan.sorcery, plan.ratings], [{ name: "Made-up craft", rating: 3 }, { corruption: 0 }]);
});
