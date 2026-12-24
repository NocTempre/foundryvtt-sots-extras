/**
 * Brings online articles into the world: each is fetched from its own site,
 * read by its places and written as a book's foes and heroes are, stamped with
 * the site and the entry's key so a second import updates them in place.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { words } from "../text.mjs";
import { articleAt, fetchArticle, WEB_SCHEMA } from "./article.mjs";
import { foeFields } from "./foe.mjs";
import { noteImport, putFoes, putHero, typedFoe, typedFor } from "./importer.mjs";
import { Keeper } from "./keep.mjs";
import { workedOn } from "./take-out.mjs";

const t = words("Import");

/** @typedef {{schema: string, site: {id: string, label: string, host: string}, articles: Record<string, {post: number, shape: string, foes?: any[], heroes?: any[]}|undefined>}} Site a site's register, register/web/ */
/** @typedef {{key: string, title: string, link: string, blocks: import("./article.mjs").Block[], read: ReturnType<typeof articleAt>}} Read an article as fetched; read is null where it has changed since it was measured */

/** @returns {Promise<Site[]>} every site the module has places for */
export async function sites() {
  const get = (/** @type {string} */ path) => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`modules/${MODULE_ID}/register/web/${path}.json`));
  const all = /** @type {Site[]} */ (await Promise.all(/** @type {string[]} */ (await get("index")).map(get)));
  return all.filter((s) => s.schema === WEB_SCHEMA);
}

/** What a site's documents are stamped with, apart from every book's. */
export const sourceOfSite = (/** @type {Site} */ { site }) => ({ book: { id: `web-${site.id}`, label: site.label } });

/**
 * The picked articles, one request at a time: the sites are small.
 * @param {Site} site
 * @param {string[]} keys
 * @returns {Promise<Read[]>}
 */
export async function readArticles(site, keys) {
  const out = [];
  for (const key of keys) {
    const article = site.articles[key];
    if (!article) continue;
    const got = await fetchArticle(site.site.host, article.post);
    out.push({ key, ...got, read: articleAt(article, got.blocks) });
  }
  return out;
}

/**
 * Writes what the articles hold into the world, all but what the GM left out.
 * @param {Site} site
 * @param {Read[]} articles
 * @param {Set<string>} [skip] the keys left unchecked
 * @param {Keeper} [keeper] lists what it left as the table has it
 */
export async function writeArticles(site, articles, skip = new Set(), keeper = new Keeper()) {
  const source = sourceOfSite(site);
  const worked = await workedOn(source.book.id);
  const results = articles.filter((a) => !a.read).map((a) => /** @type {Awaited<ReturnType<typeof putHero>>} */ ({ name: a.title, misses: [t("ArticleChanged")] }));
  const foes = articles.flatMap((a) => a.read?.foes ?? []).filter((f) => !skip.has(f.key)).map((foe) => ({
    row: foe.key,
    id: `${source.book.id}.${foe.key}`,
    inWorld: true,
    one: foe.one,
    fields: typedFoe(foeFields(foe), typedFor(source, foe.key)),
  }));
  if (foes.length) results.push(...(await putFoes(source, foes, [], keeper)));
  for (const hero of articles.flatMap((a) => a.read?.heroes ?? [])) if (!skip.has(hero.key)) results.push(await putHero(source, hero.key, hero, keeper));
  await noteImport(source, worked, 0);
  return results;
}
