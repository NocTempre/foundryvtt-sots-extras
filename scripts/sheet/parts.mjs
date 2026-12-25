/**
 * Redraws only what changed. A window's first part is its frame, with an
 * empty element marked `data-application-part` where each of its other parts
 * goes. Foundry draws every part on a render; the ones that came out as they
 * already stand are left alone in the page, with their focus, their scroll
 * and whatever is half typed in them.
 */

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

/** Gives an element these attributes, and no other it was drawn with. */
function setAttributes(/** @type {HTMLElement} */ el, /** @type {[string, string][]} */ was, /** @type {[string, string][]} */ now) {
  const names = new Set(now.map(([name]) => name));
  for (const [name] of was) if (!names.has(name)) el.removeAttribute(name);
  for (const [name, value] of now) el.setAttribute(name, value);
}

/**
 * @template {new (...args: any[]) => any} T
 * @param {T} Base a Handlebars application
 */
export const RedrawsParts = (Base) =>
  class extends Base {
    /** @type {WeakMap<HTMLElement, Drawn>} what each part in the page was drawn as, before anything else touched it */
    #drawn = new WeakMap();

    _replaceHTML(/** @type {Record<string, HTMLElement>} */ result, /** @type {HTMLElement} */ content, /** @type {any} */ options) {
      const parts = /** @type {any} */ (this.constructor).PARTS;
      const first = Object.keys(parts)[0];
      const find = (/** @type {HTMLElement} */ root, /** @type {string} */ id) => /** @type {HTMLElement | null} */ (root.querySelector(`[data-application-part="${id}"]`));
      /** @type {Partial<Record<string, HTMLElement>>} */
      const next = {};
      for (const [id, fresh] of Object.entries(result)) {
        const now = { inner: `${fresh.localName} ${this.isEditable} ${fresh.innerHTML}`, attributes: [...fresh.attributes].map((a) => /** @type {[string, string]} */ ([a.name, a.value])) };
        const live = find(content, id);
        // a part the frame has no place for now, as while the sheet is mini, is not drawn
        if (id !== first && !find(next[first] ?? content, id)) continue;
        const was = live && this.#drawn.get(live);
        // a new frame comes with empty places: every part in it is drawn
        if (live && was?.inner === now.inner && (id === first || !next[first]) && agree(fresh, live)) {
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
      super._replaceHTML(next, content, options);
      for (const { of, top, left } of scrolled) {
        const el = of();
        if (el && (el.scrollTop !== top || el.scrollLeft !== left)) Object.assign(el, { scrollTop: top, scrollLeft: left });
      }
      options.parts = Object.keys(next);
    }
  };
