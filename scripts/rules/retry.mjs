/**
 * Trying a failed test again: a General test that is no attack and that
 * nothing else waits on offers it on its card. The points spent must be more
 * than the last try's, so a pool that cannot pay them offers nothing. Whether
 * something has bettered the odds is the table's to say.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { rollTest } from "../sheet/rolls.mjs";
import { leastToRetry } from "./retry-math.mjs";
import { costOf } from "./cost.mjs";
import { settling } from "./options.mjs";
import { onCard, onPress } from "../chat.mjs";
import { words } from "../text.mjs";

/** @typedef {{typed: number|null, least: number}} Retry typed: the Difficulty as set, before bonuses and bands; null where the GM sets it. least: what this try had to spend */

const FLAG = "retry";
const t = words("Retry");

/** @type {Map<string, Retry>} the tests that may be tried again, by ability, until their cards are made */
const pending = new Map();

/**
 * Says that the test about to be rolled may be tried again.
 * @param {string} uuid the ability
 * @param {Retry|null} retry null for one that may not
 */
export function pendRetry(uuid, retry) {
  if (retry) pending.set(uuid, retry);
  else pending.delete(uuid);
}

const abilityOf = (/** @type {any} */ message) => /** @type {any} */ (foundry.utils.fromUuidSync(String(message?.system?.abilityUuid ?? "")));

/**
 * The points the next try must spend, or 0 where there is none to make.
 * @param {any} message a test's card
 */
function nextTry(message) {
  const flag = message?.getFlag(MODULE_ID, FLAG);
  const { base, hidden } = message?.system?.difficulty ?? {};
  // one that succeeded at a cost is over
  const item = flag && !flag.done && !costOf(message)?.took && !settling(message.id) ? abilityOf(message) : null;
  // a Difficulty the GM keeps hidden is not given away by a button
  if (!item?.isOwner || !message.isOwner || !message.rolls?.length || typeof base !== "number" || (hidden && !game.user?.isGM)) return 0;
  return leastToRetry({ total: Number(message.rolls[0].total), difficulty: base, spent: Number(message.system.spend), pool: Number(item.system.pool) });
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  const least = nextTry(message);
  // the points may have gone since the card was drawn
  if (!least) {
    void ui.notifications?.warn(t("CannotPay"), { console: false });
    return;
  }
  button.disabled = true;
  const rolled = await rollTest(abilityOf(message), { retry: { typed: message.getFlag(MODULE_ID, FLAG).typed, least } });
  if (rolled) await message.setFlag(MODULE_ID, FLAG, { done: true });
  else button.disabled = false;
}

export function registerRetry() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const retry = message.type === "abilityTest" ? pending.get(uuid) : null;
    if (!retry) return;
    pending.delete(uuid);
    message.updateSource({ [`flags.${MODULE_ID}.${FLAG}`]: retry });
  });
  onCard((message, html) => {
    const least = nextTry(message);
    if (!least) return;
    const row = document.createElement("div");
    row.className = "sots-extras sots-card-targets sots-card-retry";
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.sotsRetry = "";
    button.dataset.board = "";
    button.dataset.tooltip = t("Hint");
    button.textContent = t("Again", { n: least });
    row.append(button);
    (html.querySelector(".message-content") ?? html).append(row);
  });
  onPress("[data-sots-retry]", onClick);
}
