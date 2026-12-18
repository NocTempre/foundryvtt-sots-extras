/**
 * What a seat cannot read: each selector's element is checked where it stands
 * on the page. It is cut short when it, or a box inside it, hides overflowing
 * content without scrolling, or when a box around it that does not scroll cuts
 * it off; it is covered when something else is drawn over its middle. A spec
 * asserts the list is empty, so a layout that squeezes a panel fails the run
 * instead of passing with the panel unreadable.
 */

/**
 * @param {import("@playwright/test").Page} page
 * @param {string[]} selectors
 * @returns {Promise<string[]>}
 */
export function unreadable(page, selectors) {
  return page.evaluate((list) => {
    const hides = (/** @type {string} */ v) => v === "hidden" || v === "clip";
    /** @type {string[]} */
    const problems = [];
    for (const sel of list) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        for (const box of [el, ...el.querySelectorAll("*")]) {
          const s = getComputedStyle(box);
          if (s.display === "none" || s.visibility === "hidden") continue;
          if (["hidden", "clip"].includes(s.overflowY) && box.scrollHeight > box.clientHeight + 2) problems.push(`${sel}: ${box.className || box.tagName} cut short (${box.scrollHeight} > ${box.clientHeight})`);
        }
        // a box that scrolls may hold it out of view: it is still there to read; one that only hides cuts it off
        let scrolled = false;
        for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
          const s = getComputedStyle(up);
          const u = up.getBoundingClientRect();
          const outY = r.top < u.top - 1 || r.bottom > u.bottom + 1;
          if (outY && hides(s.overflowY)) problems.push(`${sel}: cut off by ${up.className || up.tagName}`);
          else if (outY && s.overflowY !== "visible") scrolled = true;
          if ((r.left < u.left - 1 || r.right > u.right + 1) && hides(s.overflowX)) problems.push(`${sel}: cut off by ${up.className || up.tagName}`);
        }
        if (scrolled) continue;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit && !el.contains(hit)) problems.push(`${sel}: covered by ${hit.closest("[id]")?.id || hit.className || hit.tagName}`);
      }
    }
    return problems;
  }, selectors);
}
