/**
 * How a fight ends: once nobody on one side is left standing the GM is offered
 * Foundry's own End Combat. Once the last foe who is no Mook falls, the GM
 * says of the Mooks left whether they fight on, test Morale, give up or flee;
 * a foe's card asks the same of whoever is left at any time.
 * Both leave Foundry's defeated mark, which the GM may also set by hand; one
 * who fled gives no Refresh tokens.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { rollFoeTest } from "../sheet/foe-rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { mark } from "./status-mark.mjs";
import { isOn } from "./muster.mjs";
import { isMook } from "./options.mjs";
import { isFoe } from "./sides.mjs";
import { change, tell } from "./undo.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, listOf, words } from "../text.mjs";

/** @typedef {{combat: string, what: "side"|"lead", done?: boolean}} Ending */

const FLAG = "ending";
/** The combat's flag for what the GM was asked already. */
const ASKED = "asked";
/** The combatant's flag for how it left the fight, other than by a hit. */
export const LEFT = "left";
const t = words("FightEnd");
const list = (/** @type {any[]} */ all) => listOf(all.map((c) => String(c.name)));

/** Asks the GM, on a card, what the foes still standing do. */
const askLeft = (/** @type {any} */ combat, /** @type {string} */ says) => tell(null, `<p>${esc(says)}</p>`, { gm: combat.name || t("Fight"), flags: { [FLAG]: { combat: combat.id, what: "lead" } } });

/** One side of a fight: who still stands, and who has yet to arrive. */
function sideOf(/** @type {any} */ combat, /** @type {boolean} */ foes) {
  const all = combat.combatants.filter((/** @type {any} */ c) => c.actor && isFoe(c) === foes);
  const up = all.filter((/** @type {any} */ c) => !c.isDefeated);
  return { all, up: up.filter((/** @type {any} */ c) => !c.hidden), waits: up.filter((/** @type {any} */ c) => c.hidden) };
}

/**
 * Looks at a fight again after someone fell, left, came or stood up. Each
 * question is asked once, until the fight no longer raises it.
 * @param {any} combat
 * @param {any} who
 * @param {boolean} fell whether they are out of it now
 */
async function look(combat, who, fell) {
  if (!isOn(combat) || !combat.started) return;
  const foe = isFoe(who);
  const { up, waits } = sideOf(combat, foe);
  const now = {
    [foe ? "foes" : "heroes"]: !up.length,
    ...(foe ? { lead: up.length > 0 && up.every((/** @type {any} */ c) => isMook(c.actor)) } : {}),
  };
  const had = combat.getFlag(MODULE_ID, ASKED) ?? {};
  // a fight with nobody on the other side has nothing to end, and Mooks who came alone have no leader to lose
  const asks = Object.keys(now).find((k) => fell && now[k] && !had[k] && (k === "lead" ? who.actor && !isMook(who.actor) : sideOf(combat, !foe).all.length));
  const next = Object.fromEntries(Object.keys(now).map((k) => [k, k === asks || Boolean(now[k] && had[k])]));
  if (Object.keys(next).some((k) => next[k] !== Boolean(had[k]))) await combat.setFlag(MODULE_ID, ASKED, next);
  if (asks === "lead") await askLeft(combat, t("Lead", { name: who.name }));
  else if (asks) await tell(null, `<p>${esc(t(foe ? "FoesDown" : "HeroesDown"))}</p>${waits.length ? `<p>${esc(t("Waits", { names: list(waits) }))}</p>` : ""}`, { gm: combat.name || t("Fight"), flags: { [FLAG]: { combat: combat.id, what: "side" } } });
}

/**
 * Foes leave the fight as the GM says.
 * @param {any} combat
 * @param {any[]} who
 * @param {"gave"|"fled"} how
 */
async function leave(combat, who, how) {
  const changes = [];
  const made = [];
  for (const c of who) {
    if (!isOn(combat)) return;
    changes.push(...(await change(c, { [`flags.${MODULE_ID}.${LEFT}`]: how, defeated: true })));
    if (!c.actor) continue;
    const before = new Set(c.actor.effects.map((/** @type {any} */ e) => e.id));
    await mark(c.actor, /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED, true);
    made.push(...c.actor.effects.filter((/** @type {any} */ e) => !before.has(e.id)).map((/** @type {any} */ e) => String(e.uuid)));
  }
  if (who.length) await tell(null, `<p>${esc(t(how === "gave" ? "Gave" : "Fled", { names: list(who) }))}</p>`, { changes, made });
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function draw(message, html) {
  const ending = /** @type {Ending|undefined} */ (message.getFlag(MODULE_ID, FLAG));
  const combat = /** @type {any} */ (game.combats?.get(String(ending?.combat)));
  const box = html.querySelector(".sots-band-card");
  if (!game.user?.isGM || !ending || ending.done || !combat || !box) return;
  if (ending.what === "side") {
    box.insertAdjacentHTML("beforeend", `<button type="button" data-sots-ending="end">${esc(t("End"))}</button>`);
    return;
  }
  const left = sideOf(combat, true).up;
  if (!left.length) return;
  box.insertAdjacentHTML("beforeend", `<div class="sots-ending-who">${left.map((/** @type {any} */ c) => `<label class="checkbox"><input type="checkbox" value="${esc(c.id)}" ${isMook(c.actor) ? "checked" : ""}> ${esc(c.name)}</label>`).join("")}</div>
<label class="sots-ending-test">${esc(t("Difficulty"))} <input type="number" min="0" step="1" data-sots-ending-n></label>
<button type="button" data-sots-ending="test" data-board>${esc(t("Test"))}</button><button type="button" data-sots-ending="gave">${esc(t("GiveUp"))}</button><button type="button" data-sots-ending="fled">${esc(t("Flee"))}</button><button type="button" data-sots-ending="on">${esc(t("FightOn"))}</button>`);
}

/**
 * @param {HTMLButtonElement} button
 */
async function onClick(button) {
  if (!game.user?.isGM) return;
  const html = button.closest("[data-message-id]");
  const message = /** @type {any} */ (game.messages.get(String(html?.getAttribute("data-message-id"))));
  const combat = /** @type {any} */ (game.combats.get(String(message?.getFlag(MODULE_ID, FLAG)?.combat)));
  if (!html || !combat) return;
  const what = String(button.dataset.sotsEnding);
  // the fight on screen may be another one: this ends its own
  if (what === "end") {
    void combat.endCombat();
    return;
  }
  if (what === "on") {
    void message.setFlag(MODULE_ID, FLAG, { done: true });
    return;
  }
  const ids = new Set([...html.querySelectorAll(".sots-ending-who input:checked")].map((x) => /** @type {HTMLInputElement} */ (x).value));
  const who = sideOf(combat, true).up.filter((/** @type {any} */ c) => ids.has(c.id));
  if (!who.length) {
    void ui.notifications?.warn(t("Nobody"), { console: false });
    return;
  }
  let how = /** @type {"gave"|"fled"} */ (what === "fled" ? "fled" : "gave");
  if (what === "test") {
    const n = /** @type {HTMLInputElement} */ (html.querySelector("[data-sots-ending-n]")).value;
    if (n === "") {
      void ui.notifications?.warn(t("NoDifficulty"), { console: false });
      return;
    }
    button.disabled = true;
    // one roll for all who are ticked; ticked one at a time, each has their own
    const total = await rollFoeTest({ actor: who[0].actor, name: t("TestName", { names: list(who) }), difficulty: Number(n) });
    button.disabled = false;
    if (total === null || total >= Number(n)) return;
    how = "gave";
  }
  await leave(combat, who, how);
  if (game.messages.has(message.id)) await message.setFlag(MODULE_ID, FLAG, { done: !sideOf(combat, true).up.length });
  /** @type {any} */ (ui).chat?.updateMessage(message);
}

/**
 * The same question by hand, for a leader who is a Mook, or who falls before the others who are none.
 * @param {any} combat
 */
export const askFoes = (combat) => combat && askLeft(combat, t("ByHand"));

export function registerFightEnd() {
  const again = (/** @type {any} */ combat, /** @type {any} */ c, fell = false) => {
    if (game.users?.activeGM?.isSelf) void inTurn(combat, () => look(combat, c, fell));
  };
  Hooks.on("updateCombatant", (/** @type {any} */ c, /** @type {any} */ changes) => {
    if ("defeated" in changes || "hidden" in changes) again(c.parent, c, changes.defeated === true);
  });
  Hooks.on("createCombatant", (/** @type {any} */ c) => {
    again(c.parent, c);
  });
  // one taken out of the tracker by hand has left the fight too
  Hooks.on("deleteCombatant", (/** @type {any} */ c) => {
    again(c.parent, c, true);
  });
  onCard(draw);
  onPress("[data-sots-ending]", onClick);
}
