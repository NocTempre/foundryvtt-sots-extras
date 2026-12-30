/**
 * Help from the others once a roll has failed: while its hero has a best thing
 * in life in it, each of the party may put Investigative points of their own on it,
 * from the roll's card. The GM's client takes the point and
 * writes its bonus into the roll as one more term, so all that reads the roll
 * follows, and the card gives the point back as it does the roller's.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { hitTargets, missedBy } from "../sheet/cards.mjs";
import { bestAdds, bestIn, bestMends, inReach, isWaiting, rollerOf, shortOf, waitSays, WAITS, withTerm } from "../sheet/best-thing.mjs";
import { helpReach, helpsWith, othersOf, pointWorth } from "../sheet/others-help.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { onCard, onPress } from "../chat.mjs";
import { change, paidMore } from "./undo.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Card");
const abilityIn = (/** @type {any} */ message) => /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")));
/** The last roll in the log, the only one still open where nothing waits on it. */
const isNewest = (/** @type {any} */ message) => /** @type {any[]} */ (game.messages?.contents ?? []).findLast((m) => m.rolls?.length) === message;

/** Whether the others may still help with a roll. */
function open(/** @type {any} */ message) {
  const ability = abilityIn(message);
  if (message.type !== "abilityTest" || !message.rolls?.[0]?.dice.length || ability?.parent?.type !== "pc" || !bestIn(message) || !helpReach(message, ability)) return false;
  const card = message.getFlag(MODULE_ID, "card");
  if (card?.kind === "attack") return card.targets.length > 0 && isNewest(message) && !hitTargets(message, card).length;
  // one that decided something has done so, unless it waits
  if (!isWaiting(message) && (message.getFlag(MODULE_ID, "followed") || !isNewest(message))) return false;
  return inReach(message) && !bestMends(message);
}

/** The abilities this user may help with, each under its hero's name where there are several. */
function choices(/** @type {any} */ message) {
  const mine = othersOf(rollerOf(message)).filter((a) => a.isOwner);
  const n = pointWorth(abilityIn(message));
  return mine.flatMap((a) => helpsWith(a).map((i) => `<option value="${esc(i.uuid)}">${esc(`${mine.length > 1 ? `${a.name}: ` : ""}${t("HelpWith", { ability: i.name, n })}`)}</option>`)).join("");
}

/** Why a roll is still open, in this user's words: how far short it fell, unless a Threshold is kept from them. */
function openSays(/** @type {any} */ message) {
  const card = message.getFlag(MODULE_ID, "card");
  if (card?.kind !== "attack") return t("HelpShort", { n: shortOf(message) });
  const n = missedBy(message, card);
  return n ? waitSays(message, n) : t("HelpMissed");
}

/** Whether this user can see that nothing left would turn a missed attack into a hit. */
function isPast(/** @type {any} */ message) {
  const card = message.getFlag(MODULE_ID, "card");
  return card?.kind === "attack" && missedBy(message, card) > bestAdds(message) + helpReach(message, abilityIn(message));
}

function draw(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const helped = /** @type {{name: string, ability: string, n: number}[]} */ (message.getFlag(MODULE_ID, "helped") ?? []);
  const isOpen = message.isContentVisible !== false && open(message) && !isPast(message);
  if (!helped.length && !isOpen) return;
  const at = html.querySelector(".message-content") ?? html;
  const box = html.querySelector(".sots-card-stands") ?? document.createElement("div");
  box.className = "sots-extras sots-card-targets sots-card-stands";
  // over how the roll was made, where that is folded away at the card's foot
  if (!box.parentElement) at.insertBefore(box, at.querySelector(":scope > .sots-card-how"));
  const best = message.getFlag(MODULE_ID, "best");
  const lines = [...helped.map((h) => t("Helped", h)), ...(helped.length && best?.n > 0 ? [t("BestDone", best)] : [])].map((x) => `<span>${esc(x)}</span>`).join("");
  const options = isOpen ? choices(message) : "";
  const waits = isWaiting(message) ? " data-sots-waits" : "";
  const says = isOpen && !box.querySelector("[data-sots-short]") ? `<span data-sots-short${waits}>${esc(openSays(message))}</span>` : "";
  box.insertAdjacentHTML("afterbegin", lines);
  const row = options ? `<div class="sots-late-help"${waits}><select aria-label="${esc(t("HelpPick"))}">${options}</select> <button type="button" data-sots-late-help>${esc(t("Help"))}</button></div>` : "";
  const stands = box.querySelector("[data-sots-stands]");
  if (stands) stands.insertAdjacentHTML("beforebegin", says + row);
  else box.insertAdjacentHTML("beforeend", says + row);
}

/** Takes the point and puts its bonus on the roll. */
async function help(/** @type {any} */ message, /** @type {any} */ item) {
  if (!open(message) || int(item.system.pool) < 1) return;
  const n = pointWorth(abilityIn(message));
  const paid = await change(item, { "system.pool": int(item.system.pool) - 1 });
  const [first, ...rest] = message.rolls;
  const roll = withTerm(first, n);
  await message.update({
    rolls: [roll, ...rest],
    [`flags.${MODULE_ID}.helped`]: [...(message.getFlag(MODULE_ID, "helped") ?? []), { name: item.parent.name, ability: item.name, n }],
    ...paidMore(message, paid),
    ...(isWaiting(message) && !inReach(message, Number(roll.total)) ? { [`flags.${MODULE_ID}.${WAITS}.done`]: true } : {}),
  });
}

export function registerLateHelp() {
  onCard(draw);
  onPress("[data-sots-late-help]", (button, message) => {
    const uuid = button.parentElement?.querySelector("select")?.value;
    if (!uuid || !message) return;
    // spent or taken away since the card was drawn
    if (int(/** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }))?.system?.pool) < 1) {
      ui.notifications?.warn(t("HelpGone"), { console: false });
      void ui.chat?.updateMessage(message);
      return;
    }
    button.disabled = true;
    void relay("lateHelp", { message: message.id, item: uuid }).finally(() => {
      button.disabled = false;
    });
  });
  // a newer roll closes the one before it
  Hooks.on("createChatMessage", (/** @type {any} */ message) => {
    if (!message.rolls?.length) return;
    for (const part of document.querySelectorAll(".chat-message :is(.sots-late-help, [data-sots-short]):not([data-sots-waits])")) part.remove();
  });
  onRelay("lateHelp", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.item)));
    const user = game.users?.get(userId);
    if (!message || !user || !item?.parent?.testUserPermission?.(user, "OWNER")) return undefined;
    return inTurn(message, () => (othersOf(rollerOf(message)).includes(item.parent) && helpsWith(item.parent).includes(item) ? help(message, item) : undefined));
  });
}
