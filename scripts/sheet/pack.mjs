/**
 * The sheet-abilities compendium's documents, built from the sheet layout:
 * stable ids, so a rebuild keeps links into the compendium.
 */
import { sheetAbilities } from "./layout.mjs";

export const MODULE_ID = "sots-extras";
export const PACK = "sheet-abilities";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * A 16-character document id derived from a key (FNV-1a, stretched), stable across builds.
 * @param {string} key
 * @returns {string}
 */
export function stableId(key) {
  let h = 0x811c9dc5;
  let id = "";
  for (let i = 0; id.length < 16; i++) {
    h ^= key.charCodeAt(i % key.length) + i;
    h = Math.imul(h, 0x01000193) >>> 0;
    id += ALPHABET[h % ALPHABET.length];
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
