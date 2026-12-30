/**
 * The frame of every window the module opens: an object, or a holder of objects
 * in play, has one and can be sized by its corner; anything else has none. Each
 * takes the colour of what it is about, and shows a board's head (its icon and
 * whose it is) in the title bar, so nothing is said twice. How the frame looks
 * is styles/frame.css, with the values the Style window keeps.
 */
import { drawBar } from "./bar.mjs";
import { closestTo } from "./find.mjs";
import { itemColor, itemIcon } from "./sheet/ability-groups.mjs";
import { iconUrl } from "./sheet/icons.mjs";
import { ownFrame } from "./style/style.mjs";
import { isSized, LEAST, MOST, scaled, sizeForFont, TALLEST, WIDTHS } from "./window-size.mjs";

/** The one switch that turns a window's editing on, by its action; it stands on the title bar, filled while on. */
const EDITS = ["toggleLock", "editTable", "editCharacter", "editWalk", "editItem", "editBoard"];

/** What the switch looks like. */
const PEN = { icon: "fa-solid fa-pen", label: "SOTS-EXTRAS.Frame.Edit" };

/** Whether a window is the module's and has a frame. */
const isOurs = (/** @type {any} */ app) => Boolean(app.hasFrame && app.options.classes.includes("sots-extras"));

/** Whether a window has no frame, being no object of the game nor a holder of some: a question, a quick reference or a tool. It has a header on its page, and only a way to close it. */
const isLoose = (/** @type {any} */ app) => app.options.classes.includes("sots-loose");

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

    /** Whether the switch stands on its title bar. */
    get hasPen() {
      return this.mayEdit;
    }

    /** The title bar's buttons before close, the switch first. */
    _getFrameButtons(/** @type {any} */ options) {
      return [...(this.hasPen ? [{ ...PEN, action }] : []), ...super._getFrameButtons(options)];
    }
  };

/**
 * The pen on a window that Foundry makes itself.
 * @param {HTMLElement} element
 * @param {boolean} on
 * @param {() => void} press
 */
export function putPen(element, on, press) {
  const header = element.querySelector(":scope > .window-header");
  let pen = header?.querySelector(":scope > .sots-pen");
  if (!pen) {
    pen = Object.assign(document.createElement("button"), { type: "button", className: `header-control icon ${PEN.icon} sots-pen` });
    pen.setAttribute("aria-label", game.i18n?.localize(PEN.label) ?? "");
    /** @type {HTMLElement} */ (pen).dataset.tooltip = "";
    pen.addEventListener("click", press);
    header?.querySelector(":scope > [data-action=close]")?.before(pen);
  }
  pen.setAttribute("aria-pressed", String(on));
}

/** Asks for the corner, which Foundry makes with the frame from both of these, and gives the window the size it opens at. */
function askFrame(/** @type {any} */ app, /** @type {any} */ _context, /** @type {any} */ options) {
  if (!options.isFirstRender || !isOurs(app)) return;
  const { classes } = app.options;
  if (classes.includes("sots-board") && !isLoose(app)) classes.push("sots-loose");
  const loose = isLoose(app);
  for (const its of [app.options.window, options.window]) if (its) Object.assign(its, { resizable: !loose }, loose ? { minimizable: false } : {});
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

/** What a page is measured in: room for any window's head, tabs and foot, and too little for a long page. */
const PROBE = 320;
/** How long a page may take to turn or unfold before its window is measured again, in milliseconds. */
const SETTLES = 50;

/** What hides part of a window's page: its whole content, or any scroller but a list with no natural end, which the templates mark. */
const strained = (/** @type {HTMLElement} */ element) => [...element.querySelectorAll("*")].filter((el) => !el.closest("[data-endless], prose-mirror") && !el.matches("textarea, select, input") && (el.matches(".window-content") || ["auto", "scroll"].includes(getComputedStyle(el).overflowY)));

/**
 * How tall a window must be for the page it shows to stand whole, its endless
 * lists a few rows high: its own height where it is shorter than the probe,
 * else the probe and all that is still out of sight in it.
 * @param {HTMLElement} element
 */
function wholeHeight(element) {
  const { height, minHeight, maxHeight } = element.style;
  Object.assign(element.style, { height: "auto", minHeight: "0", maxHeight: `${PROBE}px` });
  let whole = element.offsetHeight;
  if (whole >= PROBE) {
    element.style.height = `${PROBE}px`;
    whole = PROBE + Math.max(0, ...strained(element).map((el) => el.scrollHeight - el.clientHeight));
  }
  Object.assign(element.style, { height, minHeight, maxHeight });
  return whole;
}

/** Holds a window no shorter than the page it shows, or than the most a window opens at; a window that was shorter grows. */
function holdPage(/** @type {any} */ app) {
  const { element } = app;
  if (!element?.isConnected || app.minimized || element.ownerDocument !== document) return;
  const height = Math.min(Math.ceil(wholeHeight(element)), Math.floor(window.innerHeight * MOST));
  element.style.setProperty("--sots-extras-least-height", `${height}px`);
  if (app.position.height !== "auto" && app.position.height < height) app.setPosition({ height });
}

/**
 * The windows whose least size is kept, with what measures each once it holds still.
 * @type {WeakMap<HTMLElement, () => void>}
 */
const held = new WeakMap();

/** Tells the frame's style how small a window's user may make it, and tells it again as its page turns, unfolds or gets another width. */
function holdLeast(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  const { width } = LEAST.find(({ of }) => element.matches(of)) ?? { width: WIDTHS.slim };
  element.style.setProperty("--sots-extras-least-width", `${Math.min(scaled(width), Number(app.position.width) || Infinity)}px`);
  // Foundry gives a window its width after its first draw, and a page is as tall as its width lets it be
  if (!held.has(element) && Number.isFinite(app.position.width)) element.style.width = `${app.position.width}px`;
  const measure = held.get(element);
  if (measure) {
    measure();
    return;
  }
  const hold = () => {
    // measuring sets the height for a moment: Foundry, opening a folded window, would start that movement over and keep the height it had reached
    if (element.matches(".maximizing")) again();
    else holdPage(app);
  };
  const again = foundry.utils.debounce(hold, SETTLES);
  held.set(element, hold);
  hold();
  let wide = element.offsetWidth;
  new ResizeObserver(() => {
    if (element.offsetWidth !== wide) again();
    wide = element.offsetWidth;
  }).observe(element);
  element.addEventListener("click", again);
  element.addEventListener("toggle", again, { capture: true });
}

/** What takes a press of its own: a window is not moved by it. */
const PRESSED = "button, input, select, textarea, label, a, summary, multi-select, file-picker, prose-mirror, [contenteditable], [draggable=true], [data-action], .window-header";
/** How far the pointer goes before a press is a drag, in pixels. */
const DRAGS = 4;

/** Whether a press lands on a space of the page that takes none itself. */
function onFreeSpace(/** @type {MouseEvent} */ event) {
  const on = /** @type {HTMLElement} */ (event.target);
  const box = on.getBoundingClientRect();
  const isOnScrollBar = on.scrollHeight > on.clientHeight && (event.clientX > box.left + on.clientLeft + on.clientWidth || event.clientY > box.top + on.clientTop + on.clientHeight);
  return event.button === 0 && !isOnScrollBar && !on.closest(PRESSED) && !["pointer", "grab"].includes(getComputedStyle(on).cursor);
}

/**
 * Moves a window by any space in it that takes no press; Foundry moves it by
 * its header. Its words are still there to copy: a second press picks a word,
 * a third the paragraph, and one with Shift picks up to there.
 */
function moveByPage(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  let done = new AbortController();
  element.addEventListener("mousedown", (event) => {
    if (!onFreeSpace(event)) return;
    if (event.detail > 1 || event.shiftKey) {
      done.abort();
      return;
    }
    // no words are picked by the drag, and a field typed in is left as by any press beside it
    event.preventDefault();
    document.getSelection()?.removeAllRanges();
    if (document.activeElement instanceof HTMLElement && element.contains(document.activeElement)) document.activeElement.blur();
  });
  element.addEventListener("pointerdown", (event) => {
    if (!onFreeSpace(event)) return;
    const { clientX: x, clientY: y } = event;
    const { left, top } = app.position;
    done = new AbortController();
    const { signal } = done;
    const follow = (/** @type {PointerEvent} */ move) => {
      const by = { x: move.clientX - x, y: move.clientY - y };
      if (!element.hasPointerCapture(event.pointerId)) {
        if (Math.hypot(by.x, by.y) < DRAGS) return;
        element.setPointerCapture(event.pointerId);
      }
      app.setPosition({ left: left + by.x, top: top + by.y });
    };
    element.addEventListener("pointermove", follow, { signal });
    const end = () => {
      done.abort();
    };
    window.addEventListener("pointerup", end, { signal });
    window.addEventListener("pointercancel", end, { signal });
  });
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

/** The fields, and the names in a title bar, that show their words in full while pointed at. */
const cut = new WeakSet();

/** Says in full what a field is too narrow to show. */
function sayCut(/** @type {PointerEvent} */ event) {
  const field = /** @type {HTMLElement|null} */ (closestTo(event.target, ".sots-extras :is(input[type=text], select, .sots-bar-name)"));
  if (!field) return;
  if (cut.has(field)) delete field.dataset.tooltipText;
  // one that says more than its own words keeps that
  else if (["tooltip", "tooltipText", "tooltipHtml"].some((k) => field.dataset[k] !== undefined)) return;
  if (field.scrollWidth <= field.clientWidth) return;
  cut.add(field);
  if (field instanceof HTMLSelectElement) field.dataset.tooltipText = [...field.selectedOptions].map((o) => o.text).join(", ");
  else field.dataset.tooltipText = field instanceof HTMLInputElement ? field.value : field.textContent;
}

/**
 * Leaves Space to a focused button of ours. Foundry counts a button as focused
 * in a form alone: anywhere else it would pause the game, and the button would
 * never hear of it.
 */
function keepSpace(/** @type {KeyboardEvent} */ event) {
  if (event.key === " " && closestTo(event.target, ".sots-extras :is(button, summary)")) event.stopPropagation();
}

/** Leaves Tab to a window the keys are in. Foundry counts neither a link nor a button outside a form as focused, and with a scene drawn would step through the tokens with it. */
function keepTab(/** @type {KeyboardEvent} */ event) {
  if (event.key === "Tab") event.stopPropagation();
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
    element.addEventListener("keydown", keepTab);
    drawBar(app, element);
    if (options?.isFirstRender && isLoose(app)) moveByPage(app, element);
    holdHeight(app, element, options?.position?.height);
    holdLeast(app, element);
    if (app instanceof foundry.applications.api.DialogV2) raiseHead(element);
    if (element.matches(".sots-ability-sheet")) colour(element, itemColor(app.document), itemIcon(app.document));
    for (const action of EDITS) element.querySelector(`:scope > .window-header [data-action=${action}]`)?.setAttribute("aria-pressed", String(Boolean(app.editing)));
  });
}
