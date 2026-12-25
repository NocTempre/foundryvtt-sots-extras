/**
 * The frame of every window the module opens: each can be sized by its corner,
 * takes the colour of what it is about, and shows a board's head (its icon and
 * whose it is) in the title bar, so nothing is said twice. How the frame looks
 * is styles/frame.css, with the values the Style window keeps.
 */
import { closestTo } from "./find.mjs";
import { itemColor, itemIcon } from "./sheet/ability-groups.mjs";
import { iconUrl } from "./sheet/icons.mjs";
import { ownFrame } from "./style/style.mjs";
import { isSized, LEAST, scaled, sizeForFont, TALLEST, WIDTHS } from "./window-size.mjs";

/** The one switch that turns a window's editing on, by its action; it stands on the title bar, filled while on. */
const EDITS = ["toggleLock", "editTable", "editCharacter", "editWalk"];

/** Whether a window is the module's and has a frame. */
const isOurs = (/** @type {any} */ app) => Boolean(app.hasFrame && app.options.classes.includes("sots-extras"));

/**
 * A sheet with that switch, for whoever may edit it.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 * @param {string} action one of EDITS
 */
export const WithPen = (Base, action) =>
  class extends Base {
    /** Whether this user may turn it on. */
    get mayEdit() {
      return Boolean(this.isEditable);
    }

    /** The title bar's buttons before close, the switch first. */
    _getFrameButtons(/** @type {any} */ options) {
      const pen = { icon: "fa-solid fa-pen", label: "SOTS-EXTRAS.Frame.Edit", action };
      return [...(this.mayEdit ? [pen] : []), ...super._getFrameButtons(options)];
    }
  };

/** Asks for the corner, which Foundry makes with the frame from both of these, and gives the window the size it opens at. */
function askFrame(/** @type {any} */ app, /** @type {any} */ _context, /** @type {any} */ options) {
  if (!options.isFirstRender || !isOurs(app)) return;
  app.options.window.resizable = true;
  if (options.window) options.window.resizable = true;
  const { width: asked, height } = { ...app.position, ...options.position };
  // a question that names no size takes the smallest, not Foundry's own
  const width = app instanceof foundry.applications.api.DialogV2 && !Object.values(WIDTHS).includes(asked) ? WIDTHS.slim : asked;
  // a sheet that keeps a second size of its own has seen to it
  if (!isSized(app) && typeof width === "number") sizeForFont(app, options, { width, height: height ?? "auto" });
}

/**
 * Holds a window as tall as what is in it to the most a window opens at, and on the screen as it grows, until its user sizes it.
 * @param {any} app
 * @param {HTMLElement} element
 * @param {number|"auto"} [height] what its height is about to be: Foundry sizes a new window after the hook of its first draw
 */
export function holdHeight(app, element, height = app.position.height) {
  if (height !== "auto" || element.style.maxHeight) return;
  element.style.maxHeight = TALLEST;
  staysIn(app, element);
  element.querySelector(":scope > .window-resize-handle")?.addEventListener("pointerdown", () => {
    element.style.maxHeight = "none";
  }, { once: true });
}

/** Moves a window as tall as what is in it up as it grows, so that none of it hangs below the screen. */
function staysIn(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  new ResizeObserver(() => {
    const over = element.getBoundingClientRect().bottom - window.innerHeight;
    if (over > 0 && app.position.height === "auto") app.setPosition({ top: Math.max(0, app.position.top - over) });
  }).observe(element);
}

/** Tells the frame's style how small its user may make it. */
function holdLeast(/** @type {HTMLElement} */ element) {
  const { width = 0, height = 0 } = LEAST.find(({ of }) => element.matches(of)) ?? {};
  if (width) element.style.setProperty("--sots-extras-least-width", `${scaled(width)}px`);
  if (height) element.style.setProperty("--sots-extras-least-height", `${scaled(height)}px`);
}

/** Gives a window a colour of its own, and the icon that goes with it. */
function colour(/** @type {HTMLElement} */ element, /** @type {string} */ color, icon = "") {
  if (icon) element.style.setProperty("--sots-extras-icon-own", iconUrl(icon));
  for (const [name, value] of Object.entries(ownFrame(color))) element.style.setProperty(name, value);
}

/** Moves a board's head to the title bar; the name in it goes where the title already says it. */
function raiseHead(/** @type {HTMLElement} */ element) {
  const title = element.querySelector(":scope > .window-header .window-title");
  const head = /** @type {HTMLElement|null} */ (element.querySelector(":scope > .window-content .sots-board-head"));
  if (!title || !head) return;
  const name = head.querySelector("b");
  if (name && title.textContent.includes(name.textContent)) name.remove();
  title.after(head);
  if (head.dataset.about !== undefined) colour(element, head.style.getPropertyValue("--sots-extras-dot").trim());
}

/** Takes the hint off of what a draw took away, which would stay under a pointer that did not move. */
export function dropHint() {
  const { tooltip } = /** @type {any} */ (game);
  if (tooltip?.element && !tooltip.element.isConnected) tooltip.deactivate();
}

/** The fields that show their words in full while pointed at. */
const cut = new WeakSet();

/** Says in full what a field is too narrow to show. */
function sayCut(/** @type {PointerEvent} */ event) {
  const field = closestTo(event.target, ".sots-extras :is(input[type=text], select)");
  if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return;
  if (cut.has(field)) delete field.dataset.tooltipText;
  else if (field.dataset.tooltip !== undefined || field.dataset.tooltipText) return;
  if (field.scrollWidth <= field.clientWidth) return;
  cut.add(field);
  field.dataset.tooltipText = field instanceof HTMLSelectElement ? [...field.selectedOptions].map((o) => o.text).join(", ") : field.value;
}

/**
 * Leaves Space to a focused button of ours. Foundry counts a button as focused
 * in a form alone: anywhere else it would pause the game, and the button would
 * never hear of it.
 */
function keepSpace(/** @type {KeyboardEvent} */ event) {
  if (event.key === " " && closestTo(event.target, ".sots-extras :is(button, summary)")) event.stopPropagation();
}

/** Holds a question open while a field it needs is empty: Foundry closes it on its button without asking the form. */
function holdOpen(/** @type {MouseEvent} */ event) {
  const button = closestTo(event.target, "dialog.sots-extras button[data-action=ok]");
  const form = button instanceof HTMLButtonElement ? button.form : null;
  const empty = /** @type {HTMLInputElement[]} */ ([...form?.elements ?? []]).find((el) => el.required && el.validity.valueMissing && el.checkVisibility());
  if (!empty) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  empty.reportValidity();
}

/** Keeps every window's frame in step with what the window shows. */
export function registerFrame() {
  // before Foundry's own tooltip looks at the field
  document.addEventListener("pointerover", sayCut);
  // Foundry's keys listen on the window, one step further out
  document.addEventListener("keydown", keepSpace);
  // before the button's own
  document.addEventListener("click", holdOpen, true);
  Hooks.on(/** @type {any} */ ("preRenderApplicationV2"), askFrame);
  Hooks.on(/** @type {any} */ ("renderApplicationV2"), (/** @type {any} */ app, /** @type {unknown} */ _element, /** @type {unknown} */ _context, /** @type {any} */ options) => {
    if (!isOurs(app)) return;
    const element = /** @type {HTMLElement} */ (app.element);
    // in a browser window of its own the document's is another one
    element.addEventListener("keydown", keepSpace);
    holdHeight(app, element, options?.position?.height);
    holdLeast(element);
    if (app instanceof foundry.applications.api.DialogV2) raiseHead(element);
    if (element.matches(".sots-ability-sheet")) colour(element, itemColor(app.document), itemIcon(app.document));
    for (const action of EDITS) element.querySelector(`:scope > .window-header [data-action=${action}]`)?.setAttribute("aria-pressed", String(Boolean(app.editing)));
  });
}
