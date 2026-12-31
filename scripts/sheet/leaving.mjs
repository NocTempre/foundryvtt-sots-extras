/** What a window does when its user leaves it with changes not saved. */

/** Asks whether changes not saved may be lost. */
export function mayLeave() {
  const say = (/** @type {string} */ key) => game.i18n?.localize(`SOTS-EXTRAS.Frame.${key}`) ?? "";
  return foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: say("Leave") }, content: `<p>${say("LeaveSure")}</p>`, rejectClose: false }));
}

/** @type {WeakSet<Window>} the detached browser windows that are closing or gone */
const going = new WeakSet();
Hooks.on("openDetachedWindow", (/** @type {string} */ _id, /** @type {Window} */ win) => {
  // a window opened under the same name again is the same object
  going.delete(win);
  // before Foundry's own listener, which closes the sheets in it
  win.addEventListener("pagehide", () => {
    going.add(win);
  }, { capture: true });
});

/**
 * Whether the browser window an application was detached into is closed. The
 * application can't stay in it then, whatever its user answers: it closes, and
 * opens again in the game, before it asks.
 */
export function isWindowGone(/** @type {any} */ app) {
  const page = /** @type {Document|undefined} */ (app.element?.ownerDocument);
  if (!page || page === document) return false;
  const win = page.defaultView;
  return !win || win.closed || going.has(win);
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

    /** Foundry's Escape key says it is one; of a browser window that was closed, nothing does. */
    async close(/** @type {any} */ options = {}) {
      const gone = isWindowGone(this);
      if (!(options.closeKey || gone) || !this.unsaved) return super.close(options);
      if (gone) {
        await super.close(options);
        await this.render({ force: true });
      }
      if (!(await mayLeave())) return this;
      return super.close(options);
    }
  };
