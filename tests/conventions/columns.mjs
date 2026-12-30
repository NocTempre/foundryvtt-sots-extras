/** Whether a rules table declares its columns soundly (scripts/rules/table-schema.mjs). */

/** @typedef {import("../../scripts/rules/table-schema.mjs").Column} Column */

/** The types a column may hold; a link is the uuid of an imported Allegiance, a url a page on the web, an image a picture's path. */
/** @type {readonly string[]} */
const COLUMN_TYPES = Object.freeze(["string", "text", "integer", "number", "boolean", "choice", "color", "link", "url", "image", "list"]);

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
