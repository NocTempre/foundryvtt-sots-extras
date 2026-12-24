/**
 * The factions the GM offers for Allies and Enemies: the rules' own table,
 * which holds every imported Allegiance until the GM changes it. Typing any
 * other name still works.
 */
import { allegianceKey } from "../importer/allegiance.mjs";
import { getTable } from "../rules/table-store.mjs";
import { textOf } from "../text.mjs";

/** @returns {{name: string, uuid: string, land: string}[]} */
const offered = () => getTable("factions").filter((r) => r.name).map((r) => ({ name: String(r.name), uuid: String(r.uuid ?? ""), land: String(r.land ?? "").trim() }));

/**
 * The ones for a land; all of them where the GM has none for it.
 * @param {unknown} land blank for home
 */
export function factionsFor(land) {
  const all = offered();
  const here = all.filter((f) => f.land === textOf(land).trim());
  return here.length ? here : all;
}

/**
 * The page a faction's name stands for, or "".
 * @param {string} name
 */
export const factionLink = (name) => offered().find((f) => allegianceKey(f.name) === allegianceKey(name))?.uuid ?? "";
