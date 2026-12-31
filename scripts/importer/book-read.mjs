/**
 * Reads each kind of register entry off the pages of a book, writing nothing: the review and the import both read through here.
 */
import { ABILITIES } from "../sheet/abilities.mjs";
import { chaptersOf, flowOf } from "./adventure.mjs";
import { overrun, rowsAt, typedScenes } from "./clues.mjs";
import { foeFields } from "./foe.mjs";
import { foeAt } from "./foes.mjs";
import { awayFrom, tablesFrom } from "./parts.mjs";
import { questionAt } from "./question-rows.mjs";
import { listItem, sectionsOf, valuesOf } from "./sections.mjs";
import { CATEGORIES } from "../gumshoe/categories.mjs";
import { weaponAt } from "./weapon-list.mjs";
import { specialAt } from "./special-list.mjs";
import { heroPlan } from "./hero.mjs";
import { readings } from "../imported.mjs";
import { typedIn } from "./readings.mjs";
import { placesOf } from "./setting.mjs";
import { pagePicture } from "./pdf.mjs";
import { effectsFrom } from "./effect-list.mjs";
import { montagesFrom } from "./montage-list.mjs";
import { printedPages } from "./rules-fields.mjs";
import { runOp, stands } from "./register.mjs";
import { registers } from "../registers.mjs";
import { runsOf, pagesOf, readerOf } from "./book-pages.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./book-pages.mjs").Entry} Entry */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Register} Register */
/** @typedef {import("./book-pages.mjs").Reading} Reading */
/** @typedef {Awaited<ReturnType<typeof readChapter>>} Chapter */

/**
 * The special abilities of a `specials` entry, by their keys.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readSpecials(job, entry) {
  const list = [];
  for (const row of entry.rows ?? []) list.push({ key: String(row.key), ...specialAt(row, await readerOf(job, row)) });
  return list.filter((s) => s.name);
}

/**
 * The stat blocks of a `foes` entry: each foe with its stamp, what the foe
 * sheet takes of it, and the parts of the pages it stands on.
 * @param {Reading} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<{key: string, row: string, id: string, page: number, boxes: (import("./register.mjs").Box & {page: number})[], inWorld: boolean, one: boolean, name: string, as: string, forms: ReturnType<typeof foeFields>[], many: import("../rules/muster-math.mjs").Many|null, fields: ReturnType<typeof foeFields> & {read: Record<string, unknown>}}[]>} key: the foe's own in the review; row: its row's
 */
export async function readFoes(job, key, entry) {
  const { reg } = job;
  // the book's own list of specials has the last word on what one is called
  /** @type {Map<string, string>} */
  const listed = new Map();
  for (const e of Object.values(reg.entries)) if (e.kind === "specials") for (const s of await readSpecials(job, e)) listed.set(s.key, s.name);
  const out = [];
  for (const row of /** @type {import("./foes.mjs").FoeRow[]} */ (entry.rows ?? [])) {
    const foe = foeAt(row, await readerOf(job, row), (special) => listed.get(special) ?? "");
    const own = String(row.id ?? row.key);
    const { page } = row;
    const inWorld = (entry.world ?? []).some(([a, b]) => page >= a && page <= b);
    const forms = [];
    for (const form of row.forms ?? []) forms.push(foeFields(foeAt(form, await readerOf(job, form), (special) => listed.get(special) ?? "")));
    const as = row.as ? String((await readerOf(job, row))(row.as) ?? "") : "";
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
 * What a field entry's values are missing, the same for the review and the write.
 * @param {Pick<Entry, "kind"|"fields">} entry
 * @param {Record<string, any>} values
 * @returns {string[]}
 */
export function missesOf(entry, values) {
  if (entry.kind === "hero") return heroPlan(values).misses;
  if (entry.kind === "npc") return ["name", "biography"].filter((k) => !values[k]).slice(0, 1);
  if (entry.kind === "readaloud") return values.text ? [] : ["text"];
  if (entry.kind === "ability") return ["name", "text"].filter((k) => !values[k]);
  if (entry.kind === "start") return [...(!entry.fields?.questions || (Array.isArray(values.questions) && values.questions.length) ? [] : ["questions"]), ...(entry.fields?.title && !values.title ? ["title"] : [])];
  return [];
}

/**
 * The ready-made effects a book gives, each name read off its page.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readEffects(job, entry) {
  const list = entry.effects ?? [];
  for (const { page } of list) await runsOf(job, page);
  return effectsFrom(list, (op, page) => runOp(op, job.pages.get(page) ?? []));
}

/**
 * The kinds of montage a book tells of, for the montage table.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readMontages(job, entry) {
  const list = entry.montages ?? [];
  for (const { page } of list) await runsOf(job, page);
  return montagesFrom(list, (op, page) => runOp(op, job.pages.get(page) ?? []), ({ key, page }) => ({ name: game.i18n?.localize(`SOTS-EXTRAS.Montage.Kinds.${key}`) ?? key, page: printedPages(job.reg.book, { montage: { page } }).montage }));
}

/**
 * The things an entry tells of: the sections of a chapter read in full, or a list's items.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readSections(job, entry) {
  const rows = /** @type {import("./sections.mjs").Row[]} */ (entry.rows ?? []);
  if (entry.flow) return sectionsOf(await pagesOf(job, [entry.flow.pages]), { flow: entry.flow, boxes: entry.boxes }, rows);
  const out = [];
  for (const row of rows) out.push(listItem(row, await readerOf(job, row)));
  return out.filter((s) => s.name);
}

/** The keys of an entry's rows that were not found where they were measured. */
export const missing = (/** @type {Entry} */ entry, /** @type {{row: {key: string}}[]} */ found) => (entry.rows ?? []).filter((r) => !r.end && !found.some((s) => s.row.key === r.key)).map((r) => String(r.key));

/** The kind of item an equipment entry lists. */
export const categoryOf = (/** @type {Entry} */ entry) => /** @type {Partial<typeof CATEGORIES>} */ (CATEGORIES)[String(entry.category)];

/**
 * An equipment entry's items, each with its fields and its text.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readEquipment(job, entry) {
  const out = [];
  /** @type {Partial<Record<string, {type: string}>>} */
  const typeOf = categoryOf(entry)?.fields ?? {};
  for (const s of await readSections(job, entry)) {
    const found = valuesOf(s.row, await readerOf(job, s.row));
    // a field of words keeps a number as one types it there
    const fields = Object.fromEntries(Object.entries(found.fields).map(([k, v]) => [k, typeOf[k]?.type === "string" ? String(v) : v]));
    out.push({ ...s, ...found, fields });
  }
  return out;
}

/**
 * The weapons of an entry's table.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readWeapons(job, entry) {
  const out = [];
  for (const row of /** @type {import("./weapon-list.mjs").WeaponRow[]} */ (entry.rows ?? [])) out.push(weaponAt(row, await readerOf(job, row)));
  return out.filter((w) => w.name);
}

/**
 * A chapter's text as journal pages: one a place the register lists, with its
 * plot hooks and the people it tells of, or one a title where it lists none.
 * @param {Reading} job
 * @param {Entry} entry
 */
export async function readChapter(job, entry) {
  const { reg } = job;
  const title = t(`Chapter.${entry.title}`, { book: reg.book.label });
  /** @type {Record<number, import("./register.mjs").Box[]>} */
  const skip = {};
  for (const { page, ...box } of entry.boxes ?? []) (skip[page] ??= []).push(box);
  const blocks = entry.flow ? flowOf(await pagesOf(job, [entry.flow.pages]), entry.flow, skip) : [];
  if (!entry.rows) {
    const chapters = chaptersOf(blocks, title);
    const places = chapters.map((c, i) => ({ ...c, key: `ch.${c.page}.${chapters.slice(0, i).filter((x) => x.page === c.page).length}`, group: { key: "", name: "" }, pins: [] }));
    return { title, places, hooks: [], people: [], misses: places.length ? [] : ["flow"] };
  }
  const { people, ...found } = placesOf(blocks, entry.rows, title, entry.people);
  const met = people.map(({ row, of, text }) => ({ key: row.key, of, text, name: String(runOp(row.name, job.pages.get(row.page) ?? [], undefined, text) ?? "") }));
  return { title, ...found, people: met.filter((x) => x.name), misses: [...found.misses, ...met.filter((x) => !x.name).map((x) => x.key)] };
}

/** Every ability on the sheet by name, for reading who finds a clue. */
export const SHEET_ABILITIES = [
  ...ABILITIES.filter((a) => a.kind !== "track").map(({ key, name, kind, group }) => ({ key, name, ...(kind === "investigative" ? { group } : {}) })),
];

/**
 * An adventure's scenes, beats and clues, from its rows.
 * @param {Reading} job
 * @param {Entry} entry
 * @param {import("./adventure.mjs").Block[]} blocks its text
 */
export async function readScenes(job, entry, blocks) {
  const rows = /** @type {import("./clues.mjs").Row[]} */ (entry.rows ?? []);
  // the pages the rows read, once for them all
  await readerOf(job, { page: entry.page, rows });
  const runs = (/** @type {number} */ n) => job.pages.get(n) ?? [];
  return typedScenes(blocks, rows, (row, own) => (op) => runOp(op, runs(op.page ?? row.page), undefined, own, runs), SHEET_ABILITIES);
}

/** An entry of foes another book prints, read. */
export async function readAway(/** @type {Reading} */ job, /** @type {Entry} */ entry) {
  const known = await registers();
  const rows = entry.rows ?? [];
  return awayFrom(rows, await readerOf(job, { page: entry.page, rows }), (id) => known.find((r) => r.book.id === id)?.book.short ?? id);
}

/** An entry of tables to roll on, read. */
export async function readTables(/** @type {Reading} */ job, /** @type {Entry} */ entry) {
  const rows = entry.rows ?? [];
  return tablesFrom(rows, await readerOf(job, { page: entry.page, rows }));
}

/** A page of the book as a question's window names it. */
export const printedOn = (/** @type {Register} */ { book }, /** @type {number} */ page) => `${book.short ?? book.label} p. ${page - (book.folio ?? 0)}`;

/** The open questions of an adventure's entry, read. */
export async function readQuestions(/** @type {Reading} */ job, /** @type {Entry} */ entry) {
  const out = [];
  for (const [i, row] of (entry.rows ?? []).entries()) out.push(questionAt(row, await readerOf(job, row), i, printedOn(job.reg, row.page)));
  return out;
}

/** The keys of an adventure's rows nothing stands at, and of the sidebars and stat blocks that run on into the scene's own text. */
export const unread = (/** @type {Entry} */ entry, /** @type {import("./adventure.mjs").Block[]} */ blocks) => {
  const rows = /** @type {import("./clues.mjs").Row[]} */ (entry.rows ?? []);
  const found = new Set([...rowsAt(blocks, rows).values()].map((r) => r.key));
  return [...rows.filter((r) => !found.has(r.key)).map((r) => r.key), ...overrun(blocks, rows)];
};

/**
 * An adventure's text without what stands apart from it: the stat blocks, and what its entry sets apart, such as a map or a table to roll on.
 * @param {Reading} job
 * @param {Entry} entry with a flow
 * @returns {Promise<{blocks: import("./adventure.mjs").Block[], foes: Awaited<ReturnType<typeof readFoes>>}>} foes: those whose blocks were left out
 */
export async function adventureText(job, entry) {
  if (!entry.flow) return { blocks: [], foes: [] };
  const foes = [];
  for (const [key, e] of Object.entries(job.reg.entries)) if (e.kind === "foes") foes.push(...(await readFoes(job, key, e)));
  /** @type {Record<number, import("./register.mjs").Box[]>} */
  const skip = {};
  for (const { page, ...box } of [...foes.flatMap((f) => f.boxes), ...(entry.boxes ?? [])]) (skip[page] ??= []).push(box);
  return { blocks: flowOf(await pagesOf(job, [entry.flow.pages]), entry.flow, skip), foes };
}

/**
 * An adventure's own title, read where the book prints it: a book with one
 * adventure, such as Losing Face, is titled by the book.
 * @param {Reading} job
 * @param {string} key the adventure's entry
 * @returns {Promise<{title: string, printed: string}>} title: what the GM typed over the printed one, if they did
 */
export async function adventureTitles(job, key) {
  const { reg } = job;
  const [start, entry] = Object.entries(reg.entries).find(([, e]) => e.kind === "start" && e.adventure === key && e.fields?.title) ?? [];
  const op = entry?.fields?.title;
  if (!start || !op) return { title: reg.book.label, printed: reg.book.label };
  const got = runOp(op, await runsOf(job, Number(op.page)));
  const printed = typeof got === "string" && got ? got : reg.book.label;
  return { title: String(typedFor(reg, start).title || printed), printed };
}

/** What an adventure is called. */
export const adventureTitle = async (/** @type {Reading} */ job, /** @type {string} */ key) => (await adventureTitles(job, key)).title;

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
 * What a field entry's page says, read once while the book is open: a hero's dots are read off a drawing of the page, which takes a second.
 * @param {Reading} job
 * @param {string} key
 * @param {Entry} entry
 */
async function printedValues(job, key, entry) {
  const { reg, pdf, pages } = job;
  const { values: known } = /** @type {import("./pdf.mjs").Found} */ (pdf.found);
  const had = known.get(key);
  if (had !== undefined) return had;
  const ops = opsOf(reg, entry, await runsOf(job, entry.page));
  if (!ops) {
    known.set(key, null);
    return null;
  }
  // ink is read off a picture of the page, drawn only for the entries that look at it
  const picture = Object.values(ops).some((op) => ["dots", "rings", "ring"].includes(op.op)) ? await pagePicture(pdf.doc, entry.page) : undefined;
  /** @type {Record<string, any>} */
  const read = {};
  for (const [field, op] of Object.entries(ops)) {
    // a list with a place for each of its entries
    if (Array.isArray(op)) {
      const found = await readerOf(job, { page: entry.page, op });
      read[field] = op.map(found).filter((v) => v !== null);
      continue;
    }
    // an op may read another page than its entry's
    const at = Number(/** @type {any} */ (op).page ?? entry.page);
    for (const page of [at, ...(op.boxes ?? []).flatMap((/** @type {any} */ b) => b.page ?? [])]) await runsOf(job, page);
    read[field] = runOp(op, pages.get(at) ?? [], at === entry.page ? picture : undefined, "", (page) => pages.get(page) ?? []);
  }
  const got = { read, ops };
  known.set(key, got);
  return got;
}

/**
 * Reads a field entry's values off its page, as the import writes them.
 * @param {Reading} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<{values: Record<string, any>, read: Record<string, any>, ops: Record<string, any>}|null>} read: the page's own word, without what the GM typed over it; null when the page does not hold what the entry reads
 */
export async function readValues(job, key, entry) {
  const got = await printedValues(job, key, entry);
  return got && { values: { ...got.read, ...typedFor(job.reg, key) }, ...got };
}

/**
 * What the GM typed over an entry's readings, by field.
 * @param {Source} reg
 * @param {string} key
 */
export const typedFor = (reg, key) => typedIn(readings(), reg.book.id, key);
