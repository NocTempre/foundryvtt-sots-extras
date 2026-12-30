/**
 * The column model of a rules table, after the acks-extras catalog: a table
 * declares its columns as `"key:type"` strings, the allowed values of each
 * choice column, and the item columns of each list column (one level deep).
 *
 * Pure functions: a stored row is read through `rowOf`, written after `fits`.
 */

/** The types a column may hold; a link is the uuid of an imported Allegiance, a url a page on the web, an image a picture's path. */
/** @type {readonly string[]} */
export const COLUMN_TYPES = Object.freeze(["string", "text", "integer", "number", "boolean", "choice", "color", "link", "url", "image", "list"]);

/** The types held as they are typed; text is a string of a sentence or more, edited in a box of its own lines. */
const WORDS = new Set(["string", "text", "image", "link"]);

/** A colour as a cell holds it: `#rrggbb`. */
const COLOR = /^#[0-9a-f]{6}$/iu;

/** Whether text is the address of a page on the web, and no other kind of link. */
export const isAddress = (/** @type {unknown} */ value) => typeof value === "string" && URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol);

/**
 * @typedef {object} Column
 * @property {string} key the cell's name in a row
 * @property {string} type one of COLUMN_TYPES
 * @property {string[]} [choices] a choice column's allowed values
 * @property {Column[]} [items] a list column's item columns
 */

/**
 * @typedef {object} TableSpec
 * @property {string} id the table's key in the store
 * @property {string} [page] where the book prints it
 * @property {string[]} columns `"key:type"`
 * @property {Record<string, string[]>} [choices] each choice column's allowed values
 * @property {Record<string, string[]>} [items] each list column's item specs
 * @property {string[]} [styled] the columns the Style window edits, left out of the rules form
 * @property {boolean} [keyed] other things name its rows by their key, so one typed without gets one when it is saved
 * @property {number} [fixed] how many rows the table always has, each with a meaning of its own
 * @property {{icon: string, layout: "rows"|"bands", gm?: boolean, shows?: string[], signed?: string[]}} [reference] shown as a quick reference panel: its icon, its rows as lines or as bands side by side, whether only the GM has it, the columns it shows where that is not all, and those whose numbers add or take
 * @property {Record<string, number[]>} [none] the rows, by place, a column has no cell in
 */

/**
 * Whether a value is a plain record.
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * One `"key:type"` spec as a column.
 * @param {string} spec
 * @param {TableSpec} table
 * @param {boolean} item whether it is an item column, which never nests
 * @returns {Column}
 */
function columnOf(spec, table, item) {
  const [key = "", type = ""] = spec.split(":", 2);
  /** @type {Column} */
  const column = { key, type };
  if (type === "choice") column.choices = [...(table.choices?.[key] ?? [])];
  if (type === "list" && !item) column.items = (table.items?.[key] ?? []).map((s) => columnOf(s, table, true));
  return column;
}

/**
 * A table's columns from its declaration.
 * @param {TableSpec} table
 * @returns {Column[]}
 */
export const columnsOf = (table) => table.columns.map((s) => columnOf(s, table, false));

/**
 * The problems a column set has, as short codes: `key` (missing or dotted),
 * `dupe`, `type`, `choices` (a choice column with none), `items` (a list
 * column with no item columns, or one that nests a list).
 * @param {Column[]} columns
 * @returns {string[]}
 */
export function columnProblems(columns) {
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const c of columns) {
    if (!c.key || c.key.includes(".")) out.push("key");
    else if (seen.has(c.key)) out.push("dupe");
    else seen.add(c.key);
    if (!COLUMN_TYPES.includes(c.type)) out.push("type");
    if (c.type === "choice" && !c.choices?.length) out.push("choices");
    if (c.type === "list" && (!c.items?.length || c.items.some((i) => i.type === "list" || i.type === "") || columnProblems(c.items).length)) out.push("items");
  }
  return out;
}

/**
 * Whether a value fits a column. Blank (missing, null, empty text, empty
 * list) always fits: a blank cell turns its automation off.
 * @param {Column} column
 * @param {unknown} value
 * @returns {boolean}
 */
export function fits(column, value) {
  if (value === undefined || value === null || value === "") return true;
  if (WORDS.has(column.type)) return typeof value === "string";
  switch (column.type) {
    case "url": return isAddress(value);
    case "integer": return Number.isInteger(value);
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "boolean": return typeof value === "boolean";
    case "choice": return typeof value === "string" && (column.choices ?? []).includes(value);
    case "color": return typeof value === "string" && COLOR.test(value);
    case "list": {
      const items = column.items ?? [];
      const keys = new Set(items.map((i) => i.key));
      return Array.isArray(value) && value.every((e) => isRecord(e) && Object.keys(e).every((k) => keys.has(k)) && items.every((i) => fits(i, e[i.key])));
    }
    default: return false;
  }
}

/**
 * A cell made whole: a value that fits stays, anything else is blank (null,
 * an empty list, or a box not ticked); a list keeps its fitting entries, each
 * made whole.
 * @param {Column} column
 * @param {unknown} value
 * @returns {unknown}
 */
function cellOf(column, value) {
  if (column.type === "list") {
    const items = column.items ?? [];
    return Array.isArray(value) ? value.filter(isRecord).map((e) => rowOf(items, e)) : [];
  }
  if (column.type === "boolean") return value === true;
  return value !== undefined && value !== "" && fits(column, value) ? value : null;
}

/**
 * A stored row made whole: every column present, keys it lacks dropped.
 * @param {Column[]} columns
 * @param {unknown} stored
 * @returns {Record<string, unknown>}
 */
export function rowOf(columns, stored) {
  const row = isRecord(stored) ? stored : {};
  return Object.fromEntries(columns.map((c) => [c.key, cellOf(c, row[c.key])]));
}
