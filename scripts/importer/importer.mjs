/**
 * The importer: the GM picks their own PDF, the importer names the book from
 * the shipped registers, and writes what each register entry reads into the
 * world. Nothing read from the book is stored in the module; it lands in the
 * world's documents, stamped with the entry's key so a second import updates
 * them in place.
 */
import { MODULE_ID, PROFESSIONS } from "../sheet/pack.mjs";
import { keyOf, sheetAbilities, CIRCLES, roleFrom } from "../sheet/layout.mjs";
import { ABILITIES, abilityKey, defaultRole } from "../sheet/abilities.mjs";
import { linkHandouts } from "../adventure/handouts.mjs";
import { add, read } from "../sheet/lists.mjs";
import { BOOKS_SOLD } from "./books.mjs";
import { chaptersOf, flowOf } from "./adventure.mjs";
import { fightsOf, typedScenes } from "./clues.mjs";
import { allegianceKey } from "./allegiance.mjs";
import { linkNotes } from "../sheet/notes.mjs";
import { foeFields } from "./foe.mjs";
import { foeAt, opened } from "./foes.mjs";
import { formsFrom } from "./forms.mjs";
import { awayFrom, gridFrom, onPage, rewardsFrom, roomsOn, tablesFrom } from "./parts.mjs";
import { writeTable } from "./roll-table.mjs";
import { listItem, sectionsOf, valuesOf } from "./sections.mjs";
import { CATEGORIES } from "../gumshoe/categories.mjs";
import { weaponAt } from "./weapon-list.mjs";
import { ensureCategories } from "../gumshoe/configure.mjs";
import { specialAt } from "./special-list.mjs";
import { leftIn, reviewKey, scopeOf } from "./scope.mjs";
import { factionLink } from "../sheet/factions.mjs";
import { giveOrigin, ORIGIN } from "../sheet/origin.mjs";
import { doesBefore } from "../rules/does-math.mjs";
import { ABILITY_ITEM, asImported, attackItems, definitionFor, definitionOf, giveAttacks, giveSpecials, giveWeapons, linkSpecials, specialItems } from "../sheet/ability-item.mjs";
import { heroPlan } from "./hero.mjs";
import { articleItems, articleOf, entryItems, readArticles, readingOf, sites, sourceOfSite, writeArticles } from "./article-import.mjs";
import { writeFights } from "../adventure/fights.mjs";
import { folderFor, sceneDocs, writeScenes } from "../adventure/scenes.mjs";
import { kindOfOp, typedIn, valueOf, withReading } from "./readings.mjs";
import { changedSince, fieldsOf, itemFields, Keeper, labelOf, pageFields, shown } from "./keep.mjs";
import { writeAsks, writeTitle } from "../adventure/title.mjs";
import { CLUE, abilityName, clueName } from "../adventure/clue.mjs";
import { writeMap } from "./map-scene.mjs";
import { pinsOf, placesOf } from "./setting.mjs";
import { openPdf, pageCut, pageImages, pagePicture, pagePreview, pageRuns, spreadCut } from "./pdf.mjs";
import { addToLibrary, library, setSheetArt, sheetArt, upload } from "../sheet/art.mjs";
import { bookWord, changedRules, hasBookRules, ruleName, RULES, setBookRules, setTable } from "../rules/rules.mjs";
import { effectsFrom } from "./effect-list.mjs";
import { printedPages, ruleValue, splitFields } from "./rules-fields.mjs";
import { stateRows } from "../rules/effects.mjs";
import { SCHEMA, isBook, linesIn, runOp, stands } from "./register.mjs";
import { formsOf } from "../rules/foe-forms.mjs";
import { SHELF, picker } from "./shelf.mjs";
import { fillStandIns, missingBooks, writeStandIns } from "./stand-in.mjs";
import { stampBook, takeOut, workedOn } from "./take-out.mjs";
import { OPTION_HOOK } from "../rules/options.mjs";
import { openOptions, rulesOf, turnOff } from "../rules/options-app.mjs";
import { getTable, storedTables, TABLES } from "../rules/table-store.mjs";
import { columnsOf } from "../rules/table-schema.mjs";
import { esc, words, textOf } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Import");

/** @typedef {import("./register.mjs").Box & {page: number, spread?: boolean}} Picture a part of a page kept as a picture; a spread runs on over the next page */
/** @typedef {{kind: string, page: number, group?: string, fields?: Record<string, any>, effects?: (import("./effect-list.mjs").EffectRow & Record<string, unknown>)[], layout?: string, flow?: import("./adventure.mjs").Flow, wild?: string[], width?: number, height?: number, use?: string, crop?: import("./register.mjs").Box, foe?: string, npc?: string, hero?: string, caption?: import("./register.mjs").Box, rewards?: {page: number, rows: import("./parts.mjs").RewardRow[]}, maps?: import("./parts.mjs").MapRow[], cut?: import("./register.mjs").Box, scene?: number, speaker?: string, at?: {x: number, y: number}, rows?: any[], category?: string, world?: [number, number][], title?: string, adventure?: string, pictures?: Picture[], map?: Picture & {also?: {to: string, x: number, y: number}[]}, people?: import("./setting.mjs").PersonRow[], boxes?: (import("./register.mjs").Box & {page: number, row?: string})[]}} Entry */
/** @typedef {{key: string, use: string, page: number, path: string, foe?: string, npc?: string, hero?: string, caption?: string}} Art a picture the importer took from the book */
/** @typedef {{scene: number, key: string, text: string, speaker: string, kept?: boolean}} Line a line read aloud; kept: left as the world has it */

/** A compendium only the GM sees, until the GM opens it to others. */
const GM_ONLY = { PLAYER: "NONE", TRUSTED: "NONE", ASSISTANT: "OWNER" };

/** Each table's yes/no columns. */
const TICKS = Object.fromEntries(Object.entries(TABLES).map(([id, table]) => [id, columnsOf(table).filter((c) => c.type === "boolean").map((c) => c.key)]));

/** The order kinds are written in: what a later kind links to is there first. */
const ORDER = ["rules", "abilities", "allegiances", "ability", "professions", "equipment", "weapons", "art", "specials", "chapter", "foes", "standins", "tables", "hero", "npc", "readaloud", "adventure", "start"];
/** @typedef {{at: {x: number, y: number}, fields: Record<string, any>}} Layout */
/** @typedef {{book: {id: string, label: string}, shelf?: string}} Source shelf: a folder of its own within the source's; what the world's documents are stamped with and foldered by: a book's register, or an article's site */
/** @typedef {Source & {entries: Record<string, {kind: string}>}} Shelf a source with all its entries, which say how many adventures it holds */
/** @typedef {{schema: string, pdfjs: string, book: {id: string, label: string, short?: string, folio?: number, pages: number, probe: any}, layouts?: Record<string, Layout>, entries: Record<string, Entry>}} Register */

/** @param {string} path a path under the module */
const fetchJson = (path) => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`modules/${MODULE_ID}/${path}`));

/** @returns {Promise<Register[]>} every register the module ships */
export async function registers() {
  const ids = /** @type {string[]} */ (await fetchJson("register/index.json"));
  return /** @type {Promise<Register[]>} */ (Promise.all(ids.map((id) => fetchJson(`register/${id}.json`))));
}

/**
 * Names the book a PDF is, or says why it cannot.
 * @param {Blob} file
 * @returns {Promise<{reg: Register, pdf: Awaited<ReturnType<typeof openPdf>>} | {problem: string}>}
 */
export async function recognise(file) {
  const pdf = await openPdf(file);
  for (const reg of await registers()) {
    if (reg.schema !== SCHEMA) continue;
    if (!(await isBook(reg.book, pdf.pages, (n) => pageRuns(pdf.doc, n)))) continue;
    if (reg.pdfjs !== pdf.version) {
      await pdf.release();
      return { problem: t("Version", { book: reg.book.label, want: reg.pdfjs, have: pdf.version }) };
    }
    return { reg, pdf };
  }
  await pdf.release();
  return { problem: t("Unknown") };
}

/**
 * @param {Source} reg
 * @returns {Promise<any>} the world folder this book's foes and heroes go in
 */
async function foeFolder(reg) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "Actor" && f.getFlag(MODULE_ID, "book") === reg.book.id && (f.getFlag(MODULE_ID, "shelf") ?? "") === (reg.shelf ?? ""));
  return found ?? foundry.documents.Folder.create(/** @type {any} */ ({ name: reg.shelf ? `${reg.book.label}: ${t(`Web.Tag.${reg.shelf}`)}` : reg.book.label, type: "Actor", flags: { [MODULE_ID]: { book: reg.book.id, ...(reg.shelf ? { shelf: reg.shelf } : {}) } } }));
}

/**
 * A person the book names without stats: a plain NPC actor, its scene noted,
 * the prose that brings them in as its notes, and its picture where the book has one.
 * @param {Source} reg
 * @param {string} key
 * @param {Pick<Entry, "kind"|"scene"|"adventure"|"fields">} entry
 * @param {Record<string, any>} values
 * @param {Art[]} art
 * @param {Keeper} keeper
 */
export async function writeNpc(reg, key, entry, values, art, keeper) {
  const misses = missesOf(entry, values);
  if (!values.name) return { name: key, misses };
  const name = opened(String(values.name));
  const { actor, fresh } = await stamped(`${reg.book.id}.${key}`, reg, "npc", name);
  const figure = art.find((a) => a.npc === key);
  await keeper.keep([{ doc: actor, fresh, fields: fieldsOf({
    name,
    // the prose that brings them in, for the GM: plain text, as the sheet's notes box shows and takes it
    "system.notes": String(values.biography ?? "").replaceAll(/\s*\n\s*/gu, " "),
    ...(figure && !String(actor?.img ?? "").includes("/portraits/") ? { img: figure.path } : {}),
    "prototypeToken.actorLink": true,
    [`flags.${MODULE_ID}.npc.scene`]: Number(entry.scene),
    ...(entry.adventure ? { [`flags.${MODULE_ID}.npc.adventure`]: entry.adventure } : {}),
  }) }]);
  return { name: String(actor?.name ?? key), uuid: actor?.uuid, misses };
}

/**
 * A line the book has read aloud, kept for its scene with who says it.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 * @param {Line[]} lines
 */
function keepReadAloud(reg, key, entry, values, lines) {
  if (!values.text) return { name: key, misses: ["text"] };
  const speaker = entry.speaker ? game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${entry.speaker}`) : null;
  lines.push({ scene: Number(entry.scene), key, text: String(values.text).replaceAll(/\s*\n\s*/gu, " "), speaker: String(speaker?.uuid ?? "") });
  return { name: t("ReadAloud", { name: speaker?.name ?? key }), misses: [] };
}

/**
 * An adventure's title scene, its scene 0: the book's cover behind it and the
 * questions the table answers before the first scene.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {Record<string, any>} values
 * @param {Art[]} art the pictures taken so far: the cover goes behind the scene
 * @param {Keeper} keeper
 */
async function writeStart(reg, entry, values, art, keeper) {
  const title = String(values.title || reg.book.label);
  const name = t("TitleScene", { adventure: title });
  const journal = game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${entry.adventure}`);
  // the scene belongs to the adventure: without its journal there is nothing to open it from
  if (!journal) return { name, misses: ["adventure"] };
  const questions = Array.isArray(values.questions) ? values.questions.map(String) : [];
  if (entry.scene !== undefined) {
    // a later scene opens with questions of its own
    const later = sceneDocs(journal).find((s) => s.getFlag(MODULE_ID, "adventure").n === entry.scene);
    if (later) await writeAsks(later, questions, keeper);
    return { name: String(later?.name ?? name), uuid: later?.uuid, misses: [...(later ? [] : ["scene"]), ...(questions.length ? [] : ["questions"])] };
  }
  const scene = await writeTitle(journal, { id: scopeOf(reg, String(entry.adventure)), label: title }, { title, questions, cover: art.find((a) => a.use === "cover")?.path ?? "" }, keeper);
  return { name, uuid: scene?.uuid, misses: questions.length || !entry.fields?.questions ? [] : ["questions"] };
}

/**
 * The figure the book draws a foe or a hero with, as its portrait. One the table cut
 * for itself stays over the book's.
 * @param {Art[]} art
 * @param {string} key the foe's or hero's
 * @param {any} actor as it is, if it was imported before
 * @returns {{img?: string}}
 */
function figureOf(art, key, actor) {
  const figure = art.find((a) => a.foe === key || a.hero === key);
  return figure && !String(actor?.img ?? "").includes("/portraits/") ? { img: figure.path } : {};
}

/**
 * The runs of every page in some page ranges.
 * @param {[number, number][]} ranges
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function pagesOf(ranges, pdf, cache) {
  /** @type {Record<number, import("./register.mjs").Run[]>} */
  const pages = {};
  for (const [from, to] of ranges) {
    for (let n = from; n <= to; n++) {
      pages[n] = await runsOf(pdf, cache, n);
    }
  }
  return pages;
}

/** Where an older version kept what a special does. */
const LEGACY = ["system.round.threshold", "system.round.half", "system.bonus"];

/**
 * What reads a row's ops: every page the row names is read first.
 * @param {any} row
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @returns {Promise<(op: import("./register.mjs").Op) => any>}
 */
async function readerOf(row, pdf, cache) {
  const named = (/** @type {any} */ at) => (at && typeof at === "object" ? /** @type {number[]} */ (Object.entries(at).flatMap(([key, v]) => (key === "page" ? [Number(v)] : named(v)))) : []);
  for (const n of new Set(named(row))) await runsOf(pdf, cache, n);
  const runs = (/** @type {number} */ n) => cache.get(n) ?? [];
  return (op) => runOp(op, runs(op.page ?? row.page), undefined, "", runs);
}

/**
 * The special abilities of a `specials` entry, by their keys.
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readSpecials(entry, pdf, cache) {
  const list = [];
  for (const row of entry.rows ?? []) list.push({ key: String(row.key), ...specialAt(row, await readerOf(row, pdf, cache)) });
  return list.filter((s) => s.name);
}

/**
 * The book's list of special abilities: a journal page for what each does, and
 * the definition its foes' copies are made from, linked to that page. A second
 * import rewrites both and keeps what the GM changed.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 */
async function writeSpecials(reg, key, entry, pdf, cache, keeper) {
  const list = await readSpecials(entry, pdf, cache);
  if (!list.length) return { name: key, misses: ["list"] };
  const name = t("SpecialsJournal", { book: reg.book.label });
  const pages = list.map((s) => ({ name: s.name, type: "text", text: { content: `<p>${esc(s.text)}</p>` }, flags: { [MODULE_ID]: { special: keyOf(s.name) } } }));
  // what a foe can do is the GM's to tell
  const journal = await writeJournal(reg, "specials", name, pages, "special", keeper);
  const told = new Map(journal.pages.contents.map((/** @type {any} */ p) => [p.getFlag(MODULE_ID, "special"), p.uuid]));
  /** @type {import("./keep.mjs").Entry[]} */
  const entries = [];
  for (const s of list) {
    const system = { cost: s.cost, note: s.note, asks: s.asks, orCost: s.orCost, does: s.does, ...(s.uses ? { uses: s.uses } : {}), ref: String(told.get(keyOf(s.name)) ?? "") };
    const old = definitionOf("special", s.name, reg.book.id);
    // an older version kept what it does in other fields: what the GM changed there goes on the list, and is kept
    if (old && !old.system.does && (!asImported(old.system, s.does) || LEGACY.some((id) => changedSince(old, id)))) await old.update({ "system.does": doesBefore(old.system) });
    // one a foe's own block made first has no page yet, nor what the list says of it
    entries.push({ doc: old ?? (await definitionFor("special", s.name, system, reg.book.id, reg.book.label)), made: !old, fresh: Boolean(old && !old.system.ref), fields: itemFields(s.name, system) });
  }
  await keeper.keep(entries);
  await linkSpecials();
  return { name, uuid: journal.uuid, misses: [] };
}

/**
 * A journal of the book's own pages, each known by one of the module's flags:
 * made once, its pages rewritten in place by a second import, and any page the
 * GM added kept.
 * @param {Source} reg
 * @param {string} key the journal's own, after the book's
 * @param {string} name
 * @param {any[]} pages
 * @param {string} flag the flag that tells one page from another
 * @param {Keeper} keeper
 * @param {{ownership?: Record<string, number>, flags?: Record<string, unknown>, groups?: import("./setting.mjs").Group[]}} [made] what else the journal holds when it is made; groups: what its pages are listed under, each page's `category` naming one
 * @returns {Promise<any>}
 */
export async function writeJournal(reg, key, name, pages, flag, keeper, made = {}) {
  const journal = importedJournal(reg, key) ?? /** @type {any} */ (await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name, folder: (await journalFolder(reg)).id, pages: [], ownership: made.ownership ?? { default: 0 }, flags: { [MODULE_ID]: { import: { id: `${reg.book.id}.${key}`, book: reg.book.id }, ...made.flags } } })));
  const groups = made.groups?.length ? await writeGroups(journal, made.groups, keeper) : null;
  await writePages(journal, groups ? pages.map((p) => ({ ...p, category: groups.get(p.category) ?? null })) : pages, (p) => p.flags?.[MODULE_ID]?.[flag], keeper);
  return journal;
}

/** A journal of the book's an import wrote, by its key. */
const importedJournal = (/** @type {Source} */ reg, /** @type {string} */ key) => /** @type {any} */ (game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${key}`));

/**
 * The groups a journal lists its pages under: Foundry's own page categories.
 * @param {any} journal
 * @param {import("./setting.mjs").Group[]} groups in the book's order
 * @param {Keeper} keeper
 * @returns {Promise<Map<string, string>>} each category's id, by the group's key
 */
async function writeGroups(journal, groups, keeper) {
  const had = new Map(journal.categories.contents.map((/** @type {any} */ c) => [c.getFlag(MODULE_ID, "group"), c]));
  const fresh = groups.filter((g) => !had.has(g.key));
  const made = fresh.length ? await journal.createEmbeddedDocuments("JournalEntryCategory", fresh.map((g) => ({ name: g.name, sort: (groups.indexOf(g) + 1) * 1000, flags: { [MODULE_ID]: { group: g.key } } }))) : [];
  await keeper.keep([
    ...fresh.map((g, i) => ({ doc: made[i], made: true, fields: fieldsOf({ name: g.name }) })),
    ...groups.filter((g) => had.has(g.key)).map((g) => ({ doc: had.get(g.key), fields: fieldsOf({ name: g.name }) })),
  ]);
  return new Map([...had, ...fresh.map((g, i) => /** @type {const} */ ([g.key, made[i]]))].map(([key, c]) => [key, c.id]));
}

/**
 * Puts the book's pages in a journal: a new one made, one it has brought to
 * the book's word but for what the table changed, and any other left alone.
 * @param {any} journal
 * @param {any[]} printed the book's pages, in its order
 * @param {(page: any) => unknown} keyOfPage what tells one page from another
 * @param {Keeper} keeper
 */
async function writePages(journal, printed, keyOfPage, keeper) {
  // in the book's order: pages with none are listed at random
  const pages = printed.map((p, i) => ({ sort: (i + 1) * 1000, ...p }));
  const have = new Map(journal.pages.contents.filter((/** @type {any} */ p) => keyOfPage(p) !== undefined).map((/** @type {any} */ p) => [keyOfPage(p), p]));
  const create = pages.filter((p) => !have.has(keyOfPage(p)));
  const made = create.length ? await journal.createEmbeddedDocuments("JournalEntryPage", create) : [];
  await keeper.keep([
    ...create.map((p, i) => ({ doc: made[i], made: true, fields: pageFields(p) })),
    ...pages.filter((p) => have.has(keyOfPage(p))).map((p) => ({ doc: have.get(keyOfPage(p)), fields: pageFields(p) })),
  ]);
}

/**
 * The stat blocks of a `foes` entry: each foe with its stamp, what the foe
 * sheet takes of it, and the parts of the pages it stands on.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @returns {Promise<{key: string, row: string, id: string, page: number, boxes: (import("./register.mjs").Box & {page: number})[], inWorld: boolean, one: boolean, name: string, as: string, forms: ReturnType<typeof foeFields>[], many: import("../rules/muster-math.mjs").Many|null, fields: ReturnType<typeof foeFields> & {read: Record<string, unknown>}}[]>} key: the foe's own in the review; row: its row's
 */
async function readFoes(reg, key, entry, pdf, cache) {
  // the book's own list of specials has the last word on what one is called
  /** @type {Map<string, string>} */
  const listed = new Map();
  for (const e of Object.values(reg.entries)) if (e.kind === "specials") for (const s of await readSpecials(e, pdf, cache)) listed.set(s.key, s.name);
  const out = [];
  for (const row of /** @type {import("./foes.mjs").FoeRow[]} */ (entry.rows ?? [])) {
    const foe = foeAt(row, await readerOf(row, pdf, cache), (special) => listed.get(special) ?? "");
    const own = String(row.id ?? row.key);
    const { page } = row;
    const inWorld = (entry.world ?? []).some(([a, b]) => page >= a && page <= b);
    const forms = [];
    for (const form of row.forms ?? []) forms.push(foeFields(foeAt(form, await readerOf(form, pdf, cache), (special) => listed.get(special) ?? "")));
    const as = row.as ? String((await readerOf(row, pdf, cache))(row.as) ?? "") : "";
    const boxes = [row, ...(row.forms ?? [])].flatMap((r) => r.boxes.map((b) => ({ page: r.page, ...b })));
    out.push({ key: `foe:${own}`, row: String(row.key), id: `${reg.book.id}.${own}`, page, as, forms, boxes, inWorld, one: Boolean(row.one), name: foe.called, many: foe.many, fields: typedFoe(foeFields(foe), typedFor(reg, `foe:${own}`)) });
  }
  return out;
}

/**
 * A foe with the GM's words over the book's, and the book's beside them.
 * @param {ReturnType<typeof foeFields>} fields
 * @param {Record<string, any>} typed
 */
export const typedFoe = (fields, typed) => ({ ...fields, read: fields.update, update: { ...fields.update, ...typed } });

/**
 * A named person's tokens are linked, so what happens to one shows on the
 * sheet; any other foe's stay apart, each with a Health of its own.
 * @param {boolean} inWorld an adventure's foe, not one of a bestiary's
 * @param {boolean} one whether it is one person
 */
const linkOf = (inWorld, one) => (inWorld && one ? { "prototypeToken.actorLink": true } : {});

/**
 * A foe's specials and attacks, as items to create.
 * @param {Source} reg
 * @param {ReturnType<typeof foeFields>} fields
 */
const foeItems = async (reg, fields) => [...(await specialItems(fields.specials, reg.book.id, reg.book.label)), ...(await attackItems(fields.attacks))];

const foePackName = (/** @type {Source} */ reg) => `sots-${reg.book.id}-foes`;

/** The book has built an imported foe: its sheet starts locked, and a later import leaves the lock as the GM has it. */
const BUILT = { [`flags.${MODULE_ID}.foe.locked`]: true };

/**
 * A bestiary: the foes an adventure uses into the world, the rest into a
 * world compendium of the book's own, for the GM to drag out as needed. A foe
 * imported before is written again in place and keeps its attacks and specials.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Set<string>} skip
 * @param {Art[]} art the pictures taken so far: a foe's figure becomes its portrait
 * @param {Keeper} keeper
 * @returns {Promise<Result[]>} what was written, and each foe that missed something
 */
async function writeFoes(reg, key, entry, pdf, cache, skip, art, keeper) {
  const foes = (await readFoes(reg, key, entry, pdf, cache)).filter((f) => !skip.has(f.key));
  return foes.length ? putFoes(reg, foes, art, keeper) : [{ name: key, misses: ["foes"] }];
}

/**
 * Writes foes a source was read for, a book's or an article's.
 * @param {Source} reg
 * @param {(Pick<Awaited<ReturnType<typeof readFoes>>[number], "row"|"id"|"inWorld"|"one"|"fields"> & Partial<Pick<Awaited<ReturnType<typeof readFoes>>[number], "as"|"forms">>)[]} foes as, forms: of one with more than one form
 * @param {Art[]} art
 * @param {Keeper} keeper
 * @returns {Promise<Result[]>}
 */
export async function putFoes(reg, foes, art, keeper) {
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  const stored = foes.some((f) => !f.inWorld);
  const pack = stored ? (game.packs?.get(`world.${foePackName(reg)}`) ?? (await CompendiumCollection.createCompendium({ type: "Actor", label: t("FoesPack", { book: reg.book.label }), name: foePackName(reg), ownership: GM_ONLY }))) : null;
  const folder = foes.some((f) => f.inWorld) ? await foeFolder(reg) : null;
  for (const place of [{ pack: null, docs: game.actors?.contents ?? [] }, ...(pack ? [{ pack, docs: await pack.getDocuments() }] : [])]) {
    const had = new Map(place.docs.map((/** @type {any} */ a) => [a.getFlag(MODULE_ID, "import")?.id, a]));
    const create = [];
    /** @type {import("./keep.mjs").Entry[]} */
    const entries = [];
    for (const { row, id, one, fields, as = "", forms = [] } of foes.filter((f) => f.inWorld === !place.pack)) {
      const actor = had.get(id);
      // what its first form's numbers are written over is that form: turned to another, it is left as it stands
      if (actor && formsOf(actor)[0]?.kept) continue;
      const shapes = forms.length && !(actor && formsOf(actor).length) ? { [`flags.${MODULE_ID}.foe.forms`]: formsFrom(id, as, await Promise.all(forms.map(async (f) => ({ name: String(f.update.name), update: f.update, items: await foeItems(reg, f) })))) } : {};
      const update = { ...fields.update, ...figureOf(art, row, actor), ...linkOf(!place.pack, one) };
      if (actor) {
        if (forms.length && Object.keys(shapes).length) await actor.update(shapes);
        entries.push({ doc: actor, fields: fieldsOf(update) });
        await giveSpecials(actor, fields.specials, reg.book.id, reg.book.label);
        await giveAttacks(actor, fields.attacks);
        continue;
      }
      const data = /** @type {any} */ (foundry.utils.expandObject({ ...update, ...shapes, [`flags.${MODULE_ID}.import`]: { id, book: reg.book.id }, ...BUILT }));
      const items = await foeItems(reg, fields);
      create.push({ data: { ...data, type: "npc", items, ...(place.pack ? {} : { folder: folder?.id }) }, fields: fieldsOf(update) });
    }
    const made = create.length ? await foundry.documents.Actor.createDocuments(create.map((c) => c.data), place.pack ? { pack: place.pack.collection } : {}) : [];
    await keeper.keep([...entries, ...create.map((c, i) => ({ doc: made[i], made: true, fields: c.fields }))]);
  }
  const missed = foes.filter((f) => f.fields.misses.length).map((f) => ({ name: String(f.fields.update.name), misses: f.fields.misses }));
  return [{ name: t("FoesRead", { n: String(foes.length) }), pack: pack?.collection, misses: [] }, ...missed];
}

/**
 * @param {string} id the entry's stamp
 * @param {Source} reg
 * @param {string} type
 * @param {string} name
 * @returns {Promise<{actor: any, fresh: boolean}>} the actor this entry wrote before, or a new one still to be filled
 */
async function stamped(id, reg, type, name) {
  const found = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === id);
  if (found) return { actor: found, fresh: false };
  const folder = await foeFolder(reg);
  return { actor: await foundry.documents.Actor.create(/** @type {any} */ ({ name, type, folder: folder?.id, flags: { [MODULE_ID]: { import: { id, book: reg.book.id }, ...(type === "npc" ? { foe: { locked: true } } : {}) } } })), fresh: true };
}

/**
 * A book's own world compendium of Allegiances, so each book's factions stay
 * in their own silo: the sheet's Allegiance rows drop and link from it.
 * @param {Source} reg
 */
const allegiancePackName = (reg) => `sots-${reg.book.id}-allegiances`;

/**
 * @param {Source} reg
 * @returns {Promise<any>} the book's Allegiances compendium, made the first time
 */
function allegiancePack(reg) {
  const found = game.packs?.get(`world.${allegiancePackName(reg)}`);
  if (found) return Promise.resolve(found);
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  return CompendiumCollection.createCompendium({ type: "JournalEntry", label: t("AllegiancesPack", { book: reg.book.label }), name: allegiancePackName(reg) });
}

/**
 * The book's Allegiances, one journal entry each in the Allegiances
 * compendium, written again in place on a second import.
 * @param {Source} reg
 * @param {string} key
 * @param {{name: string, html: string}[]} list
 * @param {Keeper} keeper
 */
export async function writeFactions(reg, key, list, keeper) {
  if (!list.length) return { name: key, misses: ["list"] };
  const pack = await allegiancePack(reg);
  const docs = await pack.getDocuments();
  /** @type {import("./keep.mjs").Entry[]} */
  const entries = [];
  for (const { name, html } of list) {
    const id = `${reg.book.id}.${allegianceKey(name)}`;
    const page = { name, type: "text", text: { content: html } };
    const old = docs.find((/** @type {any} */ d) => d.getFlag(MODULE_ID, "import")?.id === id);
    const doc = old ?? (await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name, pages: [page], flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }), { pack: pack.collection }));
    const _id = doc.pages.contents[0]?.id;
    // one the GM emptied of its page has nothing to bring up to date
    entries.push({ doc, made: !old, fields: [...fieldsOf({ name }), ...(_id ? [{ key: "text.content", change: { pages: [{ _id, name, text: { content: html } }] }, read: (/** @type {any} */ s) => s.pages.find((/** @type {any} */ p) => p._id === _id)?.text?.content }] : [])] });
  }
  await keeper.keep(entries);
  // the GM's own list of factions gets the new ones; without one, every Allegiance is on it
  const fresh = entries.filter((e) => e.made).map(({ doc }) => ({ name: doc.name, uuid: doc.uuid }));
  if (fresh.length && storedTables().factions) await setTable("factions", [...getTable("factions"), ...fresh]);
  return { name: t("AllegiancesPack", { book: reg.book.label }), pack: pack.collection, misses: [] };
}

/**
 * The imported Allegiance a pregen's line names: its own book's, or the one the GM offers by that name.
 * @param {Source} reg
 * @param {string} name
 * @returns {Promise<string>} its uuid, or "" for a hand-typed one
 */
export async function allegianceUuid(reg, name) {
  const pack = game.packs?.get(`world.${allegiancePackName(reg)}`);
  if (!pack) return factionLink(name);
  const index = await pack.getIndex();
  const hit = index.find((/** @type {any} */ e) => allegianceKey(e.name) === allegianceKey(name));
  return hit ? pack.getUuid(hit._id) : factionLink(name);
}

/**
 * @param {Source} reg
 * @returns {Promise<any>} the world journal folder this book's adventure goes in
 */
async function journalFolder(reg) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "JournalEntry" && f.getFlag(MODULE_ID, "book") === reg.book.id);
  if (found) return found;
  return foundry.documents.Folder.create(/** @type {any} */ ({ name: reg.book.label, type: "JournalEntry", flags: { [MODULE_ID]: { book: reg.book.id } } }));
}

/**
 * What a field entry's values are missing, the same for the review and the write.
 * @param {Pick<Entry, "kind"|"fields">} entry
 * @param {Record<string, any>} values
 * @returns {string[]}
 */
function missesOf(entry, values) {
  if (entry.kind === "hero") return heroPlan(values).misses;
  if (entry.kind === "npc") return values.name ? (values.biography ? [] : ["biography"]) : ["name"];
  if (entry.kind === "readaloud") return values.text ? [] : ["text"];
  if (entry.kind === "ability") return ["name", "text"].filter((k) => !values[k]);
  if (entry.kind === "start") return [...(!entry.fields?.questions || (Array.isArray(values.questions) && values.questions.length) ? [] : ["questions"]), ...(entry.fields?.title && !values.title ? ["title"] : [])];
  return [];
}

/**
 * The book's rules values into the table the automations read. Each value has
 * its own page; one the page does not yield is reported and left as it was.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 */
async function writeRules(reg, key, entry, pdf, cache, keeper) {
  /** @type {Record<string, number|string|boolean>} */
  const values = {};
  /** @type {string[]} */
  const misses = [];
  const typed = typedFor(reg, key);
  for (const [field, op] of Object.entries(entry.fields ?? {})) {
    const page = Number(op.page);
    const got = typed[field] ?? ruleValue(runOp(op, await runsOf(pdf, cache, page)));
    if (got === null) misses.push(field);
    else values[field] = got;
  }
  const said = splitFields(values, TICKS);
  const pages = printedPages(reg.book, entry.fields ?? {});
  if (entry.effects) {
    const effects = await readEffects(entry, pdf, cache);
    // the ones the module's rules put on stand in the same list, so the GM can change them there
    said.tables.effects = /** @type {any[]} */ ([...effects.rows, ...stateRows()]);
    Object.assign(pages, printedPages(reg.book, { effects: { page: Number(entry.effects[0]?.page) } }));
    misses.push(...effects.misses);
  }
  // what the GM wrote before any book gave the list stays in it
  const own = said.tables.effects && !bookWord().tables.effects ? getTable("effects").filter((r) => !r.key) : [];
  await setBookRules(reg.book.id, { ...said, pages });
  if (own.length) await setTable("effects", [...getTable("effects"), ...own]);
  return reportRules(keeper, misses);
}

/**
 * The ready-made effects a book gives, each name read off its page.
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readEffects(entry, pdf, cache) {
  const list = entry.effects ?? [];
  for (const { page } of list) await runsOf(pdf, cache, page);
  return effectsFrom(list, (op, page) => runOp(op, cache.get(page) ?? []));
}

/**
 * What an import says of the rules values: the ones left as the GM has them, and those not found.
 * @param {Keeper} keeper
 * @param {string[]} misses
 */
export function reportRules(keeper, misses) {
  for (const { key: id, label, now, book, take } of changedRules()) keeper.add({ id: `rules|${id}`, uuid: "", name: t("RulesValues"), label, yours: now, book, take });
  return { name: t("RulesValues"), misses };
}

/**
 * The things an entry tells of: the sections of a chapter read in full, or a list's items.
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readSections(entry, pdf, cache) {
  const rows = /** @type {import("./sections.mjs").Row[]} */ (entry.rows ?? []);
  if (entry.flow) return sectionsOf(await pagesOf([entry.flow.pages], pdf, cache), { flow: entry.flow, boxes: entry.boxes }, rows);
  const out = [];
  for (const row of rows) out.push(listItem(row, await readerOf(row, pdf, cache)));
  return out.filter((s) => s.name);
}

/** The keys of an entry's rows that were not found where they were measured. */
const missing = (/** @type {Entry} */ entry, /** @type {{row: {key: string}}[]} */ found) => (entry.rows ?? []).filter((r) => !r.end && !found.some((s) => s.row.key === r.key)).map((r) => String(r.key));

/**
 * The book's Professions as origin items, in a compendium of their own that
 * every player may pick from: each with its group's abilities, by their keys,
 * and what the book says of it. They are guidelines: nothing is forbidden.
 * @param {Register} reg
 * @param {string} key
 * @param {import("./sections.mjs").Section[]} list
 * @param {Keeper} keeper
 */
async function writeProfessions(reg, key, list, keeper) {
  if (!list.length) return { name: key, misses: ["sections"] };
  const said = (/** @type {string} */ html) => [...new DOMParser().parseFromString(html, "text/html").body.children].map((el) => el.textContent?.trim()).filter(Boolean).join("\n\n");
  return putItems(reg, "profession", t("ProfessionsPack", { book: reg.book.label }), list.map((s) => ({ name: s.name, type: ORIGIN, page: s.page, system: { kind: "profession", abilities: ABILITIES.filter((a) => a.group === s.row.group).map((a) => a.key), note: said(s.html) } })), keeper, "professions", {});
}

/**
 * The Profession a hero's line names, looked for once, as the hero is written: an imported one, else the sheet's own.
 * @param {string} name
 * @returns {Promise<any>} the item, or null for one only typed
 */
async function professionNamed(name) {
  const own = game.packs?.get(`${MODULE_ID}.${PROFESSIONS}`);
  for (const pack of /** @type {any[]} */ ([...(game.packs?.contents ?? []).filter((p) => p.collection.startsWith("world.sots-") && p.collection.endsWith("-professions")), ...(own ? [own] : [])])) {
    const hit = [...(await pack.getIndex())].find((/** @type {any} */ e) => keyOf(e.name) === keyOf(name));
    if (hit) return pack.getDocument(hit._id);
  }
  return null;
}

/**
 * An equipment entry's items, each with its fields and its text.
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readEquipment(entry, pdf, cache) {
  const out = [];
  const typeOf = CATEGORIES[String(entry.category)]?.fields ?? {};
  for (const s of await readSections(entry, pdf, cache)) {
    const found = valuesOf(s.row, await readerOf(s.row, pdf, cache));
    // a field of words keeps a number as one types it there
    const fields = Object.fromEntries(Object.entries(found.fields).map(([k, v]) => [k, typeOf[k]?.type === "string" ? String(v) : v]));
    out.push({ ...s, ...found, fields });
  }
  return out;
}

/**
 * Gear, Spheres, poisons and diseases as the system's equipment items, in a
 * world compendium of the book's own with a folder a category. One imported
 * before is written again in place.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 */
async function writeEquipment(reg, key, entry, pdf, cache, keeper) {
  const list = await readEquipment(entry, pdf, cache);
  if (!list.length) return { name: key, misses: ["entries"] };
  await ensureCategories();
  const categoryId = String(entry.category);
  const done = await putItems(reg, categoryId, CATEGORIES[categoryId].name, list.map((e) => (e.weapon ? { name: e.name, type: ABILITY_ITEM, page: e.page, system: { ...weaponSystem(e.weapon.modifier, e.weapon.tags), price: String(e.fields.cost ?? ""), note: e.text }, ranks: e.ranks } : { name: e.name, type: "equipment", page: e.page, system: { categoryId, fields: e.fields, notes: e.html }, ranks: e.ranks })), keeper);
  return { ...done, misses: [...missing(entry, list), ...list.flatMap((e) => e.misses.map((field) => `${e.name}: ${field}`))] };
}

/**
 * An ability a book adds to the printed ones, in its book's compendium: the
 * GM drops it on a hero. It gives Sorcery and can pay for a Lifestyle, as the
 * entry's pages say (core p. 221 to 223).
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 * @param {Keeper} keeper
 */
async function writeAbility(reg, key, entry, values, keeper) {
  const misses = missesOf(entry, values);
  if (!values.name) return { name: key, misses };
  const system = { categoryId: String(entry.group), rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, notes: `<p>${esc(String(values.text ?? "").replaceAll(/\s*\n\s*/gu, " "))}</p>` };
  return { ...(await putItems(reg, "abilities", t("OwnAbilities"), [{ name: String(values.name).trim(), type: "investigativeAbility", page: entry.page, system, role: roleFrom({ opens: true, lives: true }) }], keeper)), misses };
}

/** The combat ability a book's weapons are used with. */
const WEAPONS_WITH = "warfare";

/**
 * A weapon as the module's attack item keeps it.
 * @param {number} modifier
 * @param {string[]} tags
 */
function weaponSystem(modifier, tags) {
  const { hurts, dodgeable } = defaultRole(WEAPONS_WITH);
  return { kind: "attack", ability: WEAPONS_WITH, damage: { modifier, fixed: 0 }, tracks: hurts, dodgeable, tags };
}

/**
 * The weapons of an entry's table.
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readWeapons(entry, pdf, cache) {
  const out = [];
  for (const row of /** @type {import("./weapon-list.mjs").WeaponRow[]} */ (entry.rows ?? [])) out.push(weaponAt(row, await readerOf(row, pdf, cache)));
  return out.filter((w) => w.name);
}

/**
 * The weapons as the module's attack items, which a hero or a foe fights with once it is dropped on one.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 */
async function writeWeapons(reg, key, entry, pdf, cache, keeper) {
  const list = await readWeapons(entry, pdf, cache);
  if (!list.length) return { name: key, misses: ["rows"] };
  return putItems(reg, String(entry.category), t(`Weapons.${entry.category}`), list.map((w) => ({ name: w.name, type: ABILITY_ITEM, page: entry.page, system: { ...weaponSystem(w.modifier, w.tags), size: w.size, price: w.price, ranges: w.ranges } })), keeper);
}

/**
 * A chapter's text as journal pages: one a place the register lists, with its
 * plot hooks and the people it tells of, or one a title where it lists none.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readChapter(reg, entry, pdf, cache) {
  const title = t(`Chapter.${entry.title}`, { book: reg.book.label });
  /** @type {Record<number, import("./register.mjs").Box[]>} */
  const skip = {};
  for (const { page, ...box } of entry.boxes ?? []) (skip[page] ??= []).push(box);
  const blocks = entry.flow ? flowOf(await pagesOf([entry.flow.pages], pdf, cache), entry.flow, skip) : [];
  if (!entry.rows) {
    const chapters = chaptersOf(blocks, title);
    const places = chapters.map((c, i) => ({ ...c, key: `ch.${c.page}.${chapters.slice(0, i).filter((x) => x.page === c.page).length}`, group: { key: "", name: "" }, pins: [] }));
    return { title, places, hooks: [], people: [], misses: places.length ? [] : ["flow"] };
  }
  const { people, ...found } = placesOf(blocks, entry.rows, title, entry.people);
  const met = people.map(({ row, of, text }) => ({ key: row.key, of, text, name: String(runOp(row.name, cache.get(row.page) ?? [], undefined, text) ?? "") }));
  return { title, ...found, people: met.filter((x) => x.name), misses: [...found.misses, ...met.filter((x) => !x.name).map((x) => x.key)] };
}

/** @typedef {Awaited<ReturnType<typeof readChapter>>} Chapter */

/**
 * The people a chapter tells of, as characters with the stats left blank: the
 * book gives none.
 * @param {Register} reg
 * @param {Chapter["people"]} people
 * @param {Keeper} keeper
 * @returns {Promise<Map<string, any>>} each actor, by the person's key
 */
async function writePeople(reg, people, keeper) {
  const actors = new Map();
  for (const { key, of, name, text } of people) {
    const { actor, fresh } = await stamped(`${reg.book.id}.${key}`, reg, "npc", name);
    await keeper.keep([{ doc: actor, fresh, fields: fieldsOf({ name, "system.notes": text, "prototypeToken.actorLink": true, [`flags.${MODULE_ID}.npc.of`]: of }) }]);
    actors.set(key, actor);
  }
  return actors;
}

/**
 * What a place's page says for the GM alone, under its text: who is there and
 * its plot hooks, each a link. Foundry's own secret block, so a player shown
 * the page sees none of it.
 * @param {string} key the place's own
 * @param {{uuid: string, name: string}[]} people
 * @param {{uuid: string, name: string}[]} hooks
 */
function secretOf(key, people, hooks) {
  const list = (/** @type {string} */ label, /** @type {{uuid: string, name: string}[]} */ links) => (links.length ? `<h3>${esc(t(label))}</h3><ul>${links.map((l) => `<li>@UUID[${l.uuid}]{${esc(l.name)}}</li>`).join("")}</ul>` : "");
  const html = list("PeopleHere", people) + list("HooksHere", hooks);
  return html && `<section class="secret" id="secret-${key.replace(/\W/gu, "-")}">${html}</section>`;
}

/**
 * The chapter's map as a scene with its pins, and a pin for a page of another
 * chapter where the register names one.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {Chapter} chapter
 * @param {any} journal
 * @param {any} pdf
 * @param {Keeper} keeper
 * @returns {Promise<Result[]>}
 */
async function writeChapterMap(reg, key, entry, chapter, journal, pdf, keeper) {
  if (!entry.map) return [];
  const { page, spread, also = [], ...box } = entry.map;
  const name = t("Map", { name: chapter.title });
  const blob = spread ? await spreadCut(pdf.doc, page, box) : await pageCut(pdf.doc, page, box, 2);
  if (!blob) return [{ name, misses: ["map"] }];
  const src = await upload(`${reg.book.id}-${key}-map.webp`, blob, "image/webp");
  const pageBy = new Map(/** @type {any[]} */ (game.journal?.contents ?? []).filter((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.book === reg.book.id).flatMap((/** @type {any} */ j) => j.pages.contents.map((/** @type {any} */ p) => /** @type {const} */ ([p.getFlag(MODULE_ID, "page"), p]))));
  const pins = [...pinsOf(chapter.places).map((pin) => ({ ...pin, page: pageBy.get(pin.place) })), ...also.map(({ to, x, y }) => ({ key: `${key}.${to}`, page: pageBy.get(to), text: String(pageBy.get(to)?.name ?? ""), x, y }))];
  const notes = pins.filter((p) => p.page).map(({ key: pin, page: opens, text, x, y }) => ({ key: pin, page: opens, text, x, y }));
  const width = (spread ? 2 : 1) * (box.x1 - box.x0);
  const scene = await writeMap({ id: `${reg.book.id}.${key}`, book: reg.book.id, name, src, width, height: box.y1 - box.y0 }, journal, notes, keeper);
  return [{ name: `${name}: ${notes.length}`, uuid: scene.uuid, misses: pins.filter((p) => !p.page).map((p) => p.key) }];
}

/**
 * A chapter for the GM to read: a journal of its own, a page a place, with its
 * charts as pictures, its map as a scene, the people it tells of as characters
 * and its plot hooks as clues in a compendium the GM drags from into a scene.
 * A second import rewrites them in place.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 * @returns {Promise<Result[]>}
 */
async function writeChapter(reg, key, entry, pdf, cache, keeper) {
  const chapter = await readChapter(reg, entry, pdf, cache);
  const { title: name, places, hooks } = chapter;
  if (!places.length) return [{ name, misses: ["flow"] }];
  const misses = [...chapter.misses];
  const actors = await writePeople(reg, chapter.people, keeper);
  const pack = hooks.length ? await itemPack(reg, "hooks", t("HooksPack", { book: reg.book.label })) : null;
  // the pages name the clues and the clues their page, so a new clue has its id before either is written
  const had = new Map((pack ? await pack.getDocuments() : []).map((/** @type {any} */ d) => [d.getFlag(MODULE_ID, "import")?.id, d.id]));
  const placeName = new Map(places.map((p) => [p.key, p.name]));
  const clues = hooks.map((h) => ({
    ...h,
    id: String(had.get(`${reg.book.id}.hooks.${h.key}`) ?? foundry.utils.randomID()),
    name: `${placeName.get(h.of) ?? name}: ${clueName({ text: h.text, abilities: [], allegiances: [], general: false }, abilityName)}`,
  }));
  // one group is no grouping: its pages are listed plainly
  const every = [...new Map(places.map((p) => [p.group.key, p.group])).values()];
  const groups = every.length > 1 ? every : [];
  /** @type {{page: number, data: any}[]} */
  const wanted = places.map((p) => {
    const people = chapter.people.filter((x) => x.of === p.key).map((x) => ({ uuid: String(actors.get(x.key).uuid), name: x.name }));
    const own = clues.filter((c) => c.of === p.key).map((c) => ({ uuid: `Compendium.${pack.collection}.Item.${c.id}`, name: c.text.length > 80 ? `${c.text.slice(0, 80).replace(/\s+\S*$/u, "")}\u2026` : c.text }));
    return { page: p.page, data: { name: p.name, type: "text", text: { content: p.html + secretOf(p.key, people, own) }, ...(groups.length ? { category: p.group.key } : {}), flags: { [MODULE_ID]: { page: p.key } } } };
  });
  for (const { page, spread, ...box } of entry.pictures ?? []) {
    const blob = spread ? await spreadCut(pdf.doc, page, box) : await pageCut(pdf.doc, page, box, 2);
    if (!blob) {
      misses.push(t("PictureOn", { page: String(page - (reg.book.folio ?? 0)) }));
      continue;
    }
    const src = await upload(`${reg.book.id}-${key}-${page}.webp`, blob, "image/webp");
    const data = { name: t("PictureOn", { page: String(page - (reg.book.folio ?? 0)) }), type: "image", src, flags: { [MODULE_ID]: { page: `picture.${page}` } } };
    // a picture follows the text it was printed in
    const at = wanted.findIndex((w) => w.page > page);
    wanted.splice(at === -1 ? wanted.length : at, 0, { page, data });
  }
  wanted.forEach((w, i) => (w.data.sort = (i + 1) * 1000));
  const journal = await writeJournal(reg, key, name, wanted.map((w) => w.data), "page", keeper, { groups });
  /** @type {Result[]} */
  const results = [{ name, uuid: journal.uuid, misses }, ...[...actors.values()].map((a) => ({ name: String(a.name), uuid: a.uuid, misses: [] }))];
  results.push(...(await writeChapterMap(reg, key, entry, chapter, journal, pdf, keeper)));
  if (clues.length) {
    const pageOf = new Map(journal.pages.contents.map((/** @type {any} */ p) => [p.getFlag(MODULE_ID, "page"), p.uuid]));
    const list = clues.map((c) => ({ key: c.key, id: c.id, name: c.name, type: CLUE, page: c.page, system: { text: c.text, place: String(pageOf.get(c.of) ?? "") } }));
    results.push(await putItems(reg, "hooks", t("HooksPack", { book: reg.book.label }), list, keeper, "hooks"));
  }
  return results;
}

/**
 * A book's world compendium for its items, made where there is none yet.
 * @param {Source} reg
 * @param {string} alone a compendium of their own, by this name; "" for the book's gear
 * @param {string} label its name where it is one of their own
 * @param {object} [ownership]
 */
async function itemPack(reg, alone, label, ownership = GM_ONLY) {
  const packName = `sots-${reg.book.id}-${alone || "equipment"}`;
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  return game.packs?.get(`world.${packName}`) ?? (await CompendiumCollection.createCompendium({ type: "Item", label: alone ? label : t("ItemsPack", { book: reg.book.label }), name: packName, ...(alone && ownership === GM_ONLY ? { ownership } : {}) }));
}

/**
 * Puts a book's items into its world compendium, in a folder of their kind.
 * One imported before is written again in place.
 * @param {Source} reg
 * @param {string} categoryId the folder's key
 * @param {string} label the folder's name
 * @param {{name: string, type: string, page: number, system: any, role?: import("../sheet/layout.mjs").Role, ranks?: import("../rules/ranks-math.mjs").Row[], key?: string, id?: string}[]} list key: what a later import knows it by, where its name is not that; id: the one a new item gets
 * @param {Keeper} keeper
 * @param {string} [alone] a compendium of their own, by this name and the label, with no folder in it
 * @param {object} [ownership] who may see a compendium of their own: the GM only, unless it says
 */
export async function putItems(reg, categoryId, label, list, keeper, alone = "", ownership = GM_ONLY) {
  const pack = await itemPack(reg, alone, label, ownership);
  const folder = alone ? null : pack.folders.find((/** @type {any} */ f) => f.getFlag(MODULE_ID, "category") === categoryId) ?? (await foundry.documents.Folder.create(/** @type {any} */ ({ name: label, type: "Item", flags: { [MODULE_ID]: { category: categoryId } } }), { pack: pack.collection }));
  const had = new Map((await pack.getDocuments()).map((/** @type {any} */ d) => [d.getFlag(MODULE_ID, "import")?.id, d]));
  const create = [];
  /** @type {import("./keep.mjs").Entry[]} */
  const entries = [];
  for (const e of list) {
    const id = `${reg.book.id}.${categoryId}.${e.key ?? keyOf(e.name)}`;
    const old = had.get(id);
    const fields = [...itemFields(e.name, e.system), ...(e.ranks ? fieldsOf({ [`flags.${MODULE_ID}.ranks`]: e.ranks }) : [])];
    if (old) entries.push({ doc: old, fields });
    else create.push({ fields, ...(e.id ? { _id: e.id } : {}), name: e.name, system: e.system, type: e.type, folder: folder?.id, flags: { [MODULE_ID]: { import: { id, book: reg.book.id, page: e.page }, ...(e.role ? { role: e.role } : {}), ...(e.ranks ? { ranks: e.ranks } : {}) } } });
  }
  const { Item } = /** @type {any} */ (foundry).documents;
  const made = create.length ? await Item.createDocuments(create.map(({ fields: _, ...data }) => data), { pack: pack.collection, keepId: true }) : [];
  await keeper.keep([...entries, ...create.map((c, i) => ({ doc: made[i], made: true, fields: c.fields }))]);
  return { name: `${label}: ${list.length}`, pack: pack.collection, misses: [] };
}

/**
 * The book's lists of abilities as a journal the whole table can read, one
 * page an ability: the sheet shows a page when its ability is hovered, and
 * the GM edits it there. A second import rewrites the book's pages in place
 * and keeps any page the GM added.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 */
async function writeAbilityNotes(reg, entry, pdf, cache, keeper) {
  const list = await readSections(entry, pdf, cache);
  /** @type {any[]} */
  const pages = list.map((s) => ({ name: s.name, type: "text", text: { content: s.html }, flags: { [MODULE_ID]: { ability: s.row.ability } } }));
  const misses = missing(entry, list);
  const name = t("AbilitiesJournal", { book: reg.book.label });
  // every player reads it: the sheet's hover shows it to them
  if (pages.length) await writeJournal(reg, "abilities", name, pages, "ability", keeper, { ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, flags: { abilities: true } });
  // every hero's ability links to its page, as the GM would by dropping it
  await linkNotes();
  return { name, misses };
}

/** The uses an art entry may name: where the picture goes. */
const USES = ["cover", "handout", "logo", "paper", "foe", "hero", "ribbon", "map"];

/**
 * One picture from the book, found by the size it is stored at on its page,
 * saved in the world's own folder. The wordmark and paper go on the sheets,
 * the cover behind them as the theme's backdrop; the adventure journal shows
 * the cover and the handouts.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Art[]} art the pictures taken so far, for the adventure
 */
async function writeArt(reg, key, entry, pdf, art) {
  const use = String(entry.use);
  const blob = USES.includes(use) ? await pictureOf(pdf, entry) : null;
  if (!blob) return { name: key, misses: ["picture"] };
  const path = await upload(`${reg.book.id}-${key}.webp`, blob, "image/webp");
  await addToLibrary({ path, book: reg.book.id, label: reg.book.label, use });
  // a picture's text, read off its page, goes with it on the stage
  const caption = await captionOf(pdf, entry);
  art.push({ key, use, page: entry.page, path, foe: entry.foe, npc: entry.npc, hero: entry.hero, caption });
  if ((use === "logo" || use === "paper") && !sheetArt()[use]) await setSheetArt({ ...sheetArt(), [use]: path });
  // the theme reads its backdrop at start: it shows after the next reload
  if (use === "cover" && !game.settings?.get(MODULE_ID, "themeArt")) await game.settings?.set(MODULE_ID, "themeArt", path);
  return { name: t("Art", { use: t(`Use.${use}`) }), misses: [] };
}

/**
 * An art entry the GM left unchecked: the picture the last import took stays,
 * and what uses it (a foe's portrait, a handout page) goes on using it.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Art[]} art
 */
async function keepArt(reg, key, entry, pdf, art) {
  const file = `/${reg.book.id}-${key}.webp`;
  const had = library().find((e) => e.book === reg.book.id && e.path.endsWith(file));
  if (!had) return;
  const caption = await captionOf(pdf, entry);
  art.push({ key, use: String(entry.use), page: entry.page, path: had.path, foe: entry.foe, npc: entry.npc, hero: entry.hero, caption });
}

/** Every ability on the sheet by name, for reading who finds a clue. */
export const SHEET_ABILITIES = [
  ...ABILITIES.filter((a) => a.kind !== "track").map(({ key, name, kind, group }) => ({ key, name, ...(kind === "investigative" ? { group } : {}) })),
];

/**
 * The adventure's scenes as the GM dashboard reads them: each with its clues,
 * where it leads and the journal page it is told on. An Ally clue names its
 * Allegiance by the book's imported key, so the dashboard can find who holds it.
 * @param {Source} reg
 * @param {import("./clues.mjs").TypedScene[]} scenes
 * @param {any} journal
 * @param {Map<string, string>} chapterKeys each chapter page's key, by the heading a scene is titled with
 * @returns {Promise<{scenes: any[], misses: string[]}>}
 */
async function adventureScenes(reg, scenes, journal, chapterKeys) {
  const pack = game.packs?.get(`world.${allegiancePackName(reg)}`);
  const index = await pack?.getIndex();
  /** @type {Map<string, string>} each imported Allegiance's uuid by the key its name matches by */
  const keys = new Map([...(index ?? [])].map((/** @type {any} */ e) => [allegianceKey(String(e.name)), String(pack?.getUuid(e._id))]));
  /** @type {Set<string>} */
  const misses = new Set();
  const linked = (/** @type {string[]} */ names) => {
    const allegiances = [];
    const unlinked = [];
    for (const name of names) {
      // a clue may give a faction's name short: "Guild of Bakers" for "Guild of Bakers and Millers"
      const short = allegianceKey(name);
      const head = allegianceKey(`${name} +`).slice(0, -1);
      const uuid = keys.get(short) ?? [...keys].find(([k]) => k.startsWith(head))?.[1] ?? factionLink(name);
      if (uuid) allegiances.push(uuid);
      else {
        misses.add(`Ally: ${name}`);
        unlinked.push(name);
      }
    }
    return { allegiances, unlinked };
  };
  // the ready-made heroes a clue is for, as they stand in the world
  const heroes = new Map((game.actors?.contents ?? []).map((/** @type {any} */ a) => [a.getFlag(MODULE_ID, "import")?.id, String(a.id)]));
  const typed = scenes.map((s) => {
    // the scene's chapter page, by the key the import gave it
    const key = chapterKeys.get(s.title);
    const page = key ? journal.pages.contents.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "page") === key) : null;
    const sections = s.sections.map((x) => ({
      ...x,
      clues: x.clues.map((c) => ({
        ...c,
        // the book's names, read here once, as the imported Allegiances' uuids;
        // a name the list does not have is kept for the GM to link by hand
        ...linked(c.allegiances),
        ...(c.meant ? { meant: c.meant.flatMap((hero) => heroes.get(`${reg.book.id}.${hero}`) ?? []) } : {}),
      })),
    }));
    return { ...s, sections, kind: s.kind ?? "", montage: Boolean(s.montage), page: page?.id ?? "" };
  });
  return { scenes: typed, misses: [...misses] };
}

/**
 * An adventure's scenes, beats and clues, from its rows.
 * @param {Entry} entry
 * @param {import("./adventure.mjs").Block[]} blocks its text
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function readScenes(entry, blocks, pdf, cache) {
  const rows = /** @type {import("./clues.mjs").Row[]} */ (entry.rows ?? []);
  // the pages the rows read, once for them all
  await readerOf({ page: entry.page, rows }, pdf, cache);
  const runs = (/** @type {number} */ n) => cache.get(n) ?? [];
  return typedScenes(blocks, rows, (row, own) => (op) => runOp(op, runs(op.page ?? row.page), undefined, own, runs), SHEET_ABILITIES);
}

/** An entry of foes another book prints, read. */
async function readAway(/** @type {Entry} */ entry, /** @type {any} */ pdf, /** @type {Map<number, import("./register.mjs").Run[]>} */ cache) {
  const known = await registers();
  const rows = entry.rows ?? [];
  return awayFrom(rows, await readerOf({ page: entry.page, rows }, pdf, cache), (id) => known.find((r) => r.book.id === id)?.book.short ?? id);
}

/** An entry of tables to roll on, read. */
async function readTables(/** @type {Entry} */ entry, /** @type {any} */ pdf, /** @type {Map<number, import("./register.mjs").Run[]>} */ cache) {
  const rows = entry.rows ?? [];
  return tablesFrom(rows, await readerOf({ page: entry.page, rows }, pdf, cache));
}

/**
 * The foes the book only names, blank until the book that prints them is imported.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function writeAway(reg, entry, pdf, cache) {
  const found = await readAway(entry, pdf, cache);
  const folder = await foeFolder(reg);
  const made = await writeStandIns(reg.book, found.filter((x) => x.name), String(folder?.id));
  return { name: t("StandIns", { n: String(made.length) }), misses: found.filter((x) => !x.name).map((x) => x.key) };
}

/**
 * The book's tables to roll on.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Keeper} keeper
 */
async function writeTables(reg, entry, pdf, cache, keeper) {
  /** @type {Result[]} */
  const results = [];
  for (const { key, name, rows } of await readTables(entry, pdf, cache)) {
    const folder = await folderFor("RollTable", reg.book.id, reg.book.label);
    const table = await writeTable(reg.book, key, { name: name || key, rows, folder: String(folder.id) }, keeper);
    results.push({ name: String(table.name), uuid: table.uuid, misses: [...(name ? [] : ["name"]), ...rows.filter((r) => r.html === "<p></p>").map((r) => r.key)] });
  }
  return results;
}

/**
 * The adventure's maps on the Scenes played on them: the picture, its rooms
 * and the ways between them. A Scene that has a picture or rooms keeps them:
 * where the party stands and what the GM drew are on it.
 * @param {Register} reg
 * @param {string} scope the adventure's
 * @param {Entry} entry
 * @param {any} journal
 * @param {Art[]} art
 * @param {(op: import("./register.mjs").Op) => any} found
 * @param {Set<string>} left the scenes the GM left unchecked
 */
async function placeMaps(reg, scope, entry, journal, art, found, left) {
  const clues = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE && i.system.book === scope);
  const clue = (/** @type {string} */ key) => clues.find((i) => i.system.key === key)?.uuid;
  const updates = [];
  for (const map of entry.maps ?? []) {
    const picture = art.find((a) => a.key === map.art);
    const cut = reg.entries[map.art]?.cut;
    const numbers = (entry.rows ?? []).filter((r) => map.scenes.includes(r.key)).map((r) => Number(r.n));
    for (const scene of sceneDocs(journal)) {
      const { n, page } = scene.getFlag(MODULE_ID, "adventure");
      if (!picture || !cut || !numbers.includes(Number(n)) || left.has(`scene:${n}`)) continue;
      const holds = page ? [`${journal.uuid}.JournalEntryPage.${page}`] : [];
      updates.push({
        _id: scene.id,
        ...(scene.getFlag(MODULE_ID, "picture")?.src ? {} : { [`flags.${MODULE_ID}.picture`]: { src: picture.path, spots: [] } }),
        ...(!map.rooms.length || scene.getFlag(MODULE_ID, "rooms")?.list?.length ? {} : { [`flags.${MODULE_ID}.rooms`]: roomsOn(map, cut, found, { holds, clue }) }),
      });
    }
  }
  if (updates.length) await foundry.documents.Scene.updateDocuments(updates);
}

/** The keys of an adventure's rows nothing stands at. */
const unread = (/** @type {Entry} */ entry, /** @type {import("./adventure.mjs").Block[]} */ blocks) => (entry.rows ?? []).filter((r) => !blocks.some((b) => stands(b, r))).map((r) => String(r.key));

/**
 * An adventure's own title, read where the book prints it: a book with one
 * adventure, such as Losing Face, is titled by the book.
 * @param {Register} reg
 * @param {string} key the adventure's entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @returns {Promise<string>}
 */
async function adventureTitle(reg, key, pdf, cache) {
  const op = Object.values(reg.entries).find((e) => e.kind === "start" && e.adventure === key)?.fields?.title;
  if (!op) return reg.book.label;
  const page = Number(op.page);
  const got = runOp(op, await runsOf(pdf, cache, page));
  return typeof got === "string" && got ? got : reg.book.label;
}

/**
 * The book's adventure as a GM-only journal: the scene map first, then one
 * page a chapter, statblocks left out of the text and linked to the foes the
 * importer wrote. A second import rewrites the book's pages in place and
 * keeps any page the GM added.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Art[]} art the book's pictures: the cover opens the journal, a handout follows the chapter its page is in
 * @param {Line[]} lines
 * @param {Set<string>} unchecked
 * @param {Keeper} keeper
 */
async function writeAdventure(reg, key, entry, pdf, cache, art, lines, unchecked, keeper) {
  if (!entry.flow) return { name: key, misses: ["flow"] };
  const pages = await pagesOf([[entry.flow.pages[0], entry.flow.pages[1]]], pdf, cache);
  /** @type {Record<number, import("./register.mjs").Box[]>} */
  const skip = {};
  /** @type {Map<string, {uuid: string, name: string, many: import("../rules/muster-math.mjs").Many|null}>} the world's foes, by their rows' keys */
  const foes = new Map();
  for (const [k, e] of Object.entries(reg.entries)) {
    if (e.kind !== "foes") continue;
    for (const { id, row, boxes, name, many, fields } of await readFoes(reg, k, e, pdf, cache)) {
      for (const { page: n, ...box } of boxes) (skip[n] ??= []).push(box);
      const foe = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === id);
      if (foe) foes.set(row, { uuid: String(foe.uuid), name: name || String(fields.update.name), many });
    }
  }
  // a foe another book prints, by its stand-in
  /** @type {Map<string, {uuid: string, name: string}>} */
  const tables = new Map();
  for (const row of Object.values(reg.entries).flatMap((e) => (["standins", "tables"].includes(e.kind) ? e.rows ?? [] : []))) {
    const own = (/** @type {any} */ d) => d.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${row.key}`;
    const foe = game.actors?.find(own);
    const table = game.tables?.find(own);
    if (foe) foes.set(row.key, { uuid: String(foe.uuid), name: String(foe.name), many: null });
    if (table) tables.set(row.key, { uuid: String(table.uuid), name: String(table.name) });
  }
  // what stands apart from the text, such as a map or a table to roll on
  for (const { page: n, ...box } of entry.boxes ?? []) (skip[n] ??= []).push(box);
  const blocks = flowOf(pages, entry.flow, skip);
  const rows = /** @type {import("./clues.mjs").Row[]} */ (entry.rows ?? []);
  const found = await readerOf({ page: entry.page, rows, rewards: entry.rewards, maps: entry.maps }, pdf, cache);
  const rolled = (/** @type {string[]|undefined} */ keys) => (keys ?? []).flatMap((id) => tables.get(id) ?? []);
  // under a heading: the foe made from its stat block, the tables to roll on, a table as printed
  const links = rows.flatMap((r) => {
    const uuid = r.foe && foes.get(r.foe)?.uuid;
    const under = [...(uuid ? [{ uuid }] : []), ...rolled(r.tables), ...(r.grid ? [{ html: gridFrom(r.grid, onPage(found, r.page)).html }] : [])];
    return under.map((x) => ({ page: r.page, x: r.x, y: r.y, ...x }));
  });
  const scenes = await readScenes(entry, blocks, pdf, cache);
  for (const beat of scenes.flatMap((s) => s.sections)) beat.note = [beat.note, ...rolled(beat.tables).map((x) => `@UUID[${x.uuid}]{${x.name}}`)].filter(Boolean).join("\n\n");
  const [first, last] = entry.flow.pages;
  const result = await putAdventure(reg, key, {
    title: await adventureTitle(reg, key, pdf, cache),
    blocks,
    links,
    scenes,
    foes,
    art: art.filter((a) => a.use !== "handout" || (a.page >= first && a.page <= last)),
    lines,
    wild: entry.wild ?? [],
    misses: unread(entry, blocks),
  }, unchecked, keeper);
  const journal = importedJournal(reg, key);
  if (!result.uuid || !journal) return result;
  await placeMaps(reg, scopeOf(reg, key), entry, journal, art, found, leftIn(reg, key, unchecked));
  // what it gives at its end, unless the GM has changed it since
  if (entry.rewards && journal.getFlag(MODULE_ID, "rewards") === undefined) await journal.setFlag(MODULE_ID, "rewards", { page: `${reg.book.short ?? reg.book.label} p. ${entry.rewards.page - (reg.book.folio ?? 0)}`, rows: rewardsFrom(entry.rewards.rows, onPage(found, entry.rewards.page)) });
  return result;
}

/**
 * Writes an adventure a source was read for, a book's or an article's.
 * @param {Shelf} reg
 * @param {string} key
 * @param {{title: string, blocks: import("./adventure.mjs").Block[], links: (import("./register.mjs").Spot & {uuid?: string, name?: string, html?: string})[], scenes: import("./clues.mjs").TypedScene[], foes: Map<string, {uuid: string, name: string, many: import("../rules/muster-math.mjs").Many|null}>, art?: Art[], lines?: Line[], wild?: string[], misses?: string[], credit?: string}} told credit: whose it is, over its first page
 * @param {Set<string>} unchecked
 * @param {Keeper} keeper
 * @returns {Promise<Result>}
 */
export async function putAdventure(reg, key, { title, blocks, links, scenes, foes, art = [], lines = [], wild = [], misses = [], credit = "" }, unchecked, keeper) {
  const chapters = chaptersOf(blocks, title, links);
  if (!chapters.length) return { name: key, misses: ["flow"] };
  chapters[0].html = credit + chapters[0].html;
  // the map draws itself from the adventure's Scenes each time the page opens
  /** @type {any[]} */
  // each page keeps a key of its place in the book, so a second import finds it however the GM renamed it
  /** @type {any[]} */
  const wanted = [{ name: t("SceneMap"), type: "text", text: { content: `<p>${t("MapLive")}</p>` }, flags: { [MODULE_ID]: { sceneMap: true, page: "sceneMap" } } }];
  const cover = art.find((a) => a.use === "cover");
  if (cover) wanted.unshift({ name: t("Use.cover"), type: "image", src: cover.path, flags: { [MODULE_ID]: { page: "cover" } } });
  const handouts = art.filter((a) => a.use === "handout");
  /** @type {{key: string, chapter: string}[]} each handout page's key and the key of the chapter page it is shown with */
  const shownWith = [];
  /** @type {Map<string, string>} each chapter's page key, by its heading */
  const chapterKeys = new Map();
  chapters.forEach((c, i) => {
    // the chapter's book page, and its place among the chapters that start there
    const id = `ch.${c.page}.${chapters.slice(0, i).filter((x) => x.page === c.page).length}`;
    chapterKeys.set(c.name, id);
    wanted.push({ name: c.name, type: "text", text: { content: c.html }, flags: { [MODULE_ID]: { page: id } } });
    const next = chapters[i + 1]?.page ?? Infinity;
    handouts.filter((h) => h.page >= c.page && h.page < next).forEach((h, n) => {
      const name = `${c.name}: ${t("Use.handout")}${n ? ` ${n + 1}` : ""}`;
      shownWith.push({ key: `${id}.handout.${n}`, chapter: id });
      wanted.push(/** @type {any} */ ({ name, type: "image", src: h.path, image: { caption: h.caption ?? "" }, flags: { [MODULE_ID]: { handout: true, page: `${id}.handout.${n}` } } }));
    });
  });
  wanted.forEach((p, i) => (p.sort = (i + 1) * 1000));
  const id = `${reg.book.id}.${key}`;
  /** @type {any} */
  let journal = game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === id);
  if (!journal) {
    const folder = await journalFolder(reg);
    // the adventure is for the GM: players see none of it unless the GM shares it
    journal = await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name: title, folder: folder?.id, ownership: { default: 0 }, flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }));
  } else if (journal.name === reg.book.label && title !== reg.book.label) {
    // an adventure an earlier import named by its book takes its own title, unless the GM renamed it
    await journal.update({ name: title });
  }
  const keyOfPage = (/** @type {any} */ p) => String(p.flags?.[MODULE_ID]?.page ?? "") || undefined;
  // a page whose kind changed (the map was a picture) is made again
  const stale = journal.pages.contents.filter((/** @type {any} */ p) => wanted.some((w) => keyOfPage(w) === keyOfPage(p) && w.type !== p.type)).map((/** @type {any} */ p) => p.id);
  if (stale.length) await journal.deleteEmbeddedDocuments("JournalEntryPage", stale);
  // the book's pages by their keys; a page the GM added has none and is left alone
  await writePages(journal, wanted, keyOfPage, keeper);
  // the adventure's own title ribbon heads its journal
  const ribbon = art.find((a) => a.use === "ribbon");
  // unless the GM picked another header since
  if (ribbon && !journal.getFlag(MODULE_ID, "ribbon")) await journal.setFlag(MODULE_ID, "ribbon", ribbon.path);
  const typed = await adventureScenes(reg, scenes, journal, chapterKeys);
  // the people the book names without stats, and the lines read aloud, by their scene
  const npcs = (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.book === reg.book.id && a.getFlag(MODULE_ID, "npc") && (a.getFlag(MODULE_ID, "npc").adventure ?? key) === key);
  for (const s of typed.scenes) {
    s.fights = fightsOf(s, foes);
    s.foes = [...new Set(s.fights.flatMap((/** @type {any} */ f) => f.foes.map((/** @type {any} */ x) => x.uuid)))];
    s.cast = npcs.filter((/** @type {any} */ a) => a.getFlag(MODULE_ID, "npc").scene === s.n).map((/** @type {any} */ a) => a.uuid);
    s.readaloud = lines.filter((l) => l.scene === s.n).map((l) => ({ key: l.key, text: l.text, speaker: l.speaker, ...(l.kept ? { kept: true } : {}) }));
  }
  // each scene a Scene, each clue a Clue item, for the GM to open and edit
  const scope = scopeOf(reg, key);
  const left = leftIn(reg, key, unchecked);
  await writeScenes({ id: scope, label: title }, journal, typed.scenes, left, keeper);
  await writeFights(scope, journal, typed.scenes, left, keeper);
  await linkHandouts(journal, shownWith, keeper);
  // the book's wild cards, unless the GM has picked them since
  if (journal.getFlag(MODULE_ID, "wild") === undefined) await journal.setFlag(MODULE_ID, "wild", wild);
  return { name: String(journal.name), uuid: journal.uuid, misses: [...misses, ...typed.misses] };
}

/**
 * A hero's abilities arrive from the sheet's compendium a moment after the
 * actor: wait for them before setting their ratings.
 * @param {any} actor
 */
async function abilitiesOf(actor) {
  const count = () => actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility").length;
  // as many as the sheet's compendium holds
  const all = sheetAbilities(MODULE_ID).length;
  for (let i = 0; i < 100 && count() < all; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  return actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility");
}

/**
 * @param {Register} reg
 * @param {string} key
 * @param {Record<string, string|number|boolean|null>} values
 * @param {Art[]} art the pictures taken so far: a hero's becomes its portrait
 * @param {Keeper} keeper
 */
const writeHero = (reg, key, values, art, keeper) => putHero(reg, key, heroPlan(values), keeper, null, art);

/**
 * Writes a hero a source was read for, a book's or an article's.
 * @param {Source} reg
 * @param {string} key
 * @param {import("./hero.mjs").HeroPlan} plan
 * @param {Keeper} keeper
 * @param {{origin: any, ability: any}|null} [kin] the imported Ancestry it is of, and the ability of its own
 * @param {Art[]} [art] the pictures taken so far: a hero's becomes its portrait
 * @returns {Promise<Result>}
 */
export async function putHero(reg, key, plan, keeper, kin = null, art = []) {
  const { actor, fresh } = await stamped(`${reg.book.id}.${key}`, reg, "pc", /** @type {string|undefined} */ (plan.update.name) ?? key);
  if (!actor) return { name: key, misses: plan.misses };
  // a second import corrects the book's values but keeps play: points spent stay spent
  const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
  const spent = /** @type {any[]} */ (sheet.allegiances ?? []);
  const id = () => foundry.utils.randomID();
  const used = new Set(read("best", sheet.best).filter((b) => b.mark).map((b) => b.text));
  const best = plan.best.reduce((list, b) => add("best", list, id(), { ...b, mark: used.has(b.text) }), /** @type {any[]} */ ([]));
  /** @type {any[]} */
  let allegiances = [];
  for (const a of plan.allegiances) {
    const uuid = await allegianceUuid(reg, a.name);
    // the line as played: by its linked Allegiance, else the book's name it was imported under
    const was = spent.find((e) => (uuid && e.uuid === uuid) || (!e.uuid && e.name === a.name));
    allegiances = add("allegiances", allegiances, id(), { ...a, pool: was?.pool ?? a.rating, unranked: was?.unranked ?? 0, uuid });
  }
  const spheres = plan.spheres.reduce((list, name) => add("spheres", list, id(), { name, ...plan.affects }), /** @type {any[]} */ ([]));
  // a list as the book has it: an entry's id, and what play has marked or spent, are not the book's
  const listField = (/** @type {import("../sheet/lists.mjs").ListName} */ name, /** @type {any[]} */ list, /** @type {string[]} */ keys) => ({
    key: `flags.${MODULE_ID}.sheet.${name}`,
    change: { [`flags.${MODULE_ID}.sheet.${name}`]: list },
    read: (/** @type {any} */ s) => read(name, s.flags?.[MODULE_ID]?.sheet?.[name]).map((e) => Object.fromEntries(keys.map((k) => [k, e[k]]))),
  });
  /** @type {import("./keep.mjs").Field[]} */
  const fields = [
    ...fieldsOf({ ...plan.update, ...figureOf(art, key, actor), ...(plan.ancestry ? { [`flags.${MODULE_ID}.sheet.origin`]: "ancestry" } : {}) }),
    listField("best", best, ["text"]),
    { ...listField("allegiances", allegiances, ["name", "side", "rating"]), show: (v) => v.map((/** @type {any} */ e) => `${e.name} ${e.rating}`).join(", ") || shown("") },
    listField("spheres", spheres, ["name", "health", "morale"]),
  ];
  // ratings, by each ability's sheet key; Health and Morale by the resource they link to
  const abilities = await abilitiesOf(actor);
  for (const item of abilities) {
    const track = item.system.linkToResource ? /** @type {"health"|"morale"} */ (item.system.resourceId) : null;
    const n = track ? plan.tracks[track] : plan.ratings[abilityKey(item, MODULE_ID)];
    if (n !== undefined) fields.push({ key: `rating.${track ?? abilityKey(item, MODULE_ID)}`, label: String(item.name), book: n, items: [{ "_id": item.id, "system.rating": n, ...(fresh ? { "system.pool": n } : {}) }], read: (s) => s.items.find((/** @type {any} */ i) => i._id === item.id)?.system.rating });
  }
  // what the book gave in Investigative ranks, for the points a small group adds to them
  const printed = abilities.filter((i) => i.type === "investigativeAbility").reduce((n, i) => n + (plan.ratings[abilityKey(i, MODULE_ID)] ?? 0), plan.ancestry?.rating ?? 0);
  fields.push({ key: `flags.${MODULE_ID}.sheet.printed`, change: { [`flags.${MODULE_ID}.sheet.printed`]: printed }, read: (s) => s.flags?.[MODULE_ID]?.sheet?.printed, quiet: true });
  // the Profession, where the sheet keeps it
  const isOccupation = (/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1;
  if (plan.profession) {
    fields.push({
      key: "profession",
      book: plan.profession,
      read: (s) => s.items.find(isOccupation)?.name ?? "",
      make: async () => {
        const def = await professionNamed(plan.profession);
        if (def) {
          await giveOrigin(actor, def);
          return;
        }
        const occupation = actor.items.find(isOccupation);
        if (occupation) await occupation.update({ name: plan.profession });
        else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name: plan.profession, system: { slotIndex: -1 } }]);
      },
    });
  }
  if (kin) {
    fields.push({
      key: "origin",
      book: String(kin.origin.name),
      read: (s) => s.items.find((/** @type {any} */ i) => i.type === ORIGIN)?.name ?? "",
      make: () => giveOrigin(actor, kin.origin, { opens: false }),
    });
  }
  // the ability an Ancestry has of its own, in the box the sheet keeps for it
  if (plan.ancestry) {
    const { rating } = plan.ancestry;
    const name = t("AncestryAbility", { name: plan.ancestry.name });
    const isIt = (/** @type {any} */ i) => i.type === "investigativeAbility" && i.flags?.[MODULE_ID]?.imported === "ancestry";
    const have = actor.items.find((/** @type {any} */ i) => isIt(i.toObject()));
    fields.push({
      key: "ancestry",
      label: name,
      book: rating,
      firm: true,
      read: (s) => s.items.find(isIt)?.system.rating ?? "",
      ...(have ? { items: [{ "_id": have.id, "system.rating": rating }] } : { make: () => actor.createEmbeddedDocuments("Item", [{ ...(kin ? /** @type {any} */ (game.items)?.fromCompendium(kin.ability) : {}), type: "investigativeAbility", name, system: { categoryId: game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry"), rating, pool: rating, min: 0, max: CIRCLES.investigative, ...(kin ? { notes: kin.ability.system.notes } : {}) }, flags: { [MODULE_ID]: { imported: "ancestry", ...(kin ? { source: kin.ability.uuid } : {}) } } }]) }),
    });
  }
  // gear and weapons, each known by the book's words for it: one on the sheet stays as the
  // table has it, one the table took off is offered again
  const importedAs = (/** @type {any} */ i) => {
    const said = i.flags?.[MODULE_ID]?.imported;
    return said === true ? i.name : said;
  };
  plan.gear.forEach((name, n) => fields.push({
    key: `gear.${name}`,
    label: t("Field.gear"),
    book: name,
    firm: true,
    read: (s) => (s.items.some((/** @type {any} */ i) => i.type === "equipment" && importedAs(i) === name) ? name : ""),
    make: () => actor.createEmbeddedDocuments("Item", [{ type: "equipment", name, sort: (n + 1) * 1000, system: { categoryId: "general" }, flags: { [MODULE_ID]: { imported: name } } }]),
  }));
  // a weapon's damage modifier, on an attack item the hero fights with
  for (const w of plan.weapons) {
    const at = `${w.ability}:${w.name}`;
    const isIt = (/** @type {any} */ i) => {
      const said = i.flags?.[MODULE_ID]?.imported;
      return i.system?.kind === "attack" && i.system.ability === w.ability && (said === at || (said === true && (!w.name || i.name === w.name)));
    };
    const have = actor.items.find((/** @type {any} */ i) => isIt(i.toObject()));
    fields.push({
      key: `weapon.${at}`,
      label: t("Field.weapon"),
      book: { name: w.name, modifier: w.modifier },
      firm: true,
      read: (s) => {
        const i = s.items.find(isIt);
        return i ? { name: w.name, modifier: i.system.damage.modifier } : "";
      },
      show: (v) => (v ? `${v.name || abilityName(w.ability)} ${v.modifier < 0 ? "" : "+"}${v.modifier}` : shown("")),
      ...(have ? { items: [{ "_id": have.id, "system.damage.modifier": w.modifier }] } : { make: () => giveWeapons(actor, [{ ...w, imported: at }]) }),
    });
  }
  await keeper.keep([{ doc: actor, fresh, fields }]);
  return { name: String(actor.name), uuid: actor.uuid, misses: plan.misses };
}

/**
 * An entry's ops: its layout's, every box moved by how far the page's print
 * sits from where the layout was measured, and its own.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {import("./register.mjs").Run[]} runs
 * @returns {Record<string, any>|null} null when nothing is printed where the page's layout starts
 */
function opsOf(reg, entry, runs) {
  if (!entry.layout) return entry.fields ?? {};
  const layout = reg.layouts?.[entry.layout];
  const { page, at } = entry;
  if (!layout || !at || !runs.some((r) => stands({ page, x: r.x, y: r.y }, { page, ...at }))) return null;
  const dx = at.x - layout.at.x;
  const dy = at.y - layout.at.y;
  const moved = (/** @type {import("./register.mjs").Box} */ box) => ({ x0: box.x0 + dx, x1: box.x1 + dx, y0: box.y0 + dy, y1: box.y1 + dy });
  const shared = Object.entries(layout.fields).map(([field, op]) => [field, { ...op, ...(op.box ? { box: moved(op.box) } : {}), ...(op.boxes ? { boxes: op.boxes.map(moved) } : {}) }]);
  return { ...Object.fromEntries(shared), ...entry.fields };
}

/**
 * Reads every entry of a recognised book and writes it into the world.
 * @param {Register} reg
 * @param {Awaited<ReturnType<typeof openPdf>>} pdf
 * @param {Set<string>} [skip] the entries the GM left unchecked
 * @param {Keeper} [keeper] lists what it left as the table has it
 * @returns {Promise<Result[]>}
 */
export async function importBook(reg, pdf, skip = new Set(), keeper = new Keeper()) {
  const worked = await workedOn(reg.book.id);
  /** @type {Map<number, import("./register.mjs").Run[]>} */
  const pages = new Map();
  /** @type {Result[]} */
  const results = [];
  const rank = (/** @type {Entry} */ e) => (ORDER.indexOf(e.kind) + ORDER.length + 1) % (ORDER.length + 1);
  const entries = Object.entries(reg.entries).sort(([, a], [, b]) => rank(a) - rank(b));
  /** @type {Art[]} */
  const art = [];
  /** @type {Line[]} */
  const lines = [];
  for (const [key, entry] of entries) {
    // what the GM left unchecked in the review stays as it is in the world, and
    // what depends on it goes on using what the world already has
    if (skip.has(key)) {
      if (entry.kind === "art") await keepArt(reg, key, entry, pdf, art);
      if (entry.kind === "readaloud") lines.push({ scene: Number(entry.scene), key, text: "", speaker: "", kept: true });
      continue;
    }
    if (entry.kind === "rules") {
      results.push(await writeRules(reg, key, entry, pdf, pages, keeper));
      continue;
    }
    if (entry.kind === "abilities") {
      results.push(await writeAbilityNotes(reg, entry, pdf, pages, keeper));
      continue;
    }
    if (entry.kind === "art") {
      results.push(await writeArt(reg, key, entry, pdf, art));
      continue;
    }
    if (entry.kind === "chapter") {
      results.push(...(await writeChapter(reg, key, entry, pdf, pages, keeper)));
      continue;
    }
    if (entry.kind === "specials") {
      results.push(await writeSpecials(reg, key, entry, pdf, pages, keeper));
      continue;
    }
    if (entry.kind === "foes") {
      results.push(...(await writeFoes(reg, key, entry, pdf, pages, skip, art, keeper)));
      continue;
    }
    if (entry.kind === "standins") {
      results.push(await writeAway(reg, entry, pdf, pages));
      continue;
    }
    if (entry.kind === "tables") {
      results.push(...(await writeTables(reg, entry, pdf, pages, keeper)));
      continue;
    }
    if (entry.kind === "equipment") {
      results.push(await writeEquipment(reg, key, entry, pdf, pages, keeper));
      continue;
    }
    if (entry.kind === "weapons") {
      results.push(await writeWeapons(reg, key, entry, pdf, pages, keeper));
      continue;
    }
    if (entry.kind === "professions") {
      results.push(await writeProfessions(reg, key, await readSections(entry, pdf, pages), keeper));
      continue;
    }
    if (entry.kind === "allegiances") {
      results.push(await writeFactions(reg, key, await readSections(entry, pdf, pages), keeper));
      continue;
    }
    if (entry.kind === "adventure") {
      results.push(await writeAdventure(reg, key, entry, pdf, pages, art, lines, skip, keeper));
      continue;
    }
    const found = await readValues(reg, key, entry, pdf, pages);
    if (!found) {
      results.push({ name: key, misses: [t("NoAnchor")] });
      continue;
    }
    const { values } = found;
    if (entry.kind === "hero") results.push(await writeHero(reg, key, values, art, keeper));
    else if (entry.kind === "npc") results.push(await writeNpc(reg, key, entry, values, art, keeper));
    else if (entry.kind === "ability") results.push(await writeAbility(reg, key, entry, values, keeper));
    else if (entry.kind === "readaloud") results.push(keepReadAloud(reg, key, entry, values, lines));
    else if (entry.kind === "start") results.push(await writeStart(reg, entry, values, art, keeper));
  }
  await noteImport(reg, worked, art.length);
  // a foe another book only named takes its numbers from this one
  const { blank } = await fillStandIns(keeper);
  results.push(...missingBooks(blank.filter((a) => a.getFlag(MODULE_ID, "import")?.book === reg.book.id)).map((name) => ({ name, misses: [] })));
  return results;
}

/**
 * Ends an import: marks how it left each document, and notes for the shelf
 * what the source has brought.
 * @param {Source} reg
 * @param {Awaited<ReturnType<typeof workedOn>>} worked what was worked on before it began
 * @param {number} art how many pictures it took
 * @param {string[]} [articles] the articles it read, for a site
 */
export async function noteImport(reg, worked, art, articles) {
  await stampBook(reg.book.id, worked);
  // the shelf shows what the last import brought
  const ours = (/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.book === reg.book.id;
  const actors = /** @type {any[]} */ (game.actors?.contents ?? []).filter(ours);
  await game.settings?.set(MODULE_ID, BOOKS, {
    ...books(),
    [reg.book.id]: { at: Date.now(), art, foes: actors.filter((a) => a.type === "npc" && !a.getFlag(MODULE_ID, "npc")).length + (game.packs?.get(`world.${foePackName(reg)}`)?.index.size ?? 0), heroes: actors.filter((a) => a.type === "pc").length, ...(articles ? { articles: [...new Set([...(books()[reg.book.id]?.articles ?? []), ...articles])] } : {}) },
  });
}

/**
 * Reads a field entry's values off its page, as the import writes them.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} pages
 * @returns {Promise<{values: Record<string, any>, read: Record<string, any>, ops: Record<string, any>}|null>} read: the page's own word, without what the GM typed over it; null when the page does not hold what the entry reads
 */
async function readValues(reg, key, entry, pdf, pages) {
  if (!pages.has(entry.page)) pages.set(entry.page, await pageRuns(pdf.doc, entry.page));
  const ops = opsOf(reg, entry, pages.get(entry.page) ?? []);
  if (!ops) return null;
  // ink is read off a picture of the page, drawn only for the entries that look at it
  const picture = Object.values(ops).some((op) => ["dots", "rings", "ring"].includes(op.op)) ? await pagePicture(pdf.doc, entry.page) : undefined;
  /** @type {Record<string, any>} */
  const values = {};
  for (const [field, op] of Object.entries(ops)) {
    // a list with a place for each of its entries
    if (Array.isArray(op)) {
      const found = await readerOf({ page: entry.page, op }, pdf, pages);
      values[field] = op.map(found).filter((v) => v !== null);
      continue;
    }
    // an op may read another page than its entry's
    const at = Number(/** @type {any} */ (op).page ?? entry.page);
    for (const page of [at, ...(op.boxes ?? []).flatMap((/** @type {any} */ b) => b.page ?? [])]) if (!pages.has(page)) pages.set(page, await pageRuns(pdf.doc, page));
    values[field] = runOp(op, pages.get(at) ?? [], at === entry.page ? picture : undefined, "", (page) => pages.get(page) ?? []);
  }
  return { values: { ...values, ...typedFor(reg, key) }, read: values, ops };
}

/** The world setting that keeps what the GM typed over the book's readings. */
const READINGS = "readings";
const readings = () => /** @type {import("./readings.mjs").Reading[]} */ (/** @type {any} */ (game.settings)?.get(MODULE_ID, READINGS) ?? []);

/**
 * What the GM typed over an entry's readings, by field.
 * @param {Source} reg
 * @param {string} key
 */
export const typedFor = (reg, key) => typedIn(readings(), reg.book.id, key);

/** The world setting that notes each book's last import, for the shelf. */
const BOOKS = "books";

/** @returns {Record<string, {at: number, art: number, foes: number, heroes: number, articles?: string[]}>} what each book and site has brought into this world */
export function books() {
  try {
    return /** @type {any} */ (game.settings?.get(MODULE_ID, BOOKS)) ?? {};
  } catch {
    return {};
  }
}

/** Each kind of entry's group in the review, in the book's chapter colours. */
const GROUPS = /** @type {Record<string, {group: string, colour: string}>} */ ({
  foes: { group: "foes", colour: "var(--sots-extras-c-foe)" },
  standins: { group: "foes", colour: "var(--sots-extras-c-foe)" },
  tables: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  specials: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  hero: { group: "heroes", colour: "var(--sots-extras-c-ink)" },
  npc: { group: "people", colour: "var(--sots-extras-c-group-people)" },
  readaloud: { group: "people", colour: "var(--sots-extras-c-group-people)" },
  art: { group: "art", colour: "var(--sots-extras-c-slate)" },
  rules: { group: "rules", colour: "var(--sots-extras-c-group-rules)" },
  abilities: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  chapter: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  allegiances: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  professions: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  equipment: { group: "items", colour: "var(--sots-extras-c-group-items)" },
  ability: { group: "items", colour: "var(--sots-extras-c-group-items)" },
  weapons: { group: "items", colour: "var(--sots-extras-c-group-items)" },
  adventure: { group: "adventure", colour: "var(--sots-extras-c-handout)" },
});

/** @typedef {{name: string, misses: string[], uuid?: string, pack?: string}} Result uuid, pack: what was written, to open from the list */
/** @typedef {{key: string, group: string, colour: string, label: string, page: number, box: import("./register.mjs").Box|null, thumb: string, lines: string[], misses: string[], low: boolean, sub?: boolean, figure?: string, blocks?: [number, number], at?: string, fields?: ReviewField[], judge?: () => string[], tag?: string, off?: string, heading?: string, article?: string}} ReviewItem tag: a word beside it; off: why it cannot be ticked; heading: what its group is called; article: the one it was read from; figure: the row whose picture it shows; blocks: the first and last block of its article it was read from; at: the printed page, where the label needs one to tell it apart; fields: the readings the GM may type over; judge: what is still missed after they did */
/** @typedef {{key: string, label: string, kind: import("./readings.mjs").Kind, read: string, said: string, flag: boolean, long: boolean, type: string}} ReviewField read: the book's reading as text; said: the one the import will write */

/** What a page of the PDF is called: by the number printed on it, or, before page 1, by its place. */
const printedAt = (/** @type {number} */ page, /** @type {Register|undefined} */ reg) => {
  const n = page - (reg?.book.folio ?? 0);
  return n > 0 ? t("ArtOn", { page: String(n) }) : t("FrontPage", { n: String(page) });
};

/** A value as its field shows it. */
const asText = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.join("\n") : textOf(v));

/** What a reading is called: an ability's by its own name, a rule's as the rules form has it. */
const nameOf = (/** @type {string} */ key) => (key.startsWith("ability.") ? abilityName(key.slice(8)) : RULES.some((r) => r.key === key) ? ruleName(key) : labelOf(key));

/**
 * A reading for the GM to check, and to type over.
 * @param {string} key
 * @param {import("./readings.mjs").Kind} kind
 * @param {unknown} found
 * @param {unknown} said
 * @returns {ReviewField}
 */
export const fieldFor = (key, kind, found, said) => ({ key, kind, label: nameOf(key), read: asText(found), said: asText(said), flag: kind === "flag", long: kind === "list" || asText(said).length > 60 || asText(said).includes("\n"), type: kind === "number" ? "number" : "text" });

/**
 * What the review shows of a foe: its values to type over, and what it does.
 * @param {ReturnType<typeof typedFoe>} fields
 */
export const foeReview = ({ update, read: found, specials, attacks, misses }) => ({
  fields: Object.entries(update).filter(([, v]) => typeof v === "string" || typeof v === "number").map(([k, v]) => fieldFor(k, typeof v === "number" ? "number" : "text", found[k], v)),
  lines: [...attacks.map((a) => `${a.ability}: +${a.bonus}`), ...specials.map((s) => s.name + (s.cost ? ` (${s.cost})` : ""))],
  misses,
  low: misses.length > 0,
});

/**
 * An adventure's scenes, each with its clues under it, to check and keep or leave.
 * @param {Shelf} reg
 * @param {string} key the adventure's entry
 * @param {import("./clues.mjs").TypedScene[]} scenes
 * @returns {ReviewItem[]}
 */
export const tellingItems = (reg, key, scenes) => scenes.flatMap((scene) => {
  const clues = scene.sections.flatMap((x) => x.clues);
  const line = { group: "scenes", colour: "var(--sots-extras-c-group-scenes)", page: scene.from, box: null, thumb: "" };
  return [
    { ...line, key: reviewKey(reg, key, `scene:${scene.n}`), label: scene.title, lines: [t("Clues", { n: String(clues.length) }), ...(scene.revelation ? [scene.revelation] : [])], misses: [], low: false },
    ...clues.map((c) => {
      const who = c.general ? [t("Anyone")] : [...c.abilities.map(abilityName), ...c.allegiances];
      return { ...line, key: reviewKey(reg, key, `clue:${c.id}`), label: clueName(c, abilityName), lines: [c.text, ...(c.gm ? [`GM: ${c.gm}`] : []), who.join(", ")], misses: who.length ? [] : ["who"], low: !who.length, sub: true };
    }),
  ];
});

/**
 * Reads every entry of a book without writing anything, so the GM can check
 * each against its page first. An entry that misses a value is a low match.
 * @param {Register} reg
 * @param {any} pdf
 * @returns {Promise<ReviewItem[]>}
 */
export async function reviewBook(reg, pdf) {
  /** @type {Map<number, import("./register.mjs").Run[]>} */
  const pages = new Map();
  // the review leads with what the GM checks most: the book's people and foes, then its art
  const REVIEW = ["foes", "standins", "tables", "hero", "npc", "readaloud", "art", "rules", "abilities", "specials", "allegiances", "chapter", "adventure"];
  const rank = (/** @type {Entry} */ e) => (REVIEW.indexOf(e.kind) + REVIEW.length + 1) % (REVIEW.length + 1);
  /** @type {ReviewItem[]} */
  const items = [];
  /** @type {ReviewItem[]} the adventure's scenes and clues, listed after the rest */
  const sceneItems = [];
  for (const [key, entry] of Object.entries(reg.entries).sort(([, a], [, b]) => rank(a) - rank(b))) {
    const { group, colour } = GROUPS[entry.kind] ?? { group: "other", colour: "var(--sots-extras-c-slate)" };
    if (entry.kind === "foes") {
      // a bestiary: each foe to check and keep on its own
      const readIn = await readFoes(reg, key, entry, pdf, pages);
      if (!readIn.length) items.push({ key, group, colour, label: key, page: entry.page, box: null, thumb: "", lines: [], misses: ["foes"], low: true });
      for (const { key: own, row, page, boxes, fields } of readIn) {
        const box = boxes.find((b) => b.page === page);
        items.push({ key: own, group, colour, label: String(fields.update.name), page, box: box ? { x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 } : null, thumb: "", ...foeReview(fields), figure: row });
      }
      continue;
    }
    const item = { key, group, colour, label: key, page: entry.page, box: /** @type {import("./register.mjs").Box|null} */ (null), thumb: "", lines: /** @type {string[]} */ ([]), misses: /** @type {string[]} */ ([]), low: false, fields: /** @type {ReviewField[]} */ ([]), judge: /** @type {(() => string[])|undefined} */ (undefined) };
    if (entry.kind === "art") {
      item.label = t(`Use.${entry.use}`);
      item.at = printedAt(entry.page, reg);
      const blob = await pictureOf(pdf, entry, 1);
      if (blob) item.thumb = URL.createObjectURL(blob);
      else item.misses.push("picture");
      item.box = entry.cut ?? null;
    } else if (entry.kind === "equipment") {
      const found = await readEquipment(entry, pdf, pages);
      item.label = `${CATEGORIES[String(entry.category)]?.name ?? key}: ${found.length}`;
      if (!found.length) item.misses.push("entries");
      item.misses.push(...missing(entry, found), ...found.flatMap((e) => e.misses.map((field) => `${e.name}: ${field}`)));
      item.lines.push(...found.map((e) => e.name));
    } else if (entry.kind === "weapons") {
      const found = await readWeapons(entry, pdf, pages);
      item.label = `${t(`Weapons.${entry.category}`)}: ${found.length}`;
      if (!found.length) item.misses.push("rows");
      item.lines.push(...found.map((w) => [w.name, w.size, w.price, w.modifier < 0 ? w.modifier : `+${w.modifier}`, ...w.tags].filter(Boolean).join("; ")));
    } else if (["abilities", "allegiances", "professions"].includes(entry.kind)) {
      const found = await readSections(entry, pdf, pages);
      item.label = entry.kind === "abilities" ? t("AbilitiesJournal", { book: reg.book.label }) : t(entry.kind === "professions" ? "Professions" : "Allegiances", { n: String(found.length) });
      item.misses.push(...missing(entry, found));
      item.lines.push(...found.map((s) => s.name));
    } else if (entry.kind === "standins" || entry.kind === "tables") {
      const away = entry.kind === "standins";
      const found = away ? await readAway(entry, pdf, pages) : await readTables(entry, pdf, pages);
      item.label = t(away ? "StandIns" : "RollTables", { n: String(found.length) });
      item.misses.push(...found.filter((x) => !x.name).map((x) => x.key));
      item.lines.push(...found.map((x) => x.name));
    } else if (entry.kind === "rules") {
      item.label = t("RulesValues");
      const typed = typedFor(reg, key);
      item.judge = () => item.fields.filter((f) => f.said === "").map((f) => f.key);
      for (const [field, op] of Object.entries(entry.fields ?? {})) {
        const at = Number(op.page);
        if (!pages.has(at)) pages.set(at, await pageRuns(pdf.doc, at));
        // the same reading the write makes
        const got = ruleValue(runOp(op, pages.get(at) ?? []));
        item.fields.push(fieldFor(field, kindOfOp(op.op), got, typed[field] ?? got));
        if (got === null && typed[field] === undefined) item.misses.push(field);
        item.page = at;
      }
      const effects = await readEffects(entry, pdf, pages);
      item.misses.push(...effects.misses);
      item.lines.push(...effects.rows.map((r) => String(r.name)));
    } else if (entry.kind === "chapter") {
      const { title, places, hooks, people, misses } = await readChapter(reg, entry, pdf, pages);
      item.label = title;
      item.misses.push(...misses);
      item.lines.push(...places.map((p) => p.name), ...people.map((p) => p.name), ...(hooks.length ? [t("Hooks", { n: String(hooks.length) })] : []), ...(entry.map ? [t("Pins", { n: String(pinsOf(places).length + (entry.map.also ?? []).length) })] : []));
    } else if (entry.kind === "specials") {
      item.label = t("SpecialsJournal", { book: reg.book.label });
      const list = await readSpecials(entry, pdf, pages);
      if (!list.length) item.misses.push("list");
      item.lines.push(...list.map((s) => `${s.name}: ${s.note || s.cost}`));
    } else if (entry.kind === "adventure") {
      item.label = await adventureTitle(reg, key, pdf, pages);
      item.page = entry.flow?.pages[0] ?? entry.page;
      const [from, to] = entry.flow?.pages ?? [];
      if (from && to) item.lines.push(t("Pages", { from: String(from - (reg.book.folio ?? 0)), to: String(to - (reg.book.folio ?? 0)) }));
      // the chapters it will write, read as the write reads them
      if (!entry.flow) item.misses.push("flow");
      else {
        /** @type {Record<number, import("./register.mjs").Run[]>} */
        const flow = {};
        for (let n = entry.flow.pages[0]; n <= entry.flow.pages[1]; n++) {
          if (!pages.has(n)) pages.set(n, await pageRuns(pdf.doc, n));
          flow[n] = pages.get(n) ?? [];
        }
        // the stat blocks leave the text, as they do when it is written
        /** @type {Record<number, import("./register.mjs").Box[]>} */
        const blocked = {};
        for (const [k, e] of Object.entries(reg.entries)) if (e.kind === "foes") for (const { boxes } of await readFoes(reg, k, e, pdf, pages)) for (const { page: n, ...box } of boxes) (blocked[n] ??= []).push(box);
        for (const { page: n, ...box } of entry.boxes ?? []) (blocked[n] ??= []).push(box);
        const blocks = flowOf(flow, entry.flow, blocked);
        const chapters = chaptersOf(blocks, item.label);
        if (!chapters.length) item.misses.push("flow");
        const scenes = await readScenes(entry, blocks, pdf, pages);
        if (chapters.length) item.lines.push(t("Chapters", { n: String(chapters.length) }), t("Scenes", { n: String(scenes.length) }));
        // each scene, and each clue under it, to check and keep or leave
        item.misses.push(...unread(entry, blocks));
        sceneItems.push(...tellingItems(reg, key, scenes));
      }
    } else {
      const readIn = await readValues(reg, key, entry, pdf, pages);
      if (!readIn) item.misses.push(t("NoAnchor"));
      else {
        const { values, ops } = readIn;
        item.label = entry.kind === "start" ? (entry.scene === undefined ? t("TitleScene", { adventure: String(values.title ?? reg.book.label) }) : t("SceneAsks", { adventure: await adventureTitle(reg, String(entry.adventure), pdf, pages), n: String(entry.scene) })) : entry.kind === "allegiances" ? t("Allegiances", { n: String(values.list?.length ?? 0) }) : entry.kind === "readaloud" ? t("ReadAloud", { name: String(values.text ?? key).slice(0, 40) }) : String(values.name ?? key).split("\n")[0].slice(0, 60);
        item.misses.push(...missesOf(entry, values));
        item.fields = Object.entries(ops).map(([k, op]) => fieldFor(k, Array.isArray(op) ? "list" : kindOfOp(op.op), readIn.read[k], values[k]));
        item.judge = () => missesOf(entry, { ...readIn.read, ...typedFor(reg, key) });
        // the part of the page the entry reads, to show against it
        const boxes = Object.values(ops).flat().flatMap((op) => (op.boxes ?? [op.box]).map((b) => ({ page: op.page ?? entry.page, ...b }))).filter((b) => Number(b.page) === entry.page);
        if (boxes.length) item.box = { x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) };
      }
    }
    item.low = item.misses.length > 0;
    items.push(item);
  }
  items.push(...sceneItems);
  // a foe or person shows the figure the book draws them with
  for (const item of items) {
    const figure = Object.entries(reg.entries).find(([, e]) => e.kind === "art" && (item.figure ? e.foe === item.figure : e.npc === item.key || e.hero === item.key));
    if (figure) item.thumb = items.find((i) => i.key === figure[0])?.thumb ?? "";
  }
  return items;
}

/** Pixels a point in the review's page preview. */
const PREVIEW = 1.5;

/** @returns {Promise<Map<string, string>>} the server's path of each book PDF it holds, by book id */
export async function held() {
  try {
    const { files } = await picker().browse("data", SHELF);
    return new Map(/** @type {string[]} */ (files).map((p) => [decodeURIComponent(p.split("/").pop() ?? "").toLowerCase(), p]).filter(([n]) => n.endsWith(".pdf")).map(([n, p]) => [n.slice(0, -4), p]));
  } catch {
    return new Map(); // no folder yet
  }
}

/**
 * The GM's window. A shelf of the books the importer knows, each with what
 * its last import brought; then, for one book, four steps in order: choose
 * the PDF, check it is the edition the importer measured, review every entry
 * against its page, and write what was kept to the world.
 */
export class ImporterApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-importer",
    classes: ["sots-extras", "sots-frame", "sots-importer"],
    window: { title: "SOTS-EXTRAS.Import.Title", resizable: true },
    position: opensAt("wide"),
    actions: { begin: ImporterApp.#onBegin, fetch: ImporterApp.#onFetch, save: ImporterApp.#onSave, shelf: ImporterApp.#onShelf, review: ImporterApp.#onReview, select: ImporterApp.#onSelect, toggle: ImporterApp.#onToggle, toggleAll: ImporterApp.#onToggleAll, choose: ImporterApp.#onChoose, read: ImporterApp.#onRead, import: ImporterApp.#onImport, take: ImporterApp.#onTake, openPack: ImporterApp.#onOpenPack, takeOut: ImporterApp.#onTakeOut, seeRules: ImporterApp.#onSeeRules },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/importer.hbs`, scrollable: [".sots-importer-list"] } };

  /** @type {Register[]} */
  #registers = [];
  /** @type {string} the book being imported, or "" on the shelf */
  #book = "";
  /** @type {import("./article-import.mjs").Site[]} */
  #sites = [];
  /** @type {import("./article-import.mjs").Site|null} the site whose articles are being imported, in place of a book */
  #site = null;
  /** @type {import("./article-import.mjs").Read[]} its articles, and once they are read only the picked ones */
  #articles = [];
  /** @type {import("./article.mjs").Post[]} the site's articles with nothing to import */
  #reading = [];
  #step = 1;
  /** @type {{reg: Register, pdf: Awaited<ReturnType<typeof openPdf>>}|null} */
  #found = null;
  #status = "";
  /** @type {ReviewItem[]} */
  #items = [];
  /** @type {Set<string>} */
  #skip = new Set();
  #selected = "";
  /** @type {Map<number, {src: string, width: number, height: number}>} */
  #previews = new Map();
  /** @type {{name: string, misses: string[]}[]} */
  #results = [];
  /** @type {import("./keep.mjs").Kept[]} what the import left as the table has it */
  #kept = [];
  #busy = false;
  /** @type {Map<string, string>} the book PDFs the server holds, read on the shelf */
  #held = new Map();
  /** @type {File|null} the PDF picked from this computer, kept to save to the server */
  #file = null;
  #address = "";

  /** The short name of the book being imported, which its pages are (page-links.mjs). */
  get printed() {
    return this.#registers.find((r) => r.book.id === this.#book)?.book.short ?? "";
  }

  /** The picked PDF's own address, for as long as it is picked; empty for one the server holds. */
  get picked() {
    if (!this.#file) return "";
    this.#address ||= URL.createObjectURL(this.#file);
    return this.#address;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if (!this.#registers.length) this.#registers = (await registers()).filter((r) => r.schema === SCHEMA);
    if (!this.#sites.length) this.#sites = await sites();
    if (!this.#book) this.#held = await held();
    const done = books();
    const art = library();
    const ready = new Map(this.#registers.map((r) => {
      const last = done[r.book.id];
      const cover = art.find((e) => e.book === r.book.id && e.use === "ribbon") ?? art.find((e) => e.book === r.book.id && e.use === "cover");
      return [r.book.id, { id: r.book.id, ready: true, label: r.book.label, cover: last ? (cover?.path ?? "") : "", imported: Boolean(last), held: this.#held.has(r.book.id), summary: last ? t("Summary", { art: String(last.art), foes: String(last.foes), heroes: String(last.heroes) }) : "", date: last ? new Date(last.at).toLocaleDateString() : "" }];
    }));
    // every book the game has, the ones the importer does not read yet too; each says where to get it until its PDF is on the server
    const sold = new Map(BOOKS_SOLD.map((b) => [b.id, b]));
    const shelf = [...new Set([...sold.keys(), ...ready.keys()])].map((id) => {
      const b = sold.get(id);
      return { id, label: b?.label ?? "", held: this.#held.has(id), rules: hasBookRules(id), ...ready.get(id), buy: this.#held.has(id) ? "" : (b?.buy ?? ""), buyTip: t(b?.free ? "BuyFree" : "BuyTip") };
    });
    const reg = this.#registers.find((r) => r.book.id === this.#book);
    const site = this.#site;
    const choosing = Boolean(site) && this.#step === 1;
    const selected = this.#items.find((i) => i.key === this.#selected) ?? null;
    const groups = [...new Set(this.#items.map((i) => i.group))].map((group) => {
      const items = this.#items.filter((i) => i.group === group);
      return { group, label: items[0]?.heading ?? t(`Group.${group}`), colour: items[0]?.colour ?? "", ...this.#ticked(items), items: items.map((i) => ({ ...i, kept: !this.#skip.has(i.key), on: i.key === this.#selected, rules: choosing ? this.#rulesAt(i.key) : null })) };
    });
    const kept = this.#items.filter((i) => !this.#skip.has(i.key)).length;
    return Object.assign(context, {
      shelf: !reg && !site,
      sites: this.#sites.map((s) => {
        const { site: { id, label, host }, articles, reading = [] } = s;
        const book = sourceOfSite(s).book.id;
        const n = done[book]?.articles?.length ?? 0;
        const of = Object.keys(articles).length;
        return { id, book, label, url: `https://${host}/`, about: t(`Web.About.${id}`), imported: n > 0, count: n ? t("Web.Imported", { n, of }) : t("Web.Count", { n: of }), read: reading.length ? t("Web.ToRead", { n: reading.length }) : "" };
      }),
      site: Boolean(site),
      choosing,
      readLabel: t(kept === 1 ? "Web.ReadOne" : "Web.Read", { n: kept }),
      reading: choosing ? this.#reading : [],
      books: shelf,
      book: reg?.book.label ?? site?.site.label ?? "",
      steps: [1, 2, 3, 4].map((n) => ({ n, label: t(`${site ? "Web.Step" : "Step"}.${n}`), on: n === this.#step, done: n < this.#step })),
      step: { [this.#step]: true },
      status: this.#status,
      busy: this.#busy,
      found: Boolean(this.#found),
      held: this.#held.has(this.#book),
      canSave: Boolean(this.#file) && !this.#held.has(this.#book),
      groups,
      all: this.#ticked(this.#items),
      tally: t(choosing ? "Web.Picked" : "Checked", { n: String(kept), of: String(this.#items.length) }),
      kept,
      selected: selected && this.#selection(selected),
      own: this.#kept,
      yesNo: { false: t("Kept.No"), true: t("Kept.Yes") },
      results: this.#results.map((r) => ({ ...r, misses: r.misses.join(", ") })),
    });
  }

  /** How the optional rules of an article in the list stand; null for one that brings none. */
  #rulesAt(/** @type {string} */ key) {
    const from = this.#articles.find((a) => a.key === key);
    return from ? rulesOf(from) : null;
  }

  /**
   * Opens the importer on a book, or on the list of a site's articles with one of them ticked.
   * @param {string} book the id its import is noted under
   * @param {string} [article]
   */
  static async openOn(book, article = "") {
    const app = /** @type {ImporterApp} */ (foundry.applications.instances.get("sots-extras-importer") ?? new ImporterApp());
    await app.render({ force: true });
    app.bringToFront();
    // an import under way is not dropped for it
    if (app.#busy) return;
    const site = app.#sites.find((s) => sourceOfSite(s).book.id === book);
    if (!site) {
      await app.#begin(book);
      return;
    }
    await app.#choose(site);
    if (app.#items.some((i) => i.key === article && !i.off) && app.#skip.delete(article)) await app.render();
    app.element.querySelector(`[data-key="${article}"]`)?.scrollIntoView({ block: "center" });
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSeeRules(_event, target) {
    await openOptions(target.dataset.from);
  }

  /**
   * How much of a list is ticked, for the box that ticks all of it.
   * @param {ReviewItem[]} items
   */
  #ticked(items) {
    const open = items.filter((i) => !i.off);
    const kept = open.filter((i) => !this.#skip.has(i.key)).length;
    return { every: kept > 0 && kept === open.length, some: kept > 0 && kept < open.length, state: kept === 0 ? "false" : kept === open.length ? "true" : "mixed" };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const input = /** @type {HTMLInputElement|null} */ (this.element.querySelector("input[type=file]"));
    input?.addEventListener("change", () => {
      void this.#pick(input.files?.[0]);
    });
    for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (this.element.querySelectorAll("[data-reading]"))) {
      el.addEventListener("change", () => {
        void this.#type(el);
      });
    }
    // the box the entry reads, in view on its page
    this.element.querySelector(".sots-importer-box")?.scrollIntoView({ block: "center" });
    this.element.querySelector(".sots-importer-read")?.scrollIntoView({ block: "start" });
  }

  /**
   * The selected entry with its page, and the box it reads as shares of the page.
   * @param {ReviewItem} item
   */
  #selection(item) {
    const reg = this.#registers.find((r) => r.book.id === this.#book);
    const page = this.#previews.get(item.page);
    const pct = (/** @type {number} */ n, /** @type {number} */ of) => `${((n / of) * 100).toFixed(2)}%`;
    return {
      ...item,
      misses: item.misses.map((m) => (m.includes(" ") ? m : nameOf(m))),
      article: this.#site && articleOf(this.#site, this.#articles, item),
      printed: printedAt(item.page, reg),
      preview: page?.src ?? "",
      box: page && item.box && { left: pct(item.box.x0, page.width), top: pct(item.box.y0, page.height), width: pct(item.box.x1 - item.box.x0, page.width), height: pct(item.box.y1 - item.box.y0, page.height) },
    };
  }

  /**
   * Keeps what the GM typed over a reading; a blank field goes back to the book's.
   * @param {HTMLInputElement} el
   */
  async #type(el) {
    const item = this.#items.find((i) => i.key === this.#selected);
    const field = item?.fields?.find((f) => f.key === el.dataset.reading);
    if (!item || !field) return;
    const value = valueOf(field.kind, el.value);
    if (value === null && el.value.trim()) ui.notifications?.warn(t("NotNumber", { field: field.key }), { console: false });
    const own = value !== null && asText(value) !== field.read ? value : null;
    await game.settings?.set(MODULE_ID, READINGS, /** @type {any} */ (withReading(readings(), this.#site ? sourceOfSite(this.#site).book.id : this.#book, item.key, field.key, own)));
    field.said = own === null ? field.read : asText(own);
    if (item.judge) {
      item.misses = item.judge();
      item.low = item.misses.length > 0;
    }
    await this.render();
  }

  /** @param {Blob|undefined} file a File picked here keeps, to save to the server */
  async #pick(file) {
    if (!file) return;
    await this.#release();
    this.#status = t("Reading");
    await this.render();
    const got = await recognise(file);
    if ("problem" in got) this.#status = got.problem;
    else if (got.reg.book.id !== this.#book) {
      await got.pdf.release();
      this.#status = t("Other", { book: got.reg.book.label, want: this.#registers.find((r) => r.book.id === this.#book)?.book.label ?? "" });
    } else {
      this.#found = got;
      this.#file = file instanceof File ? file : null;
      this.#step = 2;
      this.#status = t("Found", { book: got.reg.book.label });
    }
    await this.render();
  }

  async #release() {
    await this.#found?.pdf.release();
    this.#found = null;
    this.#file = null;
    URL.revokeObjectURL(this.#address);
    this.#address = "";
    for (const item of this.#items) if (item.thumb) URL.revokeObjectURL(item.thumb);
    this.#items = [];
    this.#site = null;
    this.#articles = [];
    this.#reading = [];
    this.#skip = new Set();
    this.#previews = new Map();
    this.#selected = "";
    this.#results = [];
    this.#kept = [];
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onBegin(_event, target) {
    await this.#begin(String(target.dataset.book));
  }

  async #begin(/** @type {string} */ book) {
    await this.#release();
    this.#book = book;
    this.#step = 1;
    this.#status = "";
    await this.render();
  }

  /**
   * Takes out what a book or a site's articles brought; another book's word, and
   * what the GM changed by hand, stay.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTakeOut(_event, target) {
    const id = String(target.dataset.book);
    const book = [...this.#registers, ...this.#sites.map(sourceOfSite)].find((r) => r.book.id === id)?.book.label ?? id;
    const left = await takeOut(id, book);
    if (left === null) return;
    // with nothing of it left, the shelf offers it as new
    if (!left) await game.settings?.set(MODULE_ID, BOOKS, Object.fromEntries(Object.entries(books()).filter(([k]) => k !== id)));
    // a rule with nothing left to say it is no longer played by
    await turnOff(id);
    await this.render();
  }

  /** @this {ImporterApp} */
  static async #onShelf() {
    await this.#release();
    this.#book = "";
    this.#status = "";
    await this.render();
  }

  /**
   * Reads the book's PDF from the server, then as if picked.
   * @this {ImporterApp}
   */
  static async #onFetch() {
    const path = this.#held.get(this.#book);
    if (!path || this.#busy) return;
    this.#status = t("Reading");
    await this.render();
    const blob = await fetch(foundry.utils.getRoute(path)).then((r) => (r.ok ? r.blob() : null), () => null);
    if (blob) {
      await this.#pick(blob);
      return;
    }
    this.#status = t("FetchFailed");
    await this.render();
  }

  /**
   * Puts the picked PDF in the server's book folder, as the GM could by hand.
   * @this {ImporterApp}
   */
  static async #onSave() {
    if (!this.#file || this.#busy) return;
    this.#busy = true;
    this.#status = t("Saving");
    await this.render();
    try {
      try {
        await picker().createDirectory("data", SHELF);
      } catch {
        // it is there already
      }
      const res = await picker().upload("data", SHELF, new File([this.#file], `${this.#book}.pdf`, { type: "application/pdf" }), {}, { notify: false });
      if (!res?.path) throw new Error("not saved");
      this.#held.set(this.#book, res.path);
      this.#status = t("Saved");
    } catch {
      this.#status = t("SaveFailed");
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * Reads the book without writing, for the review.
   * @this {ImporterApp}
   */
  static async #onReview() {
    if (!this.#found || this.#busy) return;
    this.#busy = true;
    this.#status = t("Reading");
    await this.render();
    try {
      this.#items = await reviewBook(this.#found.reg, this.#found.pdf);
      // a low match is left unchecked, so nothing doubtful is written silently
      this.#skip = new Set(this.#items.filter((i) => i.low).map((i) => i.key));
      this.#step = 3;
      this.#status = "";
      await this.#show(this.#items.find((i) => i.low) ?? this.#items[0]);
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /** @param {ReviewItem|undefined} item */
  async #show(item) {
    if (item) this.#selected = item.key;
    if (!item || !this.#found) return;
    if (!this.#previews.has(item.page)) this.#previews.set(item.page, await pagePreview(this.#found.pdf.doc, item.page, PREVIEW));
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSelect(_event, target) {
    await this.#show(this.#items.find((i) => i.key === target.closest("[data-key]")?.getAttribute("data-key")));
    await this.render();
  }

  /**
   * @this {ImporterApp}
   * @param {Event} event
   * @param {HTMLElement} target
   */
  static async #onToggle(event, target) {
    event.stopPropagation();
    const key = String(target.closest("[data-key]")?.getAttribute("data-key"));
    if (this.#skip.has(key)) this.#skip.delete(key);
    else this.#skip.add(key);
    await this.render();
  }

  /**
   * Ticks a whole list, or one group of it; with all of it ticked, clears it.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onToggleAll(_event, target) {
    const { group } = target.dataset;
    const items = this.#items.filter((i) => !i.off && (group === undefined || i.group === group));
    const { every } = this.#ticked(items);
    for (const { key } of items) {
      if (every) this.#skip.add(key);
      else this.#skip.delete(key);
    }
    await this.render();
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onChoose(_event, target) {
    const site = this.#sites.find((s) => s.site.id === target.dataset.site);
    if (site && !this.#busy) await this.#choose(site);
  }

  /**
   * Lists a site's articles: those imported before are ticked, or the first
   * time all but the ones marked playtest or optional.
   * @param {import("./article-import.mjs").Site} site
   */
  async #choose(site) {
    await this.#release();
    this.#book = "";
    this.#site = site;
    this.#step = 1;
    this.#busy = true;
    this.#status = t("Web.Listing", { site: site.site.label });
    await this.render();
    try {
      [this.#articles, this.#reading] = [await readArticles(site), await readingOf(site)];
      this.#items = articleItems(this.#articles);
      const had = books()[sourceOfSite(site).book.id]?.articles ?? [];
      this.#skip = new Set(this.#articles.filter((a) => !a.read || (had.length ? !had.includes(a.key) : a.article.tag)).map((a) => a.key));
      this.#status = "";
    } catch {
      this.#status = t("Web.Failed", { site: site.site.label });
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * Reads the ticked articles for the review.
   * @this {ImporterApp}
   */
  static async #onRead() {
    if (!this.#site || this.#busy) return;
    this.#articles = this.#articles.filter((a) => !this.#skip.has(a.key));
    this.#items = entryItems(this.#site, this.#articles);
    this.#skip = new Set(this.#items.filter((i) => i.low).map((i) => i.key));
    this.#step = 3;
    await this.#show(this.#items.find((i) => i.low) ?? this.#items[0]);
    await this.render();
  }

  /** @this {ImporterApp} */
  static async #onImport() {
    const found = this.#found;
    const site = this.#site;
    if (!(found || site) || this.#busy) return;
    this.#busy = true;
    this.#step = 4;
    this.#status = t("Importing", { book: found?.reg.book.label ?? site?.site.label });
    await this.render();
    try {
      const keeper = new Keeper();
      if (found) this.#results = await importBook(found.reg, found.pdf, this.#skip, keeper);
      else if (site) this.#results = await writeArticles(site, this.#articles, this.#skip, keeper);
      this.#kept = keeper.kept;
      this.#status = t("Done", { n: this.#results.length });
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onOpenPack(_event, target) {
    await /** @type {any} */ (game.packs?.get(String(target.dataset.pack)))?.render(true);
  }

  /**
   * Puts the book's word over a value the table changed.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTake(_event, target) {
    const row = this.#kept.find((k) => k.id === target.closest("[data-kept]")?.getAttribute("data-kept"));
    if (!row || row.taken) return;
    await row.take();
    await this.render();
  }

  /** @override */
  async _onClose(/** @type {any} */ options) {
    await this.#release();
    return super._onClose(options);
  }
}

export function registerImporter() {
  // a rule turned on or off shows on its article's line
  Hooks.on(/** @type {any} */ (OPTION_HOOK), () => {
    void foundry.applications.instances.get("sots-extras-importer")?.render();
  });
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsImportList: `modules/${MODULE_ID}/templates/importer-list.hbs` });
    game.settings?.registerMenu(MODULE_ID, "importer", {
      name: "SOTS-EXTRAS.Import.Title",
      label: "SOTS-EXTRAS.Import.Open",
      hint: "SOTS-EXTRAS.Import.Hint",
      icon: "fa-solid fa-book-open",
      type: /** @type {any} */ (ImporterApp),
      restricted: true,
    });
    game.settings?.register(MODULE_ID, READINGS, /** @type {any} */ ({ scope: "world", config: false, type: Array, default: [] }));
    game.settings?.register(MODULE_ID, BOOKS, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
  });
  // a way in at the foot of the Compendium sidebar, for the GM
  Hooks.on("renderCompendiumDirectory", (/** @type {any} */ _app, /** @type {HTMLElement} */ html) => {
    if (!game.user?.isGM || html.querySelector(".sots-importer-open")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sots-importer-open";
    button.innerHTML = `<i class="fa-solid fa-book-open"></i> ${t("Open")}`;
    // one importer window: a second click brings it forward
    button.addEventListener("click", () => {
      void (/** @type {any} */ (foundry).applications.instances.get("sots-extras-importer") ?? new ImporterApp()).render({ force: true });
    });
    const footer = html.querySelector(".directory-footer") ?? html.appendChild(Object.assign(document.createElement("footer"), { className: "directory-footer action-buttons" }));
    footer.append(button);
  });
}

/**
 * A page's runs, read from the book once an import.
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {number} n the page, counted from 1
 */
async function runsOf(pdf, cache, n) {
  const runs = cache.get(n) ?? (await pageRuns(pdf.doc, n));
  cache.set(n, runs);
  return runs;
}

/**
 * An art entry's picture: drawn art is cut from the page as printed, stored art is taken as the book keeps it.
 * @param {any} pdf
 * @param {Entry} entry
 * @param {number} [scale] pixels a point, for a cut
 */
async function pictureOf(pdf, entry, scale) {
  if (entry.cut) return pageCut(pdf.doc, entry.page, entry.cut, scale);
  return (await pageImages(pdf.doc, entry.page)).find((i) => i.width === entry.width && i.height === entry.height)?.blob(entry.crop);
}

/** The text printed with an art entry's picture, in one line. */
const captionOf = async (/** @type {any} */ pdf, /** @type {Entry} */ entry) => (entry.caption ? linesIn(await pageRuns(pdf.doc, entry.page), entry.caption).join(" ") : "");
