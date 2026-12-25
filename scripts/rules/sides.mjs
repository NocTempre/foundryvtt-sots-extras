/**
 * Whose side someone is on. A hero is on the heroes' side, and so is anyone
 * whose token has Foundry's own Friendly disposition; the rest stand against
 * them. A token's own disposition counts before its actor's, and a bond with
 * a hero (bond.mjs) before both.
 */
import { int } from "../numbers.mjs";
import { NOW } from "./effect-math.mjs";

/**
 * @param {any} who a combatant, a token's document or an actor
 * @returns {boolean} whether they stand against the heroes
 */
export function isFoe(who) {
  const actor = who?.actor ?? (who?.documentName === "Actor" ? who : null);
  if (!actor || actor.type === "pc") return false;
  if (foundry.utils.getProperty(actor, `${NOW}.bond`) !== undefined) return false;
  const said = who.token?.disposition ?? who.disposition ?? actor.token?.disposition ?? actor.prototypeToken?.disposition;
  return said !== CONST.TOKEN_DISPOSITIONS.FRIENDLY;
}

/**
 * Whether a token is one of the heroes' foes for certain: Foundry's own
 * Neutral is someone who may yet go either way.
 * @param {any} token
 * @returns {boolean}
 */
export const isHostile = (token) => isFoe(token) && token.disposition !== CONST.TOKEN_DISPOSITIONS.NEUTRAL;

/**
 * What everyone at the table reads someone's name as: a hero's own, else
 * their token's here, which may be the name they go by in disguise.
 * @param {any} actor
 * @returns {string}
 */
export function seenName(actor) {
  const token = actor?.type === "pc" ? null : (actor?.token ?? actor?.getActiveTokens?.(false, true)[0]);
  return String(token?.name || actor?.name || "");
}

/** What a foe is told apart by in an effect: its token's id where it is one of several alike. */
export const foeId = (/** @type {any} */ actor) => String(actor?.token?.id ?? actor?.id ?? "");

/**
 * What an effect holds against a foe: against this one of several alike, or against every copy of them.
 * @param {Partial<Record<string, unknown>>|undefined} held numbers by the foe's id
 * @param {any} actor the foe
 */
export const againstFoe = (held, actor) => int(held?.[foeId(actor)] ?? held?.[String(actor?.id)]);
