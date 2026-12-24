/**
 * The frame of every window the module opens: each can be sized by its corner,
 * takes the colour of what it is about, and shows a board's head (its icon and
 * whose it is) in the title bar, so nothing is said twice. How the frame looks
 * is styles/frame.css, with the values the Style window keeps.
 */
import { itemColor, itemIcon } from "./sheet/ability-groups.mjs";
import { iconUrl } from "./sheet/icons.mjs";
import { ownFrame } from "./style/style.mjs";
import { isSized, LEAST, scaled, sizeForFont, TALLEST, WIDTHS } from "./window-size.mjs";

/** The one switch that turns a window's editing on, by its action; it stands on the title bar, filled while on. */
const EDITS = ["toggleLock", "editTable", "editCharacter"];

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

/** Holds a window as tall as what is in it to the most a window opens at, until its user sizes it. */
function holdHeight(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  if (app.position.height !== "auto" || element.style.maxHeight) return;
  element.style.maxHeight = TALLEST;
  element.querySelector(":scope > .window-resize-handle")?.addEventListener("pointerdown", () => {
    element.style.maxHeight = "none";
  }, { once: true });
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

/** Keeps every window's frame in step with what the window shows. */
export function registerFrame() {
  Hooks.on(/** @type {any} */ ("preRenderApplicationV2"), askFrame);
  Hooks.on(/** @type {any} */ ("renderApplicationV2"), (/** @type {any} */ app) => {
    if (!isOurs(app)) return;
    const element = /** @type {HTMLElement} */ (app.element);
    holdHeight(app, element);
    holdLeast(element);
    if (app instanceof foundry.applications.api.DialogV2) raiseHead(element);
    if (element.matches(".sots-ability-sheet")) colour(element, itemColor(app.document), itemIcon(app.document));
    for (const action of EDITS) element.querySelector(`:scope > .window-header [data-action=${action}]`)?.setAttribute("aria-pressed", String(Boolean(app.editing)));
  });
}
