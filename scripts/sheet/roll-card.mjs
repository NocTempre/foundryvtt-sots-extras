/** Rolls dice and posts them with a card that has targets. */
import { liftOf } from "./damage-math.mjs";
import { withTerm } from "./best-thing.mjs";
import { howFlag } from "./how.mjs";
import { paidFlag } from "../rules/undo.mjs";
import { targetsNow } from "./card-store.mjs";

/** @typedef {import("./damage-roll.mjs").CardMade} CardMade */

export const rolled = async (/** @type {string} */ formula) => /** @type {any} */ (await new foundry.dice.Roll(formula).evaluate());

/** What each die of some rolls shows. */
export const facesOf = (/** @type {any[]} */ rolls) => rolls.flatMap((r) => r.dice.flatMap((/** @type {any} */ d) => d.results.map((/** @type {any} */ x) => ({ shows: Number(x.result), faces: Number(d.faces) }))));

/**
 * Rolls, and posts the result with its card.
 * @param {any} actor
 * @param {string} formula
 * @param {string} flavor
 * @param {CardMade} card
 * @param {{made?: import("./how.mjs").How, paid?: import("../rules/undo.mjs").Change[], spent?: number}} [by] made: how it was worked out; paid: the points it took; spent: what its lowest die is raised to
 */
export async function post(actor, formula, flavor, card, { made, paid = [], spent = 0 } = {}) {
  const fell = await rolled(formula);
  const by = liftOf(facesOf([fell]), spent);
  const roll = by ? withTerm(fell, by) : fell;
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor, flags: { "sots-extras": { ...(made ? howFlag(made) : {}), ...paidFlag(paid), card: { ...card, targets: card.targets ?? targetsNow() } } } }));
}
