/**
 * A hero's Lifestyle and the Repute it brings, over the world's own table: what
 * reads the one or writes the other goes through here.
 */
import { filledIn, levelsOf, lifeAt, reputeOf } from "./life-math.mjs";
import { sheetOf } from "./homes.mjs";
import { MODULE_ID } from "./pack.mjs";
import { getTable } from "../rules/table-store.mjs";

/** The levels a hero can lead. */
export const lifeLevels = () => levelsOf(getTable("lifestyle"));

/** The Repute a hero's life gave them. */
export const ownRepute = (/** @type {any} */ actor) => reputeOf(sheetOf(actor), lifeLevels());

/** What leading a level writes to the hero's sheet flags. */
export const leading = (/** @type {string|number} */ level) => lifeAt(level, lifeLevels());

/**
 * What a submitted hero sheet writes, with a Repute that is whole.
 * @param {any} actor
 * @param {any} data nested, as the document takes it
 */
export function withRepute(actor, data) {
  const flags = data.flags?.[MODULE_ID];
  return flags?.sheet ? { ...data, flags: { ...data.flags, [MODULE_ID]: { ...flags, sheet: filledIn(flags.sheet, sheetOf(actor), lifeLevels()) } } } : data;
}
