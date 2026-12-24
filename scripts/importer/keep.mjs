/**
 * A second import keeps what the table changed by hand. Each imported document
 * notes, value by value, a mark of what the import left there (the flag
 * `said`); the next import writes the book's word only where the mark still
 * fits. A value changed since stays, and is listed with the book's beside it,
 * for the GM to take if they want it. A document imported before the marks
 * began keeps every value that differs from the book.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { hash } from "../hash.mjs";
import { blank, judge, print } from "./keep-math.mjs";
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
 * @property {() => Promise<unknown>} [make] or the step that does
 * @property {unknown} [book] the book's value, where `change` does not hold it
 * @property {boolean} [quiet] whether play moves it: kept without a word
 * @property {boolean} [firm] whether an empty value counts as the table's own even without a mark
 * @property {string} [label] its name in the list; by default the lang file has one for its key
 * @property {(value: any) => string} [show] the value in words
 */
/** @typedef {{doc: any, fields: Field[], fresh?: boolean, made?: boolean}} Entry fresh: just made by the import and still to be filled; made: made with the book's values in it */
/** @typedef {{id: string, uuid: string, name: string, label: string, yours: string, book: string, taken: boolean, take: () => Promise<unknown>}} Kept */
/** @typedef {{field: Field, how: "same"|"write"|"keep", now: unknown, book: unknown}} Judged */

/** The words of a value that may be HTML. */
const plain = (/** @type {unknown} */ v) => (typeof v === "string" && /[<&]/u.test(v) ? (new DOMParser().parseFromString(v.replaceAll(/<(?<tag>br|\/p|\/li|\/h\d)\b/gu, " <$1"), "text/html").body.textContent) : textOf(v)).replaceAll(/\s+/gu, " ").trim();
const mark = (/** @type {unknown} */ v) => hash(print(v));
const marksOf = (/** @type {any} */ doc) => new Map(/** @type {[string, string][]} */ (doc.getFlag(MODULE_ID, SAID) ?? []));
/** Which entry of which book a document came from. */
export const importOf = (/** @type {any} */ doc) => /** @type {{id?: string, book?: string}} */ (doc.getFlag(MODULE_ID, "import") ?? {});
/** The values imports have written to a document, by their own names. */
export const markedKeys = (/** @type {any} */ doc) => [...marksOf(doc).keys()];
/** Whether a value an import wrote was changed since; not known for one with no mark. */
export const changedSince = (/** @type {any} */ doc, /** @type {string} */ key) => {
  const left = marksOf(doc).get(key);
  return left !== undefined && left !== mark(foundry.utils.getProperty(doc.toObject(), key));
};
const isEmpty = (/** @type {unknown} */ v) => blank(v) || (typeof v === "string" && v === /** @type {any} */ (CONST).DEFAULT_TOKEN);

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

/** One import's hand on the world's documents, and the list of what it left as the table has it. */
export class Keeper {
  /** @type {Kept[]} */
  kept = [];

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
    return fields.map((field) => {
      const now = field.read(source);
      const book = field.change ? field.read(wanted) : field.book;
      const left = marks.get(field.key);
      const how = judge({ left, now: mark(now), book: mark(book), empty: isEmpty(now) && !field.firm });
      // before the marks began, the same words in other tags are the book's
      return { field, how: how === "keep" && left === undefined && typeof now === "string" && plain(now) === plain(book) ? "same" : how, now, book };
    });
  }

  /**
   * @param {any} doc
   * @param {Judged} judged
   */
  #list(doc, { field, now, book }) {
    const show = field.show ?? shown;
    /** @type {Kept} */
    const row = {
      id: `${doc.uuid}|${field.key}`,
      uuid: String(doc.uuid),
      name: String(doc.parent ? `${doc.parent.name}: ${doc.name}` : doc.name),
      label: field.label ?? labelOf(field.key),
      yours: show(now),
      book: show(book),
      taken: false,
      take: async () => {
        await write([{ doc, fields: [field] }]);
        await remember([{ doc, fields: [field] }]);
        row.taken = true;
      },
    };
    this.kept.push(row);
  }

  /**
   * Lists a value something else kept, such as the rules values.
   * @param {Omit<Kept, "taken"|"take"|"yours"|"book"> & {yours: unknown, book: unknown, take: () => Promise<unknown>}} row
   */
  add({ take, yours, book, ...row }) {
    /** @type {Kept} */
    const kept = { ...row, yours: shown(yours), book: shown(book), taken: false, take: async () => {
      await take();
      kept.taken = true;
    } };
    this.kept.push(kept);
  }
}

/** @param {{doc: any, fields: Field[]}[]} list documents of one kind, in one place */
async function write(list) {
  await updateAll(list.map(({ doc, fields }) => ({ doc, change: Object.assign({}, ...fields.map((f) => f.change ?? {})) })));
  for (const { doc, fields } of list) {
    const items = fields.flatMap((f) => f.items ?? []).filter((i) => doc.items?.has(i._id));
    if (items.length) await doc.updateEmbeddedDocuments("Item", items);
    for (const f of fields) await f.make?.();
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
  if (updates.length && first) await first.doc.constructor.updateDocuments(updates, { pack: first.doc.pack ?? undefined, parent: first.doc.parent ?? undefined });
}
