/** The online articles for the specs: their adventures brought in, and a cleanup. */
import { expect } from "./fixtures.mjs";
import { importTicked, lookAt, openImporter, shutImporter, tickOnly } from "./lf.mjs";

/** What the site's documents are stamped with. */
export const SITE = "web-pelgrane";
/** The articles that tell an adventure. */
const PICKED = ["article4", "article7", "article41", "article42"];

/**
 * Reads the adventures' articles and writes them, from the window as the GM does.
 * @param {import("@playwright/test").Page} gm
 * @param {(name: string) => string} [shot] where a picture of each step goes
 */
export async function importArticles(gm, shot) {
  const app = await openImporter(gm);
  await lookAt(app, SITE);
  await tickOnly(app, PICKED);
  await expect(app.locator(".sots-importer-item.is-low .is-kept"), "every scene, clue and person reads in full").toHaveCount(0);
  await app.locator('[data-key="adventure1/clue:clue3"]').locator("[data-action=select]").first().click();
  if (shot) await app.screenshot({ path: shot("1-review.png") });
  await importTicked(app);
  if (shot) await app.screenshot({ path: shot("2-done.png") });
  await shutImporter(gm);
}

/**
 * Deletes what an import of online articles left in the world, and nothing of
 * a book's: its heroes and foes, their specials, its journals and rules values, its compendiums, folders and notes.
 * @param {import("@playwright/test").Page} gm
 * @param {string} source what the site's documents are stamped with
 */
export const clearSite = (gm, source) => gm.evaluate(async (book) => {
  const g = /** @type {any} */ (game);
  const ours = (/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === book;
  for (const kind of ["actors", "items", "journal", "tables"]) for (const d of g[kind].filter(ours)) await d.delete();
  for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === book)) await f.delete();
  for (const p of g.packs.filter((/** @type {any} */ x) => x.collection.startsWith(`world.sots-${book}-`))) await p.deleteCompendium();
  const { [book]: _said, ...others } = g.settings.get("sots-extras", "rulesBooks");
  await g.settings.set("sots-extras", "rulesBooks", others);
  await g.settings.set("sots-extras", "books", Object.fromEntries(Object.entries(g.settings.get("sots-extras", "books")).filter(([k]) => k !== book)));
  await g.settings.set("sots-extras", "readings", g.settings.get("sots-extras", "readings").filter((/** @type {any} */ r) => r[0] !== book));
}, source);
