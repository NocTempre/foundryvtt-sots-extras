/** What a hero's fall into a band, or rise out of one, changes besides the track: how each stood before it, for an Undo. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { bandOf, edgesOf } from "./bands.mjs";
import { combatantOf } from "./field.mjs";
import { statusWas } from "./status-mark.mjs";
import { getTable } from "./table-store.mjs";
import { valuesNow } from "./undo.mjs";

/** The combatant's flag for a mark this module made: the track that made it. */
export const FELL = "fell";

/** The actor's flag for whoever turned traitor when their Morale last broke. */
export const TRAITOR = "traitor";

/**
 * @param {any} actor
 * @param {import("./bands.mjs").Track} track
 * @param {number} from
 * @param {number} to
 * @returns {import("./undo.mjs").Change[]} none for a foe, or where the band stays the same
 */
export function bandBefore(actor, track, from, to) {
  const edges = actor?.type === "pc" ? edgesOf(getTable(`${track}Bands`)) : null;
  if (!edges || bandOf(from, edges) === bandOf(to, edges)) return [];
  const c = combatantOf(actor);
  return [
    ...valuesNow(actor, [`lasting.${track}`, `rested.${track}`, "bands", TRAITOR, "fate"].map((k) => `flags.${MODULE_ID}.${k}`)),
    ...(c ? valuesNow(c, ["defeated", `flags.${MODULE_ID}.${FELL}`]) : []),
    ...["unconscious", "bleeding", String(/** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED)].map((id) => statusWas(actor, id)),
  ];
}
