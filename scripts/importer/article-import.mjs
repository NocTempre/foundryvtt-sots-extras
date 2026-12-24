/**
 * Brings online articles into the world: each is fetched from its own site,
 * read by its places and written as a book's foes and heroes are, stamped with
 * the site and the entry's key so a second import updates them in place. The
 * importer's window (importer.mjs) shows the lists made here.
 */
import { abilityName } from "../adventure/clue.mjs";
import { CIRCLES } from "../sheet/layout.mjs";
import { ORIGIN } from "../sheet/origin.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { esc, words } from "../text.mjs";
import { ancestryValues, typedAncestry } from "./ancestry.mjs";
import { articleAt, fetchPosts, reachOf, readerOf, WEB_SCHEMA } from "./article.mjs";
import { foeFields } from "./foe.mjs";
import { heroValues, typedHero } from "./hero.mjs";
import { allegianceUuid, fieldFor, foeReview, noteImport, putFoes, putHero, putItems, typedFoe, typedFor, writeFactions } from "./importer.mjs";
import { Keeper } from "./keep.mjs";
import { workedOn } from "./take-out.mjs";

const t = words("Import");

/** @typedef {{post: number, shape: string, sort?: "adventure"|"ancestry", tag?: "playtest"|"optional", by?: any, foes?: any[], heroes?: any[], ancestry?: import("./ancestry.mjs").AncestryRow}} Article sort: the list it stands in; tag: why it is not picked for the GM */
/** @typedef {{schema: string, site: {id: string, label: string, host: string, by?: string}, reading?: number[], articles: Record<string, Article>}} Site a site's register, register/web/; reading: its posts with nothing to import */
/** @typedef {{key: string, title: string, link: string, by: string, article: Article, blocks: import("./article.mjs").Block[], read: ReturnType<typeof articleAt>}} Read an article as fetched; read is null where it has changed since it was measured */
/** @typedef {import("./importer.mjs").ReviewItem} ReviewItem */
/** @typedef {import("./importer.mjs").Source} Source */

/** The lists the articles stand in, in order, each in the colour of what it brings. */
const SORTS = { folk: "hero", adventure: "ink", ancestry: "ancestry" };

/** @returns {Promise<Site[]>} every site the module has places for */
export async function sites() {
  const get = (/** @type {string} */ path) => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`modules/${MODULE_ID}/register/web/${path}.json`));
  const all = /** @type {Site[]} */ (await Promise.all(/** @type {string[]} */ (await get("index")).map(get)));
  return all.filter((s) => s.schema === WEB_SCHEMA);
}

/** What a site's documents are stamped with, apart from every book's. */
export const sourceOfSite = (/** @type {Site} */ { site }) => ({ book: { id: `web-${site.id}`, label: site.label } });

/**
 * A site's articles as they are now. One the site has taken down is left out.
 * @param {Site} site
 * @returns {Promise<Read[]>}
 */
export async function readArticles({ site, articles }) {
  const found = await fetchPosts(site.host, Object.values(articles).map((a) => a.post), true);
  return Object.entries(articles).flatMap(([key, article]) => {
    const got = found.get(article.post);
    if (!got) return [];
    const by = article.by ? readerOf(got.blocks, { block: 0 })(article.by) : null;
    return [{ key, ...got, article, by: String(by ?? site.by ?? site.label), read: articleAt(article, got.blocks) }];
  });
}

/**
 * A site's articles that are only for reading: what they are called and where.
 * @param {Site} site
 */
export const readingOf = async ({ site, reading = [] }) => [...(await fetchPosts(site.host, reading, false)).values()];

/**
 * The articles to choose from.
 * @param {Read[]} articles
 * @returns {ReviewItem[]}
 */
export const articleItems = (articles) => Object.entries(SORTS).flatMap(([sort, colour]) => articles.filter((a) => (a.article.sort ?? "folk") === sort).map((a) => ({
  ...blankItem(a.key, a.title, sort, colour),
  at: [a.article.ancestry ? t("Web.Ancestry") : "", ...Object.entries({ Foes: a.article.foes?.length ?? 0, Heroes: a.article.heroes?.length ?? 0 }).filter(([, n]) => n).map(([kind, n]) => t(`Web.${kind}${n === 1 ? "One" : ""}`, { n }))].filter(Boolean).join(", "),
  tag: a.article.tag ? t(`Web.Tag.${a.article.tag}`) : "",
  off: a.read ? "" : t("Web.Changed"),
})));

/**
 * A line of the window's list with nothing to check yet.
 * @param {string} key
 * @param {string} label
 * @param {string} group
 * @param {string} colour its row in the palette
 * @returns {ReviewItem}
 */
const blankItem = (key, label, group, colour) => ({ key, label, group, colour: `var(--sots-extras-c-${colour})`, page: 0, box: null, thumb: "", lines: [], misses: [], low: false });

/**
 * What the picked articles hold, each entry to check against its article.
 * @param {Site} site
 * @param {Read[]} articles
 * @returns {ReviewItem[]}
 */
export function entryItems(site, articles) {
  const source = sourceOfSite(site);
  return articles.flatMap((a) => {
    const item = (/** @type {{key: string}} */ { key }, /** @type {string} */ label) => ({ ...blankItem(key, label, a.key, a.read?.foes.length ? "foe" : "hero"), heading: a.title, article: a.key });
    const kin = a.read?.ancestry;
    return [
      ...(kin ? [ancestryItem(item(kin, ""), kin, typedFor(source, kin.key))] : []),
      ...(a.read?.foes ?? []).map((foe) => {
        const fields = typedFoe(foeFields(foe), typedFor(source, foe.key));
        return { ...item(foe, String(fields.update.name)), ...foeReview(fields) };
      }),
      ...(a.read?.heroes ?? []).map((hero) => {
        const said = typedHero(hero, typedFor(source, hero.key));
        const values = heroValues(said);
        const read = heroValues(hero);
        return {
          ...item(hero, String(said.update.name)),
          fields: Object.entries({ ...read, ...values }).map(([field, value]) => fieldFor(field, typeof value === "number" ? "number" : "text", read[field], value)),
          lines: heroLines(said),
          misses: said.misses,
          low: said.misses.length > 0,
        };
      }),
    ];
  });
}

/**
 * An Ancestry to check: what it is called and what is said of it, with what it grants under them.
 * @param {ReviewItem} item
 * @param {import("./ancestry.mjs").Ancestry} read
 * @param {Record<string, unknown>} typed
 * @returns {ReviewItem}
 */
function ancestryItem(item, read, typed) {
  const said = typedAncestry(read, typed);
  const was = /** @type {Record<string, string>} */ (ancestryValues(read));
  return {
    ...item,
    label: said.name,
    colour: "var(--sots-extras-c-ancestry)",
    fields: Object.entries(ancestryValues(said)).map(([field, value]) => fieldFor(field, "text", was[field], value)),
    lines: [...said.abilities.map(abilityName), ...said.forbidden.map((key) => t("Web.Forbids", { name: abilityName(key) }))],
    misses: said.misses,
    low: said.misses.length > 0,
  };
}

/**
 * What a hero has besides its single values, in words.
 * @param {import("./hero.mjs").HeroPlan} plan
 */
const heroLines = (plan) => [
  ...(plan.ancestry ? [`${t("AncestryAbility", { name: plan.ancestry.name })} ${plan.ancestry.rating}`] : []),
  ...plan.allegiances.map((a) => `${t(`Web.${a.side}`)}: ${a.name} ${a.rating}`),
  ...plan.best.map((b) => b.text),
  ...plan.spheres,
  ...plan.gear,
  ...plan.weapons.map((w) => `${w.name || abilityName(w.ability)} ${w.modifier < 0 ? "" : "+"}${w.modifier}`),
];

/**
 * The article an entry was read from, with the part that was read apart.
 * @param {Site} site
 * @param {Read[]} articles
 * @param {ReviewItem} item
 */
export function articleOf(site, articles, item) {
  const from = articles.find((a) => a.key === item.article);
  const row = [from?.article.ancestry, ...(from?.article.foes ?? []), ...(from?.article.heroes ?? [])].find((r) => r?.key === item.key);
  if (!from || !row) return null;
  // its people as an Allegiance stand at the article's end, past its hero and foe
  const reach = reachOf({ ...row, faction: null });
  const blocks = from.blocks.map((b) => ({ text: b.text, head: /^h\d$/u.test(b.kind) }));
  return { title: from.title, link: from.link, by: from.by, host: site.site.host, before: blocks.slice(0, reach.from), read: blocks.slice(reach.from, reach.to + 1), after: blocks.slice(reach.to + 1) };
}

/** The kinds an Ancestry's two items are stamped with. */
const KIN = { origin: "ancestry", ability: "ancestryAbility" };

/** @param {string} text */
const paragraph = (text) => `<p>${esc(text)}</p>`;

/**
 * Ancestries as a table keeps them: the ability of each one's own, its people
 * among the Allegiances, and an origin that links to both and to the printed
 * abilities it grants, in a compendium every player may pick from.
 * @param {Source} source
 * @param {import("./ancestry.mjs").Ancestry[]} list
 * @param {Keeper} keeper
 */
async function putAncestries(source, list, keeper) {
  const { label } = source.book;
  const abilities = await putItems(source, KIN.ability, t("Web.AncestryAbilities"), list.map((a) => ({ key: a.key, name: t("AncestryAbility", { name: a.ability }), type: "investigativeAbility", page: 0, system: { categoryId: game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry"), rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, notes: a.text.map(paragraph).join("") } })), keeper);
  const peoples = list.filter((a) => a.faction.length);
  const factions = peoples.length ? [await writeFactions(source, KIN.origin, peoples.map((a) => ({ name: a.name, html: a.faction.map(paragraph).join("") })), keeper)] : [];
  const rows = [];
  for (const a of list) {
    const own = await stampedItem(source, KIN.ability, a.key);
    const people = a.faction.length ? await allegianceUuid(source, a.name) : "";
    rows.push({ key: a.key, name: a.name, type: ORIGIN, page: 0, system: { kind: "ancestry", abilities: [...(own ? [own.uuid] : []), ...a.abilities], forbidden: a.forbidden, factions: people ? [people] : [], note: a.note } });
  }
  return [abilities, ...factions, await putItems(source, KIN.origin, t("Web.AncestriesPack", { site: label }), rows, keeper, "ancestries", {})];
}

/**
 * An item an import of the site wrote into one of its compendiums, by its key.
 * @param {Source} source
 * @param {string} kind
 * @param {string} key
 * @returns {Promise<any>}
 */
async function stampedItem(source, kind, key) {
  const { id } = source.book;
  const pack = game.packs?.get(`world.sots-${id}-${kind === KIN.origin ? "ancestries" : "equipment"}`);
  return (await pack?.getDocuments())?.find((/** @type {any} */ d) => d.getFlag(MODULE_ID, "import")?.id === `${id}.${kind}.${key}`) ?? null;
}

/**
 * The imported Ancestry a hero is of, with the ability of its own.
 * @param {Source} source
 * @param {string|undefined} key
 */
async function kinOf(source, key) {
  if (!key) return null;
  const [origin, ability] = await Promise.all([stampedItem(source, KIN.origin, key), stampedItem(source, KIN.ability, key)]);
  return origin && ability ? { origin, ability } : null;
}

/**
 * Writes what the articles hold into the world, all but what the GM left out.
 * What is still in playtest goes in a folder of its own.
 * @param {Site} site
 * @param {Read[]} articles
 * @param {Set<string>} [skip] the keys left unchecked
 * @param {Keeper} [keeper] lists what it left as the table has it
 */
export async function writeArticles(site, articles, skip = new Set(), keeper = new Keeper()) {
  const source = sourceOfSite(site);
  const worked = await workedOn(source.book.id);
  /** @type {Awaited<ReturnType<typeof putHero>>[]} */
  const results = [];
  const kin = articles.flatMap((a) => a.read?.ancestry ?? []).filter((a) => !skip.has(a.key)).map((a) => typedAncestry(a, typedFor(source, a.key)));
  if (kin.length) results.push(...(await putAncestries(source, kin, keeper)));
  for (const tag of new Set(articles.map((a) => a.article.tag ?? ""))) {
    const from = { ...source, shelf: tag };
    const ours = articles.filter((a) => (a.article.tag ?? "") === tag);
    const foes = ours.flatMap((a) => a.read?.foes ?? []).filter((f) => !skip.has(f.key)).map((foe) => ({ row: foe.key, id: `${source.book.id}.${foe.key}`, inWorld: true, one: foe.one, fields: typedFoe(foeFields(foe), typedFor(source, foe.key)) }));
    if (foes.length) results.push(...(await putFoes(from, foes, [], keeper)));
    for (const { article, read } of ours) {
      const people = await kinOf(source, article.ancestry?.key);
      for (const hero of read?.heroes ?? []) if (!skip.has(hero.key)) results.push(await putHero(from, hero.key, typedHero(hero, typedFor(source, hero.key)), keeper, people));
    }
  }
  await noteImport(source, worked, 0, articles.filter((a) => a.read).map((a) => a.key));
  return results;
}
