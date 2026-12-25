/**
 * The small view of a hero above the hotbar while its token is selected: the
 * same view the hero sheet shrinks to (hero-mini.hbs), its buttons answered by
 * the sheet's own handlers. It shows for a hero the user owns, and goes when
 * the token is let go.
 */
import { MODULE_ID } from "./pack.mjs";
import { HeroSheet } from "./hero-sheet.mjs";
import { smallView } from "./hero-view.mjs";
import { cardsLeft, placeStack } from "./refresh-stack.mjs";
import { onRules } from "../rules/table-store.mjs";
import { closestTo } from "../find.mjs";

/** The gap round the small view, in pixels. */
const GAP = 6;

const ID = "sots-extras-mini";

/** @returns {any} the actor of the one hero token this user has selected and owns */
export function selectedHero() {
  const controlled = /** @type {any} */ (globalThis).canvas?.tokens?.controlled ?? [];
  const actor = controlled.length === 1 ? controlled[0].actor : null;
  return actor?.type === "pc" && actor.isOwner ? actor : null;
}

/** the draw asked for last: an earlier one still rendering is dropped */
let draw = 0;

/** The row a control stands in. */
const rowOf = (/** @type {Element|null} */ el) => /** @type {HTMLElement|null} */ (el?.closest("[data-item-id]:not(button)") ?? null);

/**
 * Puts the keyboard back where it was after a redraw: the same button of the same row, or the row's first where that one has gone.
 * @param {HTMLElement} el the view, not drawn again yet
 * @returns {() => void} for after it is
 */
function keepFocus(el) {
  const at = document.activeElement;
  if (!at || !el.contains(at)) return () => undefined;
  const id = rowOf(at)?.dataset.itemId;
  const buttons = () => [...el.querySelectorAll("button")].filter((b) => rowOf(b)?.dataset.itemId === id);
  const n = buttons().findIndex((b) => b === at);
  return () => {
    const now = buttons();
    (now.at(n) ?? now.at(0))?.focus();
  };
}

/** Draws the mini sheet for the selected hero, or takes it away. */
export async function showMini() {
  const mine = ++draw;
  const actor = selectedHero();
  if (!actor) {
    document.getElementById(ID)?.remove();
    placeStack();
    Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.mini`));
    return;
  }
  const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/hero-mini.hbs`, smallView(actor));
  if (mine !== draw) return;
  const was = document.getElementById(ID);
  const el = was ?? Object.assign(document.createElement("aside"), { id: ID, className: "sots-extras sots-mini" });
  const refocus = keepFocus(el);
  el.innerHTML = html;
  refocus();
  if (!was) {
    document.getElementById("interface")?.append(el);
    el.addEventListener("click", act);
    // a right-click on an ability's circles refills it to its rating
    el.addEventListener("contextmenu", (event) => {
      if (closestTo(event.target, "[data-action=pip]")) act(event);
    });
  }
  place(el);
}

/**
 * Sits the small view just above the hotbar, clear of the sidebar and the chat cards beside it, and inside the window; where the room is narrower than
 * the view (the sidebar open at Foundry's smallest window), it is drawn smaller to fit.
 * @param {HTMLElement} el
 */
function place(el) {
  const hotbar = document.getElementById("hotbar")?.getBoundingClientRect();
  if (!hotbar) return;
  const room = cardsLeft() - GAP;
  const scale = Math.min(1, room / el.offsetWidth);
  el.style.scale = String(scale);
  el.style.left = `${Math.max(0, Math.min(hotbar.left, room - el.offsetWidth * scale))}px`;
  el.style.bottom = `${window.innerHeight - hotbar.top + GAP}px`;
  placeStack();
  Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.mini`));
}

/**
 * Sends a press to the hero sheet's handler for it, at once: a roll asks
 * whether its window was wanted while the click is still being handled.
 * @param {MouseEvent} event
 */
function act(event) {
  const target = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest("[data-action]"));
  const actor = selectedHero();
  const handler = /** @type {any} */ (HeroSheet.DEFAULT_OPTIONS.actions)[target?.dataset.action ?? ""];
  if (!actor || !handler) return;
  event.preventDefault();
  // a hero read on another sheet still has this view
  void handler.call(actor.sheet instanceof HeroSheet ? actor.sheet : new HeroSheet({ document: actor }), event, target);
}

/** @param {any} doc an actor or one of its items */
const ours = (doc) => {
  const actor = selectedHero();
  return Boolean(actor) && (doc === actor || doc?.parent === actor);
};

export function registerMiniSheet() {
  Hooks.on("controlToken", () => {
    void showMini();
  });
  Hooks.on("canvasReady", () => {
    void showMini();
  });
  Hooks.on("updateActor", (/** @type {any} */ doc) => {
    if (ours(doc)) void showMini();
  });
  Hooks.on("updateItem", (/** @type {any} */ doc) => {
    if (ours(doc)) void showMini();
  });
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "createItem", "deleteItem"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ doc) => {
      if (ours(doc)) void showMini();
    });
  }
  Hooks.on("deleteToken", () => {
    void showMini();
  });
  // the bands and the colours are rules tables
  onRules(() => {
    void showMini();
  });
  const again = () => {
    const el = document.getElementById(ID);
    if (el) place(el);
  };
  window.addEventListener("resize", again);
  // the cards that slide in beside a closed sidebar
  Hooks.once("ready", () => {
    const cards = document.getElementById("chat-notifications");
    if (cards) new MutationObserver(again).observe(cards, { childList: true, subtree: true });
  });
  // the sidebar slides open and shut, and the hotbar with it
  Hooks.on("collapseSidebar", again);
  document.addEventListener("transitionend", (event) => {
    if (/** @type {HTMLElement} */ (event.target).id === "sidebar-content") again();
  });
}
