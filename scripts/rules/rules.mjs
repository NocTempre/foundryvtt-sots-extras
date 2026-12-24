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
import { columnsOf } from "./table-schema.mjs";
import { allegianceChoices } from "../adventure/allegiances.mjs";
import { getTable, mergeTables, rowsOf, RULES_SETTING, storedRules, TABLES } from "./table-store.mjs";
import { words } from "../text.mjs";

export { RULES, RULES_SETTING };

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;


const t = words("Rules");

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

/** The values a book or a site has said so far. */
export const saidRules = (/** @type {string} */ id) => bookRules()[id]?.values ?? {};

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

/** What the imported books say together of the values and tables. */
const bookWord = () => saidBy(bookRules(), (table) => Boolean(TABLES[table]?.fixed));

/** Whether a table's rows are the same once read by its columns. */
const sameRows = (/** @type {string} */ id, /** @type {unknown} */ a, /** @type {unknown} */ b) => foundry.utils.equals(rowsOf(id, a), rowsOf(id, b));

/**
 * The rules values and tables that differ from what the imported books say,
 * each with the book's word and the way back to it.
 * @returns {{key: string, label: string, now: unknown, book: unknown, take: () => Promise<void>}[]}
 */
export function changedRules() {
  const said = bookWord();
  const now = /** @type {Record<string, unknown>} */ ({ ...rulesValues(), ...rulesNames() });
  const tables = storedRules().tables ?? {};
  return [
    ...RULES.filter(({ key }) => key in said.values && now[key] !== said.values[key]).map(({ key }) => ({ key, label: labelOf(key, tables), now: now[key], book: said.values[key], take: () => setRules({ [key]: said.values[key] ?? null }) })),
    ...Object.keys(said.tables).filter((id) => id in TABLES && !sameRows(id, tables[id], said.tables[id])).map((id) => ({ key: `tables.${id}`, label: t(`Table.${id}.Title`), now: rowsOf(id, tables[id]), book: rowsOf(id, said.tables[id]), take: () => setTable(id, said.tables[id] ?? null) })),
  ];
}

/** What a value does, as the form names it. */
export const ruleName = (/** @type {string} */ key) => labelOf(key, storedRules().tables ?? {});

/**
 * What a value does, with the book's own terms for the bands once a table
 * names them (owner, 2026-12-17), plain words until then.
 * @param {string} key
 * @param {Record<string, any>} tables
 */
function labelOf(key, tables) {
  const track = key.startsWith("morale") ? "morale" : "health";
  const named = (/** @type {number} */ band) => String(tables[`${track}Bands`]?.[band]?.name ?? "").trim() || t(`Plain.band${band}`);
  return t(`Value.${key}`, { band1: named(1), band2: named(2), band3: named(3) });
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

/**
 * A table's rows by name, for a value that is one of them; one picked that the table no longer names is still shown.
 * @param {any[]|undefined} rows
 * @param {string} now
 */
function rowPicks(rows, now) {
  const names = (rows ?? []).map((r) => String(r.name ?? "").trim()).filter(Boolean);
  const same = names.find((n) => n.toLowerCase() === now.toLowerCase()) ?? now;
  return [...new Set([...names, ...(same ? [same] : [])])].map((name) => ({ name, on: name === same }));
}

/** The tables the form shows: one whose every column the Style window edits is left to it. */
const FORM_TABLES = Object.values(TABLES).filter((x) => x.columns.length > (x.styled?.length ?? 0)).map((x) => x.id);

/**
 * A form's rows with the cells the Style window edits put back: as they are
 * kept now, found by the row's key before it was typed over, else as they were.
 * @param {string} id the table's
 * @param {any[]} typed
 * @param {any[]} before the rows the form was drawn from
 */
function withStyled(id, typed, before) {
  const styled = TABLES[id]?.styled;
  if (!styled) return typed;
  const kept = getTable(id);
  return typed.map((row, i) => {
    const from = kept.find((r) => r.key && r.key === before[i]?.key) ?? before[i];
    return { ...row, ...Object.fromEntries(styled.map((key) => [key, from?.[key] ?? null])) };
  });
}

/**
 * The table as a form: each value, what it does, its page, and the book's
 * word where the table's differs; blank turns its automation off. A player
 * reads it and changes nothing.
 */
export class RulesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-rules",
    tag: "form",
    classes: ["sots-extras", "sots-frame", "sots-rules"],
    window: { title: "SOTS-EXTRAS.Rules.Title", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: RulesApp.#onSubmit },
    actions: {
      useBook: RulesApp.#onUseBook,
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
      this.#draft ??= { values: { ...rulesValues(), ...rulesNames() }, tables: Object.fromEntries(FORM_TABLES.map((id) => [id, getTable(id)])) };
      return this.#draft;
    }
    const object = /** @type {any} */ (foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(form).object));
    const { tables = {}, ...values } = object;
    const before = this.#draft?.tables ?? {};
    this.#draft = { values, tables: Object.fromEntries(FORM_TABLES.map((id) => [id, withStyled(id, asRows(tables[id]), before[id] ?? [])])) };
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

  /**
   * Puts the book's word back in the form; saving keeps it.
   * @this {RulesApp}
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static #onUseBook(_e, target) {
    const draft = this.#capture();
    const said = bookWord();
    const { key, table } = target.dataset;
    if (key) draft.values[key] = said.values[key] ?? "";
    if (table) draft.tables[table] = rowsOf(table, said.tables[table]);
    void this.render();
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
    const said = bookWord();
    const gm = Boolean(game.user?.isGM);
    // what the GM builds and runs foes by is the GM's to read
    const shown = RULES.filter((r) => gm || r.group !== "foes");
    for (const r of shown) {
      const value = values[r.key] ?? "";
      const book = said.values[r.key];
      (groups[r.group] ??= []).push({ key: r.key, page: pageOf(r.key), text: Boolean(r.text), picks: r.row ? rowPicks(draft.tables[r.row], String(value)) : null, label: labelOf(r.key, draft.tables), value, book: book !== undefined && String(book) !== String(value) ? t("BookSays", { value: String(book) }) : "" });
    }
    const off = Object.values(groups).flat().filter((r) => r.value === "").map(({ key, label }) => ({ key, label }));
    const tables = tablesContext(draft.tables)
      .filter(({ id }) => gm || !TABLES[id]?.reference?.gm)
      .map((x) => ({ ...x, changed: Boolean(said.tables[x.id]) && !sameRows(x.id, draft.tables[x.id], said.tables[x.id]) }));
    return Object.assign(context, { gm, off, offSays: t("Off", { n: off.length }), groups: Object.entries(groups).map(([g, rows]) => ({ title: t(`Group.${g}`), rows })), tables });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    if (game.user?.isGM) return;
    for (const f of this.element.querySelectorAll("fieldset")) f.disabled = true;
    for (const b of this.element.querySelectorAll(".sots-rules-body button")) b.remove();
  }

  /**
   * @this {RulesApp}
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} form
   * @param {any} data
   */
  static async #onSubmit(_event, form, data) {
    if (!game.user?.isGM) return;
    // a part of a number is refused, never cut down to a whole one in silence
    const part = [.../** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll("input[type=number][step='1']"))].find((i) => i.validity.badInput || (i.value !== "" && !Number.isInteger(Number(i.value))));
    if (part) {
      ui.notifications?.warn(t("Whole", { label: part.labels?.[0]?.textContent ?? part.getAttribute("aria-label") ?? part.name }), { console: false });
      part.focus();
      return;
    }
    /** @type {Record<string, number|string|null>} */
    const values = {};
    for (const { key, text } of RULES) {
      const raw = String(data.object[key] ?? "").trim();
      values[key] = raw === "" ? null : text ? raw : Number(raw);
    }
    await setRules(values, this.#capture().tables);
    await this.close();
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
  choices: column.type === "choice" ? (column.choices ?? []).map((c) => ({ value: c, label: t(`Choice.${c}`), selected: c === value })) : column.type === "link" ? allegianceChoices().map((a) => ({ value: a.uuid, label: a.name, selected: a.uuid === value })) : null,
});

/**
 * The grid of each table: its columns' labels and every row's cells; a list
 * cell holds its entries, each a line of item cells.
 * @param {Record<string, any[]>} drafts
 */
function tablesContext(drafts) {
  return FORM_TABLES.map((id) => TABLES[id]).filter((table) => table !== undefined).map((table) => {
    const columns = columnsOf(table).filter((c) => !table.styled?.includes(c.key));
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
      restricted: false,
    });
  });
}
