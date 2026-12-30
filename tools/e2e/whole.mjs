/** Whether a window's page stands whole, for the specs that ask it. */

/**
 * What keeps the page a window shows from standing whole: a part that scrolls
 * or is cut off though it is no list with no natural end, a list inside
 * another, and what stands over the tabs besides the picture, the name and
 * the figures used in play.
 * @param {Element} el
 */
export function notWhole(el) {
  const content = /** @type {HTMLElement} */ (el.querySelector(":scope > .window-content"));
  const says = (/** @type {Element} */ at) => `${at.tagName.toLowerCase()}.${at.className}`;
  const all = [content, ...content.querySelectorAll("*")].filter((at) => at.checkVisibility());
  const boxes = all.filter((at) => !at.matches("textarea, select, input, img, svg, svg *") && at.clientHeight > 0 && getComputedStyle(at).overflowY !== "visible");
  const lists = all.filter((at) => at.matches("[data-endless]"));
  const cut = boxes.filter((at) => !at.closest("[data-endless]") && getComputedStyle(at).textOverflow !== "ellipsis" && at.scrollHeight > at.clientHeight + 2);
  const nested = lists.filter((at) => at.parentElement?.closest("[data-endless]") && at.scrollHeight > at.clientHeight + 2);
  const tabs = all.find((at) => at.matches(".sots-tabs:not(.is-side)"))?.getBoundingClientRect();
  const over = tabs ? all.filter((at) => at.matches("button, input, select, textarea, p, small") && at.getBoundingClientRect().bottom <= tabs.top && !at.closest(".sots-tracks, .sots-statbox")) : [];
  return [...cut.map((at) => `${says(at)} hides ${at.scrollHeight - at.clientHeight}`), ...nested.map((at) => `${says(at)} scrolls in another list`), ...over.map((at) => `${says(at)} stands over the tabs`)];
}

/**
 * The words and icons in a window that are hard to read on what is behind them.
 * @param {Element} el
 */
export function hardToRead(el) {
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const light = (/** @type {string[]} */ layers) => {
    if (!canvas) return 0;
    for (const color of layers) {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    }
    const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.040_45 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** @type {string[]} */
  const out = [];
  for (const at of /** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll("*"))) {
    const icon = at.matches("i[class*=fa-], .icon, .inline-control");
    const says = at instanceof HTMLInputElement ? at.value : [...at.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent?.trim()).join("");
    if ((!icon && !says) || !at.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || at.matches(":disabled, :disabled *, input[type=color]")) continue;
    const { color, fontSize } = getComputedStyle(at);
    const behind = ["white"];
    for (let up = /** @type {Element|null} */ (at); up; up = up === el ? null : up.parentElement) behind.splice(1, 0, getComputedStyle(up).backgroundColor);
    const [x, y] = [light([...behind, color]), light(behind)];
    const reads = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    // the game's name in the Style window's preview is its wordmark, in the book's own colour: seen, as an icon is
    if (reads < (icon || at.matches(".sots-style-title") || Number.parseFloat(fontSize) >= 24 ? 3 : 4.5)) out.push(`${at.tagName.toLowerCase()}.${at.className} "${says.slice(0, 20)}" ${reads.toFixed(1)}`);
  }
  return [...new Set(out)];
}
