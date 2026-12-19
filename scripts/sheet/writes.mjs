/**
 * Keeps quick work from losing anything: changes to one list are saved one at
 * a time, and text half typed on a sheet outlives a redraw.
 */

/** @type {WeakMap<object, Promise<unknown>>} the last change to each thing, done or on its way */
const last = new WeakMap();

/**
 * Runs a change after the ones before it on the same thing are saved, so what
 * it reads is never older than what they wrote.
 * @template T
 * @param {object} on the document or list changed
 * @param {() => T | Promise<T>} change reads, then writes
 * @returns {Promise<T>}
 */
export function inTurn(on, change) {
  const done = (last.get(on) ?? Promise.resolve()).then(change);
  last.set(on, done.catch(() => {}));
  return done;
}

const ROWS = "[data-entry], [data-gear], [data-pool], [data-item-id], [data-attack]";

/**
 * A selector that finds a field again after a redraw: its own attributes,
 * inside the same row.
 * @param {HTMLInputElement | HTMLTextAreaElement} el
 */
function finder(el) {
  const of = (/** @type {Element} */ e, /** @type {(name: string) => boolean} */ keep) =>
    [...e.attributes].filter((a) => keep(a.name)).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join("");
  const own = of(el, (name) => name === "name" || name.startsWith("data-"));
  if (!own) return "";
  const row = el.closest(ROWS);
  const at = row && row !== el ? of(row, (name) => ROWS.includes(`[${name}]`)) : "";
  return `${at} ${el.localName}${own}`.trim();
}

/**
 * A sheet that redraws while someone types puts the text back, with the
 * cursor, and saves it when they leave the field. Foundry keeps only the focus.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
export const KeepsTyping = (Base) =>
  class extends Base {
    /** @type {EventTarget | null} the field with text not yet saved */
    #typing = null;

    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      this.element.addEventListener("input", (/** @type {Event} */ event) => { this.#typing = event.target; }, true);
      this.element.addEventListener("change", () => { this.#typing = null; }, true);
    }

    _preSyncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._preSyncPartState(partId, next, prior, state);
      const el = this.#typing;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !prior.contains(el) || !el.matches(":focus")) return;
      const at = finder(el);
      if (at) state.typed = { at, value: el.value, start: el.selectionStart, end: el.selectionEnd };
    }

    _syncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._syncPartState(partId, next, prior, state);
      const { typed } = state;
      const el = /** @type {HTMLInputElement | null} */ (typed && next.querySelector(typed.at));
      if (!el) return;
      el.value = typed.value;
      el.focus();
      // a number field has no cursor to set
      if (typed.start !== null) el.setSelectionRange(typed.start, typed.end);
      this.#typing = el;
      // the browser sees no change in a field filled by code, so leaving it says so
      el.addEventListener("blur", () => {
        if (this.#typing === el) el.dispatchEvent(new Event("change", { bubbles: true }));
      }, { once: true });
    }
  };
