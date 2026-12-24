/**
 * The frame of every window the module opens: each can be sized by its corner,
 * takes the colour of what it is about, and shows a board's head (its icon and
 * whose it is) in the title bar, so nothing is said twice. How the frame looks
 * is styles/frame.css, with the values the Style window keeps.
 */
import { itemColor } from "./sheet/ability-groups.mjs";
import { ownFrame } from "./style/style.mjs";

/** The one switch that turns a window's editing on, by its action; it stands on the title bar, filled while on. */
const EDITS = ["toggleLock", "editTable"];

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

/** Asks for the corner: Foundry makes it with the frame, from both of these. */
function askCorner(/** @type {any} */ app, /** @type {any} */ _context, /** @type {any} */ options) {
  if (!options.isFirstRender || !isOurs(app)) return;
  app.options.window.resizable = true;
  if (options.window) options.window.resizable = true;
}

/** Gives a window a colour of its own. */
function colour(/** @type {HTMLElement} */ element, /** @type {string} */ color) {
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
  colour(element, head.style.getPropertyValue("--sots-extras-dot").trim());
}

/** Keeps every window's frame in step with what the window shows. */
export function registerFrame() {
  Hooks.on(/** @type {any} */ ("preRenderApplicationV2"), askCorner);
  Hooks.on(/** @type {any} */ ("renderApplicationV2"), (/** @type {any} */ app) => {
    if (!isOurs(app)) return;
    const element = /** @type {HTMLElement} */ (app.element);
    if (app instanceof foundry.applications.api.DialogV2) raiseHead(element);
    if (element.matches(".sots-ability-sheet")) colour(element, itemColor(app.document));
    for (const action of EDITS) element.querySelector(`:scope > .window-header [data-action=${action}]`)?.setAttribute("aria-pressed", String(Boolean(app.editing)));
  });
}
