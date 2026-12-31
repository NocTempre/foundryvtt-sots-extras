/** What becomes of a window whose browser window, detached by Foundry, was closed. */

const isGone = (/** @type {Document} */ page) => page.defaultView?.closed !== false;

/**
 * Whether the browser window an application was detached into is closed, as it
 * is by the time Foundry closes what was in it, a second later. The
 * application can't stay in it then, whatever its user answers: it closes, and
 * opens again in the game, before it asks.
 */
export function isWindowGone(/** @type {any} */ app) {
  const page = /** @type {Document|undefined} */ (app.element?.ownerDocument);
  return Boolean(page && isGone(page));
}

/**
 * A window that closes also where its browser window was closed while it was
 * still loading: Foundry then moves it there all the same, and hears of nothing.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
export const ClosesWithWindow = (Base) =>
  class extends Base {
    _onDetach(/** @type {Document} */ from, /** @type {Document} */ to) {
      super._onDetach(from, to);
      if (isGone(to)) void this.close();
    }
  };
