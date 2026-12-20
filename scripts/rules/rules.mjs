/**
 * The rules values the automations read: the numbers in a book's rules,
 * imported from the user's own copy or typed by hand, never shipped
 * (docs/IP.md). Each automation runs only while the values it reads are set.
 * The table's schema is in schema.mjs; what each value means is in the lang
 * file, in our own words.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { RULES } from "./schema.mjs";
import { changesOf, pageIn } from "./sources.mjs";
import { columnsOf } from "./table-schema.mjs";
import { getTable, mergeTables, rowsOf, RULES_SETTING, storedRules, TABLES } from "./table-store.mjs";

export { RULES, RULES_SETTING };

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;


const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Rules.${key}`, data) ?? key;

const stored = storedRules;

/** @returns {Record<string, number>} the numbers set, by key */
export function rulesValues() {
  const all = stored();
  /** @type {Record<string, number>} */
  const out = {};
  for (const { key, text } of RULES) if (!text && typeof all[key] === "number" && Number.isFinite(all[key])) out[key] = all[key];
  return out;
}

/** @returns {Record<string, string>} the names set, by key */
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
  const kept = mergeTables(tables);
  if (Object.keys(kept).length) next.tables = kept;
  for (const [k, v] of Object.entries(values)) {
    const rule = RULES.find((r) => r.key === k);
    if (!rule) continue;
    const ok = rule.text ? typeof v === "string" && v.trim() !== "" : typeof v === "number" && Number.isFinite(v);
    if (ok) next[k] = rule.text ? String(v).trim() : /** @type {number} */ (v);
    else delete next[k];
  }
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
  else delete after[id];
  const same = (/** @type {unknown} */ a, /** @type {unknown} */ b, /** @type {string} */ table) => foundry.utils.equals(rowsOf(table, a), rowsOf(table, b));
  const { values, tables } = changesOf({ values: { ...rulesValues(), ...rulesNames() }, tables: storedRules().tables ?? {} }, before, after, (table) => Boolean(TABLES[table]?.fixed), same);
  await setRules(values, tables);
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, BOOKS_SETTING, after);
}

/**
 * Where a rules value or table is printed: in the book it was imported from,
 * else where the schema says to look.
 * @param {string} key a rules key or a table's id
 */
export const pageOf = (key) => pageIn(bookRules(), key) || (RULES.find((r) => r.key === key)?.page ?? TABLES[key]?.page ?? "");

/**
 * A form's typed cells back as rows: the form names a cell
 * `tables.<id>.<row>.<key>`, and a list entry's `.<key>.<entry>.<item key>`.
 * @param {unknown} branch an expanded form branch: an object keyed by place
 * @returns {any[]}
 */
const asRows = (branch) =>
  Object.entries(branch && typeof branch === "object" ? branch : {})
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, row]) => (row && typeof row === "object" ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v && typeof v === "object" && !Array.isArray(v) ? asRows(v) : v === "" ? null : v])) : row));

/** The table as a form: each value, what it does, its page; blank turns its automation off. */
export class RulesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-rules",
    tag: "form",
    classes: ["sots-extras", "sots-frame", "sots-rules"],
    window: { title: "SOTS-EXTRAS.Rules.Title", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: RulesApp.#onSubmit, closeOnSubmit: true },
    actions: {
      addRow: RulesApp.#onAddRow,
      removeRow: RulesApp.#onRemoveRow,
      addEntry: RulesApp.#onAddEntry,
      removeEntry: RulesApp.#onRemoveEntry,
    },
  });

  /** What the GM has typed and not saved, kept over a re-render: the values, and each table's rows. */
  #draft = /** @type {{values: Record<string, any>, tables: Record<string, any[]>} | null} */ (null);

  /** @returns {{values: Record<string, any>, tables: Record<string, any[]>}} the draft, read from the form when it is open */
  #capture() {
    const form = /** @type {HTMLFormElement|null} */ (this.element instanceof HTMLFormElement ? this.element : null);
    if (!form) {
      this.#draft ??= { values: { ...rulesValues(), ...rulesNames() }, tables: Object.fromEntries(Object.keys(TABLES).map((id) => [id, getTable(id)])) };
      return this.#draft;
    }
    const object = /** @type {any} */ (foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(form).object));
    const { tables = {}, ...values } = object;
    this.#draft = { values, tables: Object.fromEntries(Object.keys(TABLES).map((id) => [id, asRows(tables[id])])) };
    return this.#draft;
  }

  /**
   * Changes the draft's rows of the table a button names, then shows them.
   * @param {HTMLElement} target
   * @param {(rows: any[], row: number, key: string, entry: number) => void} change
   */
  #edit(target, change) {
    const draft = this.#capture();
    const id = String(target.dataset.table);
    const rows = (draft.tables[id] ??= []);
    change(rows, Number(target.dataset.row), String(target.dataset.key), Number(target.dataset.entry));
    void this.render();
  }

  /**
   * @this {RulesApp}
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static #onAddRow(_e, target) {
    this.#edit(target, (rows) => void rows.push({}));
  }

  /**
   * @this {RulesApp}
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static #onRemoveRow(_e, target) {
    this.#edit(target, (rows, row) => void rows.splice(row, 1));
  }

  /**
   * @this {RulesApp}
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static #onAddEntry(_e, target) {
    this.#edit(target, (rows, row, key) => {
      const r = (rows[row] ??= {});
      r[key] = [...(Array.isArray(r[key]) ? r[key] : []), {}];
    });
  }

  /**
   * @this {RulesApp}
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static #onRemoveEntry(_e, target) {
    this.#edit(target, (rows, row, key, entry) => void rows[row]?.[key]?.splice(entry, 1));
  }

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/rules.hbs` } };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const draft = this.#draft ?? this.#capture();
    /** @type {Record<string, number|string>} */
    const values = draft.values;
    /** @type {Record<string, any[]>} */
    const groups = {};
    // the book's own terms in the labels once imported (owner, 2026-12-17), plain words until then
    const named = (/** @type {string} */ track, /** @type {number} */ band) => String(draft.tables[`${track}Bands`]?.[band]?.name ?? "").trim() || t(`Plain.band${band}`);
    const terms = (/** @type {string} */ track) => ({
      band1: named(track, 1),
      band2: named(track, 2),
      band3: named(track, 3),
    });
    const formatted = (/** @type {string} */ key) => game.i18n?.format(`SOTS-EXTRAS.Rules.Value.${key}`, terms(key.startsWith("morale") ? "morale" : "health")) ?? key;
    for (const r of RULES) (groups[r.group] ??= []).push({ key: r.key, page: pageOf(r.key), text: Boolean(r.text), label: formatted(r.key), value: values[r.key] ?? "" });
    return Object.assign(context, { groups: Object.entries(groups).map(([g, rows]) => ({ title: t(`Group.${g}`), rows })), tables: tablesContext(draft.tables) });
  }

  /**
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} _form
   * @param {any} data
   */
  static async #onSubmit(_event, _form, data) {
    /** @type {Record<string, number|string|null>} */
    const values = {};
    for (const { key, text } of RULES) {
      const raw = String(data.object[key] ?? "").trim();
      values[key] = raw === "" ? null : text ? raw : Math.trunc(Number(raw));
    }
    const tables = /** @type {any} */ (foundry.utils.expandObject(data.object)).tables ?? {};
    await setRules(values, Object.fromEntries(Object.keys(TABLES).map((id) => [id, asRows(tables[id])])));
  }
}

/**
 * One cell as the grid shows it.
 * @param {import("./table-schema.mjs").Column} column
 * @param {unknown} value
 * @param {string} name the form name
 * @param {string} label
 */
const cellOf = (column, value, name, label) => ({
  name,
  label,
  value: value ?? "",
  number: column.type === "integer" || column.type === "number",
  text: column.type === "text",
  step: column.type === "integer" ? 1 : "any",
  boolean: column.type === "boolean",
  color: column.type === "color",
  choices: column.type === "choice" ? (column.choices ?? []).map((c) => ({ value: c, label: t(`Choice.${c}`), selected: c === value })) : null,
});

/**
 * The grid of each table: its columns' labels and every row's cells; a list
 * cell holds its entries, each a line of item cells.
 * @param {Record<string, any[]>} drafts
 */
function tablesContext(drafts) {
  return Object.values(TABLES).map((table) => {
    const columns = columnsOf(table);
    const label = (/** @type {string} */ key) => t(`Table.${table.id}.${key}`);
    return {
      id: table.id,
      title: t(`Table.${table.id}.Title`),
      page: pageOf(table.id),
      heads: columns.map((c) => label(c.type === "list" ? `${c.key}.Title` : c.key)),
      // a fixed table's rows each mean something of their own: named, never added or removed
      fixed: Boolean(table.fixed),
      rows: (table.fixed ? Array.from({ length: table.fixed }, (_, r) => drafts[table.id]?.[r] ?? {}) : (drafts[table.id] ?? [])).map((row, r) => ({
        r,
        table: table.id,
        head: table.fixed ? label(`Row${r}`) : "",
        cells: columns.map((c) => {
          const name = `tables.${table.id}.${r}.${c.key}`;
          if (table.none?.[c.key]?.includes(r)) return { none: true };
          if (c.type !== "list") return cellOf(c, row?.[c.key], name, label(c.key));
          const entries = Array.isArray(row?.[c.key]) ? row[c.key] : [];
          return {
            list: true,
            table: table.id,
            row: r,
            key: c.key,
            // a list column's own label sits beside its item columns' labels
            label: label(`${c.key}.Title`),
            entries: entries.map((/** @type {any} */ e, /** @type {number} */ n) => ({ n, table: table.id, row: r, key: c.key, cells: (c.items ?? []).map((i) => cellOf(i, e?.[i.key], `${name}.${n}.${i.key}`, label(`${c.key}.${i.key}`))) })),
          };
        }),
      })),
    };
  });
}

export function registerRules() {
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsTableCell: `modules/${MODULE_ID}/templates/table-cell.hbs` });
    game.settings?.register(MODULE_ID, RULES_SETTING, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
    game.settings?.register(MODULE_ID, BOOKS_SETTING, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
    game.settings?.registerMenu(MODULE_ID, "rules", {
      name: "SOTS-EXTRAS.Rules.Title",
      label: "SOTS-EXTRAS.Rules.Open",
      hint: "SOTS-EXTRAS.Rules.Hint",
      icon: "fa-solid fa-scale-balanced",
      type: /** @type {any} */ (RulesApp),
      restricted: true,
    });
  });
}
