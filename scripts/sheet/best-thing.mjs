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
import { MODULE_ID } from "./pack.mjs";
import { read, update } from "./lists.mjs";
import { inTurn } from "./writes.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { messageOf } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { closestTo } from "../find.mjs";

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
const rollerOf = (message) => /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")))?.parent ?? foundry.documents.ChatMessage.getSpeakerActor(message.speaker);

/** The best things a card's hero may still check off. */
export const unusedBest = (/** @type {any} */ actor) => (actor?.type === "pc" && actor.isOwner && bestWorks() ? read("best", actor.getFlag(MODULE_ID, "sheet")?.best).filter((e) => !e.mark && e.text) : []);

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

/**
 * The icon beside a hero's result: the best things still unused, or the one that helped it.
 * @param {any} message
 * @param {HTMLElement} html
 */
export function drawBest(message, html) {
  const used = /** @type {{text: string, n: number, ready?: boolean, from?: number, to?: number}|undefined} */ (message.getFlag(MODULE_ID, "best"));
  // a failure one could still mend: what it does waits until one is used or it is let stand, by its roller or the GM
  if (!used && message.isOwner && isWaiting(message) && !html.querySelector("[data-sots-stands]")) (html.querySelector(".message-content") ?? html).insertAdjacentHTML("beforeend", `<div class="sots-extras sots-card-targets sots-card-stands"><span>${esc(t("BestWaits"))}</span> <button type="button" data-sots-stands>${esc(t("BestStands"))}</button></div>`);
  // a table's draw is no roll of the hero's, points spent roll no die, and harm the hero suffers is not theirs to raise
  const theirs = message.rolls[0]?.dice?.length && !message.flags?.core?.RollTable && !message.getFlag(MODULE_ID, "air");
  if (!used && (!theirs || !message.isOwner || !unusedBest(rollerOf(message)).length)) return;
  const at = html.querySelector(".dice-total") ?? html.querySelector(".message-content") ?? html;
  if (html.querySelector(".sots-best-icon")) return;
  const spent = (/** @type {NonNullable<typeof used>} */ best) => {
    if (best.to) return "BestRolled";
    if (best.n) return "BestDone";
    return best.ready ? "BestReady" : "BestTried";
  };
  at.insertAdjacentHTML("beforeend", used ? bestIcon(t(spent(used), { n: used.n, from: used.from, to: used.to, text: used.text }), { used: true }) : bestIcon(bestSays("BestThing")));
}

/**
 * @param {any} actor
 * @param {string} id
 */
const checkOff = (actor, id) => inTurn(actor, () => actor.setFlag(MODULE_ID, "sheet", { best: update("best", actor.getFlag(MODULE_ID, "sheet")?.best, id, { mark: true }) }));

/** @type {Map<string, {text: string, ready?: boolean, n?: number, check?: () => void}>} the best thing each test was tried with, by ability, until its card is made */
const tried = new Map();

/**
 * Checks a best thing in life off to try an ability with no ranks, or to attack with one as if it had some.
 * @param {any} actor
 * @param {string} uuid the ability
 * @param {string} id
 * @param {boolean} [ready] whether it sets the drawbacks of an attack aside for the round
 */
export async function tryWithBest(actor, uuid, id, ready = false) {
  const thing = unusedBest(actor).find((e) => e.id === id);
  if (!thing) return;
  await checkOff(actor, id);
  tried.set(uuid, { text: thing.text, ready });
}

/**
 * Keeps a best thing in life for the next roll of an ability, whose die takes its bonus and whose card checks it off.
 * @param {any} actor
 * @param {string} uuid the ability
 * @param {string} id
 */
export function addBest(actor, uuid, id) {
  const thing = unusedBest(actor).find((e) => e.id === id);
  if (thing) {
    tried.set(uuid, { text: thing.text, n: bestBonus(), check: () => {
      void checkOff(actor, id);
    } });
  }
}

/** The flag a test's card keeps while its failure waits to stand: what it decides (follow.mjs), `done` once it has. */
export const WAITS = "waits";

/** Whether a test's failure still waits on its card. */
export const isWaiting = (/** @type {any} */ message) => message.getFlag(MODULE_ID, WAITS)?.done === false;

/**
 * Whether a test is a failure a best thing in life would, or could, still make a success.
 * @param {any} message a test this user rolled
 */
export function mendable(message) {
  const { base, hidden } = message.system?.difficulty ?? {};
  const short = Number(base) - Number(message.rolls?.[0]?.total);
  // a Difficulty the GM keeps hidden is not given away by the wait
  const most = rollsAgain() ? Math.max(0, ...diceIn(message.rolls?.[0] ?? { terms: [] }).map((/** @type {any} */ d) => d.faces - d.total)) : bestBonus();
  return short > 0 && short <= most && !(hidden && !game.user?.isGM) && !message.getFlag(MODULE_ID, "best") && message.isOwner && unusedBest(rollerOf(message)).length > 0;
}

/**
 * Checks a best thing in life off for its bonus on this roll, or to roll a die of it again.
 * @param {any} message
 * @param {string} id
 */
async function useBest(message, id) {
  const actor = rollerOf(message);
  const thing = unusedBest(actor).find((e) => e.id === id);
  if (!thing || message.getFlag(MODULE_ID, "best")) return;
  const [first, ...rest] = message.rolls;
  const anew = rollsAgain() ? await again(first) : null;
  const roll = anew?.roll ?? withTerm(first, bestBonus());
  // what it changed the result by: a die rolled again may come out lower
  const n = Number(roll.total) - Number(first.total);
  await checkOff(actor, id);
  await message.update({ rolls: [roll, ...rest], [`flags.${MODULE_ID}.best`]: { text: thing.text, n, ...(anew ? { from: anew.from, to: anew.to } : {}) }, ...(isWaiting(message) ? { [`flags.${MODULE_ID}.${WAITS}.done`]: true } : {}) });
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
    check?.();
  });
  document.addEventListener("click", (event) => {
    const button = closestTo(event.target, "[data-sots-stands]");
    const message = button ? messageOf(button) : null;
    if (message?.isOwner && isWaiting(message)) void message.setFlag(MODULE_ID, WAITS, { done: true });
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
  return message?.isOwner ? unusedBest(rollerOf(message)).map((e) => item(e.text, false, () => {
    void inTurn(message, () => useBest(message, e.id));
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
 * What the GM's client does once a best thing in life has changed a test already rolled.
 * @param {(test: string, n: number) => unknown} run test: the message's id; n: what it added, below 0 where a die rolled again came out lower
 */
export const onBest = (run) => {
  void Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ change) => {
    const best = change.flags?.[MODULE_ID]?.best;
    if (best?.n && game.users?.activeGM?.isSelf) run(message.id, int(best.n));
  });
};
