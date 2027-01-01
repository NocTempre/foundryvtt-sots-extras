/**
 * A best thing in life, checked off for its bonus on one roll, before or after
 * the die is seen (core p. 17): one icon beside
 * the result, on a board or a card, opens a menu of those still unused, one to a
 * roll. The bonus is written into the roll as one more term, so the
 * card shows how its result was made and all that reads the roll follows. Or it
 * is checked off before a test, to try a General ability with no ranks: that
 * test then takes no other. By an online article's rule (options.mjs) it rolls
 * the lowest die again in place of the bonus, once the die is seen.
 */
import { cardOf } from "./card-store.mjs";
import { MODULE_ID } from "./pack.mjs";
import { read, update } from "./lists.mjs";
import { helpReach } from "./others-help.mjs";
import { inTurn } from "./writes.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { messageOf } from "../chat.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { closestTo, messageAt } from "../find.mjs";

const t = words("Card");
export const bestBonus = () => int(rulesValues().bestBonus);
/** Whether one rolls a die again, and adds nothing. */
const rollsAgain = () => optionOn("bestReroll");
/** Whether a best thing in life does anything for a roll now. */
export const bestWorks = () => rollsAgain() || bestBonus() > 0;
/** What one does for a roll already made, in the words of `say`. */
export const bestSays = (/** @type {string} */ key, say = t) => say(rollsAgain() ? `${key}Again` : key, { n: bestBonus() });

/**
 * A roll with a number added to its end.
 * @param {any} roll
 * @param {number} n
 */
export function withTerm(roll, n) {
  const { OperatorTerm, NumericTerm } = foundry.dice.terms;
  const terms = /** @type {any[]} */ ([new OperatorTerm({ operator: "+" }), new NumericTerm({ number: n })]);
  for (const term of terms) term._evaluated = true;
  return foundry.dice.Roll.fromTerms([...roll.terms, ...terms]);
}

/** The dice of a roll. */
const diceIn = (/** @type {any} */ roll) => /** @type {any[]} */ (roll.terms).filter((x) => x instanceof foundry.dice.terms.DiceTerm);

/**
 * A roll whose lowest die is rolled again, the new number standing whatever it is.
 * @param {any} roll
 * @returns {Promise<{roll: any, from: number, to: number}|null>} null where it has no die
 */
async function again(roll) {
  const all = diceIn(roll).flatMap((die) => die.results.map((/** @type {any} */ r, /** @type {number} */ i) => ({ die, i, shows: Number(r.result) })));
  const low = all.reduce((least, x) => (!least || x.shows < least.shows ? x : least), /** @type {typeof all[number]|null} */ (null));
  if (!low) return null;
  const { number, faces, modifiers, options, results } = low.die;
  const to = (await new foundry.dice.Roll(`1d${faces}`).evaluate()).total;
  const { constructor: Die } = /** @type {any} */ (low.die);
  const fresh = new Die({ number, faces, modifiers: [...modifiers], options: { ...options }, results: results.map((/** @type {any} */ r, /** @type {number} */ i) => ({ result: i === low.i ? to : r.result, active: true })) });
  // what was kept of several dice, or the least a die counts for, is worked out anew
  await fresh._evaluateModifiers();
  fresh._evaluated = true;
  return { roll: foundry.dice.Roll.fromTerms(roll.terms.map((/** @type {any} */ x) => (x === low.die ? fresh : x))), from: low.shows, to };
}

/**
 * The hero who rolled: the one whose ability it was, as a token may be a copy of its own.
 * @param {any} message
 */
export const rollerOf = (message) => /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")))?.parent ?? foundry.documents.ChatMessage.getSpeakerActor(message.speaker);

/** The best things a hero has not checked off. */
const bestLeft = (/** @type {any} */ actor) => (actor?.type === "pc" ? read("best", actor.getFlag(MODULE_ID, "sheet")?.best).filter((e) => !e.mark && e.text) : []);

/** Those of a card's hero this user may still check off. */
export const unusedBest = (/** @type {any} */ actor) => (actor?.isOwner && bestWorks() ? bestLeft(actor) : []);

/** Whether a roll's failure was let stand: what it decides is done, and a bonus now would change nothing. */
const hasStood = (/** @type {any} */ message) => message.getFlag(MODULE_ID, WAITS)?.done === true;

/** Whether this user may check one off for a card: its roller, or the hero's player where the GM rolled the test for them in the open. */
const mayUse = (/** @type {any} */ message) => message.isOwner || (message.type === "abilityTest" && message.isContentVisible !== false && gmHere());

/** What this user may still check off for a card. */
const offered = (/** @type {any} */ message) => (mayUse(message) && !hasStood(message) && !message.getFlag(MODULE_ID, "best") ? unusedBest(rollerOf(message)) : []);

/**
 * The one icon best things in life have, wherever a result stands: to open their menu, or, once one is used, to say which.
 * @param {string} says what it says to a pointer and a screen reader
 * @param {{on?: boolean, used?: boolean, still?: boolean}} [how] on: one is picked; used: it is checked off, with nothing left to pick; still: it only says so
 */
export const bestIcon = (says, { on = false, used = false, still = false } = {}) =>
  used || still
    ? `<span class="sots-extras sots-best-icon${used ? " is-used" : ""}" role="img" data-tooltip-text="${esc(says)}" aria-label="${esc(says)}"><i class="fa-solid fa-wine-glass" inert></i></span>`
    : `<button type="button" class="sots-extras sots-best-icon${on ? " is-on" : ""}" data-sots-best aria-haspopup="menu" data-tooltip-text="${esc(says)}" aria-label="${esc(says)}"><i class="fa-solid fa-wine-glass" inert></i></button>`;

/**
 * The icon on a board, and the pick behind it that the board reads.
 * @param {string} says what one does for this roll
 * @param {{id: string, text: string}[]} things
 * @param {string} [attrs] what a pick adds to the die, or gives back
 */
export const bestPick = (says, things, attrs = "") =>
  things.length
    ? `<span class="sots-best-pick" data-die>${bestIcon(says)}<select name="best" hidden data-says="${esc(says)}"><option value="">${esc(t("BestNone"))}</option>${things.map((e) => `<option value="${esc(e.id)}" ${attrs}>${esc(e.text)}</option>`).join("")}</select></span>`
    : "";

const isAttack = (/** @type {any} */ message) => cardOf(message)?.kind === "attack";

/** What a failure still in reach says it is short of. */
export function waitSays(/** @type {any} */ message, n = shortOf(message)) {
  if (n <= bestAdds(message)) return t("BestWaits");
  // the others' points went elsewhere while it waited
  if (isWaiting(message) && !inReach(message)) return t("BestCannot");
  if (bestIn(message) !== "left") return t("HelpShort", { n });
  return rollsAgain() ? t("BestShortAgain", { n }) : t("BestShort", { n, add: bestBonus(), rest: n - bestBonus() });
}

/**
 * Why a best thing in life this user has left can do nothing for a roll, by its words; none where it may.
 * An attack's Threshold may be hidden, a contest counts every point, and points may still follow the die.
 */
function noUse(/** @type {any} */ message) {
  if (!mayUse(message) || !unusedBest(rollerOf(message)).length) return "";
  if (hasStood(message)) return "BestOver";
  const mayRise = isAttack(message) || message.getFlag(MODULE_ID, "pursuit") || (optionOn("pointsAfter") && message.getFlag(MODULE_ID, "added") === undefined);
  return !mayRise && shortOf(message) > 0 && !inReach(message) ? "BestCannot" : "";
}

/** What the icon says once one is used. */
const spentSays = (/** @type {{text: string, n: number, ready?: boolean, from?: number, to?: number}} */ best) => {
  const how = () => {
    if (best.to) return "BestRolled";
    if (best.n) return "BestDone";
    return best.ready ? "BestReady" : "BestTried";
  };
  return t(how(), { n: best.n, from: best.from, to: best.to, text: best.text });
};

/** The icon for a card: the one used, one that can do nothing now, or the menu of those left; none where the hero has none. */
function iconFor(/** @type {any} */ message) {
  const used = message.getFlag(MODULE_ID, "best");
  if (used) return bestIcon(spentSays(used), { used: true });
  // a table's draw is no roll of the hero's, points spent roll no die, and harm the hero suffers is not theirs to raise
  if (!message.rolls[0]?.dice?.length || message.flags?.core?.RollTable || message.getFlag(MODULE_ID, "air")) return "";
  const past = noUse(message);
  if (past) return bestIcon(t(past), { used: true });
  return offered(message).length ? bestIcon(bestSays("BestThing")) : "";
}

/**
 * The icon beside a hero's result: the best things still unused, the one that helped it, or that none can.
 * @param {any} message
 * @param {HTMLElement} html
 */
export function drawBest(message, html) {
  const content = html.querySelector(".message-content") ?? html;
  // a failure still in reach: what it does waits until it is mended or let stand, by its roller or the GM
  if (message.isOwner && isWaiting(message) && !html.querySelector("[data-sots-stands]")) content.insertAdjacentHTML("beforeend", `<div class="sots-extras sots-card-targets sots-card-stands"><span data-sots-short data-sots-waits>${esc(waitSays(message))}</span> <button type="button" data-sots-stands>${esc(t("BestStands"))}</button></div>`);
  if (html.querySelector(".sots-best-icon")) return;
  const icon = iconFor(message);
  (html.querySelector(".dice-total") ?? content).insertAdjacentHTML("beforeend", icon);
  if (icon && !message.getFlag(MODULE_ID, "best") && !isWaiting(message) && noUse(message) === "BestCannot") content.insertAdjacentHTML("beforeend", `<div class="sots-extras sots-card-targets sots-card-stands"><span>${esc(t("BestCannot"))}</span></div>`);
}

/**
 * @param {any} actor
 * @param {string} id
 */
const checkOff = (actor, id) => inTurn(actor, () => actor.setFlag(MODULE_ID, "sheet", { best: update("best", actor.getFlag(MODULE_ID, "sheet")?.best, id, { mark: true }) }));

/** @type {Map<string, {text: string, ready?: boolean, n?: number, check: () => Promise<unknown>}>} the best thing each test was tried with, by ability, until its card is made */
const tried = new Map();

/** @type {Map<string, () => Promise<unknown>>} what checks it off once the card is there, by ability */
const checks = new Map();

/** Keeps no best thing in life for a test that was not made: it stays unused. */
export const forgetBest = (/** @type {string} */ uuid) => {
  tried.delete(uuid);
  checks.delete(uuid);
};

/** Keeps a best thing in life for the test about to be made, whose card checks it off. */
const keepBest = (/** @type {any} */ actor, /** @type {string} */ uuid, /** @type {string} */ id, /** @type {{ready?: boolean, n?: number}} */ does) => {
  const thing = unusedBest(actor).find((e) => e.id === id);
  if (thing) tried.set(uuid, { text: thing.text, ...does, check: () => checkOff(actor, id) });
};

/**
 * Uses a best thing in life to try an ability with no ranks, or to attack with one as if it had some.
 * @param {any} actor
 * @param {string} uuid the ability
 * @param {string} id
 * @param {boolean} [ready] whether it sets the drawbacks of an attack aside for the round
 */
export const tryWithBest = (actor, uuid, id, ready = false) => {
  keepBest(actor, uuid, id, { ready });
};

/**
 * Keeps a best thing in life for the next roll of an ability, whose die takes its bonus and whose card checks it off.
 * @param {any} actor
 * @param {string} uuid the ability
 * @param {string} id
 */
export const addBest = (actor, uuid, id) => {
  keepBest(actor, uuid, id, { n: bestBonus() });
};

/** The flag a test's card keeps while its failure waits to stand: what it decides (follow.mjs), `done` once it has. */
export const WAITS = "waits";

/** Whether a test's failure still waits on its card. */
export const isWaiting = (/** @type {any} */ message) => message.getFlag(MODULE_ID, WAITS)?.done === false;

/** What a best thing in life in a roll is to it: still to be used, or on it; none where the hero has none, or what it decides is done. */
export function bestIn(/** @type {any} */ message) {
  if (hasStood(message)) return "";
  if (message.getFlag(MODULE_ID, "best")) return "used";
  return bestWorks() && bestLeft(rollerOf(message)).length ? "left" : "";
}

/** The most a best thing in life still to be used would add to a roll. */
export function bestAdds(/** @type {any} */ message) {
  if (bestIn(message) !== "left") return 0;
  return rollsAgain() ? Math.max(0, ...diceIn(message.rolls[0]).map((/** @type {any} */ d) => d.faces - d.total)) : bestBonus();
}

/** How far a test fell short; 0 where it did not, or where the GM keeps its Difficulty from this user. */
export function shortOf(/** @type {any} */ message, total = Number(message.rolls?.[0]?.total)) {
  const { base, hidden } = message.system?.difficulty ?? {};
  return typeof base === "number" && !(hidden && !game.user?.isGM) && Number.isFinite(total) ? Math.max(0, base - total) : 0;
}

/** Whether a best thing in life is enough by itself for a failed test. */
export const bestMends = (/** @type {any} */ message) => shortOf(message) > 0 && shortOf(message) <= bestAdds(message);

/** Whether a failed test is still in reach, of a best thing in life and the others' help together. */
export const inReach = (/** @type {any} */ message, total = Number(message.rolls?.[0]?.total), adds = bestAdds(message)) => {
  const short = shortOf(message, total);
  return short > 0 && short <= adds + helpReach(message, foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")));
};

/**
 * Whether a test is a failure a best thing in life could still make a success, by itself or with the others' help.
 * @param {any} message a test this user rolled
 */
export const mendable = (message) => message.isOwner && offered(message).length > 0 && inReach(message);

/**
 * The failed test a best thing in life checked off on the sheet is meant for:
 * the one that waits for it, else the last roll in the log where it is this
 * hero's and the bonus mends it, or could with the others' help.
 * @param {any} actor
 */
function meantFor(actor) {
  const rolled = /** @type {any[]} */ (game.messages?.contents ?? []).filter((m) => m.rolls?.length);
  const own = (/** @type {any} */ m) => m?.type === "abilityTest" && rollerOf(m) === actor && offered(m).length > 0;
  const newest = rolled.at(-1);
  return rolled.findLast((m) => isWaiting(m) && own(m)) ?? (own(newest) && (isAttack(newest) ? bestMends(newest) : inReach(newest)) ? newest : null);
}

/** Uses a best thing in life on a card, here or, where the GM rolled for the hero, on the GM's client. */
const useOn = (/** @type {any} */ message, /** @type {string} */ id) => (message.isOwner ? inTurn(message, () => useBest(message, id)) : relay("best", { message: message.id, id }));

/**
 * Checks a best thing in life off from the sheet, for the failed test it is meant for.
 * @param {any} actor
 * @param {string} id
 * @returns {boolean} false where no test wants it, and its circle is a mark alone
 */
export function mendWith(actor, id) {
  const message = unusedBest(actor).some((e) => e.id === id) ? meantFor(actor) : null;
  if (message) void useOn(message, id);
  return Boolean(message);
}

/**
 * Checks a best thing in life off for its bonus on this roll, or to roll a die of it again.
 * @param {any} message
 * @param {string} id
 */
async function useBest(message, id) {
  const actor = rollerOf(message);
  const thing = unusedBest(actor).find((e) => e.id === id);
  if (!thing || message.getFlag(MODULE_ID, "best") || hasStood(message)) return;
  const [first, ...rest] = message.rolls;
  const anew = rollsAgain() ? await again(first) : null;
  const roll = anew?.roll ?? withTerm(first, bestBonus());
  // what it changed the result by: a die rolled again may come out lower
  const n = Number(roll.total) - Number(first.total);
  await checkOff(actor, id);
  await message.update({ rolls: [roll, ...rest], [`flags.${MODULE_ID}.best`]: { text: thing.text, n, ...(anew ? { from: anew.from, to: anew.to } : {}) }, ...(isWaiting(message) && !inReach(message, Number(roll.total), 0) ? { [`flags.${MODULE_ID}.${WAITS}.done`]: true } : {}) });
}

export function registerBest() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const thing = message.type === "abilityTest" ? tried.get(uuid) : undefined;
    if (!thing) return;
    tried.delete(uuid);
    const { check, ...kept } = thing;
    const n = kept.n ?? 0;
    // the GM rolls this one later: the thing is still unused, and that card offers it
    if (n && !message.rolls.length) {
      void ui.notifications?.info(t("BestLater"));
      return;
    }
    message.updateSource({ [`flags.${MODULE_ID}.best`]: { ...kept, n }, ...(n ? { rolls: [withTerm(message.rolls[0], n), ...message.rolls.slice(1)].map((r) => JSON.stringify(r)) } : {}) });
    checks.set(uuid, check);
  });
  // only a card that is there has used it
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    if (userId !== game.user?.id || message.type !== "abilityTest") return;
    void checks.get(uuid)?.();
    checks.delete(uuid);
  });
  document.addEventListener("click", (event) => {
    const button = closestTo(event.target, "[data-sots-stands]");
    const message = button ? messageOf(button) : null;
    if (message?.isOwner) {
      void inTurn(message, async () => {
        if (isWaiting(message)) await message.setFlag(MODULE_ID, WAITS, { done: true });
      });
    }
  });
  // the GM rolled for a hero, whose player checks off their own
  onRelay("best", (data) => rollerOf(messageAt(data?.message)), (data) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    if (message?.type !== "abilityTest") return undefined;
    return inTurn(message, () => useBest(message, String(data.id)));
  });
  // before anything under the icon hears the click: a card's dice open on one
  document.addEventListener("click", (event) => {
    if (!closestTo(event.target, "[data-sots-best]")) return;
    event.stopPropagation();
    menu ??= new (bestMenu())(document.createElement("div"), "[data-sots-best]", [], /** @type {any} */ ({ eventName: "click", fixed: true, relative: "target", jQuery: false, classes: ["sots-extras", "sots-best-menu"] }));
    void menu.open(event);
  }, true);
  document.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    const pick = select.closest(".sots-best-pick");
    if (!pick) return;
    const picked = select.value ? select.selectedOptions[0].text : "";
    pick.querySelector(".sots-best-icon")?.replaceWith(/** @type {HTMLElement} */ (foundry.utils.parseHTML(bestIcon([select.dataset.says, picked].filter(Boolean).join(": "), { on: Boolean(picked) }))));
  });
}

/** @type {any} the one menu, wherever its icon stands */
let menu = null;

/** What the icon's menu offers: on a board its picks, on a card what the roller has left. */
const offers = (/** @type {HTMLElement} */ target) => {
  const item = (/** @type {string} */ label, /** @type {boolean} */ on, /** @type {() => void} */ onClick) => ({ label, icon: on ? "fa-solid fa-circle" : "fa-regular fa-circle", onClick });
  const select = /** @type {HTMLSelectElement|null|undefined} */ (target.closest(".sots-best-pick")?.querySelector("select"));
  if (select) {
    return [...select.options].map((o) => item(o.text, o.selected, () => {
      select.value = o.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }));
  }
  const message = messageOf(target);
  return message ? offered(message).map((e) => item(e.text, false, () => {
    void useOn(message, e.id);
  })) : [];
};

/** Foundry's own menu, filled as it opens. */
const bestMenu = () => class extends foundry.applications.ux.ContextMenu.implementation {
  /** @param {any} event */
  open(event) {
    this.menuItems = offers(/** @type {HTMLElement} */ (/** @type {HTMLElement} */ (event.target).closest("[data-sots-best]")));
    return this._onActivate(event);
  }
};

/**
 * What the GM's client does once a best thing in life, or the others' help, has changed a test already rolled.
 * @param {(test: string, n: number) => unknown} run test: the message's id; n: what it added, below 0 where a die rolled again came out lower
 */
export const onBest = (run) => {
  void Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ change) => {
    const { best, helped } = change.flags?.[MODULE_ID] ?? {};
    const n = int(best?.n ?? helped?.at(-1)?.n);
    if (n && game.users?.activeGM?.isSelf) run(message.id, n);
  });
};
