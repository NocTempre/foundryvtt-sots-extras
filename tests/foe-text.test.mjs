import { test } from "node:test";
import assert from "node:assert/strict";
import { foeIn } from "../scripts/importer/foe-text.mjs";
import { foeFields } from "../scripts/importer/foe.mjs";
import { MADE_FOE } from "../tools/e2e/made-foe.mjs";

const read = (/** @type {string} */ text) => {
  const foe = foeIn(text);
  assert.ok(foe);
  return foe;
};

void test("a whole foe, each value from its place in its line", () => {
  const foe = read(MADE_FOE);
  assert.deepEqual([foe.name, foe.tagline], ["Jam Golem", "Sticky, patient, sweet"]);
  assert.deepEqual(foe.health, { none: false, threshold: 4, soak: 2, max: 10, perHero: true, alt: { threshold: { n: 5, when: "lid" }, soak: undefined } });
  assert.deepEqual(foe.morale, { none: false, threshold: 3, soak: 8, max: 6, perHero: false, alt: { threshold: undefined, soak: { n: 0, when: "vs. hot toast, and butter" } } });
  assert.deepEqual(foe.attacks, [
    { ability: "warfare", bonus: 1, modifier: 2, fixed: 0, note: "(spoon) or +3 (ladle; long)" },
    { ability: "sorcery", bonus: 2, modifier: -1, fixed: 0, tracks: ["morale"], note: "smell of plums" },
    { ability: "sway", bonus: -1, modifier: 0, fixed: 3, note: "or 2 if fed; (humming) or the Example Maneuver" },
  ]);
  assert.deepEqual(foe.pools, [{ name: "Malus", n: 12 }]);
  assert.deepEqual(foe.specials, [
    { name: "Spill", cost: 3, note: "one target, or two. The floor is slippery: mind it." },
    { name: "Set", cost: null, note: "" },
    { name: "Boil Over", cost: null, note: "3 or 6", asks: true },
    { name: "Stick", cost: null, note: "while warm" },
  ]);
  assert.deepEqual([foe.alertness, foe.stealth, foe.refresh], [1, -3, 5]);
  assert.deepEqual(foe.notes, ["It was breakfast.", "Health: it is mostly jam.", "Armor 2 (glass, thick)", "Keeps for a year.", "A marmalade one is bitter."]);
  assert.deepEqual(foeFields(foe).misses, []);
});

void test("a track of nil is none, and a line that is not there is missed", () => {
  const foe = read("Spoon\n\nDefense — Morale: Morale Threshold nil, Grit 0 (it is a spoon), Morale nil\n\nRefresh Tokens: 0");
  assert.equal(foe.morale.none, true);
  assert.deepEqual(foe.notes, ["Grit 0 (it is a spoon)"]);
  assert.deepEqual(foeFields(foe).misses, ["hitThreshold", "health", "attacks"]);
});

void test("the line of odds and ends holds either number, both or none", () => {
  const odds = (/** @type {string} */ s) => {
    const foe = read(`Spoon\nMisc: ${s}`);
    return [foe.alertness, foe.stealth, foe.notes];
  };
  assert.deepEqual(odds("Stealth Modifier +10. ,  "), [0, 10, []]);
  assert.deepEqual(odds("Alertness Modifier +2 (hears toast), Stealth Modifier +2"), [2, 2, ["Alertness Modifier +2 (hears toast)"]]);
  assert.deepEqual(odds("Likes tea."), [0, 0, ["Likes tea."]]);
});

void test("other text is no foe", () => {
  for (const text of ["", "A shopping list\nJam: two jars\nBread", "Defense — Health: Health Threshold 3, Health 3"]) assert.equal(foeIn(text), null);
});

void test("words where a number belongs are kept, and the track is not taken as none", { tags: ["@antagonist.web-tools.3"] }, () => {
  const foe = read("Spoon\nDefense — Health: Health Threshold 3, Health as many as it has guests\nRefresh Tokens: ask the cook");
  assert.equal(foe.health.none, false);
  assert.deepEqual(foe.notes, ["Defense — Health: Health Threshold 3, Health as many as it has guests", "Refresh Tokens: ask the cook"]);
  assert.ok(foeFields(foe).misses.includes("health"));
});

void test("a line with words that have no place is kept whole in the notes", { tags: ["@antagonist.web-tools.4"] }, () => {
  const foe = read("Spoon\nDefense — Health: Health Threshold 3, Health 4, Shiny 7\nAbilities: Malus 12, Polishing");
  assert.deepEqual([foe.health.threshold, foe.health.max, foe.pools], [3, 4, [{ name: "Malus", n: 12 }]]);
  assert.deepEqual(foe.notes, ["Defense — Health: Health Threshold 3, Health 4, Shiny 7", "Abilities: Malus 12, Polishing"]);
});
