/** What a window does when its user leaves it with changes not saved. */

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
