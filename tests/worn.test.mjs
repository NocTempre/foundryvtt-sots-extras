import { test } from "node:test";
import assert from "node:assert/strict";
import { charmOver, cureFor, lent, maneuverHelp, spheresLent, usesOf, wearable, withWorn } from "../scripts/rules/worn.mjs";

/**
 * An item as the hero holds it.
 * @param {string} id
 * @param {any} data
 * @param {Record<string, any>} [flags]
 */
const item = (id, data, flags = {}) => ({ id, name: id, ...data, getFlag: (/** @type {string} */ _m, /** @type {string} */ k) => flags[k] });
const gear = (/** @type {string} */ id, /** @type {any} */ fields, /** @type {Record<string, any>} */ flags = {}) => item(id, { type: "equipment", system: { fields } }, flags);
const on = { worn: true };
/**
 * A hero with these items.
 * @param {any[]} items
 */
const actor = (items) => ({ system: { stats: { armor: 2, grit: 0, hitThreshold: 4 } }, items: { contents: items, get: (/** @type {string} */ id) => items.find((i) => i.id === id) } });

void test("the best Armor counts, worn or the hero's own, and only what is on", () => {
  assert.equal(withWorn(actor([gear("hide", { armor: 1 }, on), gear("shell", { armor: 5 })]), "armor"), 2);
  assert.equal(withWorn(actor([gear("hide", { armor: 4 }, on), gear("shell", { armor: 5 }, on)]), "armor"), 5);
  assert.equal(withWorn(actor([item("pike", { type: "sots-extras.ability", system: { tags: ["Exposed 2"] } }, on)]), "hitThreshold"), 2);
});

void test("only gear that does something can be worn; a stunning weapon needs no wearing", () => {
  assert.deepEqual([gear("lamp", { armor: 0, meets: false }), gear("lid", { meets: true }), item("sap", { type: "sots-extras.ability", system: { tags: ["Stun 3"] } })].map(wearable), [false, true, false]);
});

void test("help with a Maneuver is from what is on or the weapon in hand, and lent points run out", () => {
  const sap = item("sap", { type: "sots-extras.ability", system: { tags: ["Stun 3"] } });
  assert.deepEqual(maneuverHelp(actor([gear("charm", { maneuver: 4 }, on), gear("other", { maneuver: 9 })]), [sap]).map((w) => [w.id, w.n]), [["charm", 4], ["sap", 3]]);
  assert.deepEqual(lent(actor([gear("tome", { corruption: 5 }, { ...on, lent: 3 }), gear("scroll", { corruption: 1 }, { ...on, lent: 1 })])).map((w) => [w.id, w.n]), [["tome", 2]]);
});

void test("uses run out, rest for the scene, and are a weapon's by its tags", () => {
  const left = (/** @type {any} */ i) => {
    const u = usesOf(i);
    return u && [u.left, u.ready];
  };
  assert.deepEqual([gear("bead", { uses: 3, scene: true }, { used: 1, usedScene: true }), gear("bead", { uses: 3 }, { used: 1, usedScene: true }), gear("bead", { uses: 1 }, { used: 4 }), gear("lamp", {})].map(left), [[2, false], [2, true], [0, false], null]);
  assert.deepEqual([["Surge 9", "Recharge 2"], ["Shatters 3"], ["Uses 1"], ["Loud"]].map((tags) => left(item("blade", { type: "sots-extras.ability", system: { tags } }))), [[1, true], [3, true], [1, true], null]);
});

void test("a spent bead helps no Maneuver, one charm halves a hit an adventure, and a relic's bonuses go in order", () => {
  assert.deepEqual(maneuverHelp(actor([gear("bead", { maneuver: 2, uses: 1 }, { ...on, used: 1 })]), []), []);
  assert.equal(charmOver(actor([gear("a", { half: true, uses: 1 }, { ...on, used: 1, usedNow: true }), gear("b", { half: true, uses: 1 }, on)])), null);
  assert.deepEqual(cureFor(actor([gear("tooth", { cures: "+7, 5" }, { ...on, used: 1 })])), { id: "tooth", name: "tooth", n: 5 });
});

void test("the Spheres an item opens are its own list, with the track they hurt", () => {
  const got = spheresLent(actor([gear("branch", { spheres: "Fog, Moss, and Rain", hurts: "Morale", modifier: 2 }, on), gear("tome", { spheres: "Chalk", corruption: 1 }, on)]));
  assert.deepEqual(got.map((s) => [s.name, s.track, s.modifier, s.own]), [["Fog", "morale", 2, false], ["Moss", "morale", 2, false], ["Rain", "morale", 2, false], ["Chalk", "", 0, true]]);
});
