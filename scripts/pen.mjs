/**
 * The edit pen of the windows that have no switch of their own to keep: an
 * item's, and a journal's, which Foundry makes. Something only just made opens with it on, ready to be filled in.
 */
import { WithPen } from "./frame.mjs";

/** How long something counts as just made, in milliseconds. */
const NEW_FOR = 10_000;

/** Whether this user has only just made something. */
export const justMade = (/** @type {any} */ doc) => doc._stats?.lastModifiedBy === game.user?.id && Number(game.time?.serverTime) - doc._stats.createdTime < NEW_FOR;

/** @this {any} */
async function turnPen() {
  this.pen = !this.pen;
  await this.render();
}

/**
 * An item's window with the pen.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
export const WithItemPen = (Base) =>
  class extends WithPen(Base, "editItem") {
    static DEFAULT_OPTIONS = /** @type {any} */ ({ actions: { editItem: turnPen } });

    /** Whether the pen is on. */
    pen = false;

    /** Whether what the window shows may be changed here now. */
    get editing() {
      return Boolean(this.mayEdit && this.pen);
    }

    /** Each opening starts anew. */
    _configureRenderOptions(/** @type {any} */ options) {
      if (options.isFirstRender) this.pen = justMade(this.document);
      super._configureRenderOptions(options);
    }
  };
