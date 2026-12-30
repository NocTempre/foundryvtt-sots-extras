/**
 * The rules values the automations read: the numbers in a book's rules,
 * imported from the user's own copy or typed by hand, never shipped
 * (docs/IP.md). Each automation runs only while the values it reads are set.
 * The table's schema is in schema.mjs; what each value means is in the lang
 * file, in our own words.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { RULES } from "./schema.mjs";
import { changesOf, pageIn, saidBy } from "./sources.mjs";
import { writeDocs } from "./table-docs.mjs";
import { mergeTables, rowsOf, RULES_SETTING, storedRules, storedTables, TABLES } from "./table-store.mjs";
import { words } from "../text.mjs";
import { mayHold } from "../find.mjs";
import { OUT } from "./bands.mjs";

export { RULES, RULES_SETTING };

const t = words("Rules");

const stored = storedRules;

/** @returns {Partial<Record<string, number>>} the numbers set, by key */
export function rulesValues() {
  const all = stored();
  /** @type {Record<string, number>} */
  const out = {};
  for (const { key, text } of RULES) if (!text && typeof all[key] === "number" && Number.isFinite(all[key])) out[key] = all[key];
  return out;
}

/** @returns {Partial<Record<string, string>>} the names set, by key */
export function rulesNames() {
  const all = stored();
  /** @type {Record<string, string>} */
  const out = {};
  for (const { key, text } of RULES) if (text && typeof all[key] === "string" && all[key]) out[key] = all[key];
  return out;
}

/**
 * The values an automation needs, or null while any is unset: the automation is off.
 * @template {string} K
 * @param {K[]} keys
 * @returns {Record<K, number>|null}
 */
export function needs(keys) {
  const values = rulesValues();
  return keys.every((k) => k in values) ? /** @type {Record<K, number>} */ (values) : null;
}

/**
 * Merges values into the table; null or blank clears one. Tables given
 * replace their rows (null drops one back to its seed); the rest are kept.
 * @param {Record<string, number|string|null>} values
 * @param {Record<string, unknown[]|null>} [tables]
 */
export async function setRules(values, tables = {}) {
  /** @type {Record<string, any>} */
  const next = { ...rulesValues(), ...rulesNames() };
  const { setting, docs } = mergeTables(tables);
  if (Object.keys(setting).length) next.tables = setting;
  for (const [k, v] of Object.entries(values)) {
    const rule = RULES.find((r) => r.key === k);
    if (!rule) continue;
    const ok = rule.text ? typeof v === "string" && v.trim() !== "" : typeof v === "number" && Number.isFinite(v);
    if (ok) next[k] = rule.text ? String(v).trim() : /** @type {number} */ (v);
    else Reflect.deleteProperty(next, k);
  }
  if (docs.length) await writeDocs(docs);
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, RULES_SETTING, next);
}

/**
 * Replaces one table's rows: the one write path for a rules table.
 * @param {string} id
 * @param {unknown[]|null} rows
 */
export const setTable = (id, rows) => setRules({}, { [id]: rows });

/** The world setting that keeps what each imported book says of the rules (sources.mjs). */
const BOOKS_SETTING = "rulesBooks";

/** @returns {Record<string, import("./sources.mjs").Said>} what each imported book says, by book id */
const bookRules = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, BOOKS_SETTING) ?? {};

/** The values a book or a site has said so far. */
export const saidRules = (/** @type {string} */ id) => mayHold(bookRules(), id)?.values ?? {};

/** Whether a book's word is among the rules values. */
export const hasBookRules = (/** @type {string} */ id) => id in bookRules();

/**
 * Records what a book says of the rules and brings the rules values in line
 * with the books: the core book's word stands over the others', and a value
 * the GM changed since an import stays. Null takes a book's word away.
 * @param {string} id the book's id
 * @param {import("./sources.mjs").Said|null} said
 */
export async function setBookRules(id, said) {
  const before = bookRules();
  const after = { ...before };
  if (said) after[id] = { ...said, tables: Object.fromEntries(Object.entries(said.tables).map(([table, rows]) => [table, rowsOf(table, rows)])) };
  else Reflect.deleteProperty(after, id);
  const same = (/** @type {unknown} */ a, /** @type {unknown} */ b, /** @type {string} */ table) => foundry.utils.equals(rowsOf(table, a), rowsOf(table, b));
  const { values, tables } = changesOf({ values: { ...rulesValues(), ...rulesNames() }, tables: storedTables() }, before, after, (table) => Boolean(mayHold(TABLES, table)?.fixed), same);
  await setRules(values, tables);
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, BOOKS_SETTING, after);
}

/** What the imported books say together of the values and tables. */
export const bookWord = () => saidBy(bookRules(), (table) => Boolean(mayHold(TABLES, table)?.fixed));

/** Whether a table's rows are the same once read by its columns. */
export const sameRows = (/** @type {string} */ id, /** @type {unknown} */ a, /** @type {unknown} */ b) => foundry.utils.equals(rowsOf(id, a), rowsOf(id, b));

/**
 * The rules values and tables that differ from what the imported books say,
 * each with the book's word and what `setRules` is given to have it.
 * @returns {{key: string, label: string, now: unknown, book: unknown, rules: {values?: Record<string, any>, tables?: Record<string, any[]|null>}}[]}
 */
export function changedRules() {
  const said = bookWord();
  const now = /** @type {Record<string, unknown>} */ ({ ...rulesValues(), ...rulesNames() });
  const tables = storedTables();
  return [
    ...RULES.filter(({ key }) => key in said.values && now[key] !== said.values[key]).map(({ key }) => ({ key, label: labelOf(key, tables), now: now[key], book: said.values[key], rules: { values: { [key]: said.values[key] ?? null } } })),
    ...Object.keys(said.tables).filter((id) => id in TABLES && !sameRows(id, tables[id], said.tables[id])).map((id) => ({ key: `tables.${id}`, label: t(`Table.${id}.Title`), now: rowsOf(id, tables[id]), book: rowsOf(id, said.tables[id]), rules: { tables: { [id]: said.tables[id] ?? null } } })),
  ];
}

/**
 * A book's word on the values and tables, for taking it out: how many go with it, and which stay for the GM changed them.
 * @param {string} id
 * @returns {{goes: number, stay: string[]}} stay: by the names the form gives them
 */
export function rulesOf(id) {
  const { values, tables } = bookRules()[id] ?? { values: {}, tables: {} };
  const said = new Set([...Object.keys(values), ...Object.keys(tables).map((table) => `tables.${table}`)]);
  const stay = changedRules().filter(({ key }) => said.has(key)).map(({ label }) => label);
  return { goes: said.size - stay.length, stay };
}

/** What a value does, as the form names it. */
export const ruleName = (/** @type {string} */ key) => labelOf(key, storedTables());

/**
 * What a value does, with the book's own terms for the bands once a table
 * names them (owner, 2026-12-17), plain words until then.
 * @param {string} key
 * @param {Record<string, any>} tables
 */
export function labelOf(key, tables) {
  const track = key.startsWith("morale") ? "morale" : "health";
  const named = (/** @type {number} */ band) => String(tables[`${track}Bands`]?.[band]?.name ?? "").trim() || t(`Plain.band${band}`);
  return t(`Value.${key}`, { band1: named(1), band2: named(2), band3: named(OUT) });
}

/**
 * Where a rules value or table is printed: in the book it was imported from,
 * else where the schema says to look.
 * @param {string} key a rules key or a table's id
 */
export const pageOf = (key) => pageIn(bookRules(), key) || (RULES.find((r) => r.key === key)?.page ?? mayHold(TABLES, key)?.page ?? "");

export function registerRules() {
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsTableCell: `modules/${MODULE_ID}/templates/table-cell.hbs`, sotsTableGrid: `modules/${MODULE_ID}/templates/table-grid.hbs` });
    game.settings?.register(MODULE_ID, RULES_SETTING, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
    game.settings?.register(MODULE_ID, BOOKS_SETTING, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
  });
}
