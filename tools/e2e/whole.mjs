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
  const over = tabs ? all.filter((at) => at.matches("button, input, select, textarea, p, small") && at.getBoundingClientRect().bottom <= tabs.top && !at.closest(".sots-tracks, .sots-statbox, .sots-party-shape, .sots-clue-band")) : [];
  return [...cut.map((at) => `${says(at)} hides ${at.scrollHeight - at.clientHeight}`), ...nested.map((at) => `${says(at)} scrolls in another list`), ...over.map((at) => `${says(at)} stands over the tabs`)];
}
