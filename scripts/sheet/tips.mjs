/**
 * Tooltips for printed labels: each names its field and the page it is
 * printed on, never the rule behind it (docs/IP.md). A label that already has
 * a tooltip keeps it.
 */
const LABELS = ".sots-label, .sots-banner, .sots-boxtitle, .sots-grouptitle, .sots-name, .sots-talent, .sots-mini";

/**
 * @param {HTMLElement} root
 * @param {string} page
 */
export function labelTips(root, page) {
  for (const el of root.querySelectorAll(LABELS)) {
    const name = el.textContent?.trim();
    if (!name || el.hasAttribute("data-tooltip")) continue;
    el.setAttribute("data-tooltip", game.i18n?.format("SOTS-EXTRAS.Sheet.FieldTip", { name, page }) ?? `${name} (${page})`);
  }
}
