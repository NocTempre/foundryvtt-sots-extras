/**
 * What the GM has typed in a Scene's settings outlives a redraw. Foundry
 * draws the open settings again whenever the Scene is written, by whatever
 * tool, and takes our fields with it: once one is touched, the same ones go
 * back in, until the settings are saved or closed.
 */

/** The fields that wait for a save. What the scene holds is written at once, so it is always drawn anew. */
const WAIT = ".sots-scene-scar, .sots-scene-fields, .sots-scene-picture";

/** @typedef {{sets: HTMLElement[], at: HTMLElement|null}} Typed at: the field the GM is in */
/** @type {WeakMap<HTMLElement, Typed>} by the settings' window */
const typed = new WeakMap();

/**
 * Watches a settings window for a touch of our fields.
 * @param {HTMLElement} element
 * @returns {Typed}
 */
function watch(element) {
  /** @type {Typed} */
  const kept = { sets: [], at: null };
  const touch = (/** @type {Event} */ event) => {
    if (/** @type {HTMLElement} */ (event.target).closest(WAIT)) kept.sets = [...element.querySelectorAll(WAIT)].map((x) => /** @type {HTMLElement} */ (x));
  };
  // before the field's own listeners, one of which may take the row it is in away
  for (const type of ["input", "change", "click"]) element.addEventListener(type, touch, true);
  element.addEventListener("focusin", (event) => {
    kept.at = /** @type {HTMLElement} */ (event.target);
  });
  // a field that loses the focus because it was drawn over is still the one the GM is in, also once it is back
  element.addEventListener("focusout", (event) => {
    queueMicrotask(() => {
      const el = /** @type {HTMLElement} */ (event.target);
      if (el.isConnected && kept.at === el && el.ownerDocument.activeElement !== el) kept.at = null;
    });
  });
  typed.set(element, kept);
  return kept;
}

/**
 * Gives the keys to the new drawing of a field that had them with nothing typed in it yet; it shows what the scene holds now.
 * @param {HTMLElement} element
 * @param {HTMLElement} at
 */
function followOn(element, at) {
  const { ownerDocument: page } = element;
  const name = at.getAttribute("name");
  // Foundry finds its own fields again itself
  if (!name || page.activeElement !== page.body) return;
  /** @type {HTMLElement|null} */ (element.querySelector(`[name="${CSS.escape(name)}"]`))?.focus();
}

/**
 * Puts touched fields back where the redraw took them from.
 * @param {HTMLElement} element
 */
function putBack(element) {
  const { sets, at } = typed.get(element) ?? watch(element);
  const gone = sets.filter((x) => !x.isConnected);
  if (!gone.length) {
    // the fields are drawn by the hooks after this one
    if (at && !at.isConnected) {
      queueMicrotask(() => {
        followOn(element, at);
      });
    }
    return;
  }
  (element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form") ?? element).append(...gone);
  if (at && gone.some((x) => x.contains(at))) at.focus();
}

/** Registered before the hooks that draw the fields: each leaves what is there already. */
export function registerUnsaved() {
  Hooks.on("renderSceneConfig", (/** @type {any} */ _app, /** @type {HTMLElement} */ element) => {
    putBack(element);
  });
  Hooks.on("closeSceneConfig", (/** @type {any} */ app) => typed.delete(app.element));
}
