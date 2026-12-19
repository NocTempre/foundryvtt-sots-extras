/**
 * Following a test to its result: a card or window asks a hero for a test,
 * and what comes of it is done once the system posts the result. A test
 * closed without a roll is forgotten, so a later one never answers for it.
 */
import { rollTest } from "../sheet/rolls.mjs";
import { settled } from "./options.mjs";

/** @typedef {(result: {passed: boolean, by: number, message: any}) => unknown} Then by: how far over the Difficulty, below 0 a failure */

/** @type {Map<string, Then>} the test each ability (by uuid) is in the middle of */
const waiting = new Map();

/**
 * @param {any} item the ability tested
 * @param {number} difficulty
 * @param {Then} then
 * @param {{disease?: boolean}} [options] what else the test dialog is told
 */
export async function followTest(item, difficulty, then, options = {}) {
  waiting.set(item.uuid, then);
  if (!(await rollTest(item, { ...options, difficulty })) && waiting.get(item.uuid) === then) waiting.delete(item.uuid);
}

export function registerFollow() {
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const then = waiting.get(uuid);
    if (!then || userId !== game.user?.id || !message.rolls?.length) return;
    waiting.delete(uuid);
    const base = message.system?.difficulty?.base;
    if (typeof base === "number") void settled(message).then(() => then({ passed: Number(message.rolls[0].total) >= base, by: Number(message.rolls[0].total) - base, message }));
  });
}
