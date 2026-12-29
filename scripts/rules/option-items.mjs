/**
 * What an article brought for its optional rules, looked up in the compendium
 * its import wrote, by the import's own keys: the module ships no name of
 * theirs, so a rule is called after the items once they are in the world.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

/** @typedef {import("./option-on.mjs").Option} Option */

/** Where the articles' items are kept, and the kind and key each rule's are stamped with. */
const PACK = "world.sots-web-pelgrane-equipment";
const ITEMS = /** @type {Partial<Record<Option, [kind: string, key: string][]>>} */ ({
  divineMagic: [["houseAbility", "ability1"], ["houseAbility", "ability2"]],
  dangerSense: [["houseName", "name1"]],
  otherTalents: [["houseTalent", "talent1"], ["houseTalent", "talent2"]],
});

/** The sheet keys of the abilities `divineMagic` puts on every hero, in their items' order. */
export const HOUSE_ABILITIES = ["house-ability1", "house-ability2"];

/** @returns {any} the compendium, once an article brought something */
const pack = () => game.packs?.get(PACK);

/** Reads what the items are stamped with into the compendium's index, which then keeps it. */
export async function readItems() {
  await pack()?.getIndex({ fields: [`flags.${MODULE_ID}.import`, "system.note"] });
}

/**
 * The items a rule plays with, in the rule's order; none while they are not imported.
 * @param {Option} key
 * @returns {{name: string, uuid: string, system?: {note?: string}}[]}
 */
export const itemsFor = (key) => {
  const index = [...(pack()?.index ?? [])];
  return (ITEMS[key] ?? []).flatMap(([kind, id]) => index.filter((/** @type {any} */ e) => e.flags?.[MODULE_ID]?.import?.id === `web-pelgrane.${kind}.${id}`));
};

/**
 * One of the articles' abilities as a hero gets it, linked to its own item; null for any other key.
 * @param {string} key
 */
export async function houseAbility(key) {
  const at = HOUSE_ABILITIES.indexOf(key);
  if (at < 0) return null;
  await readItems();
  const entry = itemsFor("divineMagic").at(at);
  const doc = entry && /** @type {any} */ (await foundry.utils.fromUuid(entry.uuid));
  if (!doc) return null;
  const { name, type, img, system, flags } = doc.toObject();
  return { name, type, img, system, flags: { [MODULE_ID]: { role: flags[MODULE_ID]?.role ?? {}, source: doc.uuid } } };
}
