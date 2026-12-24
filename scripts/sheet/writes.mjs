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
  last.set(on, done.catch(() => undefined));
  return done;
}

const ROWS = "[data-entry], [data-gear], [data-pool], [data-item-id], [data-item], [data-attack], [data-question], [data-ask], [data-round], [data-does], [data-temporary]";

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
 * Where a field stands: what finds it, and which of those it is where its row has no name of its own.
 * @param {HTMLElement} root
 * @param {HTMLInputElement | HTMLTextAreaElement} el
 */
function placeOf(root, el) {
  const at = finder(el);
  return at ? { at, nth: [...root.querySelectorAll(at)].indexOf(el) } : null;
}

/**
 * @param {HTMLElement} root
 * @param {{at: string, nth: number}} place
 */
const fieldAt = (root, { at, nth }) => /** @type {HTMLInputElement | undefined} */ (root.querySelectorAll(at)[nth]);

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
    /** @type {EventTarget | null} the field a redraw takes away with text half typed in it, which its next one holds */
    #leaving = null;

    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      this.element.addEventListener("input", (/** @type {Event} */ event) => {
        this.#typing = event.target;
      }, true);
      this.element.addEventListener("change", (/** @type {Event} */ event) => {
        // the browser calls a field taken away changed: half a number, or an emptied box as 0, is not to be saved
        if (event.target === this.#leaving) event.stopImmediatePropagation();
        else this.#typing = null;
      }, true);
    }

    _preSyncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._preSyncPartState(partId, next, prior, state);
      const el = this.#typing;
      // text typed back to what it was is left without a change: only the field someone is in counts
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.matches(":focus")) {
        if (!prior.contains(el)) return;
        const place = placeOf(prior, el);
        if (!place) return;
        state.typed = { ...place, value: el.value, start: el.selectionStart, end: el.selectionEnd };
        // where the new draw has no such field, the browser's word saves what was typed
        if (fieldAt(next, place)) this.#leaving = el;
        return;
      }
      // a field only entered keeps what is selected in it, so the first key typed replaces it as it would have
      const entered = prior.querySelector(":focus");
      if (!(entered instanceof HTMLInputElement || entered instanceof HTMLTextAreaElement)) return;
      const place = placeOf(prior, entered);
      if (place) state.entered = { ...place, start: entered.selectionStart, end: entered.selectionEnd };
    }

    _syncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._syncPartState(partId, next, prior, state);
      const { typed, entered } = state;
      if (entered) {
        const field = fieldAt(next, entered);
        field?.focus();
        // a number field does not say what is selected: entering one selects it all
        if (entered.start === null) field?.select();
        else field?.setSelectionRange(entered.start, entered.end);
        return;
      }
      const el = typed && fieldAt(next, typed);
      if (!el) return;
      el.value = typed.value;
      el.focus();
      // a number field has no cursor to set
      if (typed.start !== null) el.setSelectionRange(typed.start, typed.end);
      this.#typing = el;
      // the browser sees no change in a field filled by code, so leaving it says so
      el.addEventListener("blur", () => {
        if (this.#typing === el && this.#leaving !== el) el.dispatchEvent(new Event("change", { bubbles: true }));
      }, { once: true });
    }
  };

/** What an update gives a key that is to go from the document. */
export const removal = () => new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();

/**
 * Takes away the page a sheet's document names, for a sheet's actions.
 * @this {any}
 */
export async function clearRef() {
  if (this.isEditable) await this.document.update({ "system.ref": "" });
}

/**
 * Lets the system spend points that are not the ability's own: they pass
 * through its pool, and go back out of it where the system fails.
 * @param {any} item
 * @param {number} lent
 * @param {() => Promise<unknown>} run
 */
export async function lending(item, lent, run) {
  if (!lent) {
    await run();
    return;
  }
  await item.update({ "system.pool": Number(item.system.pool) + lent });
  try {
    await run();
  } catch (error) {
    // the system has put back what it took: only what passed through is left to take out
    await item.update({ "system.pool": Number(item.system.pool) - lent });
    throw error;
  }
}

/**
 * A window whose changes wait for its Save button asks before its user closes
 * it on them. It says how many there are in `unsaved`; one closed by the code
 * that opened it is not asked about.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
export const AsksToClose = (Base) =>
  class extends Base {
    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      this.element.querySelector(":scope > .window-header [data-action=close]")?.addEventListener("click", (/** @type {Event} */ event) => {
        if (!this.unsaved) return;
        event.stopPropagation();
        void this.close({ closeKey: true });
      });
    }

    /** Foundry's Escape key says it is one. */
    async close(/** @type {any} */ options = {}) {
      const say = (/** @type {string} */ key) => game.i18n?.localize(`SOTS-EXTRAS.Frame.${key}`) ?? "";
      if (options.closeKey && this.unsaved && !(await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: say("Leave") }, content: `<p>${say("LeaveSure")}</p>`, rejectClose: false })))) return this;
      return super.close(options);
    }
  };
