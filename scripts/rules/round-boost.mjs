/**
 * What makes one stand firmer for a while: Armor or Grit of at least a
 * number, a Threshold raised, every hit halved, the drawbacks of attacking
 * with no ranks set aside. Each is a temporary effect (effects.mjs); here is
 * a stat as it stands with them.
 */
import { attacked, nowOf, putOn, readyOf } from "./effects.mjs";
import { pierceTags } from "./fight-math.mjs";
import { withWorn } from "./worn.mjs";
import { int } from "../numbers.mjs";

const inFight = () => Boolean(game.combat?.started);

/**
 * Ends the raise a point gave a Threshold, once an attack met it.
 * @param {any} actor
 * @param {string} key a Threshold's stats key
 */
export const spendRaise = (actor, key) => attacked(actor, key);

/**
 * Sets the drawbacks of attacking with no ranks aside for the round.
 * @param {any} actor
 */
export async function readyForRound(actor) {
  const ready = inFight() ? readyOf("ready") : null;
  if (ready) await putOn(actor, ready);
}

/** Whether every hit on an actor is halved now. */
export const halvedNow = (/** @type {any} */ actor) => nowOf(actor).half === true;

/** Whether nothing takes Health from an actor now. */
export const untouchedNow = (/** @type {any} */ actor) => nowOf(actor).untouched === true;

/** Whether what their Armor or Grit takes off a hit goes back on the attacker. */
export const turnsNow = (/** @type {any} */ actor, /** @type {"health"|"morale"} */ track) => nowOf(actor)[track === "health" ? "turnsArmor" : "turnsGrit"] === true;

/** Whether an actor's attack on several rolls for each of them now. */
export const apartNow = (/** @type {any} */ actor) => nowOf(actor).apart === true;

/** What is in effect adds to an actor's Warfare damage; none for any other attack. */
export const damageNow = (/** @type {any} */ actor, /** @type {string} */ ability) => (ability === "warfare" ? int(nowOf(actor).damage) : 0);

/**
 * A foe's Alertness or Stealth Modifier, with what is in effect.
 * @param {any} actor
 * @param {"alertness"|"stealth"} key
 */
export const watchNow = (actor, key) => int(actor?.system?.stats?.[key]?.value ?? actor?.system?.stats?.[key]) + int(nowOf(actor)[key]);

/**
 * The tags of an attack made now: what is in effect on the attacker adds the Armor and the Grit its hits ignore.
 * They go on the card as it is rolled, so a round that ends before the hit is applied takes nothing back.
 * @param {any} actor
 * @param {import("../sheet/layout.mjs").Route} [route]
 */
export function piercing(actor, route) {
  const { health, morale } = nowOf(actor).pierce ?? {};
  const tags = pierceTags(route?.tags ?? [], int(health), int(morale));
  return tags.length || route?.drain.length ? { drain: [...(route?.drain ?? [])], tags } : undefined;
}

/**
 * A stat as it stands: the sheet's value with what is worn and what is in effect.
 * @param {any} actor
 * @param {string} key a stats key: hitThreshold, moraleThreshold, armor or grit
 * @param {{ability?: string, tags?: string[]}} [attack] the attack it meets, if one does
 * @returns {number}
 */
export function statNow(actor, key, attack) {
  const [base, now] = [withWorn(actor, key, attack), int(nowOf(actor)[key])];
  if (key !== "armor" && key !== "grit") return base + now;
  // a ward stands against sorcery alone
  return Math.max(base, now, attack?.ability === "sorcery" ? int(nowOf(actor).ward) : 0);
}
