/** The quick references sorted under the buttons that open them, as the GM's rows place them. */

/** @typedef {{topic?: string|null, icon?: string|null, page?: string|null, shows?: string|null}} Place a row: the button, its icon, the page of its window, and the reference on it */
/** @typedef {{id: string, name: string, shows: string[]}} Page */
/** @typedef {{id: string, name: string, icon: string, pages: Page[]}} Topic */

/** The icon of a button whose rows name none. */
const PLAIN = "table-list";

/** A name as an id: its letters and digits, whatever the script. */
const idOf = (/** @type {string} */ name) => name.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "-");

/**
 * The buttons, each with its pages, in the order their first rows stand; a row with no button or no reference stands nowhere.
 * @param {Place[]} rows
 * @param {(id: string) => boolean} sees whether this seat has a reference
 * @param {(id: string) => string} nameOf what a page with no name of its own is called, by its reference
 * @returns {Topic[]}
 */
export function topicsOf(rows, sees, nameOf) {
  /** @type {Topic[]} */
  const topics = [];
  for (const { topic, icon, page, shows } of rows) {
    const name = (topic ?? "").trim();
    if (!name || !shows || !sees(shows)) continue;
    const id = `topic-${idOf(name)}`;
    let at = topics.find((x) => x.id === id);
    if (!at) topics.push(at = { id, name, icon: "", pages: [] });
    at.icon ||= icon ?? "";
    const called = (page ?? "").trim() || nameOf(shows);
    const on = at.pages.find((p) => p.id === idOf(called));
    if (on) on.shows.push(shows);
    else at.pages.push({ id: idOf(called), name: called, shows: [shows] });
  }
  return topics.map((x) => ({ ...x, icon: x.icon || PLAIN }));
}
