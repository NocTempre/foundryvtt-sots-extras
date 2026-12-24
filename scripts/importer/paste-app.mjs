const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** A window something copied off the web is pasted in and checked. */
export class PasteApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("input", (/** @type {Event} */ event) => {
      this.changed(/** @type {HTMLInputElement} */ (event.target));
    });
  }

  /**
   * What was pasted, ticked or typed.
   * @param {HTMLInputElement} _field
   */
  changed(_field) {
    throw new Error("each window takes its own fields");
  }
}
