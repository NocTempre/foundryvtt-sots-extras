/** Someone who takes the place of a target an attack hit. */
import { cardOf, CARD, attackTotal } from "./card-store.mjs";
import { actorOf } from "./tracks.mjs";
import { mayStandIn, shotOf } from "./card-hits.mjs";
import { thresholdAgainst } from "../rules/field.mjs";
import { attackOutcome } from "./damage-math.mjs";
import { int } from "../numbers.mjs";
import { steppedRules } from "../rules/power-math.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { change } from "../rules/undo.mjs";

/** @typedef {import("./card-store.mjs").Card} Card */

/**
 * Has someone take the place of a target an attack hit. The damage is on the
 * card from the moment it hits; until it is applied, whose it is can change.
 * @param {any} message the attack's card, one this user may write
 * @param {number} at the target's place on the card
 * @param {{uuid: string, name: string}} by who steps in
 * @param {boolean} [anew] whether the attack is weighed again against who steps in, and may miss; else it hits them as it hit
 * @returns {Promise<import("../rules/undo.mjs").Change[]>} for the Undo of the line that says so; none when it could not be done
 */
export async function standIn(message, at, by, anew = false) {
  const card = /** @type {Card} */ (cardOf(message));
  const actor = actorOf(by.uuid);
  if (!actor || !mayStandIn(message, at) || card.targets.some((x) => actorOf(x.uuid) === actor)) return [];
  const path = CARD;
  const swapped = (/** @type {any[]|undefined} */ list, /** @type {any} */ one) => card.targets.map((_, i) => (i === at ? one : list?.[i] ?? null));
  /** @type {Record<string, unknown>} */
  const update = { [`${path}.targets`]: swapped(card.targets, { uuid: by.uuid, name: by.name }), [`${path}.stood.${at}`]: { name: card.targets[at].name } };
  if (anew) {
    const shot = shotOf(card);
    const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
    const met = Object.fromEntries(/** @type {const} */ (["health", "morale"]).map((track) => [track, thresholdAgainst(actor, track, attacker, shot)]));
    update[`${path}.thresholds`] = swapped(card.thresholds, { health: met.health.total, morale: met.morale.total });
    update[`${path}.why`] = swapped(card.why ?? card.targets.map(() => ({ health: "", morale: "" })), { health: met.health.parts.join(", "), morale: met.morale.parts.join(", ") });
    // one harder to hit may take the critical's dice off it
    if (card.damage?.crit && !attackOutcome(attackTotal(message, card), met.health.total, int(card.rating), steppedRules(rulesValues(), card.route?.tags ?? [])).crit) update[`${path}.damage`] = withoutCrit(card);
  }
  return change(message, update);
}

/**
 * The attack's damage without its critical's dice.
 * @param {Card} card
 * @returns {import("./damage-roll.mjs").Damage}
 */
export const plainOf = (card) => {
  const { formula, total } = /** @type {import("./damage-roll.mjs").Damage} */ (card.damage?.crit ?? card.damage);
  return { formula, total };
};

/** That damage as the card keeps it, in place of what it held. */
export const withoutCrit = (/** @type {Card} */ card) => new (/** @type {any} */ (foundry).data.operators.ForcedReplacement)(plainOf(card));
