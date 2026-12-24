/**
 * Who stands against the heroes: each faction's Enemy and Grudge points by
 * hero, and each hero's Repute, as the hero sheets hold them. Pure, so the
 * unit tests check it without Foundry.
 */
import { read, update } from "../sheet/lists.mjs";

/** @typedef {{name: string, allegiances?: unknown, repute?: import("../sheet/life-math.mjs").Repute}} Hero */
/** @typedef {{kind: "Enemy"|"Grudge"|"Repute"|"HighRepute", faction: string, cells: string[], entries: string[], all: string}} Line a cell per hero, "" where there is nothing; all: what the heroes' come to; entries: the Allegiance each is kept on, or "repute" */

/**
 * What some points come to, each now of its most where they have one.
 * @param {{now: number, most?: number}[]} points
 */
function sumOf(points) {
  const now = points.reduce((n, p) => n + p.now, 0);
  return points.some((p) => p.most !== undefined) ? `${now} / ${points.reduce((n, p) => n + (p.most ?? 0), 0)}` : String(now);
}

/**
 * @param {Hero[]} heroes
 * @returns {Line[]}
 */
export function againstHeroes(heroes) {
  const rows = heroes.map((h) => read("allegiances", h.allegiances).filter((a) => a.side === "against" && a.name.trim()));
  const factions = [...new Set(rows.flat().map((a) => a.name.trim()))].sort((a, b) => a.localeCompare(b));
  /**
   * @param {"Enemy"|"Grudge"} kind
   * @param {(a: any) => string} says
   * @param {(a: any) => {now: number, most?: number}} points
   * @returns {Line[]}
   */
  const lines = (kind, says, points) => factions.map((faction) => {
    const own = rows.map((all) => all.filter((a) => a.name.trim() === faction && says(a)));
    return { kind, faction, cells: own.map((all) => all.map(says).join(", ")), entries: own.map((all) => all[0]?.id ?? ""), all: sumOf(own.flat().map(points)) };
  }).filter((l) => l.cells.some(Boolean));
  /**
   * @param {"Repute"|"HighRepute"} kind
   * @param {"low"|"high"} which
   * @returns {Line[]}
   */
  const repute = (kind, which) => {
    const cells = heroes.map(({ repute: r }) => (r?.kind === which && r.most ? `${r.now} / ${r.most}` : ""));
    return cells.some(Boolean) ? [{ kind, faction: "", cells, entries: cells.map((s) => (s ? "repute" : "")), all: sumOf(heroes.flatMap(({ repute: r }) => (r?.kind === which && r.most ? [{ now: r.now, most: r.most }] : []))) }] : [];
  };
  return [
    ...lines("Enemy", (a) => (a.rating ? `${a.pool} / ${a.rating}` : ""), (a) => ({ now: a.pool, most: a.rating })),
    ...lines("Grudge", (a) => (a.unranked ? String(a.unranked) : ""), (a) => ({ now: a.unranked })),
    ...repute("Repute", "low"),
    ...repute("HighRepute", "high"),
  ];
}

/**
 * A hero's sheet with one of those points spent, or given back.
 * @param {Record<string, any>} sheet
 * @param {Line["kind"]} kind
 * @param {string} entry the Allegiance's id
 * @param {1|-1} step -1 spends, 1 gives back
 * @param {import("../sheet/life-math.mjs").Repute} [repute] the hero's
 * @returns {Record<string, any>|null} what changes on the sheet; null when there is no such point
 */
export function stepAgainst(sheet, kind, entry, step, repute) {
  if (kind === "Repute" || kind === "HighRepute") {
    const now = (repute?.now ?? 0) + step;
    return repute && now >= 0 && now <= repute.most ? { repute: { ...repute, now } } : null;
  }
  const row = read("allegiances", sheet.allegiances).find((a) => a.id === entry);
  if (!row) return null;
  const field = kind === "Enemy" ? "pool" : "unranked";
  const n = row[field] + step;
  if (n < 0 || (kind === "Enemy" && n > row.rating)) return null;
  return { allegiances: update("allegiances", sheet.allegiances, entry, { [field]: n }) };
}
