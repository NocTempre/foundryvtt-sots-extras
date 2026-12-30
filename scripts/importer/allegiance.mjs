/**
 * The factions on offer after an import. Pure, so the unit tests check it
 * without Foundry.
 */
import { allegianceKey } from "../sheet/allegiance-key.mjs";

/**
 * The GM's own list of factions with the ones an import has just made: one it
 * holds stays, a row whose Allegiance went with its book gets the new one,
 * and any other is added.
 * @param {any[]} rows
 * @param {{name: string, uuid: string}[]} made
 * @param {string} from what the uuid of each Allegiance of that book starts with
 * @returns {any[]}
 */
export function withFactions(rows, made, from) {
  const all = [...rows];
  for (const { name, uuid } of made.filter((m) => !rows.some((r) => r.uuid === m.uuid))) {
    const at = all.findIndex((r) => String(r.uuid ?? "").startsWith(from) && !made.some((m) => m.uuid === r.uuid) && allegianceKey(String(r.name ?? "")) === allegianceKey(name));
    if (at === -1) all.push({ name, uuid });
    else all[at] = { ...all[at], uuid };
  }
  return all;
}
