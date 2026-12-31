/**
 * The rules tables at rest: those a quick reference shows as Foundry's own
 * Rollable Tables (table-docs.mjs), the rest as blocks of rows in the rules
 * world setting, under `tables`, beside the single values. Each table is declared in its own
 * literal file under tables/ (docs/TABLES.md); a table may have a seed the
 * module ships (generic nouns only, docs/IP.md), which stands until the GM
 * saves rows of their own.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { docOf, isDoc, rowsIn, tableOf } from "./table-docs.mjs";
import { columnsOf, namedRows, rowOf } from "./table-schema.mjs";
import { lookOf, STYLE } from "../style/style-doc.mjs";
import { isColor } from "../style/style-math.mjs";
import { allegianceChoices } from "../adventure/allegiances.mjs";
import abilityGroups from "./tables/abilityGroups.mjs";
import buildPoints from "./tables/buildPoints.mjs";
import chaseAbilities from "./tables/chaseAbilities.mjs";
import chaseRules from "./tables/chaseRules.mjs";
import coins from "./tables/coins.mjs";
import corruptionArea from "./tables/corruptionArea.mjs";
import corruptionStages from "./tables/corruptionStages.mjs";
import curse from "./tables/curse.mjs";
import heroTemplates from "./tables/heroTemplates.mjs";
import heroTiers from "./tables/heroTiers.mjs";
import damageSteps from "./tables/damageSteps.mjs";
import dangerLevels from "./tables/dangerLevels.mjs";
import difficulty from "./tables/difficulty.mjs";
import factions from "./tables/factions.mjs";
import effects from "./tables/effects.mjs";
import hazards from "./tables/hazards.mjs";
import burns from "./tables/burns.mjs";
import fees from "./tables/fees.mjs";
import healthBands from "./tables/healthBands.mjs";
import investigativeDamage from "./tables/investigativeDamage.mjs";
import generalList from "./tables/generalList.mjs";
import heroSteps from "./tables/heroSteps.mjs";
import heroBoxes from "./tables/heroBoxes.mjs";
import languages from "./tables/languages.mjs";
import sorcerySources from "./tables/sorcerySources.mjs";
import howToPlay from "./tables/howToPlay.mjs";
import investigativeList from "./tables/investigativeList.mjs";
import wards from "./tables/wards.mjs";
import ranges from "./tables/ranges.mjs";
import lifestyle from "./tables/lifestyle.mjs";
import montage from "./tables/montage.mjs";
import moraleBands from "./tables/moraleBands.mjs";
import ownValues from "./tables/ownValues.mjs";
import palette from "./tables/palette.mjs";
import style from "./tables/style.mjs";
import referenceTopics from "./tables/referenceTopics.mjs";
import sorcerySteps from "./tables/sorcerySteps.mjs";
import webTools from "./tables/webTools.mjs";

/** @typedef {import("./table-schema.mjs").TableSpec} TableSpec */
/** @typedef {import("./table-schema.mjs").Column} Column */

/** The world setting holding the values, and the tables no quick reference shows. */
export const RULES_SETTING = "rules";

/** Every rules table, by id. */
export const TABLES = /** @type {Record<string, TableSpec>} */ ({ difficulty, heroTiers, heroTemplates, languages, sorcerySources, ranges, wards, healthBands, moraleBands, damageSteps, investigativeDamage, corruptionArea, corruptionStages, curse, howToPlay, heroSteps, heroBoxes, investigativeList, generalList, sorcerySteps, buildPoints, dangerLevels, hazards, burns, lifestyle, fees, effects, coins, abilityGroups, factions, montage, ownValues, palette, style, webTools, chaseAbilities, chaseRules, referenceTopics });

/**
 * What a table is by its id, or nothing for an id no table has.
 * @param {string} id
 * @returns {TableSpec|undefined}
 */
export const specOf = (id) => TABLES[id];

/** @type {Map<string, () => unknown[]>} */
const SEEDS = new Map();

/**
 * Gives a table the rows it shows until the GM saves their own.
 * @param {string} id
 * @param {() => unknown[]} rows
 */
export const seedTable = (id, rows) => {
  void SEEDS.set(id, rows);
};

/**
 * The colours and icons the module starts with. A category has the colour the
 * core book prints it or its chapter in, where there is one; the accents
 * (Talents, the turn, headings) only stand clear of those. Health and Morale
 * have a darker shade for each band below the top. The last ones have an icon
 * alone, on the colour of another row (wornBy).
 */
const PALETTE = [
  ["health", "#ba1c21", "hearts"],
  ["health1", "#8e0510", ""],
  ["health2", "#51170c", ""],
  ["health3", "#280300", ""],
  ["morale", "#3257a7", "brain"],
  ["morale1", "#183a88", ""],
  ["morale2", "#192553", ""],
  ["morale3", "#050a36", ""],
  ["wealth", "#c4ad2f", "coins"],
  ["lifestyle", "#716641", "wine-glass"],
  ["ally", "#215b3e", "shaking-hands"],
  ["enemy", "#864160", "daggers"],
  ["ancestry", "#06a96f", "family-tree"],
  ["corruption", "#5c2e84", "vortex"],
  ["talent", "#0e036c", "round-star"],
  ["refresh", "#ae9995", "cycle"],
  ["uses", "#6fd8ee", "potion-ball"],
  ["advance", "#656eef", "upgrade"],
  ["spirit", "#c0c8d5", "ghost"],
  ["temporary", "#9cc49c", "hourglass"],
  ["sanctum", "#667482", "house"],
  ["foe", "#721449", "death-skull"],
  ["hero", "#535f2c", "hood"],
  ["turn", "#ffd23f", "pointing"],
  ["ink", "#6c1f17", "quill-ink"],
  ["good", "#526e57", "check-mark"],
  ["link", "#144356", "open-book"],
  ["bar", "#2c3536", "cog"],
  ["core", "#c2440a", "cut-diamond"],
  ["reward", "#192553", "open-treasure-chest"],
  ["defense", "#475e66", "checked-shield"],
  ["offense", "#593f2d", "swords-emblem"],
  ["cover", "#d9b582", "stone-wall"],
  ["clue", "", "footprint"],
  ["askGm", "", "scroll-quill"],
  ["askTable", "", "round-table"],
  ["askHeroes", "", "three-friends"],
  ["critical", "", "crossroad"],
  ["iconic", "", "flat-star"],
];

const WORN_BY = new Map([["critical", "core"], ["iconic", "wealth"]]);

/** The row whose colour a meaning takes that has an icon alone: the headings', but for what the adventure needs and what marks a thing the hero owns. */
export const wornBy = (/** @type {string} */ key) => WORN_BY.get(key) ?? "ink";

seedTable("palette", () => PALETTE.map(([key, color, icon]) => ({ key, label: game.i18n?.localize(`SOTS-EXTRAS.Rules.Palette.${key}`) ?? key, color, icon })));

seedTable("factions", allegianceChoices);

/** The tools the module starts with: the key of each one's words, its address, and what it gives that can be brought in. */
const TOOLS = [
  ["heroes", "https://monstar.co.nz/matt/sotsgen/", "hero"],
  ["keeper", "https://docs.google.com/spreadsheets/d/1Z-UJbCFExXa_zUqKxmbQYb5pu_Nf1zYGAIZIcaJfXdw/edit?usp=sharing", "hero"],
  ["names", "https://monstar.co.nz/matt/sotsgen/guilds/", "lines"],
  ["hooks", "https://monstar.co.nz/matt/sotsgen/hooks/", "lines"],
  ["politics", "https://monstar.co.nz/matt/sotstools/", "lines"],
  ["foes", "https://monstar.co.nz/matt/sotsgen/adversary/", "foe"],
  ["book", "https://theblackbook.io/", ""],
];
seedTable("webTools", () => TOOLS.map(([key, url, gives]) => {
  const said = (/** @type {string} */ what) => game.i18n?.localize(`SOTS-EXTRAS.WebTools.${key}.${what}`) ?? key;
  return { name: said("Name"), does: said("Does"), url, gives };
}));

/**
 * Rows in the colours and icons a style gives them.
 * @param {Record<string, any>[]} rows
 * @param {(row: Record<string, any>) => string} keyOf each row's key in a style
 * @param {import("../style/style-doc.mjs").Look} look
 */
const dressed = (rows, keyOf, { values, icons }) => rows.map((r) => {
  const own = values[keyOf(r)];
  return { ...r, color: isColor(own) ? own : r.color, icon: icons[keyOf(r)] || r.icon };
});

/** An ability group's key in a style. */
export const groupKey = (/** @type {Record<string, any>} */ row) => `group-${row.key || row.name}`;

/**
 * Every meaning that has a colour, as a style has it.
 * @param {import("../style/style-doc.mjs").Look} [look] the style in use where none is given
 * @returns {Record<string, any>[]}
 */
export const paletteRows = (look = lookOf()) => dressed(seedOf("palette"), (r) => String(r.key), look);

/**
 * The ability groups in a style's colours and icons. A group of the module's
 * own starts as the module has it, one of the GM's as its row has it.
 * @param {import("../style/style-doc.mjs").Look} [look] the style in use where none is given
 * @returns {Record<string, any>[]}
 */
export function groupRowsNow(look = lookOf()) {
  const first = seedOf("abilityGroups");
  return dressed(getTable("abilityGroups").map((r) => {
    const start = first.find((x) => groupKey(x) === groupKey(r));
    return start ? { ...r, color: start.color, icon: start.icon } : r;
  }), groupKey, look);
}

const paletteRow = (/** @type {string} */ key) => paletteRows().find((r) => r.key === key);

/**
 * A colour from the palette by its key, or empty for a key no row has. One with an icon alone has the colour of the row it goes with.
 * @param {string} key
 */
export function paletteColor(key) {
  const row = paletteRow(key);
  return String((row && !row.color ? paletteRow(wornBy(key))?.color : row?.color) ?? "");
}

/**
 * An icon from the palette by its key, or empty for a key no row has.
 * @param {string} key
 */
export const paletteIcon = (key) => String(paletteRow(key)?.icon ?? "");

/** @returns {Record<string, any>} the setting as stored */
export const storedRules = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, RULES_SETTING) ?? {};

/**
 * Whether a row holds anything: a row of blanks and boxes not ticked is left out.
 * @param {Record<string, unknown>} row
 */
const filled = (row) => Object.values(row).some((v) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== false));

/**
 * A table's rows made whole, blank rows left out; a fixed table keeps its
 * count, every row in its place, and a cell a row has none of stays blank.
 * One other things name by its key has a key, unless bare.
 * @param {string} id
 * @param {unknown} rows
 * @param {{bare?: boolean}} [how] bare: a row typed without a key is left so
 * @returns {Record<string, any>[]}
 */
export function rowsOf(id, rows, { bare = false } = {}) {
  const table = specOf(id);
  if (!table || !Array.isArray(rows)) return [];
  const columns = columnsOf(table);
  if (!table.fixed) {
    const whole = rows.map((r) => rowOf(columns, r)).filter(filled);
    return table.keyed && !bare ? namedRows(id, whole) : whole;
  }
  return Array.from({ length: table.fixed }, (_, i) => {
    const row = rowOf(columns, rows[i]);
    for (const [key, places] of Object.entries(table.none ?? {})) if (places.includes(i)) row[key] = null;
    return row;
  });
}

/** A table's rows as they are kept, or undefined while the world has none. */
function kept(/** @type {string} */ id) {
  const spec = specOf(id);
  if (!spec || !isDoc(spec)) return storedRules().tables?.[id];
  const doc = docOf(id);
  return doc ? rowsIn(doc, spec) : undefined;
}

/**
 * Every table the world has rows for, wherever it is kept.
 * @returns {Record<string, Record<string, any>[]>}
 */
export function storedTables() {
  const rows = Object.keys(TABLES).map((id) => /** @type {[string, any]} */ ([id, kept(id)]));
  return Object.fromEntries(rows.filter(([id, own]) => own !== undefined && (!isDoc(TABLES[id]) || rowsOf(id, own).some(filled))).map(([id, own]) => [id, rowsOf(id, own)]));
}

/** @type {(() => unknown)[]} */
const watching = [];
let due = false;

/** Tells everyone who reads the rules that they have changed: once for all that is written together. */
function changed() {
  if (due) return;
  due = true;
  setTimeout(() => {
    due = false;
    for (const run of watching) run();
  });
}

/**
 * Runs whenever a rules value, a row of any table or the style in use has changed, on every seat.
 * @param {() => unknown} run
 */
export function onRules(run) {
  if (!watching.length) {
    const on = (/** @type {string[]} */ hooks, /** @type {(doc: any) => boolean} */ ours) => {
      for (const hook of hooks) {
        Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ doc) => {
          if (ours(doc)) changed();
        });
      }
    };
    on(["createSetting", "updateSetting", "deleteSetting"], (setting) => [RULES_SETTING, STYLE].some((key) => setting.key === `${MODULE_ID}.${key}`));
    on(["createRollTable", "updateRollTable", "deleteRollTable"], (doc) => Boolean(tableOf(doc)));
    on(["createTableResult", "updateTableResult", "deleteTableResult"], (result) => Boolean(tableOf(result.parent)));
  }
  watching.push(run);
}

/**
 * The rows a table starts with, before the GM saves any.
 * @param {string} id
 */
export const seedOf = (id) => rowsOf(id, SEEDS.get(id)?.() ?? []);

/**
 * A table's rows: the GM's, else its seed, else none.
 * @param {string} id
 * @returns {Record<string, any>[]}
 */
export function getTable(id) {
  const own = kept(id);
  return Array.isArray(own) ? rowsOf(id, own) : seedOf(id);
}

/**
 * What is to be written where for some tables replaced; null, or rows equal to
 * the seed, drop a table back to its seed.
 * @param {Record<string, unknown[]|null>} tables
 * @returns {{setting: Record<string, Record<string, any>[]>, docs: {spec: TableSpec, rows: Record<string, any>[]|null}[]}} setting: all the setting is to hold; docs: the Rollable Tables that change
 */
export function mergeTables(tables) {
  /** @type {Record<string, any>} */
  const setting = { ...storedRules().tables };
  /** @type {{spec: TableSpec, rows: Record<string, any>[]|null}[]} */
  const docs = [];
  for (const [id, rows] of Object.entries(tables)) {
    const spec = specOf(id);
    if (!spec) continue;
    const next = rows === null ? null : rowsOf(id, rows);
    // rows the same as the seed stay the seed, so a later module seed still reaches the world
    const seed = SEEDS.get(id);
    // a table of blank rows holds nothing: a fixed one keeps its count even then
    const none = !next?.some(filled) || (seed && foundry.utils.equals(next, rowsOf(id, seed())));
    if (isDoc(spec)) docs.push({ spec, rows: none ? null : next });
    else if (none) Reflect.deleteProperty(setting, id);
    else setting[id] = next;
  }
  return { setting, docs };
}
