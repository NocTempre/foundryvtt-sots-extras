/**
 * What the rest of the party could still add to a hero's roll once its die is
 * seen: a point of an Investigative ability for its bonus. The core
 * book has General points go on before the roll and sets no such limit in its
 * general rule for Investigative ones (p. 51).
 */
import { MODULE_ID } from "./pack.mjs";
import { roleOf } from "./abilities.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { partyHeroes } from "../party.mjs";
import { int } from "../numbers.mjs";

/** What one Investigative point adds to a roll of this ability. */
export const pointWorth = (/** @type {any} */ ability) => Math.max(0, int(roleOf(ability, MODULE_ID).hurts.length ? rulesValues().attackSpendBonus : rulesValues().generalSpendBonus));

/** The abilities a hero may help with: Corruption costs more than its point. */
export const helpsWith = (/** @type {any} */ hero) => /** @type {any[]} */ ([...hero.items]).filter((i) => i.type === "investigativeAbility" && int(i.system.pool) > 0 && !roleOf(i, MODULE_ID).corruption);

/** The rest of the party. */
export const othersOf = (/** @type {any} */ hero) => /** @type {any[]} */ (partyHeroes()).filter((a) => a.type === "pc" && a.id !== hero?.id);

/** All the others could still add to a roll of this ability. A test in a contest or a chase takes a side's one point on its board. */
export const helpReach = (/** @type {any} */ message, /** @type {any} */ ability) =>
  (ability && !message.getFlag(MODULE_ID, "pursuit") ? pointWorth(ability) * othersOf(ability.parent).flatMap(helpsWith).reduce((n, i) => n + int(i.system.pool), 0) : 0);
