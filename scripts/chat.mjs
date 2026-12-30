/**
 * One listener for the module's chat cards and one for the buttons on them.
 * A card is drawn anew on every seat, in the log, a popout or a notification.
 */
import { cardOf } from "./sheet/card-store.mjs";
import { MODULE_ID } from "./sheet/pack.mjs";
import { closestTo } from "./find.mjs";
import { seenName } from "./rules/sides.mjs";

/** How many cards, the last ones, are drawn again. */
const LAST = 20;

/** @typedef {(message: any, html: HTMLElement) => unknown} Draw */
/** @typedef {(button: HTMLButtonElement, message: any) => unknown} Press */

/** @type {Draw[]} */
const draws = [];
/** @type {[string, Press][]} */
const presses = [];

/** One part's fault, told as Foundry tells a hook's, leaves the others working. */
const safely = (/** @type {() => unknown} */ run) => {
  try {
    run();
  } catch (error) {
    Hooks.onError(`${MODULE_ID}.chat`, /** @type {Error} */ (error), { log: "error" });
  }
};

/**
 * What a part of the module does to each message as it is drawn, in the order the parts register.
 * @param {Draw} draw
 */
export function onCard(draw) {
  if (!draws.length) {
    Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
      draws.forEach((one) => {
        safely(() => one(message, html));
      });
    });
  }
  draws.push(draw);
}

/**
 * The message an element stands in, if any.
 * @param {Element|null|undefined} element
 * @returns {any}
 */
export const messageOf = (element) => game.messages?.get(String(element?.closest("[data-message-id]")?.getAttribute("data-message-id")));

/**
 * What a click on a button does, with the message it is on, if any.
 * @param {string} selector the buttons, by their data attributes
 * @param {Press} press
 */
export function onPress(selector, press) {
  if (!presses.length) {
    Hooks.once("ready", () => {
      document.body.addEventListener("click", pressed);
    });
  }
  presses.push([selector, press]);
}

/** @param {MouseEvent} event */
function pressed(event) {
  for (const [selector, press] of presses) {
    const button = /** @type {HTMLButtonElement|null} */ (closestTo(event.target, selector));
    if (button && !button.disabled) safely(() => press(button, messageOf(button)));
  }
}

/**
 * Posts a card of the module's.
 * @param {any} actor who speaks; null: nobody but the user
 * @param {string} html
 * @param {{kind?: string, flags?: Record<string, unknown>, [key: string]: any}} [more] kind: the card's own look; flags: the module's; anything else is the message's
 */
export function postCard(actor, html, { kind = "band", flags = {}, ...message } = {}) {
  const { ChatMessage } = foundry.documents;
  return ChatMessage.create(/** @type {any} */ ({
    ...(actor === null ? {} : { speaker: ChatMessage.getSpeaker({ actor }) }),
    content: `<div class="sots-extras sots-${kind}-card">${html}</div>`,
    ...(Object.keys(flags).length ? { flags: { [MODULE_ID]: flags } } : {}),
    ...message,
    // a card asked for under an id of its own is found by it later
  }), { keepId: "_id" in message });
}

/** A card a foe speaks goes by its token's name, not by who is behind it: Foundry takes the actor's where no token was given. */
export function registerSpeakers() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const actor = message.speaker?.actor ? game.actors?.get(message.speaker.actor) : null;
    const name = actor && message.speaker.alias === actor.name ? seenName(actor) : "";
    if (name && name !== actor?.name) message.updateSource({ "speaker.alias": name });
  });
}

/** The GMs, for a message only they read. */
export const gmIds = () => foundry.documents.ChatMessage.getWhisperRecipients("GM").map((/** @type {any} */ u) => String(u.id));

/**
 * Draws the last cards again, for a setting or a sheet that changes what they show.
 * @param {(message: any) => unknown} [shows] which of them: those of an attack, where it is left out
 */
export function redrawCards(shows = (message) => cardOf(message)) {
  for (const message of /** @type {any[]} */ (game.messages?.contents ?? []).slice(-LAST)) if (shows(message)) void /** @type {any} */ (ui).chat?.updateMessage(message);
}

/**
 * Puts a button under what a card says.
 * @param {HTMLElement} html the message
 * @param {HTMLElement} button
 */
export function addButton(html, button) {
  const box = document.createElement("div");
  box.className = "sots-extras sots-card-undo";
  box.append(button);
  (html.querySelector(".message-content") ?? html).append(box);
}
