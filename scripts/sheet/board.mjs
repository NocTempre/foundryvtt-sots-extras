/**
 * One click for every roll: a click on a button marked `data-board` rolls with
 * the values as they stand, a right click opens the board, where each can be
 * changed first. The right click is sent on as the button's own click, so one
 * handler serves both and a button that is off stays off. The menu key and
 * Shift+F10 raise the same event; a long press on a touch screen is timed
 * here, since not every browser raises one for it.
 *
 * What a handler does before it calls the roll must be synchronous: the roll
 * asks `boardAsked` while that click is still being handled.
 */
import { MODULE_ID } from "./pack.mjs";
import { optionOn } from "../rules/options.mjs";
import { listenStacks, stackHtml } from "./stack.mjs";
import { int } from "../numbers.mjs";

/** How long a finger rests on a button to open its board, in milliseconds. */
const LONG_PRESS = 500;
const PLAN = "spend";

let asked = false;

/** @type {Map<string, number>} numbers typed and still being saved, by ability: a click right after them goes by these */
const saving = new Map();

/** Whether the click being handled is to open the board. */
export const boardAsked = () => asked;

/** @param {HTMLElement} button */
function openBoard(button) {
  // the button's hint would lie over the window
  /** @type {any} */ (game).tooltip?.deactivate();
  asked = true;
  try {
    button.click();
  } finally {
    asked = false;
  }
}

const rollButton = (/** @type {Event} */ event) => /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(".sots-extras [data-board], .sots-extras[data-board]") ?? null);

/** @type {{timer: number, opened: boolean}|null} the finger on a button now, or last */
let press = null;

/** @param {Document} page the game's own, or a detached window's */
function listen(page) {
  listenStacks(page);
  // before Foundry's own menus, which wait on the window or the chat log around the button
  page.addEventListener("contextmenu", (event) => {
    const button = rollButton(event);
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    if (press?.opened) return;
    if (press) {
      window.clearTimeout(press.timer);
      press.opened = true;
    }
    openBoard(button);
  }, { capture: true });
  page.addEventListener("pointerdown", (event) => {
    if (press) window.clearTimeout(press.timer);
    press = null;
    const button = event.pointerType === "touch" ? rollButton(event) : null;
    if (!button) return;
    const now = { opened: false, timer: window.setTimeout(() => {
      now.opened = true;
      openBoard(button);
    }, LONG_PRESS) };
    press = now;
  }, { capture: true });
  const lifted = () => {
    if (press) window.clearTimeout(press.timer);
  };
  for (const end of ["pointerup", "pointercancel"]) page.addEventListener(end, lifted, { capture: true });
  page.addEventListener("click", (event) => {
    const button = event.isTrusted ? rollButton(event) : null;
    if (!button) return;
    // the second half of a double click would roll, and spend, twice, but a button for one at a time counts each; a long press has opened the board already
    if ((event.detail > 1 && button.dataset.again === undefined) || press?.opened) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true });
  page.addEventListener("change", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    const uuid = input?.dataset?.plan;
    if (!uuid) return;
    // the sheet around it has nothing to save
    event.stopPropagation();
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
    if (item?.isOwner) void plan(item, Number(input.value));
  }, { capture: true });
}

/**
 * The points a click on this ability will spend: what its owner set, as far as the pool goes.
 * @param {any} item a General ability
 * @returns {number}
 */
export const planned = (item) => Math.max(0, Math.min(Number(item?.system?.pool) || 0, int(saving.get(item?.uuid) ?? item?.getFlag?.(MODULE_ID, PLAN))));

/**
 * The stack beside an ability; none where there is nothing to spend, or the points are asked for after the die.
 * @param {any} item a General ability
 * @param {string} [action] what its pile does where it stands, as attributes
 */
export const planShown = (item, action = 'data-action="test"') => (item?.type === "generalAbility" && Number(item.system.pool) > 0 && !optionOn("pointsAfter") ? { spend: planned(item), html: stackHtml({ name: item.name, value: planned(item), max: Number(item.system.pool), input: `data-plan="${item.uuid}"`, pile: `${action} data-board` }) } : null);

/**
 * An ability's circles with the points on its stack taken off the row.
 * @template {{n: number, state: string}} C
 * @param {any} item
 * @param {C[]} row
 * @returns {C[]}
 */
export const lessStack = (item, row) => {
  const pool = Number(item.system.pool) || 0;
  const on = planShown(item)?.spend ?? 0;
  return row.map((c) => (c.state === "filled" && c.n > pool - on ? { ...c, state: "staged" } : c));
};

/**
 * Sets the points the next roll of an ability will spend.
 * @param {any} item
 * @param {number} n
 */
export async function plan(item, n) {
  const points = Math.max(0, Math.min(Number(item.system.pool) || 0, Math.trunc(n) || 0));
  // two in a row are saved in the order they were typed
  const before = saving.has(item.uuid);
  saving.set(item.uuid, points);
  try {
    if (points) await item.setFlag(MODULE_ID, PLAN, points);
    else if (before || item.getFlag(MODULE_ID, PLAN) !== undefined) await item.unsetFlag(MODULE_ID, PLAN);
  } finally {
    if (saving.get(item.uuid) === points) saving.delete(item.uuid);
  }
}

listen(document);
Hooks.on("openDetachedWindow", (/** @type {string} */ _id, /** @type {Window} */ win) => {
  listen(win.document);
});
