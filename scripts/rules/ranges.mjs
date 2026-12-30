/** The ranges of the fight that is on, read; what changes them is in range-moves.mjs. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { bandNames } from "./field.mjs";
import { actsWith, againOf } from "./initiative.mjs";
import { fieldOf, metresOf } from "./range-math.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe } from "./sides.mjs";
import { getTable } from "./table-store.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./range-math.mjs").Field} Field */

/** The combat's flag for them. */
export const RANGES = "field";

/**
 * The ranges of a fight, whole.
 * @param {any} combat
 * @returns {Field}
 */
export const rangesOf = (combat) => fieldOf(combat?.getFlag(MODULE_ID, RANGES));

/**
 * Who is in a fight and what its ranges are measured by.
 * @param {any} combat
 * @returns {import("./range-math.mjs").Around}
 */
export function aroundOf(combat) {
  return {
    people: combat.combatants.filter((/** @type {any} */ c) => c.actor).map((/** @type {any} */ c) => {
      const whichSide = () => {
        if (c.actor.type === "pc") return "hero";
        return isFoe(c) ? "foe" : "ally";
      };
      return ({ id: String(c.id), side: whichSide() });
    }),
    up: String(combat.combatant?.id ?? ""),
    also: actsWith(combat.combatant).slice(1).map((/** @type {any} */ c) => String(c.id)),
    at: `${combat.round}.${combat.turn}${againOf(combat) ? `.${againOf(combat)}` : ""}`,
    placing: !combat.combatant && Number(combat.round) <= 1,
    bands: bandNames().length,
    metres: metresOf(getTable("ranges").map((r) => /** @type {number|null} */ (r.distance))),
    far: int(rulesValues().moveFar),
  };
}
