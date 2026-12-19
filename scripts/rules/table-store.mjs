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
import buildPoints from "./tables/buildPoints.mjs";
import coins from "./tables/coins.mjs";
import corruptionArea from "./tables/corruptionArea.mjs";
import corruptionStages from "./tables/corruptionStages.mjs";
import curse from "./tables/curse.mjs";
import heroTemplates from "./tables/heroTemplates.mjs";
import heroTiers from "./tables/heroTiers.mjs";
import damageSteps from "./tables/damageSteps.mjs";
import dangerLevels from "./tables/dangerLevels.mjs";
import difficulty from "./tables/difficulty.mjs";
import hazards from "./tables/hazards.mjs";
import healthBands from "./tables/healthBands.mjs";
import investigativeDamage from "./tables/investigativeDamage.mjs";
import generalList from "./tables/generalList.mjs";
import heroSteps from "./tables/heroSteps.mjs";
import howToPlay from "./tables/howToPlay.mjs";
import investigativeList from "./tables/investigativeList.mjs";
import wards from "./tables/wards.mjs";
import ranges from "./tables/ranges.mjs";
import lifestyle from "./tables/lifestyle.mjs";
import moraleBands from "./tables/moraleBands.mjs";
import palette from "./tables/palette.mjs";
import sorcerySteps from "./tables/sorcerySteps.mjs";

/** @typedef {import("./table-schema.mjs").TableSpec} TableSpec */
/** @typedef {import("./table-schema.mjs").Column} Column */

/** The world setting holding the values and the tables. */
export const RULES_SETTING = "rules";

/** Every rules table, by id. */
export const TABLES = /** @type {Record<string, TableSpec>} */ ({ difficulty, heroTiers, heroTemplates, ranges, wards, healthBands, moraleBands, damageSteps, investigativeDamage, corruptionArea, corruptionStages, curse, howToPlay, heroSteps, investigativeList, generalList, sorcerySteps, buildPoints, dangerLevels, hazards, lifestyle, coins, abilityGroups, palette });

/** @type {Map<string, () => unknown[]>} */
const SEEDS = new Map();

/**
 * Gives a table the rows it shows until the GM saves their own.
 * @param {string} id
 * @param {() => unknown[]} rows
 */
export const seedTable = (id, rows) => void SEEDS.set(id, rows);

/** The colours and icons the module starts with: its own picks, not the book's. */
const PALETTE = [
  ["health", "#a8322b", "heart-beats"],
  ["morale", "#2f63a8", "brain"],
  ["wealth", "#b08a2a", "coins"],
  ["ally", "#3d7f45", "shaking-hands"],
  ["enemy", "#7f3d6b", "daggers"],
  ["ancestry", "#5f5293", "family-tree"],
  ["talent", "#8f5a1e", ""],
];
seedTable("palette", () => PALETTE.map(([key, color, icon]) => ({ key, label: game.i18n?.localize(`SOTS-EXTRAS.Rules.Palette.${key}`) ?? key, color, icon })));

/**
 * A colour from the palette by its key, or empty while it has none.
 * @param {string} key
 */
export const paletteColor = (key) => String(getTable("palette").find((r) => r.key === key)?.color ?? "");

/**
 * An icon from the palette by its key, or empty while it has none.
 * @param {string} key
 */
export const paletteIcon = (key) => String(getTable("palette").find((r) => r.key === key)?.icon ?? "");

/** @returns {Record<string, any>} the setting as stored */
export const storedRules = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, RULES_SETTING) ?? {};

/**
 * Whether a row holds anything: a row of blanks is left out.
 * @param {Record<string, unknown>} row
 */
const filled = (row) => Object.values(row).some((v) => (Array.isArray(v) ? v.length > 0 : v !== null));

/**
 * A table's rows made whole, blank rows left out; a fixed table keeps its
 * count, every row in its place, and a cell a row has none of stays blank.
 * @param {string} id
 * @param {unknown} rows
 * @returns {Record<string, any>[]}
 */
export function rowsOf(id, rows) {
  const table = TABLES[id];
  if (!table || !Array.isArray(rows)) return [];
  const columns = columnsOf(table);
  if (!table.fixed) return rows.map((r) => rowOf(columns, r)).filter(filled);
  return Array.from({ length: table.fixed }, (_, i) => {
    const row = rowOf(columns, rows[i]);
    for (const [key, places] of Object.entries(table.none ?? {})) if (places.includes(i)) row[key] = null;
    return row;
  });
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
    // a table of blank rows holds nothing: a fixed one keeps its count even then
    if (!kept?.some(filled) || (seed && foundry.utils.equals(kept, rowsOf(id, seed())))) delete next[id];
    else next[id] = kept;
  }
  return next;
}
