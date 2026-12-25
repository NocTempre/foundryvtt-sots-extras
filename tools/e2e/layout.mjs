/**
 * What a seat cannot read: each selector's element is checked where it stands
 * on the page. It is cut short when it, or a box inside it, hides overflowing
 * content without scrolling, or when a box around it that does not scroll cuts
 * it off; it is covered when something else is drawn over its middle or a corner. A spec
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
        // what shows of it: no further than the box it scrolls in, so a box around both is held to that much
        let { top, bottom } = r;
        for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
          const s = getComputedStyle(up);
          const u = up.getBoundingClientRect();
          const outY = top < u.top - 1 || bottom > u.bottom + 1;
          if (outY && hides(s.overflowY)) problems.push(`${sel}: cut off by ${up.className || up.tagName}`);
          else if (outY && s.overflowY !== "visible") {
            scrolled = true;
            top = Math.min(Math.max(top, u.top), u.bottom);
            bottom = Math.max(Math.min(bottom, u.bottom), u.top);
          }
          if ((r.left < u.left - 1 || r.right > u.right + 1) && hides(s.overflowX)) problems.push(`${sel}: cut off by ${up.className || up.tagName}`);
        }
        if (scrolled) continue;
        // its middle and just inside each corner: a panel half under another is as unreadable as one wholly under
        const inset = 6;
        for (const [x, y] of [[r.left + r.width / 2, r.top + r.height / 2], [r.left + inset, r.top + inset], [r.right - inset, r.top + inset], [r.left + inset, r.bottom - inset], [r.right - inset, r.bottom - inset]]) {
          const hit = document.elementFromPoint(x, y);
          // Foundry's chat pop-ups float over the screen by design, as over the canvas, and fade
          if (hit && !el.contains(hit) && !hit.closest("#chat-notifications")) {
            problems.push(`${sel}: covered by ${hit.closest("[id]")?.id || hit.className || hit.tagName}`);
            break;
          }
        }
      }
    }
    return problems;
  }, selectors);
}

/**
 * What stands over a portrait on the scene screen's cards or a range map's coins, by class: nothing should.
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<string[]>}
 */
export const onFaces = (page) =>
  page.locator(".sots-screen-face, .sots-range-coin .sots-carousel-face").evaluateAll((faces) => faces.flatMap((face) => {
    const at = face.getBoundingClientRect();
    const card = face.closest(".sots-screen-tile, .sots-range-unit");
    // a group's coins overlap each other, never what stands with them
    return [...(card?.querySelectorAll("button, i, b, [role=img], .sots-carousel-ward, .sots-range-effects") ?? [])].filter((el) => {
      const r = el.getBoundingClientRect();
      return !face.contains(el) && !el.contains(face) && r.width > 0 && r.left < at.right - 1 && r.right > at.left + 1 && r.top < at.bottom - 1 && r.bottom > at.top + 1;
    }).map((el) => `${el.className} on ${card?.textContent.trim().slice(0, 20)}`);
  }));
