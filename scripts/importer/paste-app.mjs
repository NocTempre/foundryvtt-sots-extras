import { words } from "../text.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const t = words("WebTools");

/** Whether an input put a whole text in its field, not one more key of it. */
export const isPaste = (/** @type {Event} */ event) => !(event instanceof InputEvent) || ["", "insertFromPaste", "insertFromDrop"].includes(event.inputType);

/** A window something copied off the web is pasted in: a paste is taken at once, a text typed by hand when its button is pressed. */
export class PasteApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = { actions: { take: PasteApp.#onTake } };

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("input", (/** @type {Event} */ event) => {
      const field = /** @type {HTMLInputElement} */ (event.target);
      if (field.name !== "pasted") this.changed(field);
      else if (isPaste(event)) this.take(field.value);
      else this.element.querySelector("[data-action=take]")?.toggleAttribute("hidden", !field.value.trim());
    });
  }

  /**
   * The text that was pasted.
   * @param {string} _text
   */
  take(_text) {
    throw new Error("each window reads its own text");
  }

  /**
   * What was ticked or typed anywhere else.
   * @param {HTMLInputElement} _field
   */
  changed(_field) {
    // nothing else to take, unless a window says so
  }

  /** Says in the window why nothing came of a text, and marks the text so that the next paste replaces it. */
  refuse(/** @type {string} */ why) {
    const note = /** @type {HTMLElement|null} */ (this.element.querySelector("[role=status]"));
    if (note) [note.textContent, note.hidden] = [t(why), false];
    // the window grows by it, so that its buttons stay in sight
    this.setPosition({ height: "auto" });
    /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("[name=pasted]"))?.select();
  }

  /** @this {PasteApp} */
  static #onTake() {
    this.take(/** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("[name=pasted]"))?.value ?? "");
  }
}
