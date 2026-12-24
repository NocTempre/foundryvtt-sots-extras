/**
 * A General ability tested with two dice, the better kept (core p. 28) or the
 * worse (p. 140), while an effect says so. The system rolls one die: the other is rolled before
 * it, and both go on its card as Foundry's own "keep the higher", so all that
 * reads the roll follows. A test the GM is asked to roll asks for both.
 */
import { abilityKey } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { nowOf } from "./effects.mjs";

/** @type {Map<string, {n: number, worst: boolean}>} the other die of a test about to be posted, by ability, and whether the worse is kept */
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

/**
 * Rolls the other die of the test about to be made.
 * @param {string} uuid the ability
 * @param {boolean} on whether it has one
 * @param {boolean} [worst] whether the worse is kept
 */
export async function pendTwice(uuid, on, worst = false) {
  if (on) pending.set(uuid, { n: Number((await new foundry.dice.Roll("1d6").evaluate()).total), worst });
  else pending.delete(uuid);
}

/**
 * A roll whose one d6 is two, the better kept.
 * @param {any} roll
 * @param {{n: number, worst: boolean}} by what the second die shows, and whether the worse is kept
 */
function withOther(roll, { n: other, worst }) {
  const at = roll.terms.findIndex((/** @type {any} */ x) => x instanceof foundry.dice.terms.Die && x.number === 1 && x.faces === 6);
  if (at < 0) return roll;
  const first = Number(roll.terms[at].total);
  const kept = worst ? [first <= other, first > other] : [first >= other, first < other];
  const die = /** @type {any} */ (new foundry.dice.terms.Die({ number: 2, faces: 6, modifiers: [worst ? "kl" : "kh"], results: /** @type {any} */ ([first, other].map((result, i) => (kept[i] ? { result, active: true } : { result, active: false, discarded: true }))) }));
  die._evaluated = true;
  return foundry.dice.Roll.fromTerms(roll.terms.with(at, die));
}

export function registerTwice() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const other = message.type === "abilityTest" ? pending.get(uuid) : undefined;
    if (other === undefined) return;
    pending.delete(uuid);
    const formula = String(message.system.formula).replace("1d6", other.worst ? "2d6kl" : "2d6kh");
    message.updateSource({ system: { formula }, ...(message.rolls.length ? { rolls: [withOther(message.rolls[0], other), ...message.rolls.slice(1)].map((r) => JSON.stringify(r)) } : {}) });
  });
}
