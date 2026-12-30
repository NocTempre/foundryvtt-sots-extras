/**
 * A second import keeps what the table changed by hand. Each imported document
 * notes, value by value, a mark of what the import left there (the flag
 * `said`); the next import writes the book's word only where the mark still
 * fits. A value changed since stays, and is listed with the book's beside it,
 * for the GM to take if they want it. A document imported before the marks
 * began keeps every value that differs from the book, unless nobody has
 * worked on the document at all.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { blank, judge, steadyIds } from "./keep-math.mjs";
import { print } from "../print.mjs";
import { keepAwake } from "./pack-awake.mjs";
import { runMake, together } from "./makers.mjs";
import { isMarkOf, mark, untouched, updateOf, wayBack } from "./report-math.mjs";
import { rulesNames, rulesValues, setRules } from "../rules/rules.mjs";
import { storedTables } from "../rules/table-store.mjs";
import { removal } from "../sheet/writes.mjs";
import { words, textOf } from "../text.mjs";

/** The most letters of a value the list shows. */
const MOST = 160;

const SAID = "said";
const t = words("Import");

/**
 * @typedef {object} Field one value a book gives a document
 * @property {string} key its own name on the document, where its mark is kept
 * @property {(source: any) => unknown} read the value as the document's data has it
 * @property {Record<string, unknown>} [change] the update that writes the book's
 * @property {any[]} [items] or the updates of the document's own items that do
 * @property {import("./makers.mjs").Make} [make] or the step that does
 * @property {unknown} [book] the book's value, where `change` does not hold it
 * @property {boolean} [quiet] whether play moves it: kept without a word
 * @property {boolean} [firm] whether an empty value counts as the table's own even without a mark
 * @property {string} [label] its name in the list; by default the lang file has one for its key
 * @property {(value: any) => string} [show] the value in words
 */
/** @typedef {{doc: any, fields: Field[], fresh?: boolean, made?: boolean}} Entry fresh: just made by the import and still to be filled; made: made with the book's values in it */
/**
 * @typedef {object} Bring one document a book gives
 * @property {string} stamp its own name among those of its kind: the id a new one gets comes from it
 * @property {any} [known] the document as an earlier import made it, found the way its kind is found
 * @property {() => object|Promise<object>} data what a new one is made with; an `_id` in it goes before the stamp's
 * @property {Field[]} fields the book's values; none for one that is still to be filled
 */
/** @typedef {{values?: Record<string, any>, tables?: Record<string, any[]|null>}} Rules rules values and tables; null for one that goes */
/** @typedef {{change?: [string, unknown][], items?: any[], make?: import("./makers.mjs").Make, key?: string, mark?: string, rules?: Rules}} Way how the book's value gets there: a field's way by its key, with the mark it leaves, or rules values */
/** @typedef {import("./report-math.mjs").Back & {mark: string|null}} DocBack a document's way back; mark: what `said` had for the value */
/** @typedef {{id: string, uuid: string, name: string, label: string, yours: string, book: string, way: Way, back?: {doc?: DocBack, rules?: Rules, is?: {values: Record<string, string>, tables: Record<string, string>}}}} Kept plain data, so the report is still there after a reload; back is there while the book's value is in use, `is` a mark of each rules value then */
/** @typedef {{field: Field, how: "same"|"write"|"keep", now: unknown, book: unknown}} Judged */

/** The words of a value that may be HTML. */
const plain = (/** @type {unknown} */ v) => (typeof v === "string" && /[<&]/u.test(v) ? (new DOMParser().parseFromString(v.replaceAll(/<(?<tag>br|\/p|\/li|\/h\d)\b/gu, " <$1"), "text/html").body.textContent) : textOf(v)).replaceAll(/\s+/gu, " ").trim();
const marksOf = (/** @type {any} */ doc) => new Map(/** @type {[string, string][]} */ (doc.getFlag(MODULE_ID, SAID) ?? []));
/** Which entry of which book a document came from. */
export const importOf = (/** @type {any} */ doc) => /** @type {{id?: string, book?: string}} */ (doc.getFlag(MODULE_ID, "import") ?? {});
/** The id a new document of the world is made with (keep-math.mjs). */
export const idIn = (/** @type {any} */ collection, /** @type {string} */ stamp) => steadyIds([stamp], (id) => collection.has(id))[0];
/** The values imports have written to a document, by their own names. */
export const markedKeys = (/** @type {any} */ doc) => [...marksOf(doc).keys()];
/** Whether a value an import wrote was changed since; not known for one with no mark. */
export const changedSince = (/** @type {any} */ doc, /** @type {string} */ key) => {
  const left = marksOf(doc).get(key);
  return left !== undefined && !isMarkOf(left, foundry.utils.getProperty(doc.toObject(), key));
};
/** Whether a value is as good as none: a picture that Foundry or the game system gives every new document is nobody's choice. */
const isEmpty = (/** @type {unknown} */ v) => blank(v) || (typeof v === "string" && (v === /** @type {any} */ (CONST).DEFAULT_TOKEN || v.replace(/^\//u, "").startsWith(`systems/${game.system?.id}/`)));

/** The documents a value may link to. */
const UUIDS = ["Actor", "Item", "JournalEntry", "Scene"];

/** A value in words, for the list. */
export function shown(/** @type {any} */ v) {
  if (blank(v)) return t("Kept.Blank");
  if (typeof v === "boolean") return t(v ? "Kept.Yes" : "Kept.No");
  if (Array.isArray(v)) return v.map(shown).join(", ");
  if (typeof v === "object") return shown(v.name ?? v.title ?? v.text ?? Object.values(v).filter((x) => !blank(x)));
  const said = typeof v === "string" && UUIDS.some((type) => `.${v.split(/[^\w.]/u)[0]}`.includes(`.${type}.`)) ? (/** @type {any} */ (foundry.utils.fromUuidSync(v, { strict: false }))?.name ?? v) : plain(v);
  return String(said).length > MOST ? `${String(said).slice(0, MOST)}…` : String(said);
}

/** A field's name in words, by its path. */
export function labelOf(/** @type {string} */ key) {
  const under = ["system.", `flags.${MODULE_ID}.`].find((path) => key.startsWith(path)) ?? "";
  const id = `SOTS-EXTRAS.Import.Field.${key.slice(under.length)}`;
  return game.i18n?.has(id) ? game.i18n.localize(id) : (key.split(".").pop() ?? key).replace(/(?<capitals>[A-Z\d]+)/gu, " $1").toLowerCase().replace(/^./u, (c) => c.toUpperCase());
}

/** The pools a foe pays from, without what play has spent. */
const poolSizes = (/** @type {any} */ v) => (Array.isArray(v) ? v.map(({ name, max, key }) => ({ name, max, ...(key ? { key } : {}) })) : v);

/**
 * The fields of an update by flat paths.
 * @param {Record<string, unknown>} update
 * @returns {Field[]}
 */
export const fieldsOf = (update) =>
  Object.entries(update).map(([key, value]) => ({
    key,
    change: { [key]: value },
    read: (source) => (key.endsWith(".foe.pools") ? poolSizes : (/** @type {any} */ v) => v)(foundry.utils.getProperty(source, key)),
    // a track's level and a page's place move in play
    quiet: key.endsWith(".value") || key === "sort",
  }));

/**
 * The fields of an item's data: its name and each value of its system.
 * @param {string} name
 * @param {any} system
 */
export const itemFields = (name, system) => fieldsOf({ name, ...Object.fromEntries(Object.entries(foundry.utils.flattenObject(system)).map(([k, v]) => [`system.${k}`, v])) });

/** The fields of a journal page's data. */
export function pageFields(/** @type {any} */ page) {
  const { name, sort, src, text, image, category } = page;
  return fieldsOf({ name, ...(category === undefined ? {} : { category }), ...(sort === undefined ? {} : { sort }), ...(text ? { "text.content": text.content } : {}), ...(src ? { src } : {}), ...(image ? { "image.caption": image.caption ?? "" } : {}) });
}

/**
 * What stood in a document, or in one it holds, before this import.
 * @param {any} doc
 * @param {Map<string, any>} asLeft
 * @returns {any} nothing where it is not known
 */
function stoodIn(doc, asLeft) {
  if (!doc.parent) return asLeft.get(String(doc.uuid));
  const held = stoodIn(doc.parent, asLeft)?.[doc.parentCollection];
  return Array.isArray(held) ? held.find((x) => x._id === doc.id) : undefined;
}

/** One import's hand on the world's documents, and the list of what it left as the table has it. */
export class Keeper {
  /** @type {Kept[]} */
  kept = [];

  /** @type {Map<string, any>} what the documents nobody has worked on held before this import, by their uuids: the book's word goes over all of it */
  asLeft = new Map();

  /**
   * Brings documents of one kind, in one place, to what the book says.
   * @param {Entry[]} entries
   */
  async keep(entries) {
    const work = entries.filter((e) => e.doc && e.fields.length).map((e) => ({ ...e, judged: this.#judge(e) }));
    const written = work.map((w) => ({ doc: w.doc, fields: w.made ? [] : w.judged.filter((j) => j.how === "write").map((j) => j.field) }));
    await write(written);
    await remember(work.map((w) => ({ doc: w.doc, fields: w.judged.filter((j) => j.how !== "keep").map((j) => j.field) })));
    for (const { doc, judged } of work) for (const j of judged) if (j.how === "keep" && !j.field.quiet) this.#list(doc, j);
  }

  /**
   * Brings documents of one kind, in one place, to what the book says, and
   * makes those that are not there, all of them at once. One that is there
   * keeps its id and its place.
   * @param {any} Cls the document class, as `foundry.documents.Actor`
   * @param {Bring[]} list
   * @param {{parent?: any, pack?: any}} [at] the document or the compendium they are in; without either, the world
   * @returns {Promise<Map<string, any>>} each document by its stamp
   */
  async bring(Cls, list, { parent, pack } = {}) {
    const there = new Map(list.filter((x) => x.known).map((x) => [x.stamp, x.known]));
    const fresh = list.filter((x) => !x.known);
    const name = Cls.documentName;
    const held = parent?.getEmbeddedCollection(name) ?? pack?.index ?? game.collections?.get(name);
    const ids = steadyIds(fresh.map((x) => x.stamp), (id) => held.has(id));
    const wanted = [];
    for (const [i, x] of fresh.entries()) {
      // an id of its own for each, so what comes back is told by it
      const data = { _id: ids[i]._id ?? foundry.utils.randomID(), ...await x.data() };
      wanted.push({ x, data: x.fields.length ? withMarks(Cls.implementation, data, x.fields, parent) : data });
    }
    const made = wanted.length ? await Cls.implementation.createDocuments(wanted.map((w) => w.data), { keepId: true, ...(parent ? { parent } : {}), ...(pack ? { pack: pack.collection } : {}) }) : [];
    const by = new Map(made.map((/** @type {any} */ doc) => [doc.id, doc]));
    const born = wanted.map(({ x, data }) => ({ x, doc: by.get(data._id) }));
    await this.keep([...list.filter((x) => x.known).map((x) => ({ doc: x.known, fields: x.fields })), ...born.map(({ x, doc }) => ({ doc, made: true, fields: x.fields }))]);
    return new Map([...there, ...born.map(({ x, doc }) => /** @type {[string, any]} */ ([x.stamp, doc]))]);
  }

  /**
   * @param {Entry} entry
   * @returns {Judged[]}
   */
  #judge({ doc, fields, fresh, made }) {
    if (fresh || made) return fields.map((field) => ({ field, how: "write", now: null, book: null }));
    const source = doc.toObject();
    // the book's values as the document would hold them
    const asked = Object.assign({}, ...fields.map((f) => f.change ?? {}));
    const wanted = Object.keys(asked).length ? doc.clone(asked, { keepId: true }).toObject() : source;
    const marks = marksOf(doc);
    const stood = stoodIn(doc, this.asLeft);
    // still what the last import left, though it noted no mark of it or read it another way; what changed while this one runs is not
    const asWas = (/** @type {Field} */ field, /** @type {unknown} */ now) => stood !== undefined && !field.quiet && print(field.read(stood)) === print(now);
    return fields.map((field) => {
      const now = field.read(source);
      const book = field.change ? field.read(wanted) : field.book;
      const left = marks.get(field.key);
      const how = judge({ left: isMarkOf(left, now) ? mark(now) : left, now: mark(now), book: mark(book), empty: isEmpty(now) && !field.firm });
      // before the marks began, the same words in other tags are the book's
      if (how === "same" && typeof now === "string" && now !== book) return { field, how: "write", now, book }; // the same picture, its file of another type
      if (how === "keep" && asWas(field, now)) return { field, how: "write", now, book };
      return { field, how: how === "keep" && left === undefined && typeof now === "string" && plain(now) === plain(book) ? "same" : how, now, book };
    });
  }

  /**
   * @param {any} doc
   * @param {Judged} judged
   */
  #list(doc, { field, now, book }) {
    const show = field.show ?? shown;
    this.kept.push({
      id: `${doc.uuid}|${field.key}`,
      uuid: String(doc.uuid),
      name: String(doc.parent ? `${doc.parent.name}: ${doc.name}` : doc.name),
      label: field.label ?? labelOf(field.key),
      yours: show(now),
      book: show(book),
      way: { key: field.key, mark: mark(book), ...(field.change ? { change: Object.entries(field.change) } : {}), ...(field.items ? { items: field.items } : {}), ...(field.make ? { make: field.make } : {}) },
    });
  }

  /**
   * Lists a value something else kept, such as the rules values.
   * @param {Omit<Kept, "yours"|"book"|"back"> & {yours: unknown, book: unknown}} row
   */
  add({ yours, book, ...row }) {
    this.kept.push({ ...row, yours: shown(yours), book: shown(book) });
  }
}

/**
 * Puts the book's word over a value the table changed, and notes the way back.
 * @param {Kept} row
 * @returns {Promise<Kept>} the row as it is now; unchanged where its document is gone
 */
export async function useBook(row) {
  const { way } = row;
  if (row.back) return row;
  if (way.rules) {
    const rules = await swapRules(way.rules);
    return { ...row, back: { rules, is: marksIn(rulesAt(way.rules)) } };
  }
  const doc = /** @type {any} */ (await foundry.utils.fromUuid(row.uuid));
  if (!doc || !way.key) return row;
  const before = doc.toObject();
  await write([{ doc, fields: [{ key: way.key, read: () => null, change: Object.fromEntries(way.change ?? []), items: way.items, make: way.make }] }]);
  const back = wayBack(before, doc.toObject());
  const left = marksOf(doc).get(way.key) ?? null;
  await noteMark(doc, way.key, way.mark ?? null);
  return { ...row, back: { doc: { ...back, mark: left } } };
}

/**
 * Puts back what the table had before the book's word went over it. What was
 * changed again since is the table's own by now, and stays.
 * @param {Kept} row
 * @returns {Promise<Kept>}
 */
export async function putBack({ back, ...row }) {
  if (back?.rules) {
    const { is } = back;
    const now = marksIn(rulesAt(back.rules));
    const [values, tables] = /** @type {const} */ (["values", "tables"]).map((kind) => Object.fromEntries(Object.entries(back.rules?.[kind] ?? {}).filter(([key]) => !is || now[kind][key] === is[kind][key])));
    await swapRules({ values, tables });
    return row;
  }
  const doc = back?.doc && /** @type {any} */ (await foundry.utils.fromUuid(row.uuid));
  if (!back?.doc || !doc) return row;
  const key = String(row.way.key);
  const { set, items, made, gone } = untouched(back.doc, doc.toObject());
  if (set.length) await doc.update(updateOf(set, removal));
  if (items.length) await doc.updateEmbeddedDocuments("Item", items.map((i) => ({ _id: i.id, ...updateOf(i.set, removal) })));
  if (made.length) await doc.deleteEmbeddedDocuments("Item", made.map((i) => i.id));
  if (gone.length) await doc.createEmbeddedDocuments("Item", gone, { keepId: true });
  await noteMark(doc, key, back.doc.mark);
  // typed again since: that is the table's word now
  return set.length < back.doc.set.length && row.way.change?.some(([path]) => path === key) ? { ...row, yours: shown(foundry.utils.getProperty(doc.toObject(), key)) } : row;
}

/**
 * Writes rules values and tables.
 * @param {Rules} rules
 * @returns {Promise<Rules>} what stood there
 */
async function swapRules({ values = {}, tables = {} }) {
  const was = rulesAt({ values, tables });
  await setRules(values, tables);
  return was;
}

/**
 * What the rules values and tables of the same names say now.
 * @param {Rules} rules
 */
function rulesAt({ values = {}, tables = {} }) {
  const [now, stored] = [/** @type {Record<string, unknown>} */ ({ ...rulesValues(), ...rulesNames() }), /** @type {Record<string, any[]>} */ (storedTables())];
  return { values: Object.fromEntries(Object.keys(values).map((k) => [k, now[k] ?? null])), tables: Object.fromEntries(Object.keys(tables).map((id) => [id, stored[id] ?? null])) };
}

/**
 * A mark of each of them.
 * @param {ReturnType<typeof rulesAt>} rules
 */
function marksIn({ values, tables }) {
  const marked = (/** @type {Record<string, unknown>} */ of) => Object.fromEntries(Object.entries(of).map(([key, v]) => [key, mark(v)]));
  return { values: marked(values), tables: marked(tables) };
}

/**
 * Notes one value's mark on its document, or takes it away.
 * @param {any} doc
 * @param {string} key
 * @param {string|null} left
 */
async function noteMark(doc, key, left) {
  const marks = marksOf(doc);
  if (left === null) marks.delete(key);
  else marks.set(key, left);
  await doc.update({ [`flags.${MODULE_ID}.${SAID}`]: [...marks] });
}

/**
 * What a new document is made with, the marks of its values among it, so an
 * import cut short leaves none without them. Where Foundry then stores a value
 * another way, `remember` puts its mark right.
 * @param {any} Made its class in this world
 * @param {any} data
 * @param {Field[]} fields
 * @param {any} parent
 */
function withMarks(Made, data, fields, parent) {
  const source = new Made(foundry.utils.deepClone(data), { parent: parent ?? null }).toObject();
  const flags = foundry.utils.expandObject(data.flags ?? {});
  return { ...data, flags: { ...flags, [MODULE_ID]: { ...flags[MODULE_ID], [SAID]: fields.map((f) => [f.key, mark(f.read(source))]) } } };
}

/** @param {{doc: any, fields: Field[]}[]} list documents of one kind, in one place */
async function write(list) {
  await updateAll(list.map(({ doc, fields }) => ({ doc, change: Object.assign({}, ...fields.map((f) => f.change ?? {})) })));
  for (const { doc, fields } of list) {
    const items = fields.flatMap((f) => f.items ?? []).filter((i) => doc.items?.has(i._id));
    if (items.length) await doc.updateEmbeddedDocuments("Item", items);
    for (const make of together(fields.flatMap((f) => (f.make ? [f.make] : [])))) await runMake(doc, make);
  }
}

/**
 * Notes a mark of each value as the import left it.
 * @param {{doc: any, fields: Field[]}[]} list
 */
async function remember(list) {
  await updateAll(list.map(({ doc, fields }) => {
    const source = doc.toObject();
    const marks = marksOf(doc);
    const before = print([...marks]);
    for (const f of fields) marks.set(f.key, mark(f.read(source)));
    // pairs, since a key with a dot in it would be split into branches
    return { doc, change: print([...marks]) === before ? {} : { [`flags.${MODULE_ID}.${SAID}`]: [...marks] } };
  }));
}

/** @param {{doc: any, change: Record<string, unknown>}[]} list */
async function updateAll(list) {
  const updates = list.filter((x) => Object.keys(x.change).length).map((x) => ({ _id: x.doc.id, ...x.change }));
  const first = list.at(0);
  if (!updates.length || !first) return;
  keepAwake(first.doc);
  await first.doc.constructor.updateDocuments(updates, { pack: first.doc.pack ?? undefined, parent: first.doc.parent ?? undefined });
}
