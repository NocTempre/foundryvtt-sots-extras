/**
 * How a window stands on the page: its frame, its title bar's buttons, what
 * scrolls in it, what is cut off, how long its lines are, and how it takes
 * being made narrow. The windows' spec holds every window to the style guide's
 * numbers by it.
 */

/** @typedef {{what: string, hidden: number, controls: number}} Scroll what: the box; hidden: pixels out of view; controls: how many buttons and fields are among them */
/**
 * @typedef {object} Frame
 * @property {string} id
 * @property {string[]} classes
 * @property {string} title
 * @property {{x: number, y: number, w: number, h: number}} box
 * @property {boolean} fits whether all of it is on the screen
 * @property {boolean} resizable
 * @property {Record<string, string|number>} head the title bar's look
 * @property {{name: string, x: number, w: number, h: number}[]} buttons the title bar's, left to right; x: from its right edge
 * @property {Scroll[]} down boxes that scroll down
 * @property {Scroll[]} across boxes that scroll sideways
 * @property {string[]} cut words or boxes cut off with no way to reach them
 * @property {{text: string, chars: number}[]} long the paragraphs with the longest lines
 * @property {{name: string, w: number, h: number}[]} small buttons and fields under 24 by 24
 * @property {{on: number, rows: number, tabs: string[], inView: boolean}[]} tabs each row of tabs
 * @property {{name: string, right: number, bottom: number, inView: boolean, filled: boolean}[]} foot the buttons at the end of a form
 */

/**
 * Measures one open window.
 * @param {import("@playwright/test").Page} page
 * @param {string} id the window's element
 * @returns {Promise<Frame|null>}
 */
export const frameOf = (page, id) => page.evaluate((of) => {
  const el = document.getElementById(of);
  if (!el) return null;
  const name = (/** @type {Element} */ e) => {
    const said = e.getAttribute("aria-label") || e.getAttribute("data-tooltip") || (e.textContent ?? "").trim().replaceAll(/\s+/gu, " ").slice(0, 40);
    return `${e.tagName.toLowerCase()}${e.getAttribute("data-action") ? `[${e.getAttribute("data-action")}]` : ""}${typeof e.className === "string" && e.className ? `.${e.className.trim().split(/\s+/u).slice(0, 2).join(".")}` : ""}${said ? ` "${said}"` : ""}`;
  };
  const seen = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  const box = el.getBoundingClientRect();
  const head = el.querySelector(":scope > .window-header");
  const content = el.querySelector(":scope > .window-content") ?? el;
  const all = [...content.querySelectorAll("*")].filter((e) => seen(e));
  const CONTROL = "button, input:not([type=hidden]), select, textarea, a[data-action], [role=button], [role=tab]";
  const scrolls = (/** @type {"Y"|"X"} */ way) => [content, ...all].filter((e) => ["auto", "scroll"].includes(getComputedStyle(e)[`overflow${way}`])).map((e) => {
    const out = way === "Y" ? e.scrollHeight - e.clientHeight : e.scrollWidth - e.clientWidth;
    const r = e.getBoundingClientRect();
    const under = [...e.querySelectorAll(CONTROL)].filter((c) => { const k = c.getBoundingClientRect(); return seen(c) && (way === "Y" ? k.bottom > r.bottom + 2 || k.top < r.top - 2 : k.right > r.right + 2); });
    return { what: name(e).split(" \"")[0] ?? "", hidden: out, controls: under.length };
  }).filter((s) => s.hidden > 2);
  const hides = (/** @type {string} */ v) => v === "hidden" || v === "clip";
  const cut = [content, ...all].filter((e) => { const s = getComputedStyle(e); return (hides(s.overflowY) && e.scrollHeight > e.clientHeight + 2) || (hides(s.overflowX) && e.scrollWidth > e.clientWidth + 2); }).map((e) => `${name(e)} (${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight})`).slice(0, 12);
  // a paragraph's longest line: its characters over the lines they take
  const long = all.filter((e) => ["P", "LI", "BLOCKQUOTE", "SMALL", "DD", "TD"].includes(e.tagName) && (e.textContent ?? "").trim().length > 60).map((e) => {
    const range = document.createRange();
    range.selectNodeContents(e);
    const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.bottom / 6)));
    const s = getComputedStyle(e);
    const probe = document.createElement("canvas").getContext("2d");
    if (probe) probe.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const wide = (probe?.measureText("the quick brown fox jumps over it all ").width ?? 1) / 38;
    const across = range.getBoundingClientRect().width;
    return { text: `${e.tagName.toLowerCase()} ${(e.textContent ?? "").trim().slice(0, 30)}`, chars: tops.size > 1 ? Math.round(across / wide) : (e.textContent ?? "").trim().length };
  }).filter((x) => x.chars > 80).sort((a, b) => b.chars - a.chars).slice(0, 5);
  const small = all.filter((e) => e.matches(CONTROL)).map((e) => { const r = e.getBoundingClientRect(); return { name: name(e), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.w < 24 || x.h < 24);
  const inside = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); const c = content.getBoundingClientRect(); return r.top >= c.top - 2 && r.bottom <= c.bottom + 2; };
  const tabs = all.filter((e) => e.matches("[role=tablist], nav.tabs, .sots-tabs")).map((e) => {
    const list = [...e.querySelectorAll("[role=tab], a[data-tab], button[data-tab]")].filter((t) => seen(t));
    return { on: list.filter((t) => t.matches(".active, [aria-selected=true]")).length, rows: new Set(list.map((t) => Math.round(t.getBoundingClientRect().top / 8))).size, tabs: list.map((t) => (t.textContent ?? "").trim()), inView: inside(e) };
  });
  const c = content.getBoundingClientRect();
  const foot = [...content.querySelectorAll(".form-footer button, footer button, [class*=foot] button, button[type=submit]")].filter((b) => seen(b)).map((b) => { const r = b.getBoundingClientRect(); const s = getComputedStyle(b); return { name: name(b), right: Math.round(c.right - r.right), bottom: Math.round(c.bottom - r.bottom), inView: inside(b), filled: !/rgba\(.*, 0\)|transparent/u.test(s.backgroundColor) }; });
  const h = head ? getComputedStyle(head) : null;
  const title = head?.querySelector(".window-title");
  const grip = el.querySelector(":scope > .window-resize-handle");
  return {
    id: of,
    classes: [...el.classList],
    title: (title?.textContent ?? "").trim(),
    box: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) },
    fits: box.top >= -1 && box.left >= -1 && box.bottom <= innerHeight + 1 && box.right <= innerWidth + 1,
    resizable: Boolean(grip && seen(grip)),
    head: h && head ? { back: h.backgroundColor, ink: h.color, high: Math.round(head.getBoundingClientRect().height), line: h.borderBottom, font: title ? getComputedStyle(title).fontFamily.slice(0, 40) : "", size: title ? getComputedStyle(title).fontSize : "", icon: head.querySelector(":scope > .window-icon")?.className ?? "", frame: getComputedStyle(el).border, corner: getComputedStyle(el).borderRadius, pad: getComputedStyle(content).padding, page: getComputedStyle(content).backgroundColor, grip: grip ? getComputedStyle(grip).color : "" } : {},
    buttons: head ? [...head.querySelectorAll("button")].filter((b) => seen(b)).map((b) => { const r = b.getBoundingClientRect(); return { name: name(b), x: Math.round(box.right - r.right), w: Math.round(r.width), h: Math.round(r.height) }; }) : [],
    down: scrolls("Y"),
    across: scrolls("X"),
    cut,
    long,
    small: small.slice(0, 8).concat(small.length > 8 ? [{ name: `and ${small.length - 8} more`, w: 0, h: 0 }] : []),
    tabs,
    foot,
  };
}, id);
