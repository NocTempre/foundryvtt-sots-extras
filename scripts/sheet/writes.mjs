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

const ROWS = "[data-entry], [data-clue], [data-gear], [data-pool], [data-item-id], [data-item], [data-attack], [data-asked], [data-ask], [data-round], [data-does], [data-temporary]";

/**
 * A selector that finds a field or a button again after a redraw: its own
 * attributes but its hint, inside the same row.
 * @param {HTMLElement} el
 */
function finder(el) {
  const of = (/** @type {Element} */ e, /** @type {(name: string) => boolean} */ keep) =>
    [...e.attributes].filter((a) => keep(a.name)).map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join("");
  const own = of(el, (name) => name === "name" || (name.startsWith("data-") && !name.startsWith("data-tooltip")));
  if (!own) return "";
  const row = el.closest(ROWS);
  const at = row && row !== el ? of(row, (name) => ROWS.includes(`[${name}]`)) : "";
  return `${at} ${el.localName}${own}`.trim();
}

/**
 * Where a field or a button stands: what finds it, and which of those it is where its row has no name of its own.
 * @param {HTMLElement} root
 * @param {HTMLElement} el
 */
export function placeOf(root, el) {
  const at = finder(el);
  return at ? { at, nth: [...root.querySelectorAll(at)].indexOf(el) } : null;
}

/**
 * @param {HTMLElement} root
 * @param {{at: string, nth: number}} place
 */
export const fieldAt = (root, { at, nth }) => /** @type {HTMLInputElement | undefined} */ (root.querySelectorAll(at)[nth]);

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
 * Whether nobody typed in a form's field, by its name, since it was drawn.
 * @param {HTMLFormElement} form
 * @param {string} name
 * @param {Event} event what the form is submitted for: the field it comes from was typed in, though it says again what it was drawn with
 */
export const isAsDrawn = (form, name, event) => /** @type {Element|null} */ (event.target)?.getAttribute("name") !== name && untouched(/** @type {any} */ (form.elements.namedItem(name)));

/**
 * What a submitted sheet says, without what nobody filled in: Foundry submits
 * every field of a form, so typing a name would also write each field's empty
 * box or first choice into a document that never had one, and what a field was
 * drawn with over a value saved since.
 * @param {HTMLFormElement} form
 * @param {any} data the form's values, nested
 * @param {Event} event
 * @returns {any}
 */
export const saidOnly = (form, data, event) => foundry.utils.expandObject(Object.fromEntries(Object.entries(foundry.utils.flattenObject(data)).filter(([key]) => !isAsDrawn(form, key, event))));

/** Whether what a sheet shows was deleted; a compendium's own is asked for no lookup, which finds only what is loaded. */
export const isGone = (/** @type {any} */ document) => Boolean(document?.uuid && !document.pack && !foundry.utils.fromUuidSync(document.uuid, { strict: false }));

/** @typedef {{at: string, nth: number}} Place */
/** @typedef {{typed?: Place & {value: string, start: number|null, end: number|null, live: HTMLInputElement|null}, entered?: Place & {start: number|null, end: number|null}}} Kept what a redraw keeps of the field someone is in; live: the field itself, where it holds what can't be read */

const isTextField = (/** @type {unknown} */ el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Enters a field again with what was selected in it. */
function enter(/** @type {HTMLElement} */ root, /** @type {NonNullable<Kept["entered"]>} */ entered) {
  const field = fieldAt(root, entered);
  field?.focus();
  // a number field does not say what is selected: entering one selects it all
  if (entered.start === null) field?.select();
  else field?.setSelectionRange(entered.start, entered.end);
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
    /** @type {Partial<Record<string, HTMLElement>>} the parts being put in, by id */
    #fresh = {};
    /** @type {Kept & {id: string} | null} what a new frame took with it of a field in one of its parts, by the part's id */
    #held = null;

    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      this.element.addEventListener("input", (/** @type {Event} */ event) => {
        this.#typing = event.target;
      }, true);
      this.element.addEventListener("change", (/** @type {Event} */ event) => {
        // the browser calls a field taken away changed: half a number, or an emptied box as 0, is not to be saved; nor is anything to what was deleted
        if (event.target === this.#leaving || isGone(this.document)) event.stopImmediatePropagation();
        else this.#typing = null;
      }, true);
    }

    _replaceHTML(/** @type {Record<string, HTMLElement>} */ result, /** @type {HTMLElement} */ content, /** @type {any} */ options) {
      this.#fresh = result;
      super._replaceHTML(result, content, options);
      this.#fresh = {};
      this.#held = null;
    }

    /**
     * Where a field of a part stands in the part drawn anew.
     * @param {HTMLElement} _next
     * @param {HTMLElement} prior
     * @param {HTMLElement} el
     * @returns {Place|null}
     */
    _placeIn(_next, prior, el) {
      return placeOf(prior, el);
    }

    _preSyncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._preSyncPartState(partId, next, prior, state);
      // text typed back to what it was is left without a change: only the field someone is in counts
      const el = /** @type {HTMLInputElement|null} */ (prior.querySelector(":focus"));
      const part = /** @type {HTMLElement|null|undefined} */ (el?.closest("[data-application-part]"));
      if (!el || !part || !isTextField(el)) return;
      const id = String(part.dataset.applicationPart);
      // a new frame has its parts put in after it, each with its own fields
      const drawn = part === prior ? next : next.querySelector(`[data-application-part="${id}"]`) && this.#fresh[id];
      const place = drawn && this._placeIn(drawn, part, el);
      // where the new draw has no such field, the browser's word saves what was typed
      if (!place || !fieldAt(drawn, place)) return;
      const at = { ...place, start: el.selectionStart, end: el.selectionEnd };
      /** @type {Kept} a field only entered keeps what is selected in it, so the first key typed replaces it as it would have */
      const kept = el === this.#typing ? { typed: { ...at, value: el.value, live: el.validity.badInput ? el : null } } : { entered: at };
      if (kept.typed) this.#leaving = el;
      if (part === prior) state.kept = kept;
      else this.#held = { ...kept, id };
    }

    _syncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
      super._syncPartState(partId, next, prior, state);
      const { typed, entered } = /** @type {Kept} */ ((this.#held?.id === partId ? this.#held : state.kept) ?? {});
      if (entered) enter(next, entered);
      if (typed) this.#putBack(next, typed);
    }

    /** Puts half typed text in the field that took its field's place. */
    #putBack(/** @type {HTMLElement} */ next, /** @type {NonNullable<Kept["typed"]>} */ typed) {
      let el = fieldAt(next, typed);
      if (!el) return;
      if (typed.live) {
        // the start of a number, such as its minus, can't be read or written: the field goes on itself
        for (const { name, value } of el.attributes) if (typed.live.getAttribute(name) !== value) typed.live.setAttribute(name, value);
        el.replaceWith(typed.live);
        el = typed.live;
        this.#leaving = null;
      } else el.value = typed.value;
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
 * through its pool, and go back out of it where the system fails or refuses.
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
  // the system has put back what it took: only what passed through is left to take out
  const takeOut = () => item.update({ "system.pool": Number(item.system.pool) - lent });
  try {
    if ((await run()) === false) await takeOut();
  } catch (error) {
    await takeOut();
    throw error;
  }
}
