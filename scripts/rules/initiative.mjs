/**
 * Initiative passed from actor to actor. The system's turn-passing tracker
 * (the preset turns it on) lets a user take a turn only for a combatant they
 * own; the rule has the one acting pick who goes next, the GM's foes too. So
 * each turn gets a card naming whoever can still act this round, and the
 * player whose hero has the turn passes it from there, through the GM
 * (relay.mjs), as the system's own turn taking does. The last to act in a
 * round picks who opens the next, themself included. Foes who act as a group
 * share one turn, as one of Foundry's own groups of combatants. A hero with no ranks to
 * attack with goes when the GM says (core p. 70): a player's card shows its
 * button shut. A fight opens with the
 * steps of the fight screen (dashboard/opening.mjs), which end in its first
 * turn; where the GM has no such screen open, or the ranges no names, with a
 * card to give it from.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { onRelay, relay } from "../relay.mjs";
import { bandNames, combatantOf } from "./field.mjs";
import { boardHead, faceOf, whoField } from "../sheet/board-parts.mjs";
import { ask } from "../sheet/rolls.mjs";
import { isOn, muster } from "./muster.mjs";
import { isFoe } from "./sides.mjs";
import { placedByGM } from "./unrated.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { SOON } from "../soon.mjs";
import { gmIds, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";

const t = words("Initiative");

/**
 * @param {any} combat
 * @returns {any[]} the combatants who can still act this round, as the tracker counts it
 */
function canAct(combat) {
  return combat.turns.filter((/** @type {any} */ c) => !c.hidden && !c.isDefeated && Number(c.system?.passingTurnsRemaining ?? 0) > 0);
}

/** How often someone had a turn right after their own in this fight. */
export const againOf = (/** @type {any} */ combat) => Number(combat?.getFlag(MODULE_ID, "again")) || 0;

/**
 * Whoever acts at the same time as a combatant, itself first: Foundry's own
 * group of combatants. The fallen, and those not in sight yet, are left out.
 * @param {any} c
 * @returns {any[]}
 */
export function actsWith(c) {
  const group = c?._source?.group;
  if (group) return [c, ...c.parent.combatants.filter((/** @type {any} */ x) => x !== c && x._source.group === group && !x.hidden && !x.isDefeated)];
  return c ? [c] : [];
}

/** Whether a combatant is acting now, itself or with those it acts with. */
export const isUp = (/** @type {any} */ c) => Boolean(c?.parent?.combatant && actsWith(c.parent.combatant).includes(c));

/** One of each of those who act together. */
const units = (/** @type {any[]} */ all) => all.filter((c, i) => !c._source.group || all.findIndex((x) => x._source.group === c._source.group) === i);

/** What a turn goes by: the combatant's name, or its group's and how many they are. */
const nameOf = (/** @type {any} */ c) => {
  const n = actsWith(c).length;
  return n > 1 ? t("Group", { name: c.parent.groups.get(c._source.group)?.name || c.name, n }) : String(c.name);
};

/**
 * Has combatants act at the same time, or, for one alone, on its own again.
 * @param {any} combat
 * @param {any[]} who
 * @param {string} name what they go by
 * @returns {Promise<string[]>} the group made, by uuid
 */
export async function together(combat, who, name) {
  const were = new Set(who.map((c) => c._source.group).filter(Boolean));
  const [group] = who.length > 1 ? await combat.createEmbeddedDocuments("CombatantGroup", [{ name }]) : [];
  await combat.updateEmbeddedDocuments("Combatant", who.map((c) => ({ _id: c.id, group: group?.id ?? null })));
  // a group of one is none
  const over = [...were].filter((id) => combat.groups.has(id) && combat.combatants.filter((/** @type {any} */ c) => c._source.group === id).length < 2);
  if (over.length) {
    await combat.updateEmbeddedDocuments("Combatant", combat.combatants.filter((/** @type {any} */ c) => over.includes(c._source.group)).map((/** @type {any} */ c) => ({ _id: c.id, group: null })));
    await combat.deleteEmbeddedDocuments("CombatantGroup", over);
  }
  return group ? [String(group.uuid)] : [];
}

/**
 * Asks the GM who acts at the same time as a foe.
 * @param {any} c
 */
export async function askTogether(c) {
  if (!c) return;
  const combat = c.parent;
  const others = combat.combatants.filter((/** @type {any} */ x) => x !== c && isFoe(x) && !x.isDefeated);
  const got = /** @type {any} */ (await ask(t("Together"), `${boardHead({ name: t("Together"), who: c.name })}${whoField(t("With", { name: c.name }), others.map((/** @type {any} */ x) => ({ ...faceOf(x), on: Boolean(c._source.group) && x._source.group === c._source.group })))}<p class="hint">${esc(t("TogetherHint"))}</p>`, t("TogetherOk"), {}, { many: ["who"] }));
  if (!got || !isOn(combat)) return;
  const who = [c, ...others.filter((/** @type {any} */ x) => got.who.includes(x.id))];
  // whoever was with them and is no longer ticked goes on as they were, without them
  await together(combat, who, String(c.actor?.name ?? c.name));
}

/** The rest of a group act with the one whose turn it is: their turns of the round go with it. */
async function spendWith(/** @type {any} */ combat) {
  for (const c of actsWith(combat.combatant).slice(1)) if (Number(c.system?.passingTurnsRemaining ?? 0) > 0) await c.system.removePassingTurn();
}

/**
 * Whether a user may pass the turn the card is for: the GM, or a player of
 * the combatant who has it. The opening card, before anyone has the turn, is the GM's.
 * @param {any} user
 * @param {any} combat
 * @param {{combat: string, round: number, from: string, again?: number}} pass the card's flag
 */
function mayPass(user, combat, pass) {
  const now = combat?.combatant;
  if (combat?.id !== pass.combat || combat.round !== pass.round || againOf(combat) !== (pass.again ?? 0)) return false;
  if (!pass.from) return Boolean(user?.isGM && !now);
  if (now?.id !== pass.from) return false;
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
  if (!next || turn === -1 || Number(next.system?.passingTurnsRemaining ?? 0) <= 0) return;
  passing.add(combat.id);
  await next.system.removePassingTurn();
  // a second turn right after the first is no other place in the order: the count tells the two apart
  await combat.update(combat.turn === turn ? { [`flags.${MODULE_ID}.again`]: againOf(combat) + 1 } : { turn });
  passing.delete(combat.id);
}

/** The fights whose turn is being passed: the card of the turn that ends stays as it was. */
const passing = new Set();

/**
 * Gives someone another turn this round, a hero or a foe: a second place in
 * the order, for that one alone and not for those it acts with. The next round
 * knows nothing of it.
 * @param {any} combatant one this user may write
 * @returns {Promise<import("./undo.mjs").Change[]>} for the Undo of the line that says so, which holds until that turn is taken
 */
export async function secondTurn(combatant) {
  const turns = () => foundry.utils.deepClone(combatant.toObject().system.turnInfo);
  const was = turns();
  await combatant.system.addPassingTurn();
  return [{ uuid: String(combatant.uuid), path: "system.turnInfo", was, now: turns() }];
}

/**
 * The card for a turn: who has it and whom it can go to.
 * @param {any} combat
 */
async function turnCard(combat) {
  if (!isOn(combat)) return;
  const now = combat.combatant;
  // one card a turn: starting the fight and giving its first turn can both land on the same combatant
  const last = /** @type {any[]} */ ([...(game.messages?.contents ?? [])]).reverse().find((/** @type {any} */ m) => m.getFlag(MODULE_ID, "pass")?.combat === combat.id);
  const had = last?.getFlag(MODULE_ID, "pass");
  if (had && had.round === combat.round && had.from === (now?.id ?? "") && (had.again ?? 0) === againOf(combat)) return;
  if (!now) {
    // the steps are on the GM's screen, and end in the first turn: one place to give it
    const screen = /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard"));
    if (bandNames().length && screen?.rendered && screen.view === "stage" && combat.turns.some((/** @type {any} */ c) => c.actor?.type === "pc")) return;
    // the fight opens: the GM gives its first turn from here
    const open = units(canAct(combat)).map((/** @type {any} */ c) => `<button type="button" data-sots-pass="${esc(c.id)}">${esc(nameOf(c))}</button>`).join("");
    await postCard(null, `<p>${esc(t("First"))}</p><div class="sots-pass-to">${open}</div>`, { kind: "pass", whisper: gmIds(), flags: { pass: { combat: combat.id, round: combat.round, from: "" } } });
    return;
  }
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: now.actor, alias: nameOf(now) }),
    content: turnText(combat),
    flags: { [MODULE_ID]: { pass: { combat: combat.id, round: combat.round, from: now.id, again: againOf(combat) } } },
  }));
}

/** What the card of a turn says: whose it is, and a button for each it can go to, whoever has it too where they have another. */
function turnText(/** @type {any} */ combat) {
  const now = combat.combatant;
  const next = units(canAct(combat));
  // the last to act picks who opens the next round, themself included
  const round = !next.length;
  // a second turn is for the one who has it, not for those it acts with
  const alone = (/** @type {any} */ c) => !round && actsWith(c).some((x) => !canAct(combat).includes(x));
  const choices = round ? units(combat.turns.filter((/** @type {any} */ c) => !c.hidden && !c.isDefeated)) : next;
  const buttons = choices.map((/** @type {any} */ c) => `<button type="button" data-sots-pass="${esc(c.id)}"${round ? " data-round" : ""}>${esc(alone(c) ? c.name : nameOf(c))}</button>`).join("");
  const placed = choices.filter((/** @type {any} */ c) => placedByGM(c.actor)).map((/** @type {any} */ c) => c.name).join(", ");
  return `<div class="sots-extras sots-pass-card"><p>${esc(t(actsWith(now).length > 1 ? "Turns" : "Turn", { name: nameOf(now) }))}</p><p>${esc(t(round ? "Last" : "PassTo"))}</p><div class="sots-pass-to">${buttons}</div>${placed ? `<p>${esc(t("Placed", { names: placed }))}</p>` : ""}</div>`;
}

/** Someone may act again, or no longer: the card of the turn that is on says so. */
async function redraw(/** @type {any} */ combat) {
  if (!isOn(combat) || !combat.combatant || passing.has(combat.id)) return;
  const card = /** @type {any[]} */ (game.messages?.contents ?? []).findLast((m) => m.getFlag(MODULE_ID, "pass")?.combat === combat.id);
  const pass = card?.getFlag(MODULE_ID, "pass");
  if (pass?.round !== combat.round || pass.from !== combat.combatant.id || (pass.again ?? 0) !== againOf(combat)) return;
  const content = turnText(combat);
  if (card.content !== content) await card.update({ content });
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
function onClick(button, message) {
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
  const combat = /** @type {any} */ (game.combats?.get(pass.combat));
  const live = mayPass(game.user, combat, pass);
  const shut = (/** @type {HTMLElement} */ b) => !game.user?.isGM && placedByGM(combat?.combatants.get(b.dataset.sotsPass)?.actor);
  for (const b of html.querySelectorAll("[data-sots-pass]")) /** @type {HTMLButtonElement} */ (b).disabled = !live || shut(/** @type {HTMLElement} */ (b));
}

export function registerInitiative() {
  // a new turn, on the GM's client: the card for it
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (!game.users?.activeGM?.isSelf || combat.type !== "turnPassing" || !combat.started) return;
    // the fight's first round, with no one up yet, opens with the GM's card; later rounds open from the last card
    const opens = changes.round === 1 && !combat.combatant;
    const again = changes.flags?.[MODULE_ID]?.again !== undefined;
    if (!opens && !again && (!("turn" in changes) || changes.turn === null || changes.turn === undefined)) return;
    // whoever Begin brings is there before the card names them
    void (opens ? muster(combat) : spendWith(combat)).then(() => turnCard(combat));
  });
  // who may act changes with their turns left, with who falls or stands up, and with who is there and in sight;
  // Foundry counts them again only after it has told of the change
  const soon = foundry.utils.debounce((/** @type {any} */ combat) => {
    if (combat && game.users?.activeGM?.isSelf) void redraw(combat);
  }, SOON);
  Hooks.on("updateCombatant", (/** @type {any} */ c, /** @type {any} */ changes) => {
    if (["system", "defeated", "hidden"].some((key) => key in changes)) soon(c.parent);
  });
  for (const hook of ["createCombatant", "deleteCombatant"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ c) => {
      soon(c.parent);
    });
  }
  for (const hook of ["createActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ effect) => {
      if (effect.statuses.has(/** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED)) soon(combatantOf(effect.parent)?.parent);
    });
  }
  // only the one who has the turn sees the buttons live, and a card goes dead when its turn or its fight ends
  onCard(liven);
  for (const hook of ["updateCombat", "deleteCombat"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ combat) => {
      for (const message of /** @type {any[]} */ ([...(game.messages ?? [])])) {
        if (message.getFlag(MODULE_ID, "pass")?.combat !== combat.id) continue;
        for (const html of document.querySelectorAll(`[data-message-id="${message.id}"]`)) liven(message, /** @type {HTMLElement} */ (html));
      }
    });
  }
  onRelay("pass", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const pass = message?.getFlag(MODULE_ID, "pass");
    const combat = /** @type {any} */ (pass ? game.combats?.get(pass.combat) : null);
    if (!combat) return undefined;
    const user = /** @type {any} */ (game.users?.get(userId));
    // one press at a time: a second one at the same moment finds the turn passed
    return inTurn(combat, () => {
      const to = combat.combatants.get(String(data?.to));
      if (!mayPass(user, combat, pass) || !to || to.isDefeated || (!user?.isGM && placedByGM(to.actor))) return undefined;
      // a next round only from the card of a round's last turn
      return giveTurn(combat, to.id, Boolean(data?.round) && !canAct(combat).length);
    });
  });
  onPress("[data-sots-pass]", onClick);
}
