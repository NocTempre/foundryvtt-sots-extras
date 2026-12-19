import { test } from "node:test";
import assert from "node:assert/strict";
import { lent, maneuverHelp, wearable, withWorn } from "../scripts/rules/worn.mjs";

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

test("the best Armor counts, worn or the hero's own, and only what is on", () => {
  assert.equal(withWorn(actor([gear("hide", { armor: 1 }, on), gear("shell", { armor: 5 })]), "armor"), 2);
  assert.equal(withWorn(actor([gear("hide", { armor: 4 }, on), gear("shell", { armor: 5 }, on)]), "armor"), 5);
  assert.equal(withWorn(actor([item("pike", { type: "sots-extras.ability", system: { tags: ["Exposed 2"] } }, on)]), "hitThreshold"), 2);
});

test("only gear that does something can be worn; a stunning weapon needs no wearing", () => {
  assert.deepEqual([gear("lamp", { armor: 0, meets: false }), gear("lid", { meets: true }), item("sap", { type: "sots-extras.ability", system: { tags: ["Stun 3"] } })].map(wearable), [false, true, false]);
});

test("help with a Maneuver is from what is on or the weapon in hand, and lent points run out", () => {
  const sap = item("sap", { type: "sots-extras.ability", system: { tags: ["Stun 3"] } });
  assert.deepEqual(maneuverHelp(actor([gear("charm", { maneuver: 4 }, on), gear("other", { maneuver: 9 })]), [sap]).map((w) => [w.id, w.n]), [["charm", 4], ["sap", 3]]);
  assert.deepEqual(lent(actor([gear("tome", { corruption: 5 }, { ...on, lent: 3 }), gear("scroll", { corruption: 1 }, { ...on, lent: 1 })])).map((w) => [w.id, w.n]), [["tome", 2]]);
});
