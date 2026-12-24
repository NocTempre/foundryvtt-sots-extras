/**
 * Where the heroes stand with each faction: every hero's Ally and Enemy points,
 * Favors and Grudges, a row a faction, and each hero's Repute, as the hero
 * sheets hold them. Pure, so the unit tests check it without Foundry.
 */
import { allegianceKey } from "../importer/allegiance.mjs";
import { read, update } from "./lists.mjs";

/** @typedef {"ally"|"favor"|"enemy"|"grudge"|"high"|"low"} Kind favor and grudge: one-use points, which come with no rank; high and low: Repute */
/** @typedef {{kind: Kind, entry: string, now: number, most: number}} Points entry: the Allegiance they are kept on, "" for Repute */
/** @typedef {{name: string, uuid?: string}} Faction */
/** @typedef {{allegiances?: unknown, repute?: import("./life-math.mjs").Repute}} Hero */
/** @typedef {{name: string, uuid: string, cells: Points[][], none: boolean}} Row a cell a hero; none: no hero has an Ally or a Favor there */

/** @type {Kind[]} the order they stand in, in a cell */
const ORDER = ["ally", "favor", "enemy", "grudge"];

/** The kinds that are the GM's to spend. */
export const isAgainst = (/** @type {Kind} */ kind) => kind === "enemy" || kind === "grudge" || kind === "low";

/** The kinds that are gone once used. */
export const isOneUse = (/** @type {Kind} */ kind) => kind === "favor" || kind === "grudge";

/**
 * What one line of a hero's Allegiances holds.
 * @param {import("./lists.mjs").Allegiance} line
 * @returns {Points[]}
 */
function pointsOf({ id, side, rating, pool, unranked }) {
  const [ranks, owed] = side === "against" ? /** @type {const} */ (["enemy", "grudge"]) : /** @type {const} */ (["ally", "favor"]);
  return [
    ...(rating ? [{ kind: ranks, entry: id, now: pool, most: rating }] : []),
    ...(unranked ? [{ kind: owed, entry: id, now: unranked, most: unranked }] : []),
  ];
}

/**
 * The rows: the adventure's factions, then the world's others, then any other a
 * hero has points with. Two that link to one document or have one name are one faction.
 * @param {Hero[]} heroes
 * @param {{adventure: Faction[], world: Faction[]}} factions
 * @returns {{adventure: Row[], world: Row[]}}
 */
export function standings(heroes, { adventure, world }) {
  /** @type {{part: "adventure"|"world", uuids: Set<string>, row: Row}[]} */
  const all = [];
  const rowOf = (/** @type {"adventure"|"world"} */ part, /** @type {Faction} */ { name, uuid = "" }) => {
    let found = all.find((x) => (uuid && x.uuids.has(uuid)) || allegianceKey(x.row.name) === allegianceKey(name));
    if (!found) {
      found = { part, uuids: new Set(), row: { name: name.trim(), uuid, cells: heroes.map(() => []), none: false } };
      all.push(found);
    }
    if (uuid) found.uuids.add(uuid);
    found.row.uuid ||= uuid;
    return found.row;
  };
  for (const f of adventure) rowOf("adventure", f);
  for (const f of world) rowOf("world", f);
  for (const [n, hero] of heroes.entries()) {
    for (const line of read("allegiances", hero.allegiances)) {
      const points = pointsOf(line);
      if (points.length && line.name.trim()) rowOf("world", line).cells[n]?.push(...points);
    }
  }
  const part = (/** @type {"adventure"|"world"} */ which) => all.filter((x) => x.part === which).map(({ row }) => ({
    ...row,
    cells: row.cells.map((c) => c.toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))),
    none: !row.cells.flat().some((p) => !isAgainst(p.kind)),
  }));
  return { adventure: part("adventure"), world: part("world") };
}

/**
 * Each hero's Repute.
 * @param {Hero[]} heroes
 * @returns {Points[][]}
 */
export const reputes = (heroes) => heroes.map(({ repute: r }) => (r?.kind && r.most ? [{ kind: r.kind, entry: "", now: r.now, most: r.most }] : []));

/**
 * One point spent or given back.
 * @param {Hero} sheet the hero's
 * @param {Kind} kind
 * @param {string} entry the Allegiance's id
 * @param {1|-1} step -1 spends, 1 gives back
 * @returns {{list: "allegiances", value: import("./lists.mjs").Allegiance[], field: "pool"|"unranked", was: number, now: number}|{list: "repute", value: import("./life-math.mjs").Repute}|null} what changes on the sheet; null where there is no such point
 */
export function stepPoint(sheet, kind, entry, step) {
  if (kind === "high" || kind === "low") {
    const { repute } = sheet;
    const now = (repute?.now ?? 0) + step;
    return repute?.kind === kind && now >= 0 && now <= repute.most ? { list: "repute", value: { ...repute, now } } : null;
  }
  const line = read("allegiances", sheet.allegiances).find((a) => a.id === entry);
  if (!line) return null;
  const field = isOneUse(kind) ? "unranked" : "pool";
  const was = Number(line[field]);
  const now = was + step;
  if (now < 0 || (field === "pool" && now > line.rating)) return null;
  return { list: "allegiances", value: update("allegiances", sheet.allegiances, entry, { [field]: now }), field, was, now };
}
