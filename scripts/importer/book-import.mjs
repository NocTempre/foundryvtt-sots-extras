/**
 * Writes a book the importer has recognised into the world, entry by entry.
 * Nothing read from the book is stored in the module; it lands in the
 * world's documents, stamped with the entry's key so a second import updates
 * them in place.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CIRCLES, roleFrom } from "../sheet/layout.mjs";
import { ABILITIES, defaultRole } from "../sheet/abilities.mjs";
import { allegianceKey } from "../sheet/allegiance-key.mjs";
import { withFactions } from "./allegiance.mjs";
import { importedHeroes } from "../sheet/ready-heroes.mjs";
import { linkNotes } from "../sheet/notes.mjs";
import { writeTable } from "./roll-table.mjs";
import { CATEGORIES } from "../gumshoe/categories.mjs";
import { ensureCategories } from "../gumshoe/configure.mjs";
import { ORIGIN } from "../sheet/origin.mjs";
import { ABILITY_ITEM } from "../sheet/ability-item.mjs";
import { heroPlan } from "./hero.mjs";
import { folderFor } from "../adventure/scenes.mjs";
import { fieldsOf, Keeper } from "./keep.mjs";
import { mapOf, pinsOn, writeMap } from "./map-scene.mjs";
import { fitted } from "./setting.mjs";
import { stemOf } from "../sheet/art-math.mjs";
import { addToLibrary, library, setSheetArt, SHEET_ART, sheetArt, upload } from "../sheet/art.mjs";
import { bookWord, changedRules, setBookRules, setTable } from "../rules/rules.mjs";
import { printedPages, ruleValue, splitFields } from "./rules-fields.mjs";
import { stateRows } from "../rules/effects.mjs";
import { BOOKS, books } from "../imported.mjs";
import { runOp } from "./register.mjs";
import { ahead, byPage } from "./ahead.mjs";
import { fillStandIns, missingBooks } from "./stand-in.mjs";
import { stampBook, workedOn } from "./take-out.mjs";
import { getTable, storedTables, TABLES } from "../rules/table-store.mjs";
import { columnsOf } from "../rules/table-schema.mjs";
import { esc, words } from "../text.mjs";
import { runsOf, pictureOf, captionOf } from "./book-pages.mjs";
import { readEffects, readMontages, readSections, missing, readEquipment, readWeapons, readTables, readValues, missesOf, typedFor } from "./book-read.mjs";
import { pictured, picturePages, writeJournal, writePages, allegiancePack, putItems } from "./book-docs.mjs";
import { foePackName, writeFoes, writeAway, writeSpecials, writeNpc } from "./book-foes.mjs";
import { writeChapter } from "./book-chapter.mjs";
import { keepReadAloud, writeQuestions, writeStart, writeAdventure } from "./book-adventure.mjs";
import { putHero } from "./book-hero.mjs";

const t = words("Import");

/** @typedef {import("./book-pages.mjs").Entry} Entry */
/** @typedef {import("./book-pages.mjs").Result} Result */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Register} Register */
/** @typedef {import("./book-pages.mjs").Job} Job */

/** Each table's yes/no columns. */
const TICKS = Object.fromEntries(Object.entries(TABLES).map(([id, table]) => [id, columnsOf(table).filter((c) => c.type === "boolean").map((c) => c.key)]));

/** The order kinds are written in: what a later kind links to is there first. */
const ORDER = ["art", "rules", "abilities", "allegiances", "ability", "professions", "equipment", "weapons", "specials", "chapter", "foes", "standins", "tables", "hero", "npc", "readaloud", "adventure", "start", "questions"];

/**
 * The book's Allegiances, one journal entry each in the Allegiances
 * compendium, written again in place on a second import, with one of its
 * people and its own picture on pages after its text.
 * @param {import("./book-pages.mjs").Writing} job
 * @param {string} key
 * @param {{name: string, html: string, row?: {key: string}}[]} list
 */
export async function writeFactions({ reg, keeper, art = [] }, key, list) {
  if (!list.length) return { name: key, misses: ["list"] };
  const pack = await allegiancePack(reg);
  const had = await pack.getDocuments();
  /** @type {import("./keep.mjs").Bring[]} */
  const entries = [];
  /** @type {{stamp: string, pages: any[]}[]} */
  const pictures = [];
  for (const { name, html, row } of list) {
    const id = `${reg.book.id}.${allegianceKey(name)}`;
    const page = { name, type: "text", text: { content: html } };
    const old = had.find((/** @type {any} */ d) => d.getFlag(MODULE_ID, "import")?.id === id);
    // the first picture is the one the Party sheet shows
    const shown = [["member", t("Member", { name }), art.find((a) => row && a.faction === row.key)?.path], ["picture", name, pictured(art, row?.key ?? "").img]].filter(([, , src]) => src);
    if (shown.length) pictures.push({ stamp: id, pages: shown.map(([is, title, src]) => ({ name: title, type: "image", src, flags: { [MODULE_ID]: { page: is } } })) });
    const isText = (/** @type {any} */ p) => p.type === "text";
    const _id = old?.pages.contents.find(isText)?.id;
    // one the GM emptied of its page has nothing to bring up to date
    const text = { key: "text.content", change: { pages: [{ _id, name, text: { content: html } }] }, read: (/** @type {any} */ s) => s.pages.find(isText)?.text?.content };
    entries.push({ stamp: id, known: old, data: () => ({ name, pages: [page], flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }), fields: [...fieldsOf({ name }), ...(old && !_id ? [] : [text])] });
  }
  const docs = await keeper.bring(foundry.documents.JournalEntry, entries, { pack });
  for (const { stamp, pages } of pictures) await writePages(docs.get(stamp), pages, (p) => p.flags?.[MODULE_ID]?.page, keeper);
  // the GM's own list of factions gets the new ones; without one, every Allegiance is on it
  const fresh = entries.filter((e) => !e.known).map((e) => docs.get(e.stamp)).map((doc) => ({ name: doc.name, uuid: doc.uuid }));
  if (fresh.length && "factions" in storedTables()) await setTable("factions", withFactions(getTable("factions"), fresh, `Compendium.${pack.collection}.`));
  return { name: t("AllegiancesPack", { book: reg.book.label }), pack: pack.collection, misses: [] };
}

/**
 * The book's rules values into the table the automations read. Each value has
 * its own page; one the page does not yield is reported and left as it was.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
async function writeRules(job, key, entry) {
  const { reg, keeper } = job;
  /** @type {Record<string, number|string|boolean>} */
  const values = {};
  /** @type {string[]} */
  const misses = [];
  const typed = typedFor(reg, key);
  for (const [field, op] of Object.entries(entry.fields ?? {})) {
    const page = Number(op.page);
    const got = typed[field] ?? ruleValue(runOp(op, await runsOf(job, page)));
    if (got === null) misses.push(field);
    else values[field] = got;
  }
  for (const { cell, path } of job.art) if (cell) values[cell] = path;
  const said = splitFields(values, TICKS, Object.values(TABLES).filter((x) => x.keyed).map((x) => x.id));
  const pages = printedPages(reg.book, entry.fields ?? {});
  if (entry.effects) {
    const effects = await readEffects(job, entry);
    // the ones the module's rules put on stand in the same list, so the GM can change them there
    said.tables.effects = /** @type {any[]} */ ([...effects.rows, ...stateRows()]);
    Object.assign(pages, printedPages(reg.book, { effects: { page: Number(entry.effects.at(0)?.page) } }));
    misses.push(...effects.misses);
  }
  if (entry.montages) {
    const { rows, misses: lost } = await readMontages(job, entry);
    if (rows.length) said.tables.montage = /** @type {any[]} */ (rows);
    Object.assign(pages, printedPages(reg.book, { montage: { page: Number(entry.montages.at(0)?.page) } }));
    misses.push(...lost);
  }
  // what the GM wrote before any book gave the list stays in it
  const kinds = "montage" in said.tables && !("montage" in bookWord().tables) ? getTable("montage").filter((r) => said.tables.montage.every((x) => x.key !== r.key)) : [];
  const own = "effects" in said.tables && !("effects" in bookWord().tables) ? getTable("effects").filter((r) => !r.key) : [];
  await setBookRules(reg.book.id, { ...said, pages });
  if (own.length) await setTable("effects", [...getTable("effects"), ...own]);
  if (kinds.length) await setTable("montage", [...getTable("montage"), ...kinds]);
  return reportRules(keeper, misses);
}

/**
 * What an import says of the rules values: the ones left as the GM has them, and those not found.
 * @param {Keeper} keeper
 * @param {string[]} misses
 */
export function reportRules(keeper, misses) {
  for (const { key: id, label, now, book, rules } of changedRules()) keeper.add({ id: `rules|${id}`, uuid: "", name: t("RulesValues"), label, yours: now, book, way: { rules } });
  return { name: t("RulesValues"), misses };
}

/**
 * The book's Professions as origin items, in a compendium of their own that
 * every player may pick from: each with its group's abilities, by their keys,
 * and what the book says of it. They are guidelines: nothing is forbidden.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
async function writeProfessions(job, key, entry) {
  const list = await readSections(job, entry);
  if (!list.length) return { name: key, misses: ["sections"] };
  const said = (/** @type {string} */ html) => [...new DOMParser().parseFromString(html, "text/html").body.children].map((el) => el.textContent.trim()).filter(Boolean).join("\n\n");
  return putItems(job, { id: "profession", label: t("ProfessionsPack", { book: job.reg.book.label }), alone: "professions", ownership: {} }, list.map((s) => ({ name: s.name, type: ORIGIN, page: s.page, ...pictured(job.art, s.row.key), system: { kind: "profession", abilities: ABILITIES.filter((a) => a.group === s.row.group).map((a) => a.key), note: said(s.html) } })));
}

/**
 * Gear, Spheres, poisons and diseases as the system's equipment items, in a
 * world compendium of the book's own with a folder a category. One imported
 * before is written again in place.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
async function writeEquipment(job, key, entry) {
  const list = await readEquipment(job, entry);
  if (!list.length) return { name: key, misses: ["entries"] };
  await ensureCategories();
  const categoryId = String(entry.category);
  const done = await putItems(job, { id: categoryId, label: CATEGORIES[categoryId].name }, list.map((e) => ({ ...pictured(job.art, e.row.key), ...(e.weapon ? { name: e.name, type: ABILITY_ITEM, page: e.page, system: { ...weaponSystem(e.weapon.modifier, e.weapon.tags), price: String(/** @type {Partial<typeof e.fields>} */ (e.fields).cost ?? ""), note: e.text }, ranks: e.ranks } : { name: e.name, type: "equipment", page: e.page, system: { categoryId, fields: e.fields, notes: e.html }, ranks: e.ranks }) })));
  return { ...done, misses: [...missing(entry, list), ...list.flatMap((e) => e.misses.map((field) => `${e.name}: ${field}`))] };
}

/**
 * An ability a book adds to the printed ones, in its book's compendium: the
 * GM drops it on a hero. It gives Sorcery and can pay for a Lifestyle, as the
 * entry's pages say (core p. 221 to 223).
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 */
async function writeAbility(job, key, entry, values) {
  const misses = missesOf(entry, values);
  if (!values.name) return { name: key, misses };
  const system = { categoryId: String(entry.group), rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, notes: `<p>${esc(String(values.text ?? "").replaceAll(/\s*\n\s*/gu, " "))}</p>` };
  return { ...(await putItems(job, { id: "abilities", label: t("OwnAbilities") }, [{ name: String(values.name).trim(), type: "investigativeAbility", page: entry.page, system, role: roleFrom({ opens: true, lives: true }) }])), misses };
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
 * The weapons as the module's attack items, which a hero or a foe fights with once it is dropped on one.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
async function writeWeapons(job, key, entry) {
  const list = await readWeapons(job, entry);
  if (!list.length) return { name: key, misses: ["rows"] };
  return putItems(job, { id: String(entry.category), label: t(`Weapons.${entry.category}`) }, list.map((w) => ({ name: w.name, type: ABILITY_ITEM, page: entry.page, system: { ...weaponSystem(w.modifier, w.tags), size: w.size, price: w.price, ranges: w.ranges } })));
}

/**
 * The book's lists of abilities as a journal the whole table can read, one
 * page an ability: the sheet shows a page when its ability is hovered, and
 * the GM edits it there. A second import rewrites the book's pages in place
 * and keeps any page the GM added.
 * @param {Job} job
 * @param {string} _key
 * @param {Entry} entry
 */
async function writeAbilityNotes(job, _key, entry) {
  const list = await readSections(job, entry);
  /** @type {any[]} */
  const pages = list.map((s) => ({ name: s.name, type: "text", text: { content: s.html }, flags: { [MODULE_ID]: { ability: s.row.ability } } }));
  const misses = missing(entry, list);
  const name = t("AbilitiesJournal", { book: job.reg.book.label });
  // every player reads it: the sheet's hover shows it to them
  if (pages.length) await writeJournal(job, "abilities", name, pages, { flag: "ability", ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, flags: { abilities: true } });
  // every hero's ability links to its page, as the GM would by dropping it
  await linkNotes();
  return { name, misses };
}

/** The uses an art entry may name: where the picture goes. */
const USES = ["cover", "handout", "logo", "paper", "foe", "hero", "ribbon", "map", "item", "plot", "picture"];

/**
 * A picture taken, for what is written after it.
 * @type {(key: string, entry: Entry, path: string, caption: string) => import("./book-pages.mjs").Art}
 */
const artOf = (key, { use, page, foe, npc, hero, of, faction, cell, map, cut, spare }, path, caption) => ({ key, use: String(use), page, path, foe, npc, hero, of, faction, cell, ...(map && cut ? { map: { ...map, width: cut.x1 - cut.x0, height: cut.y1 - cut.y0 } } : {}), spare, caption });

/**
 * The book's pictures that belong to no chapter or thing the import writes, as
 * a journal for the GM to show them from.
 * @param {Job} job
 * @returns {Promise<Result[]>}
 */
async function writeGallery(job) {
  const pictures = job.art.filter((a) => a.use === "picture" && !a.of && !a.faction && !a.cell && !a.spare);
  if (!pictures.length) return [];
  const name = t("Gallery", { book: job.reg.book.label });
  const journal = await writeJournal(job, "gallery", name, picturePages(job.reg, pictures).map((p) => p.data), { flag: "page" });
  return [{ name, uuid: journal.uuid, misses: [] }];
}

/**
 * Takes a picture out of the book and puts it in the world's own folder.
 * @param {Pick<Job, "reg"|"pdf"|"pages">} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<import("./book-pages.mjs").Taken|null>} null where the page has no such picture
 */
async function takePicture(job, key, entry) {
  const blob = USES.includes(String(entry.use)) ? await pictureOf(job, entry) : null;
  // a picture's text, read off its page, goes with it on the stage
  return blob ? { path: await upload(`${job.reg.book.id}-${key}.webp`, blob, "image/webp"), caption: await captionOf(job, entry) } : null;
}

/** How many pictures are taken at once: each is drawn or unpacked, packed again and sent, and one large one takes a second. */
const AT_ONCE = 4;

/**
 * The pictures an import is to take, a few of them ahead of their turn.
 * @param {Pick<Job, "reg"|"pdf"|"pages">} job
 * @param {string[]} keys those not in the world yet, in the order they are written
 * @param {Job["unlisted"]} unlisted gets each as it comes in: an import that ends first has still put it in the world
 */
function picturesOf(job, keys, unlisted) {
  // what one picture leaves unpacked of its page goes once it is taken, so another of that page waits for it
  const onPage = byPage();
  return ahead(keys, AT_ONCE, (key) => {
    const entry = job.reg.entries[key];
    return onPage([entry.page, ...(entry.spread ? [entry.page + 1] : [])], async () => {
      const taken = await takePicture(job, key, entry);
      if (taken) unlisted.push({ path: taken.path, book: job.reg.book.id, label: job.reg.book.label, use: String(entry.use) });
      return taken;
    });
  });
}

/**
 * One picture from the book, found by the size it is stored at on its page,
 * saved in the world's own folder. The wordmark and paper go on the sheets,
 * the cover behind them as the theme's backdrop; the adventure journal shows
 * the cover and the handouts.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Result|Result[]>}
 */
async function writeArt(job, key, entry) {
  const { art } = job;
  const use = String(entry.use);
  const taken = await job.pictures.get(key);
  if (!taken) return { name: key, misses: ["picture"] };
  const { path, caption } = taken;
  art.push(artOf(key, entry, path, caption));
  const on = entry.look ?? use;
  if (!entry.spare && SHEET_ART.some((x) => x === on) && !sheetArt()[on]) await setSheetArt({ ...sheetArt(), [on]: path });
  // the theme reads its backdrop at start: it shows after the next reload
  if (use === "cover" && !game.settings?.get(MODULE_ID, "themeArt")) await game.settings?.set(MODULE_ID, "themeArt", path);
  return entry.map?.as ? writeTwin(job, key) : { name: t("Art", { use: t(`Use.${use}`) }), misses: [] };
}

/**
 * A map with a PDF of its own as a scene, with the pins of the book's map it
 * is drawn like; it gets them with that book where the world has it not yet.
 * @param {Job} job
 * @param {string} key
 * @returns {Promise<Result[]>}
 */
async function writeTwin({ reg, art, keeper }, key) {
  const { path = "", map } = art.find((a) => a.key === key) ?? {};
  const like = mapOf(String(map?.as));
  const pins = map?.fit ? fitted(pinsOn(like), map.fit) : pinsOn(like);
  const { id, label: name } = reg.book;
  const scene = await writeMap({ id: `${id}.${key}`, book: id, name, src: path, width: Number(map?.width), height: Number(map?.height), as: String(map?.as) }, like?.journal, pins, keeper);
  return [{ name, uuid: scene.uuid, misses: [] }, ...(like ? [] : [{ name: t("PinsWait"), misses: [], note: true }])];
}

/**
 * An art entry the GM left unchecked: the picture the last import took stays,
 * and what uses it (a foe's portrait, a handout page) goes on using it.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<boolean>} whether there was one
 */
async function keepArt(job, key, entry) {
  const { reg, art } = job;
  const file = `/${reg.book.id}-${key}`;
  const had = library().find((e) => e.book === reg.book.id && stemOf(e.path).endsWith(file));
  if (!had) return false;
  const caption = await captionOf(job, entry);
  art.push(artOf(key, entry, had.path, caption));
  return true;
}

/**
 * The book's tables to roll on.
 * @param {Job} job
 * @param {string} _key
 * @param {Entry} entry
 */
async function writeTables(job, _key, entry) {
  const { reg, keeper } = job;
  /** @type {Result[]} */
  const results = [];
  for (const { key, name, rows } of await readTables(job, entry)) {
    const folder = await folderFor("RollTable", reg.book.id, reg.book.label);
    const table = await writeTable(reg.book, key, { name: name || key, rows, folder: String(folder.id) }, keeper);
    results.push({ name: String(table.name), uuid: table.uuid, misses: [...(name ? [] : ["name"]), ...rows.filter((r) => r.html === "<p></p>").map((r) => r.key)] });
  }
  return results;
}

/**
 * What writes each kind of entry that reads its own part of the book.
 * @type {Partial<Record<string, (job: Job, key: string, entry: Entry) => Promise<Result|Result[]>>>}
 */
const WRITERS = {
  rules: writeRules,
  abilities: writeAbilityNotes,
  art: writeArt,
  chapter: writeChapter,
  specials: writeSpecials,
  foes: writeFoes,
  standins: writeAway,
  tables: writeTables,
  equipment: writeEquipment,
  weapons: writeWeapons,
  professions: writeProfessions,
  allegiances: async (job, key, entry) => writeFactions(job, key, await readSections(job, entry)),
  adventure: writeAdventure,
  questions: writeQuestions,
};

/**
 * What writes each kind of entry that is a set of fields on a page.
 * @type {Partial<Record<string, (job: Job, key: string, entry: Entry, values: Record<string, any>) => Promise<Result>|Result>>}
 */
const FIELD_WRITERS = {
  hero: (job, key, _entry, values) => putHero(job, key, heroPlan(values)),
  npc: writeNpc,
  ability: writeAbility,
  readaloud: keepReadAloud,
  start: writeStart,
};

/**
 * Writes one entry of the book.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Result|Result[]>}
 */
async function writeEntry(job, key, entry) {
  const whole = WRITERS[entry.kind];
  if (whole) return whole(job, key, entry);
  const found = await readValues(job, key, entry);
  if (!found) return { name: key, misses: [t("NoAnchor")] };
  return (await FIELD_WRITERS[entry.kind]?.(job, key, entry, found.values)) ?? [];
}

/**
 * What the GM left unchecked in the review stays as it is in the world, and
 * what depends on it goes on using what the world already has.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Result[]>}
 */
async function keepEntry(job, key, entry) {
  if (entry.kind === "art") await keepArt(job, key, entry);
  if (entry.kind === "readaloud") job.lines.push({ scene: Number(entry.scene), key, text: "", speaker: "", kept: true });
  return [];
}

/**
 * Whether an entry an earlier import brought in can stand as it is: what later
 * entries take from it is there. A read-aloud text is only written with its
 * adventure, and a picture may have left the library since.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
const isIn = async (job, key, entry) => entry.kind !== "readaloud" && (entry.kind !== "art" || (await keepArt(job, key, entry)));

/** @typedef {{done: string[], results: Result[], settle: () => Promise<void>, again: () => Promise<void>}} SoFar an import between two entries; done: the entries behind it, by key; settle: marks what it wrote as its own; again: looks anew at what the table has worked on, after a pause */

/**
 * Reads every entry of a recognised book and writes it into the world.
 * @param {Register} reg
 * @param {Awaited<ReturnType<typeof import("./pdf.mjs").openPdf>>} pdf
 * @param {Set<string>} [skip] the entries the GM left unchecked
 * @param {Keeper} [keeper] lists what it left as the table has it
 * @param {{step?: (kind: string, share: number, so: SoFar) => Promise<boolean>, before?: Set<string>}} [going] step: told before each entry what it is and how much is done; false ends the import there; before: the entries an import cut short has brought in already
 * @returns {Promise<Result[]>}
 */
export async function importBook(reg, pdf, skip = new Set(), keeper = new Keeper(), { step = () => Promise.resolve(true), before = new Set() } = {}) {
  let worked = await workedOn(reg.book.id, keeper.asLeft);
  const rank = (/** @type {Entry} */ e) => (ORDER.indexOf(e.kind) + ORDER.length + 1) % (ORDER.length + 1);
  const entries = Object.entries(reg.entries).sort(([, a], [, b]) => rank(a) - rank(b));
  /** @type {Job["unlisted"]} */
  const unlisted = [];
  const pictures = picturesOf({ reg, pdf, pages: pdf.found.runs }, entries.filter(([key, e]) => e.kind === "art" && !skip.has(key) && !before.has(key)).map(([key]) => key), unlisted);
  /** @type {Job} */
  const job = { reg, pdf, pages: pdf.found.runs, art: [], pictures, unlisted, lines: [], skip, keeper };
  // the whole list is saved each time, so once for many pictures
  const listArt = () => addToLibrary(...job.unlisted.splice(0));
  /** @type {Result[]} */
  const results = [];
  /** @type {SoFar} */
  const so = {
    done: [],
    results,
    settle: async () => {
      // those begun ahead come in while it waits, and the page may not be there to list them
      await pictures.rest();
      await listArt();
      await stampBook(reg.book.id, worked);
    },
    again: async () => {
      keeper.asLeft.clear();
      worked = await workedOn(reg.book.id, keeper.asLeft);
    },
  };
  try {
    for (const [i, [key, entry]] of entries.entries()) {
      if (!(await step(entry.kind, i / entries.length, so))) break;
      if (entry.kind !== "art") await listArt();
      if (skip.has(key)) results.push(...(await keepEntry(job, key, entry)));
      else if (!before.has(key) || !(await isIn(job, key, entry))) results.push(...[await writeEntry(job, key, entry)].flat());
      so.done.push(key);
    }
  } finally {
    // the book is closed after this, and those begun still read it
    await pictures.rest();
    // what was taken before a fault is in the world too
    await listArt();
  }
  results.push(...(await writeGallery(job)));
  await noteImport(reg, worked, job.art.length);
  // a foe another book only named takes its numbers from this one
  const { blank } = await fillStandIns(keeper);
  results.push(...missingBooks(blank.filter((a) => a.getFlag(MODULE_ID, "import")?.book === reg.book.id)).map((name) => ({ name, misses: [], note: true })));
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
  const stored = Number(/** @type {any} */ (game.packs)?.get(`world.${foePackName(reg)}`)?.index.size ?? 0);
  const had = /** @type {Partial<ReturnType<typeof books>>} */ (books())[reg.book.id];
  await game.settings?.set(MODULE_ID, BOOKS, {
    ...books(),
    // with no word of what an earlier take-out left
    [reg.book.id]: { at: Date.now(), art, foes: actors.filter((a) => a.type === "npc" && !a.getFlag(MODULE_ID, "npc")).length + stored, heroes: (await importedHeroes(reg.book.id)).size, ...(articles ? { articles: [...new Set([...(had?.articles ?? []), ...articles])] } : {}) },
  });
}
