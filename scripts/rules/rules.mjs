/**
 * The rules values the automations read: the numbers in a book's rules,
 * imported from the user's own copy or typed by hand, never shipped
 * (docs/IP.md). Each automation runs only while the values it reads are set.
 * The table's schema is in schema.mjs; what each value means is in the lang
 * file, in our own words.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { RULE_PAGES, RULES } from "./schema.mjs";
import { changesOf, pageIn, saidBy } from "./sources.mjs";
import { isDoc, writeDocs } from "./table-docs.mjs";
import { asRows, doubledKey, EDITS, gridOf, moveRow, partNumber, placeOf, wholeNumbers, wireRows } from "./table-grid.mjs";
import { getTable, mergeTables, rowsOf, RULES_SETTING, storedRules, storedTables, TABLES } from "./table-store.mjs";
import { words } from "../text.mjs";
import { closestTo, mayHold } from "../find.mjs";
import { OUT } from "./bands.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts, showPages } from "../sheet/parts.mjs";
import { AsksToClose } from "../sheet/leaving.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";

export { RULES, RULES_SETTING };

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Rules");
const tStyle = words("Style");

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

/** A table's rows, each with a key: what names a row by it can find one that was typed without. */
const keyedRows = (/** @type {string} */ id, /** @type {unknown} */ rows) => rowsOf(id, rows).map((r) => (String(r.key ?? "").trim() ? r : { ...r, key: foundry.utils.randomID() }));

/** What a value does, as the form names it. */
export const ruleName = (/** @type {string} */ key) => labelOf(key, storedTables());

/**
 * What a value does, with the book's own terms for the bands once a table
 * names them (owner, 2026-12-17), plain words until then.
 * @param {string} key
 * @param {Record<string, any>} tables
 */
function labelOf(key, tables) {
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

/** The tables the form shows: one a quick reference shows is edited on its own sheet, and one whose every column the Style window edits is left to it. */
const FORM_TABLES = Object.values(TABLES).filter((x) => !isDoc(x) && x.columns.length > (x.styled?.length ?? 0)).map((x) => x.id);

/**
 * A form's rows with the cells the Style window edits put back: as they are
 * kept now, found by the row's key before it was typed over, else as they were.
 * @param {string} id the table's
 * @param {any[]} typed
 * @param {any[]} before the rows the form was drawn from
 */
function withStyled(id, typed, before) {
  const styled = mayHold(TABLES, id)?.styled;
  if (!styled) return typed;
  const kept = getTable(id);
  return typed.map((row, i) => {
    const from = kept.find((r) => r.key && r.key === before[i]?.key) ?? before[i];
    return { ...row, ...Object.fromEntries(styled.map((key) => [key, from?.[key] ?? null])) };
  });
}

/** What stands under the groups of values: the tables with a sheet of their own, and what a blank value turns off. */
const LAST = ["sheets", "off"];

/**
 * The table as a form: each value, what it does, its page, and the book's
 * word where the table's differs; blank turns its automation off. A player
 * reads it and changes nothing.
 */
export class RulesApp extends AsksToClose(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-rules",
    tag: "form",
    classes: ["sots-extras", "sots-frame", "sots-loose", "sots-rules"],
    window: { title: "SOTS-EXTRAS.Rules.Title" },
    position: opensAt("broad", "tall"),
    form: { handler: RulesApp.#onSubmit },
    actions: {
      useBook: RulesApp.#onUseBook,
      addRow: RulesApp.#onEdit,
      removeRow: RulesApp.#onEdit,
      addEntry: RulesApp.#onEdit,
      removeEntry: RulesApp.#onEdit,
      openTable: RulesApp.#onOpenTable,
    },
  });

  /** The values and rows as the window opened on them: what differs from them is this GM's own change. */
  #start = /** @type {{values: Record<string, any>, tables: Record<string, any[]>}} */ ({ values: {}, tables: {} });

  /** What the GM has typed and not saved, kept over a re-render: the values, and each table's rows. */
  #draft = /** @type {{values: Record<string, any>, tables: Record<string, any[]>} | null} */ (null);

  /** @returns {{values: Record<string, any>, tables: Record<string, any[]>}} the draft, read from the form when it is open */
  #capture() {
    const form = /** @type {HTMLFormElement|null} */ (this.element instanceof HTMLFormElement ? this.element : null);
    if (!form) {
      if (!this.#draft) {
        this.#draft = { values: { ...rulesValues(), ...rulesNames() }, tables: Object.fromEntries(FORM_TABLES.map((id) => [id, getTable(id)])) };
        this.#start = foundry.utils.deepClone(this.#draft);
      }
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
   * @this {RulesApp}
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static #onEdit(_e, target) {
    const draft = this.#capture();
    EDITS[/** @type {keyof typeof EDITS} */ (target.dataset.action)]((draft.tables[String(target.dataset.table)] ??= []), placeOf(target));
    void this.render();
  }

  /**
   * Opens a table a quick reference shows, which has its own sheet to edit it on.
   * @param {PointerEvent} _e
   * @param {HTMLElement} target
   */
  static async #onOpenTable(_e, target) {
    const { openTable } = await import("./references.mjs");
    await openTable(String(target.dataset.table), true);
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

  /** The frame, then a part to each group down the side: a row added to a table draws its group alone. */
  static PARTS = {
    ...partsOf("rules", ["sheets", "off"], { off: ["ul"] }),
    ...Object.fromEntries(RULE_PAGES.map(({ id, pages }) => [id, { template: `modules/${MODULE_ID}/templates/rules-side.hbs`, scrollable: ["", ...pages.flatMap(({ tables = [] }) => tables.map((table) => `fieldset[data-table="${table}"]`))] }])),
  };

  static TABS = {
    primary: { initial: "fights", tabs: [...RULE_PAGES.map(({ id }) => id), ...LAST].map((id) => ({ id, label: `SOTS-EXTRAS.Rules.Side.${id}` })) },
    ...Object.fromEntries(RULE_PAGES.map(({ id, pages }) => [id, { initial: pages[0]?.id, tabs: pages.map((page) => ({ id: page.id, label: `SOTS-EXTRAS.Rules.Page.${page.id}` })) }])),
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const draft = this.#draft ?? this.#capture();
    const said = bookWord();
    const all = { ...storedTables(), ...draft.tables };
    const gm = Boolean(game.user?.isGM);
    /** One value's line in the form. */
    const row = (/** @type {typeof RULES[number]} */ r) => {
      const value = /** @type {number|string} */ (draft.values[r.key] ?? "");
      const book = mayHold(said.values, r.key);
      return { key: r.key, page: pageOf(r.key), text: Boolean(r.text), picks: r.row ? rowPicks(all[r.row], String(value)) : null, label: labelOf(r.key, all), value, book: book !== undefined && String(book) !== String(value) ? t("BookSays", { value: String(book) }) : "" };
    };
    const isChanged = (/** @type {string} */ id) => Boolean(said.tables[id]) && !sameRows(id, all[id], said.tables[id]);
    const group = (/** @type {string} */ id) => ({ title: t(`Group.${id}`), rows: RULES.filter((r) => r.group === id).map(row) });
    const table = (/** @type {string} */ id) => ({ ...gridOf(/** @type {import("./table-store.mjs").TableSpec} */ (TABLES[id]), draft.tables[id] ?? [], pageOf(id)), changed: isChanged(id) });
    const nav = this._prepareTabs("primary");
    // what the GM builds and runs foes by is the GM's to read, and a table's own sheet the GM's to open
    const sides = [
      ...RULE_PAGES.map(({ id, pages }) => {
        const tabs = this._prepareTabs(id);
        return { ...nav[id], pages: pages.filter((page) => gm || page.id !== "foes").map((page) => ({ ...tabs[page.id], groups: (page.groups ?? []).map(group), tables: (page.tables ?? []).map(table), named: (page.groups ?? []).length > 1 })) };
      }),
      ...LAST.filter((id) => gm || id !== "sheets").map((id) => nav[id]),
    ];
    const off = sides.flatMap((/** @type {any} */ side) => (side.pages ?? []).flatMap((/** @type {any} */ page) => page.groups.flatMap((/** @type {any} */ g) => g.rows).filter((/** @type {any} */ r) => r.value === "").map(({ key, label }) => ({ key, label, on: `${game.i18n?.localize(side.label)}, ${game.i18n?.localize(page.label)}` }))));
    const sheets = Object.keys(TABLES).filter((id) => isDoc(TABLES[id])).map((id) => ({ id, title: t(`Table.${id}.Title`), changed: isChanged(id) }));
    return Object.assign(context, { gm, sides, off, offSays: t("Off", { n: off.length }), sheets });
  }

  /** @override */
  async _preparePartContext(/** @type {string} */ partId, /** @type {any} */ context, /** @type {any} */ options) {
    const part = await super._preparePartContext(partId, context, options);
    return { ...part, side: context.sides.find((/** @type {any} */ side) => side.id === partId) };
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    // the browser can't point at a field on a page that is shut, and then says nothing: the window checks its fields itself
    this.element.setAttribute("novalidate", "");
    if (game.user?.isGM) {
      wireRows(this.element, this.id, (of, from, to) => {
        moveRow(this.#capture().tables[of.split(".", 1)[0] ?? ""] ?? [], of, from, to);
        void this.render();
      });
    }
    this.element.addEventListener("input", foundry.utils.debounce(() => {
      if (this.rendered) this.#showUnsaved();
    }, 100));
    // a blank value's line opens the page it is on, and the browser then enters it
    this.element.addEventListener("click", (/** @type {Event} */ event) => {
      const line = closestTo(event.target, ".sots-rules-off label");
      if (line instanceof HTMLLabelElement) this.#turnTo(line.control);
    });
  }

  /**
   * Opens the form on one value.
   * @param {string} key
   */
  static async openOn(key) {
    const app = /** @type {RulesApp} */ (foundry.applications.instances.get("sots-extras-rules") ?? new RulesApp());
    await app.render({ force: true });
    app.bringToFront();
    const field = /** @type {HTMLElement|null} */ (app.element.querySelector(`[name="${key}"]`));
    app.#turnTo(field);
    field?.focus();
  }

  /** Opens the pages a field stands on. */
  #turnTo(/** @type {HTMLElement|null} */ field) {
    for (let page = field?.closest(".tab"); page instanceof HTMLElement; page = page.parentElement?.closest(".tab")) this.changeTab(String(page.dataset.tab), String(page.dataset.group));
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    showPages(this);
    if (game.user?.isGM) {
      this.#showUnsaved();
      return;
    }
    for (const f of this.element.querySelectorAll("fieldset")) f.disabled = true;
    for (const b of this.element.querySelectorAll(".sots-rules-body button, .sots-table-grip > i")) b.remove();
    for (const grip of /** @type {NodeListOf<HTMLElement>} */ (this.element.querySelectorAll(".sots-table-grip"))) grip.draggable = false;
  }

  /** What this GM changed since the window opened: the values, and the tables. */
  #changes() {
    const { values, tables } = this.#capture();
    return {
      typed: new Set(RULES.filter(({ key }) => String(values[key] ?? "") !== String(this.#start.values[key] ?? "")).map((r) => r.key)),
      changed: new Set(FORM_TABLES.filter((id) => !sameRows(id, tables[id], this.#start.tables[id]))),
    };
  }

  /** How many changes wait for the Save button. */
  get unsaved() {
    if (!game.user?.isGM) return 0;
    const { typed, changed } = this.#changes();
    return typed.size + changed.size;
  }

  /** Says how much is typed and not saved, with a dot on the pages it is on. */
  #showUnsaved() {
    if (!game.user?.isGM) return;
    const { typed, changed } = this.#changes();
    const n = typed.size + changed.size;
    const says = this.element.querySelector(".form-footer [role=status]");
    const waiting = n === 1 ? tStyle("One") : tStyle("Many", { n });
    if (says) says.textContent = n === 0 ? "" : waiting;
    const dot = (/** @type {string} */ group, /** @type {string} */ id, /** @type {boolean} */ dirty) => this.element.querySelector(`.sots-tabs [data-group="${group}"][data-tab="${id}"]`)?.classList.toggle("is-dirty", dirty);
    for (const side of RULE_PAGES) {
      const dirty = side.pages.filter((page) => RULES.some((r) => page.groups?.includes(r.group) && typed.has(r.key)) || page.tables?.some((id) => changed.has(id)));
      for (const page of side.pages) dot(side.id, page.id, dirty.includes(page));
      dot("primary", side.id, dirty.length > 0);
    }
  }

  /**
   * @this {RulesApp}
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} form
   * @param {any} data
   */
  static async #onSubmit(_event, form, data) {
    if (!game.user?.isGM) return;
    this.#turnTo(partNumber(form) ?? null);
    if (!wholeNumbers(form)) return;
    // only what this GM changed: another may have saved since the window opened
    const { typed, changed } = this.#changes();
    const { tables } = this.#capture();
    // two rows with one key would stand for one effect, or one group
    for (const id of changed) {
      const field = form.elements.namedItem(`tables.${id}.${doubledKey(tables[id])}.key`);
      if (!(field instanceof HTMLInputElement)) continue;
      this.#turnTo(field);
      ui.notifications?.warn(t("TwoKeys", { key: field.value.trim() }), { console: false });
      field.focus();
      return;
    }
    /** @type {Record<string, number|string|null>} */
    const values = {};
    for (const { key, text } of RULES.filter((r) => typed.has(r.key))) {
      const raw = String(data.object[key] ?? "").trim();
      const typedValue = () => {
        if (raw === "") return null;
        return text ? raw : Number(raw);
      };
      values[key] = typedValue();
    }
    await setRules(values, Object.fromEntries([...changed].map((id) => [id, mayHold(TABLES, id)?.keyed ? keyedRows(id, tables[id]) : tables[id]])));
    await this.close();
  }
}

export function registerRules() {
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsTableCell: `modules/${MODULE_ID}/templates/table-cell.hbs`, sotsTableGrid: `modules/${MODULE_ID}/templates/table-grid.hbs` });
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
