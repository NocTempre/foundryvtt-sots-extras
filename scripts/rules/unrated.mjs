/**
 * Rolling an ability the hero has no ranks in: a test waits for the GM's
 * leave, or a best thing in life (core pp. 17 and 35). An attack does not
 * (core p. 70): it does less
 * damage, and the GM picks when the hero goes, and a best thing in life sets both
 * aside for a round. The damage it costs is the switch for all of this: blank, and none
 * of it applies.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { nowOf } from "./effects.mjs";
import { rulesValues } from "./rules.mjs";
import { int } from "../numbers.mjs";

/** Whether the drawbacks are set aside for now. */
export const readyNow = (/** @type {any} */ actor) => nowOf(actor).ready === true;

/**
 * The damage an attack loses for want of ranks.
 * @param {any} actor
 * @param {number} rating the ability's
 * @returns {number}
 */
export const unratedLoss = (actor, rating) => (rating > 0 || readyNow(actor) ? 0 : int(rulesValues().unratedDamage));

/**
 * Whether a test of an ability needs the GM's leave, for want of ranks: any General one but Health and Morale.
 * @param {any} item
 */
export const needsLeave = (item) =>
  item.parent?.type === "pc" && item.type === "generalAbility" && !item.system.linkToResource && !(Number(item.system.rating) > 0) && typeof rulesValues().unratedDamage === "number";

/**
 * Whether the GM picks when a hero goes: it has no ranks in anything it could attack with.
 * @param {any} actor
 * @returns {boolean}
 */
export function placedByGM(actor) {
  if (actor?.type !== "pc" || typeof rulesValues().unratedDamage !== "number" || readyNow(actor)) return false;
  const attacks = actor.items.filter((/** @type {any} */ i) => roleOf(i, MODULE_ID).hurts.length > 0);
  const ranked = attacks.filter((/** @type {any} */ i) => Number(i.system.rating) > 0);
  return attacks.length > 0 && ranked.length === 0;
}
