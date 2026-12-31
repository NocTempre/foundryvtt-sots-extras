/**
 * Brings online articles into the world: each is fetched from its own site,
 * read by its places and written as a book's foes and heroes are, stamped with
 * the site and the entry's key so a second import updates them in place. The
 * importer's window (importer.mjs) shows the lists made here.
 */
import { CATEGORIES } from "../gumshoe/categories.mjs";
import { abilityName } from "../adventure/clue.mjs";
import { titleScene } from "../adventure/title.mjs";
import { writeTitle } from "./title.mjs";
import { CIRCLES, roleFrom } from "../sheet/layout.mjs";
import { ORIGIN } from "../sheet/origin.mjs";
import { folderFor } from "../adventure/scenes.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { esc, words } from "../text.mjs";
import { ruleName, saidRules, setBookRules } from "../rules/rules.mjs";
import { ABILITY_ITEM } from "../sheet/ability-item.mjs";
import { ability as printed } from "../sheet/abilities.mjs";
import { ancestryValues, typedAncestry } from "./ancestry.mjs";
import { articleAt, fetchPosts, reachOf, readerOf, WEB_SCHEMA } from "./article.mjs";
import { reviewKey } from "../adventure/scope.mjs";
import { storyAt } from "./story.mjs";
import { putQuestions } from "./questions.mjs";
import { writeTable } from "./roll-table.mjs";
import { extraValues, numbersKey, pageOf, typedExtra, typedNumbers } from "./extras.mjs";
import { foeFields } from "./foe.mjs";
import { heroValues, typedHero } from "./hero.mjs";
import { allegianceUuid, foeFolder, putItems, writeJournal } from "./book-docs.mjs";
import { registers } from "../registers.mjs";
import { putFoes, writeNpc } from "./book-foes.mjs";
import { putAdventure } from "./book-adventure.mjs";
import { putHero } from "./book-hero.mjs";
import { noteImport, reportRules, writeFactions } from "./book-import.mjs";
import { SHEET_ABILITIES, typedFoe, typedFor } from "./book-read.mjs";
import { fieldFor, foeReview, tellingItems } from "./book-review.mjs";
import { Keeper } from "./keep.mjs";
import { fillStandIns, missingBooks, writeStandIns } from "./stand-in.mjs";
import { workedOn } from "./take-out.mjs";

const t = words("Import");

/** @typedef {{post: number, shape: string, sort?: "adventure"|"ancestry"|"house"|"setting", tag?: "playtest"|"optional", by?: any, foes?: any[], heroes?: any[], ancestry?: import("./ancestry.mjs").AncestryRow, extras?: import("./extras.mjs").ExtraRow[], rules?: Record<string, any>, journal?: boolean, adventure?: import("./story.mjs").Adventure}} Article sort: the list it stands in; rules: the numbers it gives, by rules key; journal: whether its text comes in as a journal; tag: why it is not picked for the GM */
/** @typedef {{schema: string, site: {id: string, label: string, host: string, by?: string}, reading?: number[], articles: Record<string, Article>}} Site a site's register, register/web/; reading: its posts with nothing to import */
/** @typedef {{key: string, title: string, link: string, by: string, article: Article, blocks: import("./article.mjs").Block[], read: ReturnType<typeof articleAt>, story: import("./story.mjs").Story|null}} Read an article as fetched, with the adventure it tells; read is null where it has changed since it was measured */
/** @typedef {import("./book-review.mjs").ReviewItem} ReviewItem */
/** @typedef {import("./book-pages.mjs").Source} Source */

/** @returns {Promise<Site[]>} every site the module has places for */
export async function sites() {
  const get = (/** @type {string} */ path) => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`modules/${MODULE_ID}/register/web/${path}.json`));
  const all = /** @type {Site[]} */ (await Promise.all(/** @type {string[]} */ (await get("index")).map(get)));
  return all.filter((s) => s.schema === WEB_SCHEMA);
}

/** What a site's documents are stamped with, apart from every book's. */
export const sourceOfSite = (/** @type {Site} */ { site, articles }) => ({
  book: { id: `web-${site.id}`, label: site.label },
  // every adventure of the site, brought in or not: each goes by its own key
  entries: Object.fromEntries(Object.values(articles).flatMap((a) => (a.adventure ? [[a.adventure.key, { kind: "adventure" }]] : []))),
});

/**
 * A site's articles as they are now, and those only for reading: all in one
 * request, as a site turns away those that come close together. One the site
 * has taken down is left out.
 * @param {Site} site
 * @returns {Promise<{articles: Read[], reading: import("./article.mjs").Post[]}>}
 */
export async function readSite({ site, articles, reading = [] }) {
  const found = await fetchPosts(site.host, [...Object.values(articles).map((a) => a.post), ...reading]);
  const read = Object.entries(articles).flatMap(([key, article]) => {
    const got = found.get(article.post);
    if (!got) return [];
    const values = articleAt(article, got.blocks, got.title);
    const by = article.by ? readerOf(got.blocks, { block: 0 })(article.by) : null;
    return [{ key, ...got, article, by: String(by ?? site.by ?? site.label), read: values, story: values && article.adventure ? storyAt(article.adventure, got.blocks, SHEET_ABILITIES) : null }];
  });
  return { articles: read, reading: reading.flatMap((post) => found.get(post) ?? []) };
}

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
      ...(a.article.journal ? [{ ...item({ key: a.key }, t("Web.Journal")), colour: "var(--sots-extras-c-link)" }] : []),
      ...(Object.keys(a.read?.rules ?? {}).length ? [numbersItem(item({ key: numbersKey(a.key) }, t("RulesValues")), a.read?.rules ?? {}, typedFor(source, numbersKey(a.key)))] : []),
      ...(a.read?.extras ?? []).map((x) => extraItem(item(x, ""), x, typedFor(source, x.key))),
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
      ...storyItems(source, a),
    ];
  });
}

/**
 * An article's adventure to check: the whole of it, its people, then its scenes and clues.
 * @param {ReturnType<typeof sourceOfSite>} source
 * @param {Read} article
 * @returns {ReviewItem[]}
 */
function storyItems(source, { key, title, article: { adventure }, story }) {
  if (!adventure || !story) return [];
  const own = (/** @type {string} */ id, /** @type {string} */ label) => ({ ...blankItem(id, label, key, "ink"), article: key });
  const at = new Map(adventure.rows.map((r) => [reviewKey(source, adventure.key, r.is === "scene" ? `scene:${r.n}` : `clue:${r.id ?? r.key}`), r.block]));
  return [
    { ...own(adventure.key, title), lines: [t("Scenes", { n: String(story.scenes.length) }), ...story.questions.map((q) => q.name)], misses: story.unread, low: story.unread.length > 0, blocks: adventure.text },
    ...story.people.map((read) => {
      const said = typedPerson(source, read);
      const misses = ["name", "biography"].filter((k) => !(/** @type {any} */ (said)[k]));
      return { ...own(read.key, said.name), colour: "var(--sots-extras-c-foe)", fields: ["name", "biography"].map((k) => fieldFor(k, "text", /** @type {any} */ (read)[k], /** @type {any} */ (said)[k])), misses, low: misses.length > 0 };
    }),
    ...tellingItems(source, adventure.key, story.scenes).map((item) => {
      const block = at.get(item.key) ?? 0;
      return { ...item, group: key, article: key, colour: "var(--sots-extras-c-ink)", blocks: /** @type {[number, number]} */ ([block, block]) };
    }),
  ];
}

/**
 * Someone an adventure names, with what the GM typed over it.
 * @param {ReturnType<typeof sourceOfSite>} source
 * @param {import("./story.mjs").Person} read
 */
const typedPerson = (source, { key, name, biography }) => ({ name, biography, .../** @type {Record<string, string>} */ (typedFor(source, key)) });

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
 * An article's numbers to check, each by what it does.
 * @param {ReviewItem} item
 * @param {Record<string, number|null>} read
 * @param {Record<string, unknown>} typed
 * @returns {ReviewItem}
 */
function numbersItem(item, read, typed) {
  const now = /** @type {Record<string, unknown>} */ (typedNumbers(read, typed));
  const misses = Object.keys(read).filter((key) => !(key in now)).map(ruleName);
  return { ...item, colour: "var(--sots-extras-c-link)", fields: Object.keys(read).map((key) => ({ ...fieldFor(key, "number", read[key], now[key]), label: ruleName(key) })), misses, low: misses.length > 0 };
}

/**
 * A Profession, an ability or a Talent to check.
 * @param {ReviewItem} item
 * @param {import("./extras.mjs").Extra} read
 * @param {Record<string, unknown>} typed
 * @returns {ReviewItem}
 */
function extraItem(item, read, typed) {
  const said = typedExtra(read, typed);
  const was = /** @type {Record<string, string>} */ (extraValues(read));
  return {
    ...item,
    label: said.name,
    colour: "var(--sots-extras-c-link)",
    fields: Object.entries(extraValues(said)).map(([field, value]) => fieldFor(field, "text", was[field], value)),
    lines: [t(`Web.Kind.${said.kind}`), ...said.abilities.map(abilityName)],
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
  if (from && [from.key, numbersKey(from.key)].includes(item.key)) return whole(site, from);
  const row = [from?.article.ancestry, ...(from?.article.extras ?? []), ...(from?.article.foes ?? []), ...(from?.article.heroes ?? [])].find((r) => r?.key === item.key);
  if (from && item.blocks) return split(whole(site, from), ...item.blocks);
  if (!from || !row) return null;
  // its people as an Allegiance stand at the article's end, past its hero and foe
  const reach = reachOf({ ...row, faction: null });
  return split(whole(site, from), reach.from, reach.to);
}

/**
 * An article with the part that was read apart.
 * @param {ReturnType<typeof whole>} all
 * @param {number} from its first block
 * @param {number} to its last
 */
const split = (all, from, to) => ({ ...all, before: all.read.slice(0, from), read: all.read.slice(from, to + 1), after: all.read.slice(to + 1) });

/**
 * An article with all of it read.
 * @param {Site} site
 * @param {Read} from
 */
const whole = (site, from) => ({ title: from.title, link: from.link, by: from.by, host: site.site.host, before: /** @type {{text: string, head: boolean}[]} */ ([]), read: from.blocks.map((b) => ({ text: b.text, head: /^h\d$/u.test(b.kind) })), after: /** @type {{text: string, head: boolean}[]} */ ([]) });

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
  const abilities = await putItems({ reg: source, keeper }, { id: KIN.ability, label: t("Web.AncestryAbilities") }, list.map((a) => ({ key: a.key, name: t("AncestryAbility", { name: a.ability }), type: "investigativeAbility", page: 0, system: { categoryId: game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry"), rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, notes: a.text.map(paragraph).join("") } })));
  const peoples = list.filter((a) => a.faction.length);
  const factions = peoples.length ? [await writeFactions({ reg: source, keeper }, KIN.origin, peoples.map((a) => ({ name: a.name, html: a.faction.map(paragraph).join("") })))] : [];
  const rows = [];
  for (const a of list) {
    const own = await stampedItem(source, KIN.ability, a.key);
    const people = a.faction.length ? await allegianceUuid(source, a.name) : "";
    rows.push({ key: a.key, name: a.name, type: ORIGIN, page: 0, system: { kind: "ancestry", abilities: [...(own ? [own.uuid] : []), ...a.abilities], forbidden: a.forbidden, factions: people ? [people] : [], stands: a.stands, pieces: a.pieces, note: a.note } });
  }
  return [abilities, ...factions, await putItems({ reg: source, keeper }, { id: KIN.origin, label: t("Web.AncestriesPack", { site: label }), alone: "ancestries", ownership: {} }, rows)];
}

/** The kinds the other entries are stamped with. */
const EXTRA = { profession: "profession", ability: "houseAbility", talent: "houseTalent", sphere: "sphere", name: "houseName", gear: "houseGear" };

/**
 * Professions, abilities and Talents as a table keeps them: the abilities
 * first, since a Profession links to them, and the Professions in a
 * compendium every player may pick from.
 * @param {Source} source
 * @param {import("./extras.mjs").Extra[]} list
 * @param {Keeper} keeper
 */
async function putExtras(source, list, keeper) {
  const job = { reg: source, keeper };
  const of = (/** @type {import("./extras.mjs").Extra["kind"]} */ kind) => list.filter((x) => x.kind === kind);
  const results = [];
  const abilities = of("ability").map((x) => ({ key: x.key, name: x.name, type: "investigativeAbility", page: 0, role: roleFrom(Object.fromEntries(x.does.map((flag) => [flag, true]))), system: { categoryId: printed("corruption")?.group ?? "", rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, notes: x.text.split("\n\n").map(paragraph).join("") } }));
  if (abilities.length) results.push(await putItems(job, { id: EXTRA.ability, label: t("Web.OwnAbilities") }, abilities));
  const talents = of("talent").map((x) => ({ key: x.key, name: x.name, type: ABILITY_ITEM, page: 0, system: { kind: "talent", note: x.text } }));
  if (talents.length) results.push(await putItems(job, { id: EXTRA.talent, label: t("Web.Talents") }, talents));
  const spheres = of("sphere").map((x) => ({ key: x.key, name: x.name, type: "equipment", page: 0, system: { categoryId: "sphere", fields: {}, notes: paragraph(x.text) } }));
  if (spheres.length) results.push(await putItems(job, { id: EXTRA.sphere, label: CATEGORIES.sphere.name }, spheres));
  const gear = of("gear").map((x) => ({ key: x.key, name: x.name, type: "equipment", page: 0, system: { categoryId: "sorcerous", fields: {}, notes: x.text.split("\n\n").map(paragraph).join("") } }));
  if (gear.length) results.push(await putItems(job, { id: EXTRA.gear, label: CATEGORIES.sorcerous.name }, gear));
  const names = of("name").map((x) => ({ key: x.key, name: x.name, type: ABILITY_ITEM, page: 0, system: { kind: "talent", ability: x.abilities[0], note: x.text } }));
  if (names.length) results.push(await putItems(job, { id: EXTRA.name, label: t("Web.Names") }, names));
  const rows = [];
  for (const x of of("profession")) {
    const own = await Promise.all(x.own.map((key) => stampedItem(source, EXTRA.ability, key)));
    // an ability the article brings itself goes by its item, a printed one by its key
    const linked = (/** @type {string} */ key) => own[x.own.indexOf(key)]?.uuid ?? key;
    rows.push({ key: x.key, name: x.name, type: ORIGIN, page: 0, system: { kind: "profession", abilities: [...own.filter(Boolean).map((i) => i.uuid), ...x.abilities], social: x.social, pieces: x.pieces.map((piece) => ({ ...piece, abilities: piece.abilities.map(linked) })), note: x.text } });
  }
  if (rows.length) results.push(await putItems(job, { id: EXTRA.profession, label: t("ProfessionsPack", { book: source.book.label }), alone: "professions", ownership: {} }, rows));
  return results;
}

/**
 * The articles' lists to roll on, as Foundry's own tables: a result a paragraph, in the article's order.
 * @param {Site} site
 * @param {ReturnType<typeof sourceOfSite>} source
 * @param {Read[]} articles
 * @param {(key: string) => boolean} picked
 * @param {Keeper} keeper
 */
async function putTables(site, source, articles, picked, keeper) {
  const results = [];
  for (const [a, read] of articles.flatMap((from) => (from.read?.extras ?? []).filter((x) => x.kind === "table" && picked(x.key)).map((x) => /** @type {const} */ ([from, x])))) {
    const x = typedExtra(read, typedFor(source, read.key));
    const folder = await folderFor("RollTable", source.book.id, source.book.label);
    const rows = x.text.split(/\n\n+/u).map((text, i) => ({ key: `row${i + 1}`, from: i + 1, html: paragraph(text) }));
    const table = await writeTable(source.book, x.key, { name: x.name, rows, folder: String(folder.id), description: creditOf(site, a) }, keeper);
    results.push({ name: String(table.name), uuid: table.uuid, misses: x.misses });
  }
  return results;
}

/**
 * The numbers of the picked articles, as one more book's word on the rules: a
 * number a printed book gives too stays that book's.
 * @param {Source} source
 * @param {Read[]} articles
 * @param {Keeper} keeper
 */
async function putNumbers(source, articles, keeper) {
  const values = Object.assign({}, ...articles.map((a) => typedNumbers(a.read?.rules ?? {}, typedFor(source, numbersKey(a.key)))));
  if (!Object.keys(values).length) return [];
  await setBookRules(source.book.id, { values: { ...saidRules(source.book.id), ...values }, tables: {}, pages: {} });
  return [reportRules(keeper, articles.flatMap((a) => Object.entries(a.read?.rules ?? {}).filter(([key]) => !(key in values)).map(([key]) => ruleName(key))))];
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

/** Whose an article is and where it stands, over what was made of its text. */
const creditOf = (/** @type {Site} */ { site }, /** @type {Read} */ a) => `<p>${esc(t("Web.By", { name: a.by, host: site.host }))}: <a href="${esc(a.link)}">${esc(a.title)}</a></p>`;

/**
 * An article's foes as they stand in the world, by their rows' keys.
 * @param {ReturnType<typeof sourceOfSite>} source
 * @param {Read} article
 */
const foesHere = (source, { read, story }) => new Map([...(read?.foes ?? []), ...(story?.away ?? []).map(({ key }) => ({ key, many: null }))].flatMap((foe) => {
  const actor = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === `${source.book.id}.${foe.key}`);
  return actor ? [[foe.key, { uuid: actor.uuid, name: actor.name, many: foe.many }]] : [];
}));

/**
 * The foes an adventure names and a book prints, with that book's numbers
 * where the world has it and blank until then.
 * @param {ReturnType<typeof sourceOfSite>} source
 * @param {import("./story.mjs").Story} story
 * @param {Keeper} keeper
 */
async function putStandIns(source, { away }, keeper) {
  const foes = away.filter((f) => f.name);
  if (!foes.length) return [];
  const known = await registers();
  const placeOf = (/** @type {string} */ of) => {
    const [id, ...own] = of.split(".");
    const reg = known.find((r) => r.book.id === id);
    const row = Object.values(reg?.entries ?? {}).flatMap((e) => e.rows ?? []).find((r) => r.id === own.join("."));
    return `${reg?.book.short ?? id} p. ${Number(row?.page) - (reg?.book.folio ?? 0)}`;
  };
  const folder = await foeFolder(source);
  const made = await writeStandIns(source.book, foes.map((f) => ({ ...f, page: placeOf(f.of) })), String(folder?.id));
  const { blank } = await fillStandIns(keeper);
  return missingBooks(blank.filter((a) => made.some((m) => m.id === a.id))).map((name) => ({ name, misses: [], note: true }));
}

/**
 * An article's adventure as a table keeps it: its people, the foes a book
 * prints, its scenes and clues, and what it gives.
 * @param {{site: Site, source: ReturnType<typeof sourceOfSite>, skip: Set<string>, keeper: Keeper}} job skip: the keys left unchecked
 * @param {Read} a
 * @param {import("./story.mjs").Adventure} adventure
 * @param {import("./story.mjs").Story} story
 */
async function putStory({ site, source, skip, keeper }, a, adventure, story) {
  const results = [];
  for (const person of story.people.filter((p) => !skip.has(p.key))) results.push(await writeNpc({ reg: source, keeper }, person.key, { kind: "npc", scene: person.scene, adventure: adventure.key }, typedPerson(source, person)));
  results.push(...(await putStandIns(source, story, keeper)));
  const foes = foesHere(source, a);
  const links = adventure.rows.flatMap((r) => (r.foe ? [{ page: r.block, x: 0, y: 0, uuid: foes.get(r.foe)?.uuid ?? "" }] : [])).filter((l) => l.uuid);
  results.push(await putAdventure(source, adventure.key, { title: a.title, blocks: story.blocks, links, scenes: story.scenes, foes, misses: story.unread, credit: creditOf(site, a) }, skip, keeper));
  const journal = /** @type {any} */ (game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${source.book.id}.${adventure.key}`));
  if (!journal) return results;
  if (story.rewards.length && journal.getFlag(MODULE_ID, "rewards") === undefined) await journal.setFlag(MODULE_ID, "rewards", { page: "", rows: story.rewards });
  // every adventure opens on its title scene; an article prints no questions for it
  if (!titleScene(journal)) await writeTitle(journal, { id: String(journal.getFlag(MODULE_ID, "adventure")), label: String(journal.name) }, { title: String(journal.name), cover: "" });
  await putQuestions({ id: String(journal.getFlag(MODULE_ID, "adventure")), label: String(journal.name) }, [{ book: String(journal.getFlag(MODULE_ID, "adventure")), rows: adventure.rows }], story.questions, keeper);
  return results;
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
  const worked = await workedOn(source.book.id, keeper.asLeft);
  /** @type {Awaited<ReturnType<typeof putHero>>[]} */
  const results = [];
  const kin = articles.flatMap((a) => a.read?.ancestry ?? []).filter((a) => !skip.has(a.key)).map((a) => typedAncestry(a, typedFor(source, a.key)));
  if (kin.length) results.push(...(await putAncestries(source, kin, keeper)));
  const picked = (/** @type {string} */ key) => !skip.has(key);
  results.push(...(await putNumbers(source, articles.filter((a) => picked(numbersKey(a.key))), keeper)));
  results.push(...(await putExtras(source, articles.flatMap((a) => a.read?.extras ?? []).filter((x) => picked(x.key)).map((x) => typedExtra(x, typedFor(source, x.key))), keeper)));
  results.push(...(await putTables(site, source, articles, picked, keeper)));
  for (const a of articles.filter((x) => x.read && x.article.journal && picked(x.key))) {
    const credit = creditOf(site, a);
    await writeJournal({ reg: source, keeper }, a.key, a.title, [{ name: a.title, type: "text", text: { content: credit + pageOf(a.blocks, esc) }, flags: { [MODULE_ID]: { article: a.key } } }], { flag: "article" });
    results.push({ name: a.title, misses: [] });
  }
  for (const tag of new Set(articles.map((a) => a.article.tag ?? ""))) {
    const from = { ...source, shelf: tag };
    const ours = articles.filter((a) => (a.article.tag ?? "") === tag);
    const foes = ours.flatMap((a) => a.read?.foes ?? []).filter((f) => !skip.has(f.key)).map((foe) => ({ row: foe.key, id: `${source.book.id}.${foe.key}`, inWorld: true, one: foe.one, fields: typedFoe(foeFields(foe), typedFor(source, foe.key)) }));
    if (foes.length) results.push(...(await putFoes(from, foes, [], keeper)));
    for (const { article, read } of ours) {
      const people = await kinOf(source, article.ancestry?.key);
      for (const hero of read?.heroes ?? []) if (!skip.has(hero.key)) results.push(await putHero({ reg: from, keeper }, hero.key, typedHero(hero, typedFor(source, hero.key)), people));
    }
  }
  for (const a of articles) if (a.article.adventure && a.story && picked(a.article.adventure.key)) results.push(...(await putStory({ site, source, skip, keeper }, a, a.article.adventure, a.story)));
  await noteImport(source, worked, 0, articles.filter((a) => a.read).map((a) => a.key));
  return results;
}
