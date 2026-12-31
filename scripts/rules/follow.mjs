/**
 * Following a test to its result: a card or window asks a hero for a test,
 * and what comes of it is done once the system posts the result. A test
 * closed without a roll is forgotten, so a later one never answers for it. A
 * failure the roller may still mend does nothing until it stands: what waits
 * is kept on the test's own card, by name, so a reload loses nothing and the
 * GM can let it stand for a player who left.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { isRolling } from "../sheet/rolling.mjs";
import { rollTest } from "../sheet/test-roll.mjs";
import { isWaiting, mendable, WAITS } from "../sheet/best-thing.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { settled } from "./options.mjs";

/** @typedef {{kind: string, [key: string]: any}} Follows what a test decides: its kind, and the ids and numbers that kind needs, all fit to be stored */
/** @typedef {{passed: boolean, by: number, message: any}} Result by: how far over the Difficulty, below 0 a failure; no message for a foe's */

/** @type {Map<string, (what: any, result: Result) => unknown>} */
const kinds = new Map();

/** @type {Map<string, Follows>} the test each ability (by uuid) is in the middle of */
const waiting = new Map();

/**
 * Names what is done with the result of a test of this kind.
 * @param {string} kind
 * @param {(what: any, result: Result) => unknown} run
 */
export const onFollowed = (kind, run) => {
  void kinds.set(kind, run);
};

/** Does what a result decides. */
export const follow = (/** @type {Follows} */ what, /** @type {Result} */ result) => kinds.get(what.kind)?.(what, result);

/** Whether this user may answer for a test: whoever rolled it, or a GM who let it stand. */
export const answersFor = (/** @type {any} */ user, /** @type {any} */ test) => Boolean(user && test && (user.isGM || test.author?.id === user.id));

/** What a test's card decides, from its total as it now is. */
function decide(/** @type {any} */ message, /** @type {Follows} */ what) {
  const by = Number(message.rolls[0].total) - Number(message.system.difficulty.base);
  return follow(what, { passed: by >= 0, by, message });
}

/**
 * @param {any} item the ability tested
 * @param {number|null} difficulty null where no rule says it: its board opens with a blank for it
 * @param {Follows} what
 * @param {Pick<import("../sheet/test-facts.mjs").TestOptions, "board"|"disease"|"resist"|"noticed"|"on"|"typed"|"words"|"pointless"|"answered">} [options] what else the test dialog is told; noticed: the Difficulty has the hero's Alertness in it already
 */
export async function followTest(item, difficulty, what, options = {}) {
  // a second click while the first is rolled: that one's result is the one waited for
  if (isRolling(item)) return;
  // nor is a failure escaped by rolling again before it stands
  if (game.messages?.some((/** @type {any} */ m) => m.system?.abilityUuid === item.uuid && isWaiting(m))) {
    void ui.notifications?.info(game.i18n.localize("SOTS-EXTRAS.Card.BestFirst"), { console: false });
    return;
  }
  waiting.set(item.uuid, what);
  if (!(await rollTest(item, { ...options, ...(difficulty === null ? { board: true, called: true, typed: { difficulty: "" } } : { difficulty }) })) && waiting.get(item.uuid) === what) waiting.delete(item.uuid);
}

/** Whether a followed test of this ability has not posted its result yet: what it loses until then is the test's own spend. */
export const isFollowed = (/** @type {any} */ item) => waiting.has(item.uuid);

export function registerFollow() {
  // what a followed test decides is done unless it waits: the others' help (late-help.mjs) is not for one that has
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    if (message.rolls?.length && waiting.has(String(message.system?.abilityUuid ?? ""))) message.updateSource({ [`flags.${MODULE_ID}.followed`]: true });
  });
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    void (async () => {
      const uuid = String(message.system?.abilityUuid ?? "");
      const what = waiting.get(uuid);
      if (!what || userId !== game.user?.id || !message.rolls?.length) return;
      waiting.delete(uuid);
      if (typeof message.system?.difficulty?.base !== "number") return;
      await settled(message);
      // a best thing in life already on its way to this card is counted first
      const waits = await inTurn(message, async () => {
        if (!mendable(message)) return false;
        await message.setFlag(MODULE_ID, WAITS, { ...what, done: false });
        return true;
      });
      if (!waits) await decide(message, what);
    })();
  });
  // whoever used a best thing on it, or let it stand, does what it decides
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ change, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id && change.flags?.[MODULE_ID]?.[WAITS]?.done) void decide(message, message.getFlag(MODULE_ID, WAITS));
  });
}
