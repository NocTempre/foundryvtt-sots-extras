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
 * Whether a field still says what the sheet was drawn with.
 * @param {Element | RadioNodeList | null} field
 */
function untouched(field) {
  const all = field instanceof RadioNodeList ? [...field] : [field];
  return all.every((el) => {
    if (el instanceof HTMLSelectElement) {
      const drawn = [...el.options].filter((o) => o.defaultSelected);
      return el.multiple ? [...el.options].every((o) => o.selected === o.defaultSelected) : el.selectedIndex === (drawn.at(-1)?.index ?? 0);
    }
    if (el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type)) return el.checked === el.defaultChecked;
    return (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.value === el.defaultValue;
  });
}

/**
 * What a submitted sheet says, without what nobody filled in: Foundry submits
 * every field of a form, so typing a name would also write each field's empty
 * box or first choice into a document that never had one.
 * @param {any} document
 * @param {HTMLFormElement} form
 * @param {any} data the form's values, nested
 * @returns {any}
 */
export function saidOnly(document, form, data) {
  const said = Object.entries(foundry.utils.flattenObject(data)).filter(([key]) => foundry.utils.getProperty(document, key) !== undefined || !untouched(/** @type {any} */ (form.elements.namedItem(key))));
  return foundry.utils.expandObject(Object.fromEntries(said));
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
      // text typed back to what it was is left without a change: only the field someone is in counts
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.matches(":focus")) {
        if (!prior.contains(el)) return;
        const at = finder(el);
        if (at) state.typed = { at, value: el.value, start: el.selectionStart, end: el.selectionEnd };
        return;
      }
      // a field only entered keeps what is selected in it, so the first key typed replaces it as it would have
      const entered = prior.querySelector(":focus");
      if (!(entered instanceof HTMLInputElement || entered instanceof HTMLTextAreaElement)) return;
      const at = finder(entered);
      if (at) state.entered = { at, start: entered.selectionStart, end: entered.selectionEnd };
    }

    _syncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._syncPartState(partId, next, prior, state);
      const { typed, entered } = state;
      if (entered) {
        const field = /** @type {HTMLInputElement | null} */ (next.querySelector(entered.at));
        field?.focus();
        // a number field does not say what is selected: entering one selects it all
        if (entered.start === null) field?.select();
        else field?.setSelectionRange(entered.start, entered.end);
        return;
      }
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
