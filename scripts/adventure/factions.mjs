/**
 * The factions of an adventure: those its clues link to, until the GM changes
 * the list on the Party sheet's Factions tab. The adventure's journal keeps
 * the GM's own list; the world's are a rules table (../sheet/factions.mjs).
 */
import { read } from "../sheet/lists.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { allegianceName } from "./allegiances.mjs";
import { scenesOf } from "./scenes.mjs";

const FACTIONS = "factions";

/**
 * The adventure's factions, in its order.
 * @param {any} journal
 * @returns {import("../sheet/lists.mjs").Faction[]}
 */
export function adventureFactions(journal) {
  const own = journal?.getFlag(MODULE_ID, FACTIONS);
  if (own) return read(FACTIONS, own);
  const linked = scenesOf(journal).flatMap((s) => s.sections.flatMap((/** @type {any} */ b) => b.clues.flatMap((/** @type {any} */ c) => c.allegiances)));
  return [...new Set(linked)].map((uuid) => ({ id: String(uuid), name: allegianceName(String(uuid)), uuid: String(uuid) })).filter((f) => f.name);
}

/**
 * Keeps the GM's own list.
 * @param {any} journal
 * @param {import("../sheet/lists.mjs").Faction[]} list
 */
export const setAdventureFactions = (journal, list) => journal.setFlag(MODULE_ID, FACTIONS, list);
