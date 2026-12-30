/**
 * Redraws only what changed. A window's first part is its frame, with an
 * empty element marked `data-application-part` where each of its other parts
 * goes. Foundry draws every part on a render; the ones that came out as they
 * already stand are left alone in the page, with their focus, their scroll
 * and whatever is half typed in them. A window whose parts stand side by side, one to a tab, says so in `FRAMED`.
 */
import { MODULE_ID } from "./pack.mjs";
import { fieldAt, placeOf } from "./writes.mjs";

/** @typedef {{inner: string, attributes: [string, string][]}} Drawn */

const CONTROLS = "input, select, textarea";

/**
 * Whether the fields in a part show what a fresh drawing of it would: one
 * the user changed and the sheet did not keep is drawn again.
 * @param {HTMLElement} fresh
 * @param {HTMLElement} live
 */
function agree(fresh, live) {
  const own = (/** @type {HTMLElement} */ root) => /** @type {HTMLInputElement[]} */ ([...root.querySelectorAll(CONTROLS)].filter((el) => el.closest("[data-application-part]") === root));
  const [a, b] = [own(fresh), own(live)];
  return a.length === b.length && a.every((el, i) => b[i].matches(":focus") || (el.type === "checkbox" || el.type === "radio" ? el.checked === b[i].checked : el.value === b[i].value));
}

/** @typedef {{content: HTMLElement, place: NonNullable<ReturnType<typeof placeOf>>}} Keys the button in a window that the keys are on */

/**
 * The button the keys are on; a field is seen to by writes.mjs.
 * @param {HTMLElement} content
 * @returns {Keys|null}
 */
function keysOn(content) {
  const at = /** @type {HTMLElement|null} */ (content.ownerDocument.activeElement);
  const place = at && content.contains(at) && !at.matches(CONTROLS) ? placeOf(content, at) : null;
  return place && { content, place };
}

/** Gives an element these attributes, and no other it was drawn with. */
function setAttributes(/** @type {HTMLElement} */ el, /** @type {[string, string][]} */ was, /** @type {[string, string][]} */ now) {
  const names = new Set(now.map(([name]) => name));
  for (const [name] of was) if (!names.has(name)) el.removeAttribute(name);
  for (const [name, value] of now) el.setAttribute(name, value);
}

/**
 * A window's parts: its frame, `templates/<name>.hbs`, then those it has places for, `templates/<name>-<id>.hbs`.
 * @param {string} name
 * @param {string[]} ids
 * @param {Record<string, string[]>} [scrollable] what scrolls in a part, by its id, "" for the part itself; the frame's under "frame"
 * @param {string[]} [partials] the templates these draw others with, by name
 */
export const partsOf = (name, ids, scrollable = {}, partials = []) => Object.fromEntries(["frame", ...ids].map((id) => [id, { template: `modules/${MODULE_ID}/templates/${name}${id === "frame" ? "" : `-${id}`}.hbs`, scrollable: scrollable[id] ?? [], templates: partials.map((partial) => `modules/${MODULE_ID}/templates/${partial}.hbs`) }]));

/** Says which tabs are open, for a reader who does not see it. */
const sayOpen = (/** @type {HTMLElement} */ element) => {
  for (const tab of element.querySelectorAll("[role=tab]")) tab.setAttribute("aria-selected", String(tab.classList.contains("active")));
};

/** Opens the pages in some elements that are the window's open ones. */
const openIn = (/** @type {Record<string, string>} */ open, /** @type {HTMLElement[]} */ ...roots) => {
  for (const el of /** @type {HTMLElement[]} */ (roots.flatMap((root) => [root, ...root.querySelectorAll("[data-group][data-tab]")]))) if (el.dataset.group && el.dataset.tab) el.classList.toggle("active", open[el.dataset.group] === el.dataset.tab);
};

/** Shows the open pages of a window whose frame does not say which they are, so that turning to another redraws nothing. */
export function showPages(/** @type {any} */ { element, tabGroups }) {
  openIn(tabGroups, element);
  sayOpen(element);
}

/**
 * @template {new (...args: any[]) => any} T
 * @param {T} Base a Handlebars application
 */
export const RedrawsParts = (Base) =>
  class extends Base {
    /** Whether the first part holds the places of the others, none of them at times; else the parts stand side by side. */
    static FRAMED = true;

    /** @type {WeakMap<HTMLElement, Drawn>} what each part in the page was drawn as, before anything else touched it */
    #drawn = new WeakMap();

    /** @type {Keys|null} the button the keys were on as a redraw took it away */
    #keys = null;

    async _postRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._postRender(context, options);
      const keys = this.#keys;
      this.#keys = null;
      // Foundry finds a button again only by its id, and none in a part whose frame is new
      if (!keys || keys.content.ownerDocument.activeElement !== keys.content.ownerDocument.body) return;
      fieldAt(keys.content, keys.place)?.focus();
    }

    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      // Foundry's tabs answer the mouse alone
      this.element.addEventListener("keydown", (/** @type {KeyboardEvent} */ event) => {
        const tab = /** @type {HTMLElement} */ (event.target);
        if (!["Enter", " "].includes(event.key) || !tab.matches("[role=tab]")) return;
        event.preventDefault();
        event.stopPropagation();
        tab.click();
      });
    }

    changeTab(/** @type {any[]} */ ...asked) {
      super.changeTab(...asked);
      sayOpen(this.element);
    }

    _replaceHTML(/** @type {Record<string, HTMLElement>} */ result, /** @type {HTMLElement} */ content, /** @type {any} */ options) {
      const parts = /** @type {any} */ (this.constructor).PARTS;
      const first = Object.keys(parts)[0];
      const find = (/** @type {HTMLElement} */ root, /** @type {string} */ id) => /** @type {HTMLElement | null} */ (root.querySelector(`[data-application-part="${id}"]`));
      /** @type {Partial<Record<string, HTMLElement>>} */
      const next = {};
      const framed = /** @type {any} */ (this.constructor).FRAMED;
      for (const [id, fresh] of Object.entries(result)) {
        const now = { inner: `${fresh.localName} ${this.isEditable} ${fresh.innerHTML}`, attributes: [...fresh.attributes].map((a) => /** @type {[string, string]} */ ([a.name, a.value])) };
        const live = find(content, id);
        // a part the frame has no place for now, as while the sheet is mini, is not drawn
        if (framed && id !== first && !find(next[first] ?? content, id)) continue;
        const was = live && this.#drawn.get(live);
        // a new frame comes with empty places: every part in it is drawn
        if (live && was?.inner === now.inner && (!framed || id === first || !next[first]) && agree(fresh, live)) {
          // its own element may have changed, as a drawer folding does: that needs no redraw
          if (JSON.stringify(was.attributes) !== JSON.stringify(now.attributes)) {
            setAttributes(live, was.attributes, now.attributes);
            this.#drawn.set(live, now);
          }
          continue;
        }
        next[id] = fresh;
        this.#drawn.set(fresh, now);
      }
      // a new frame is empty when Foundry scrolls it back: its places are filled only after
      const scrolled = Object.entries(parts).flatMap(([id, part]) => (part.scrollable ?? []).map((/** @type {string} */ at) => {
        const of = () => (at ? find(content, id)?.querySelector(at) : find(content, id));
        return { of, top: of()?.scrollTop ?? 0, left: of()?.scrollLeft ?? 0 };
      }));
      // open before they are put in: a field on a page not shown yet can't have the cursor back
      openIn(this.tabGroups, .../** @type {HTMLElement[]} */ (Object.values(next)));
      this.#keys = keysOn(content) ?? this.#keys;
      super._replaceHTML(next, content, options);
      for (const { of, top, left } of scrolled) {
        const el = of();
        if (el && (el.scrollTop !== top || el.scrollLeft !== left)) Object.assign(el, { scrollTop: top, scrollLeft: left });
      }
      options.parts = Object.keys(next);
    }
  };
