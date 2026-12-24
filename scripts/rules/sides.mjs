/**
 * Whose side someone is on. A hero is on the heroes' side, and so is anyone
 * whose token has Foundry's own Friendly disposition; the rest stand against
 * them. A token's own disposition counts before its actor's, and a bond with
 * a hero (bond.mjs) before both.
 */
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

/** What a foe is told apart by in an effect: its token's id where it is one of several alike. */
export const foeId = (/** @type {any} */ actor) => String(actor?.token?.id ?? actor?.id ?? "");
