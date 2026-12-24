/**
 * A curse's own window, which is GUMSHOE's, as a player sees it: without what
 * the GM has not shown them (afflictions.mjs). The window draws its fields
 * itself, each under a label with its name as the title, so a style of the
 * window's own hides them.
 */
import { hiddenFields } from "./afflictions.mjs";

/** The fields of the curses, as the GM names them in the system's settings. */
const named = (/** @type {string} */ id) => String(/** @type {any} */ (game.settings)?.get("investigator", "equipmentCategories")?.curse?.fields?.[id]?.name ?? "");

/** Hides the fields whenever an item's window is drawn. */
export function registerCurseWindow() {
  Hooks.on(/** @type {any} */ ("renderItemSheetV2"), (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    if (game.user?.isGM) return;
    const labels = hiddenFields(app.document).map(named).filter(Boolean).map((name) => `#${CSS.escape(element.id)} label[title="${CSS.escape(name)}"]`);
    const old = element.querySelector("style[data-sots-hides]");
    if (!labels.length) {
      old?.remove();
      return;
    }
    const style = old ?? element.ownerDocument.createElement("style");
    style.setAttribute("data-sots-hides", "");
    style.textContent = `${labels.flatMap((l) => [l, `${l} + div`]).join(", ")} { display: none !important; }`;
    if (!old) element.append(style);
  });
}
