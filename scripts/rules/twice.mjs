/**
 * A General ability tested with two dice, the better kept (core p. 28) or the
 * worse (p. 140), while an effect says so; or, by an online article's rule,
 * with as many as the rules values say, one fewer or one more. The system
 * rolls one die: the others are rolled before it, and all go on its card as
 * Foundry's own "keep the higher", so all that reads the roll follows. A test
 * the GM is asked to roll asks for all of them.
 */
import { abilityKey } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { nowOf } from "./effects.mjs";
import { isMook, optionOn } from "./options.mjs";
import { rulesValues } from "./rules.mjs";

/** @typedef {{n: number, worst: boolean}} Dice how many dice a test rolls, and whether the worst of them is kept */

/** @type {Map<string, {others: number[], worst: boolean}>} the other dice of a test about to be posted, by ability, and whether the worst is kept */
const pending = new Map();

/**
 * Whether an effect gives this ability's tests two dice.
 * @param {any} item a General ability
 */
export const isTwice = (item) => diceOf(item.parent, abilityKey(item, MODULE_ID)) === "best";

/**
 * Which of two dice an actor keeps for an ability: the better or the worse, or neither where both say something.
 * @param {any} actor
 * @param {string} key the ability's
 * @returns {"best"|"worst"|""}
 */
export function diceOf(actor, key) {
  const { twice, lower } = nowOf(actor);
  return Boolean(twice?.[key]) === Boolean(lower?.[key]) ? "" : twice?.[key] ? "best" : "worst";
}

/** The two ways a test may stray from the usual dice, as the board offers them. */
export const WAYS = /** @type {const} */ (["worst", "", "best"]);

/**
 * How many dice everyone but a Mook rolls by the online rule, for each way; null while it is off or its values are unset.
 * @param {any} actor
 * @returns {Record<typeof WAYS[number], number>|null}
 */
export function manyDice(actor) {
  const { heroDice, heroDiceMore } = rulesValues();
  return optionOn("moreDice") && heroDice && heroDiceMore && !isMook(actor) ? { "worst": 1, "": heroDice, "best": heroDiceMore } : null;
}

/**
 * The dice a test rolls.
 * @param {any} actor
 * @param {typeof WAYS[number]} way
 * @returns {Dice}
 */
export function diceFor(actor, way) {
  const many = manyDice(actor);
  return many ? { n: many[way], worst: false } : { n: way ? 2 : 1, worst: way === "worst" };
}

/** Those dice as a formula. */
export const formulaOf = (/** @type {Dice} */ { n, worst }) => (n > 1 ? `${n}d6${worst ? "kl" : "kh"}` : "1d6");

/**
 * Rolls the other dice of the test about to be made.
 * @param {string} uuid the ability
 * @param {Dice} dice
 */
export async function pendDice(uuid, { n, worst }) {
  if (n < 2) {
    void pending.delete(uuid);
    return;
  }
  const roll = await new foundry.dice.Roll(`${n - 1}d6`).evaluate();
  pending.set(uuid, { others: roll.dice.flatMap((d) => d.results.map((r) => r.result)), worst });
}

/**
 * A roll whose one d6 is several, the best or the worst kept.
 * @param {any} roll
 * @param {{others: number[], worst: boolean}} by what the other dice show, and whether the worst is kept
 */
function withOthers(roll, { others, worst }) {
  const at = roll.terms.findIndex((/** @type {any} */ x) => x instanceof foundry.dice.terms.Die && x.number === 1 && x.faces === 6);
  if (at < 0) return roll;
  const shown = [Number(roll.terms[at].total), ...others];
  const kept = shown.indexOf(worst ? Math.min(...shown) : Math.max(...shown));
  const die = /** @type {any} */ (new foundry.dice.terms.Die({ number: shown.length, faces: 6, modifiers: [worst ? "kl" : "kh"], results: /** @type {any} */ (shown.map((result, i) => (i === kept ? { result, active: true } : { result, active: false, discarded: true }))) }));
  die._evaluated = true;
  return foundry.dice.Roll.fromTerms(roll.terms.with(at, die));
}

export function registerTwice() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const more = message.type === "abilityTest" ? pending.get(uuid) : undefined;
    if (more === undefined) return;
    pending.delete(uuid);
    const formula = String(message.system.formula).replace("1d6", formulaOf({ n: more.others.length + 1, worst: more.worst }));
    message.updateSource({ system: { formula }, ...(message.rolls.length ? { rolls: [withOthers(message.rolls[0], more), ...message.rolls.slice(1)].map((r) => JSON.stringify(r)) } : {}) });
  });
}
