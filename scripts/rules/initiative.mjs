/**
 * Initiative passed from actor to actor. The system's turn-passing tracker
 * (the preset turns it on) lets a user take a turn only for a combatant they
 * own; the rule has the one acting pick who goes next, the GM's foes too. So
 * each turn gets a card naming whoever can still act this round, and the
 * player whose hero has the turn passes it from there, through the GM
 * (relay.mjs), as the system's own turn taking does. The last to act in a
 * round picks who opens the next, themself included. A fight opens with a
 * card for the GM to give its first turn: the card is the one place a turn passes.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { onRelay, relay } from "../relay.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Initiative.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/**
 * @param {any} combat
 * @returns {any[]} the combatants who can still act this round, as the tracker counts it
 */
function canAct(combat) {
  return combat.turns.filter((/** @type {any} */ c) => !c.hidden && !c.isDefeated && Number(c.system?.passingTurnsRemaining ?? 0) > 0);
}

/**
 * Whether a user may pass the turn the card is for: the GM, or a player of
 * the combatant who has it. The opening card, before anyone has the turn, is the GM's.
 * @param {any} user
 * @param {any} combat
 * @param {{combat: string, round: number, from: string}} pass the card's flag
 */
function mayPass(user, combat, pass) {
  const now = combat?.combatant;
  if (!combat || combat.id !== pass.combat || combat.round !== pass.round) return false;
  if (!pass.from) return Boolean(user?.isGM && !now);
  if (!now || now.id !== pass.from) return false;
  return Boolean(user?.isGM || now.actor?.testUserPermission(user, "OWNER"));
}

/**
 * Gives the turn to a combatant, spending one of its turns, as the system's
 * tracker does when a user takes a turn.
 * @param {any} combat
 * @param {string} to
 */
export async function giveTurn(combat, to, round = false) {
  if (round) await combat.nextRound();
  const next = combat.combatants.get(to);
  const turn = combat.turns.findIndex((/** @type {any} */ c) => c.id === to);
  if (!next || turn < 0 || Number(next.system?.passingTurnsRemaining ?? 0) <= 0) return;
  await next.system.removePassingTurn();
  await combat.update({ turn });
}

/**
 * The card for a turn: who has it and whom it can go to.
 * @param {any} combat
 */
async function turnCard(combat) {
  const now = combat.combatant;
  // one card a turn: starting the fight and giving its first turn can both land on the same combatant
  const last = /** @type {any[]} */ ([...(game.messages?.contents ?? [])]).reverse().find((/** @type {any} */ m) => m.getFlag(MODULE_ID, "pass")?.combat === combat.id);
  const had = last?.getFlag(MODULE_ID, "pass");
  if (had && had.round === combat.round && had.from === (now?.id ?? "")) return;
  if (!now) {
    // the fight opens: the GM gives its first turn from here
    const open = canAct(combat).map((/** @type {any} */ c) => `<button type="button" data-sots-pass="${esc(c.id)}">${esc(c.name)}</button>`).join("");
    await foundry.documents.ChatMessage.create(/** @type {any} */ ({
      content: `<div class="sots-extras sots-pass-card"><p>${esc(t("First"))}</p><div class="sots-pass-to">${open}</div></div>`,
      whisper: game.users?.filter((/** @type {any} */ u) => u.isGM).map((/** @type {any} */ u) => u.id) ?? [],
      flags: { [MODULE_ID]: { pass: { combat: combat.id, round: combat.round, from: "" } } },
    }));
    return;
  }
  const next = canAct(combat).filter((/** @type {any} */ c) => c.id !== now.id);
  // the last to act picks who opens the next round, themself included
  const round = !next.length;
  const choices = round ? combat.turns.filter((/** @type {any} */ c) => !c.hidden && !c.isDefeated) : next;
  const buttons = choices.map((/** @type {any} */ c) => `<button type="button" data-sots-pass="${esc(c.id)}"${round ? " data-round" : ""}>${esc(c.name)}</button>`).join("");
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: now.actor, alias: now.name }),
    content: `<div class="sots-extras sots-pass-card"><p>${esc(t("Turn", { name: now.name }))}</p><p>${esc(t(round ? "Last" : "PassTo"))}</p><div class="sots-pass-to">${buttons}</div></div>`,
    flags: { [MODULE_ID]: { pass: { combat: combat.id, round: combat.round, from: now.id } } },
  }));
}

/**
 * @param {MouseEvent} event
 */
function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-pass]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const id = button.closest("[data-message-id]")?.getAttribute("data-message-id");
  const message = /** @type {any} */ (id ? game.messages?.get(id) : null);
  const pass = message?.getFlag(MODULE_ID, "pass");
  if (!pass) return;
  button.disabled = true;
  void relay("pass", { message: message.id, to: String(button.dataset.sotsPass), round: button.hasAttribute("data-round") });
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function liven(message, html) {
  const pass = message.getFlag(MODULE_ID, "pass");
  if (!pass) return;
  // the compact turn card of the design: a band with the name, a line, the buttons
  html.classList.add("sots-extras", "sots-chat-pass");
  const live = mayPass(game.user, game.combats?.get(pass.combat), pass);
  for (const b of html.querySelectorAll("[data-sots-pass]")) /** @type {HTMLButtonElement} */ (b).disabled = !live;
}

export function registerInitiative() {
  // a new turn, on the GM's client: the card for it
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (!game.users?.activeGM?.isSelf || combat.type !== "turnPassing" || !combat.started) return;
    // the fight's first round, with no one up yet, opens with the GM's card; later rounds open from the last card
    const opens = changes.round === 1 && !combat.combatant;
    if (!opens && (!("turn" in changes) || changes.turn === null || changes.turn === undefined)) return;
    void turnCard(combat);
  });
  // only the one who has the turn sees the buttons live, and a card goes dead when its turn ends
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => liven(message, html));
  Hooks.on("updateCombat", (/** @type {any} */ combat) => {
    for (const message of /** @type {any[]} */ ([...(game.messages ?? [])])) {
      if (message.getFlag(MODULE_ID, "pass")?.combat !== combat.id) continue;
      for (const html of document.querySelectorAll(`[data-message-id="${message.id}"]`)) liven(message, /** @type {HTMLElement} */ (html));
    }
  });
  onRelay("pass", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const pass = message?.getFlag(MODULE_ID, "pass");
    const combat = pass ? game.combats?.get(pass.combat) : null;
    if (!combat || !mayPass(game.users?.get(userId), combat, pass)) return;
    // a next round only from the card of a round's last turn
    const round = Boolean(data?.round) && !canAct(combat).some((/** @type {any} */ c) => c.id !== pass.from);
    return giveTurn(combat, String(data?.to), round);
  });
  Hooks.once("ready", () => document.body.addEventListener("click", onClick));
}
