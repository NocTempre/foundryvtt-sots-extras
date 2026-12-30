/**
 * A rules table as a grid to type in: what the template draws, the typed cells
 * back as rows, and the changes its buttons make. The Rules values form and a
 * quick reference's own sheet show the same one.
 */
import { allegianceChoices } from "../adventure/allegiances.mjs";
import { closestTo } from "../find.mjs";
import { words } from "../text.mjs";
import { columnsOf, isAddress } from "./table-schema.mjs";

const t = words("Rules");

/**
 * A form's typed cells back as rows: the form names a cell
 * `tables.<id>.<row>.<key>`, and a list entry's `.<key>.<entry>.<item key>`.
 * @param {unknown} branch an expanded form branch: an object keyed by place
 * @returns {any[]}
 */
export const asRows = (branch) =>
  Object.entries(branch && typeof branch === "object" ? branch : {})
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, row]) => (row && typeof row === "object" ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typedOf(v)])) : row));

/** One typed cell: a list's entries as rows, a blank box as nothing. */
function typedOf(/** @type {unknown} */ value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return asRows(value);
  return value === "" ? null : value;
}

/**
 * What a cell picks from, or null for one that is typed: a choice column's values, or the Allegiances.
 * @param {import("./table-schema.mjs").Column} column
 * @param {unknown} value
 */
function picksOf(column, value) {
  if (column.type === "choice") return (column.choices ?? []).map((c) => ({ value: c, label: t(`Choice.${c}`), selected: c === value }));
  return column.type === "link" ? allegianceChoices().map((a) => ({ value: a.uuid, label: a.name, selected: a.uuid === value })) : null;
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
  url: column.type === "url",
  image: column.type === "image",
  choices: picksOf(column, value),
});

/**
 * The grid of a table: its columns' labels and every row's cells, but for the
 * columns the Style window edits; a list cell holds its entries, each a line of item cells.
 * @param {import("./table-schema.mjs").TableSpec} table
 * @param {any[]} drafts its rows
 * @param {string} page where the book prints it
 */
export function gridOf(table, drafts, page) {
  const columns = columnsOf(table).filter((c) => !table.styled?.includes(c.key));
  const label = (/** @type {string} */ key) => t(`Table.${table.id}.${key}`);
  return {
    id: table.id,
    title: t(`Table.${table.id}.Title`),
    page,
    heads: columns.map((c) => ({ label: label(c.type === "list" ? `${c.key}.Title` : c.key), items: (c.items ?? []).map((i) => ({ label: label(`${c.key}.${i.key}`), type: i.type })) })),
    // a fixed table's rows each mean something of their own: named, never added or removed
    fixed: Boolean(table.fixed),
    moves: !table.fixed,
    // rows added at will, or words as long as the book's, have no natural end
    endless: !table.fixed || columns.some((c) => c.type === "text"),
    rows: (table.fixed ? Array.from({ length: table.fixed }, (_, r) => drafts[r] ?? {}) : drafts).map((row, r) => ({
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
          label: label(`${c.key}.Add`),
          entries: entries.map((/** @type {any} */ e, /** @type {number} */ n) => ({ n, table: table.id, row: r, key: c.key, cells: (c.items ?? []).map((i) => cellOf(i, e?.[i.key], `${name}.${n}.${i.key}`, label(`${c.key}.${i.key}`))) })),
        };
      }),
    })),
  };
}

/**
 * One cell as it was typed, put into rows that may have changed since the grid
 * was drawn: every other cell stays as the rows have it.
 * @param {any[]} rows
 * @param {string} name the cell's form name
 * @param {unknown} value
 */
export function putCell(rows, name, value) {
  const [row, key = "", entry, item] = name.split(".").slice(2);
  const at = Number(row);
  while (rows.length <= at) rows.push({});
  if (!item) {
    rows[at][key] = typedOf(value);
    return;
  }
  rows[at][key] ??= [];
  const entries = rows[at][key];
  while (entries.length <= Number(entry)) entries.push({});
  entries[Number(entry)][item] = typedOf(value);
}

/** @typedef {(rows: any[], at: {row: number, key: string, entry: number}) => void} Edit */

/** What each button of the grid does to its rows. */
export const EDITS = {
  /** @type {Edit} */
  addRow: (rows) => { rows.push({}); },
  /** @type {Edit} */
  removeRow: (rows, { row }) => { rows.splice(row, 1); },
  /** @type {Edit} */
  addEntry: (rows, { row, key }) => {
    const now = rows[row] ?? {};
    rows[row] = { ...now, [key]: [...(Array.isArray(now[key]) ? now[key] : []), {}] };
  },
  /** @type {Edit} */
  removeEntry: (rows, { row, key, entry }) => { rows[row]?.[key]?.splice(entry, 1); },
};

/**
 * Moves a row to another's place, or an entry within its row's list.
 * @param {any[]} rows
 * @param {string} of the table's id, or `<table>.<row>.<list>` for an entry of a list
 * @param {number} from
 * @param {number} to
 */
export function moveRow(rows, of, from, to) {
  const [, row, key] = of.split(".");
  const list = key ? rows[Number(row)]?.[key] : rows;
  if (Array.isArray(list) && from < list.length) list.splice(to, 0, ...list.splice(from, 1));
}

/**
 * Where a row someone is typing in went when the grid was drawn anew, for
 * another GM may have moved it: a row is known by its other cells.
 * @param {object} grid
 * @param {string[][]} grid.says what each cell of the row may be drawn with now: what it was drawn with, and what was typed in it since
 * @param {number} grid.at the cell being typed in, which says nothing
 * @param {string[][]} grid.others the other rows as they were drawn before
 * @param {string[][]} grid.rows every row as drawn now
 * @param {number} grid.own the row now in its place, -1 for none
 * @returns {number|null} the row's new place; null where it is not known to have left its own
 */
export function movedTo({ says, at, others, rows, own }) {
  const isIt = (/** @type {string[]|undefined} */ row) => row?.length === says.length && row.every((cell, i) => i === at || says[i].includes(cell));
  // a row like it that was there before is not it: its own may only have had another cell saved since, with an empty row below
  if (isIt(rows[own]) || others.some(isIt)) return null;
  const like = rows.flatMap((row, i) => (isIt(row) ? [i] : []));
  return like.length === 1 ? like[0] : null;
}

/** The first row whose key an earlier one has, by its place; -1 where each has its own or none. */
export const doubledKey = (/** @type {any[]} */ rows) => {
  const keys = rows.map((r) => String(r?.key ?? "").trim());
  return keys.findIndex((key, i) => key !== "" && keys.indexOf(key) < i);
};

/** What a row is dragged as. */
const DRAG = "SotsExtrasTableRow";

/**
 * Lets a window's grids change a row's place by its grip, or an entry's in its row's list.
 * @param {HTMLElement} root the window
 * @param {string} home what tells this window's rows from another's
 * @param {(of: string, from: number, to: number) => void} moved
 */
export function wireRows(root, home, moved) {
  const rowAt = (/** @type {Event} */ event) => /** @type {HTMLElement|null} */ (closestTo(event.target, "[data-table-row]"))?.dataset;
  root.addEventListener("dragstart", (event) => {
    const at = closestTo(event.target, ".sots-table-grip") ? rowAt(event) : undefined;
    if (at) event.dataTransfer?.setData("text/plain", JSON.stringify({ type: DRAG, row: Number(at.tableRow), table: at.of, home }));
  });
  root.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  root.addEventListener("drop", (event) => {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type !== DRAG || data.home !== home) return;
    // a row let go over an entry of another's list goes to that row
    const to = /** @type {HTMLElement|null} */ (closestTo(event.target, `[data-table-row][data-of="${CSS.escape(String(data.table))}"]`))?.dataset;
    if (!to) return;
    event.stopPropagation();
    moved(String(data.table), Number(data.row), Number(to.tableRow));
  });
}

/** Where in the grid a button stands. */
export const placeOf = (/** @type {HTMLElement} */ target) => ({ row: Number(target.dataset.row), key: String(target.dataset.key), entry: Number(target.dataset.entry) });

/**
 * The first number field that holds no number, or a part of a whole one.
 * @param {HTMLFormElement} form
 * @param {string} [name] the one field to look at, by its form name
 */
export const partNumber = (form, name) => [.../** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll("input[type=number]"))].find((i) => (!name || i.name === name) && (i.validity.badInput || (i.step === "1" && i.value !== "" && !Number.isInteger(Number(i.value)))));

/**
 * Whether every whole number typed is one: a part of a number is refused and
 * named, never cut down in silence.
 * @param {HTMLFormElement} form
 * @param {string} [name] the one field to look at, by its form name
 */
export function wholeNumbers(form, name) {
  const part = partNumber(form, name);
  if (!part) return true;
  ui.notifications?.warn(t("Whole", { label: part.labels?.[0]?.textContent ?? part.getAttribute("aria-label") ?? part.name }), { console: false });
  part.focus();
  return false;
}

/**
 * Whether an address typed is one of a page on the web: any other is refused and said to be, never kept as a link that does nothing.
 * @param {HTMLFormElement} form
 * @param {string} name the field's form name
 */
export function webAddress(form, name) {
  const field = [.../** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll("input[type=url]"))].find((i) => i.name === name);
  if (!field?.value || isAddress(field.value)) return true;
  ui.notifications?.warn(t("Address"), { console: false });
  field.focus();
  return false;
}
