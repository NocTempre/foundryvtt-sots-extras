/**
 * Success at a cost: on the card of a General test that failed, and that no
 * attack and nothing else waits on, the GM offers to let it succeed for a
 * price they name; whoever rolled takes it or leaves it. The roll stays as it
 * fell, and what the price does is the table's to say.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { ask } from "../sheet/rolls.mjs";
import { onRelay, relay } from "../relay.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {{text: string, took?: boolean}} Cost took: whether the player did, once they have said */

const FLAG = "cost";
const t = words("Cost");

/** @returns {Cost|undefined} */
export const costOf = (/** @type {any} */ message) => message?.getFlag(MODULE_ID, FLAG);

const failed = (/** @type {any} */ message) => {
  const n = message?.system?.difficulty?.base;
  return Boolean(message?.rolls?.length) && typeof n === "number" && Number(message.rolls[0].total) < n;
};

/** Whether the GM may offer it on this card: a failed test that may be tried again, while neither was done. */
const offers = (/** @type {any} */ message) => {
  const retry = message.getFlag(MODULE_ID, "retry");
  return Boolean(game.user?.isGM && retry && !retry.done && !costOf(message) && failed(message));
};

/** Whether a user answers for whoever rolled. */
const answers = (/** @type {any} */ user, /** @type {any} */ message) => Boolean(user && (user.isGM || /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")))?.parent?.testUserPermission(user, "OWNER")));

async function offer(/** @type {any} */ message) {
  const got = await ask(t("Title"), `${boardHead({ name: t("Title") })}<p class="hint">${esc(t("Hint"))}</p><div class="form-group"><label>${esc(t("Price"))}</label><input type="text" name="price" required></div>`, t("Offer"));
  const text = String(got?.price ?? "").trim();
  if (text && offers(message)) await message.setFlag(MODULE_ID, FLAG, { text });
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function draw(message, html) {
  const cost = costOf(message);
  if (!cost && !offers(message)) return;
  const row = document.createElement("div");
  row.className = "sots-extras sots-card-targets sots-card-cost";
  const button = (/** @type {string} */ what, /** @type {string} */ label) => `<button type="button" data-sots-cost="${what}">${esc(label)}</button>`;
  if (!cost) row.innerHTML = button("offer", t("Button"));
  else if (cost.took === undefined) row.innerHTML = `<span>${esc(t("Offered", { text: cost.text }))}</span>${answers(game.user, message) ? ` ${button("take", t("Take"))} ${button("leave", t("Leave"))}` : ""}`;
  else row.innerHTML = `<span>${esc(t(cost.took ? "Took" : "Left", { text: cost.text }))}</span>`;
  (html.querySelector(".message-content") ?? html).append(row);
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
function onClick(button, message) {
  if (!message) return;
  if (button.dataset.sotsCost === "offer") {
    void offer(message);
    return;
  }
  void relay("cost", { message: message.id, took: button.dataset.sotsCost === "take" });
}

export function registerCost() {
  onCard(draw);
  onPress("[data-sots-cost]", onClick);
  onRelay("cost", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const cost = costOf(message);
    if (cost && cost.took === undefined && answers(game.users?.get(userId), message)) return message.setFlag(MODULE_ID, FLAG, { took: Boolean(data.took) });

    return undefined;
  });
}
