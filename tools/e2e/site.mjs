/**
 * Deletes what an import of online articles left in the world, and nothing of
 * a book's: its heroes and foes, their specials, its folders and its notes.
 * @param {import("@playwright/test").Page} gm
 * @param {string} source what the site's documents are stamped with
 */
export const clearSite = (gm, source) => gm.evaluate(async (book) => {
  const g = /** @type {any} */ (game);
  const ours = (/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === book;
  for (const kind of ["actors", "items"]) for (const d of g[kind].filter(ours)) await d.delete();
  for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === book)) await f.delete();
  await g.settings.set("sots-extras", "books", Object.fromEntries(Object.entries(g.settings.get("sots-extras", "books")).filter(([k]) => k !== book)));
  await g.settings.set("sots-extras", "readings", g.settings.get("sots-extras", "readings").filter((/** @type {any} */ r) => r[0] !== book));
}, source);
