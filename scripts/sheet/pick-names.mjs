/**
 * Foundry's multi-select builds its own select inside itself, out of reach of
 * a label: each one is named by the caption written before it.
 * @param {HTMLElement} element
 */
export function namePickLists(element) {
  for (const list of element.querySelectorAll("multi-select")) {
    const caption = list.previousElementSibling?.textContent?.trim();
    if (caption) list.querySelector("select")?.setAttribute("aria-label", caption);
  }
}
