/**
 * The module's own compendiums, built from the sheet layout: the abilities the
 * blank sheet prints, and its Professions. Their ids are stable, so a rebuild
 * keeps links into them.
 */
import { INVESTIGATIVE, keyOf, sheetAbilities } from "./layout.mjs";

export const MODULE_ID = "sots-extras";
export const PACK = "sheet-abilities";
export const PROFESSIONS = "sheet-professions";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * A 16-character document id derived from a key (FNV-1a, stretched), stable across builds.
 * @param {string} key
 * @returns {string}
 */
export function stableId(key) {
  let h = 0x81_1C_9D_C5;
  let id = "";
  let i = 0;
  while (id.length < 16) {
    h ^= key.charCodeAt(i % key.length) + i;
    h = Math.imul(h, 0x01_00_01_93) >>> 0;
    id += ALPHABET[h % ALPHABET.length];
    i++;
  }
  return id;
}

/** @returns {Array<ReturnType<typeof sheetAbilities>[number] & {_id: string, _key: string, img: string, sort: number}>} */
export function packDocuments() {
  return sheetAbilities(MODULE_ID).map((doc, i) => {
    const _id = stableId(doc.flags[MODULE_ID].key);
    return { _id, _key: `!items!${_id}`, img: "icons/svg/item-bag.svg", sort: (i + 1) * 100, ...doc };
  });
}

/** The sheet's Professions: each group of Investigative abilities it prints, but the Social one every hero shares. */
export function professionDocuments() {
  return INVESTIGATIVE.filter(({ group }) => group !== "Social").map(({ group, abilities }, i) => {
    const key = keyOf(group);
    const _id = stableId(`profession.${key}`);
    return { _id, _key: `!items!${_id}`, img: "icons/svg/item-bag.svg", sort: (i + 1) * 100, name: group, type: `${MODULE_ID}.origin`, system: { kind: "profession", abilities: abilities.map(keyOf) }, flags: { [MODULE_ID]: { key, group } } };
  });
}

/** What each of the module's compendiums holds, by its name. */
export const PACKS = { [PACK]: packDocuments, [PROFESSIONS]: professionDocuments };
