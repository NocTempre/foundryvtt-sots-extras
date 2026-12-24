/**
 * What an article brought for its optional rules, looked up in the compendium
 * its import wrote, by the import's own keys: the module ships no name of
 * theirs, so a rule is called after the items once they are in the world.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

/** @typedef {import("./options.mjs").Option} Option */

/** Where the articles' items are kept, and the kind and key each rule's are stamped with. */
const PACK = "world.sots-web-pelgrane-equipment";
const ITEMS = /** @type {Partial<Record<Option, [kind: string, key: string][]>>} */ ({
  divineMagic: [["houseAbility", "ability1"], ["houseAbility", "ability2"]],
  otherTalents: [["houseTalent", "talent1"], ["houseTalent", "talent2"]],
});

/**
 * The items a rule plays with, in the rule's order; none while they are not imported.
 * @param {Option} key
 * @returns {Promise<{_id: string, name: string, uuid: string}[]>}
 */
export async function itemsFor(key) {
  const wanted = ITEMS[key];
  const pack = wanted && /** @type {any} */ (game.packs?.get(PACK));
  if (!pack) return [];
  const index = [...(await pack.getIndex({ fields: [`flags.${MODULE_ID}.import`] }))];
  return wanted.flatMap(([kind, id]) => index.filter((/** @type {any} */ e) => e.flags?.[MODULE_ID]?.import?.id === `web-pelgrane.${kind}.${id}`));
}

/** What a rule's items are called; none while they are not imported. */
export const namesFrom = async (/** @type {Option} */ key) => (await itemsFor(key)).map((e) => e.name);
