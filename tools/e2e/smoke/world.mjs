/** What the smoke notes of the writes to its world, to say who broke a page. */

/** @typedef {import("@playwright/test").Page} Page */

/** Runs in the page: keeps the last writes to documents and who asked for them, so that a write that fails later can be told apart. */
export function watchWrites() {
  const g = /** @type {any} */ (globalThis);
  if (g.__sotsWrites) return;
  g.__sotsWrites = [];
  const KEPT = 200;
  const Base = g.foundry.abstract.Document;
  const write = Base.updateDocuments;
  Base.updateDocuments = function updateDocuments(/** @type {any[]} */ updates = [], /** @type {any} */ how = {}) {
    g.__sotsWrites.push({ ids: updates.map((u) => String(u._id)), of: `${this.documentName} in ${how.parent?.uuid ?? "the world"}`, by: String(new Error("asked").stack).split("\n").slice(2, 9).map((l) => l.trim()).join(" < ") });
    if (g.__sotsWrites.length > KEPT) g.__sotsWrites.shift();
    return write.call(this, updates, how);
  };
}

/**
 * Notes when a page breaks, and for a document that was not there any more, who wrote to it.
 * @param {Page} page
 * @param {(line: string) => void} log
 * @returns {() => void} stops it
 */
export function noteBreaks(page, log) {
  const onBreak = async (/** @type {Error} */ error) => {
    const at = new Date().toISOString();
    const id = /id \[(?<id>\w+)\] does not exist/u.exec(error.message)?.groups?.id;
    const by = id ? await page.evaluate((x) => (/** @type {any} */ (globalThis).__sotsWrites ?? []).filter((/** @type {any} */ w) => w.ids.includes(x)).map((/** @type {any} */ w) => `${w.of}: ${w.by}`), id).catch(() => []) : [];
    log(`${at} the page broke: ${error.message}${by.map((/** @type {string} */ x) => `\n    written by ${x}`).join("")}`);
  };
  page.on("pageerror", onBreak);
  return () => {
    page.off("pageerror", onBreak);
  };
}
