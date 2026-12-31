/**
 * What stands in a window's title bar beside its icon: its picture, its name,
 * typed there by whoever may edit it, and whose or what kind it is. A window
 * says it in its `bar`, so no page repeats it. A party's bar has room for a
 * scene. How it looks is styles/frame.css.
 */
import { markHtml } from "./sheet/icons.mjs";
import { esc, words } from "./text.mjs";

/**
 * @typedef {object} Bar
 * @property {string} [name] the name; without one the window's title stands
 * @property {boolean} [typed] whether it can be typed now
 * @property {string} [img] the picture, shown whole when pointed at
 * @property {string} [pick] the action that changes the picture, while it may be changed
 * @property {string} [who] whose it is, or a short word for its kind
 * @property {{key: string, label: string}[]} [marks] what it is, before its name, and whether the adventure needs it, after: rows of the palette
 * @property {string} [scene] the picture across the bar, "" while there is none yet; not said by a window without room for one
 */

const make = (/** @type {string} */ tag, /** @type {string} */ className) => Object.assign(document.createElement(tag), { className });

const label = words("Frame");

/** Keeps a press on a field or a button from moving or folding the window by its bar. */
function guard(/** @type {HTMLElement} */ el, /** @type {any} */ app) {
  for (const type of ["pointerdown", "dblclick"]) {
    el.addEventListener(type, (event) => {
      const on = /** @type {Element} */ (event.target).closest("input, button");
      if (!on || /** @type {HTMLInputElement} */ (on).disabled) return;
      event.stopPropagation();
      if (type === "pointerdown") app.bringToFront?.();
    });
  }
}

/** The bar's picture, a button while it may be changed. */
function pictureOf(/** @type {Bar} */ { img = "", pick = "" }) {
  const el = make(pick ? "button" : "span", "sots-bar-picture");
  if (pick) Object.assign(el, { type: "button" }).setAttribute("aria-label", label("Picture"));
  if (pick) el.dataset.action = pick;
  el.dataset.tooltipClass = "sots-extras sots-bar-whole";
  el.dataset.tooltipHtml = `<img src="${esc(img)}" alt="">${pick ? `<p>${esc(label("Picture"))}</p>` : ""}`;
  el.append(Object.assign(document.createElement("img"), { src: img, alt: "" }));
  return el;
}

/** The bar's name, a field while it can be typed. */
function nameOf(/** @type {Bar} */ { name = "", typed = false }) {
  const el = make(typed ? "input" : "b", "sots-bar-name");
  if (!(el instanceof HTMLInputElement)) return Object.assign(el, { textContent: name });
  el.setAttribute("aria-label", label("Name"));
  // nothing goes without a name: an emptied one comes back
  el.addEventListener("change", (event) => {
    if (el.value.trim()) return;
    event.stopPropagation();
    el.value = name;
  });
  return Object.assign(el, { type: "text", name: "name", value: name });
}

/**
 * Draws a window's bar from what the window says, or leaves it as it stands.
 * @param {any} app
 * @param {HTMLElement} element
 */
export function drawBar(app, element) {
  const bar = /** @type {Bar|undefined} */ (app.bar);
  const header = element.querySelector(":scope > .window-header");
  if (!bar || !header) return;
  const was = /** @type {HTMLElement|null} */ (header.querySelector(":scope > .sots-bar"));
  const [first = "", ...more] = (bar.marks ?? []).map(({ key, label: said }) => markHtml(key, said));
  const now = JSON.stringify([bar, first, more]);
  const field = was?.querySelector("input");
  // a name half typed stays as it is, and one that was not kept is written anew
  if ((bar.typed && field?.matches(":focus")) || (was?.dataset.said === now && (!field || field.value === bar.name))) return;
  const { scene } = bar;
  element.classList.toggle("has-scene-bar", scene !== undefined);
  element.classList.toggle("has-scene", Boolean(scene));
  if (scene) element.style.setProperty("--sots-extras-scene", `url("${new URL(scene, document.baseURI).href.replaceAll('"', "%22")}")`);
  const drawn = make("div", "sots-bar");
  drawn.dataset.said = now;
  drawn.insertAdjacentHTML("beforeend", first);
  if (bar.img) drawn.append(pictureOf(bar));
  if (bar.name !== undefined) drawn.append(nameOf(bar));
  drawn.insertAdjacentHTML("beforeend", more.join(""));
  if (bar.who) drawn.append(Object.assign(make("i", "sots-bar-who"), { textContent: bar.who }));
  guard(drawn, app);
  if (was) was.replaceWith(drawn);
  else header.querySelector(":scope > .window-title")?.after(drawn);
}

/** Moves a journal's own name field to the title bar; Foundry runs it there as it did on the page. */
export function raiseTitle(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  const header = element.querySelector(":scope > .window-header");
  const title = /** @type {HTMLElement|null} */ (element.querySelector(":scope > .window-content .journal-header .title"));
  if (!header || !title) return;
  header.querySelector(":scope > .title")?.remove();
  guard(title, app);
  header.querySelector(":scope > .window-title")?.after(title);
}

/** Puts it back where Foundry had it. */
export function lowerTitle(/** @type {HTMLElement} */ element) {
  const title = element.querySelector(":scope > .window-header > .title");
  if (title) element.querySelector(".journal-header")?.prepend(title);
}
