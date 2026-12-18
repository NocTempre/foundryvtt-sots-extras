/**
 * The rules tables at rest: blocks of rows in the rules world setting, under
 * `tables`, beside the single values. Each table is declared in its own
 * literal file under tables/ (docs/TABLES.md); a table may have a seed the
 * module ships (generic nouns only, docs/IP.md), which stands until the GM
 * saves rows of their own.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { columnsOf, rowOf } from "./table-schema.mjs";
import abilityGroups from "./tables/abilityGroups.mjs";
import lifestyle from "./tables/lifestyle.mjs";

/** @typedef {import("./table-schema.mjs").TableSpec} TableSpec */
/** @typedef {import("./table-schema.mjs").Column} Column */

/** The world setting holding the values and the tables. */
export const RULES_SETTING = "rules";

/** Every rules table, by id. */
export const TABLES = /** @type {Record<string, TableSpec>} */ ({ lifestyle, abilityGroups });

/** @type {Map<string, () => unknown[]>} */
const SEEDS = new Map();

/**
 * Gives a table the rows it shows until the GM saves their own.
 * @param {string} id
 * @param {() => unknown[]} rows
 */
export const seedTable = (id, rows) => void SEEDS.set(id, rows);

/** @returns {Record<string, any>} the setting as stored */
export const storedRules = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, RULES_SETTING) ?? {};

/**
 * Whether a row holds anything: a row of blanks is left out.
 * @param {Record<string, unknown>} row
 */
const filled = (row) => Object.values(row).some((v) => (Array.isArray(v) ? v.length > 0 : v !== null));

/**
 * A table's rows made whole, blank rows left out.
 * @param {string} id
 * @param {unknown} rows
 * @returns {Record<string, any>[]}
 */
export function rowsOf(id, rows) {
  const table = TABLES[id];
  if (!table || !Array.isArray(rows)) return [];
  const columns = columnsOf(table);
  return rows.map((r) => rowOf(columns, r)).filter(filled);
}

/**
 * A table's rows: the GM's, else its seed, else none.
 * @param {string} id
 * @returns {Record<string, any>[]}
 */
export function getTable(id) {
  const own = storedRules().tables?.[id];
  return rowsOf(id, Array.isArray(own) ? own : (SEEDS.get(id)?.() ?? []));
}

/**
 * The stored tables with some replaced; null, or rows equal to the seed,
 * drop a table back to its seed.
 * @param {Record<string, unknown[]|null>} tables
 * @returns {Record<string, Record<string, any>[]>}
 */
export function mergeTables(tables) {
  /** @type {Record<string, any>} */
  const next = { ...storedRules().tables };
  for (const [id, rows] of Object.entries(tables)) {
    if (!TABLES[id]) continue;
    const kept = rows === null ? null : rowsOf(id, rows);
    // rows the same as the seed stay the seed, so a later module seed still reaches the world
    const seed = SEEDS.get(id);
    if (!kept || (seed && foundry.utils.equals(kept, rowsOf(id, seed())))) delete next[id];
    else next[id] = kept;
  }
  return next;
}
