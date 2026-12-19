/**
 * Who stands against the heroes: each faction's Enemy and Grudge points by
 * hero, and each hero's low Repute, as the hero sheets hold them. Pure, so the
 * unit tests check it without Foundry.
 */
import { read, update } from "../sheet/lists.mjs";

/** @typedef {{name: string, allegiances?: unknown, lifestyle?: unknown, marks?: unknown}} Hero lifestyle: the level picked, from 1; marks: its circles, one filled for each point of Repute used */
/** @typedef {{kind: "Enemy"|"Grudge"|"Repute", faction: string, cells: string[], entries: string[]}} Line a cell per hero, "" where there is nothing; entries: the Allegiance each is kept on, or the hero's Lifestyle */

/**
 * @param {Hero[]} heroes
 * @param {Record<string, any>[]} levels the Lifestyle levels, lowest first
 * @returns {Line[]}
 */
export function againstHeroes(heroes, levels) {
  const rows = heroes.map((h) => read("allegiances", h.allegiances).filter((a) => a.side === "against" && a.name.trim()));
  const factions = [...new Set(rows.flat().map((a) => a.name.trim()))].sort((a, b) => a.localeCompare(b));
  /**
   * @param {"Enemy"|"Grudge"} kind
   * @param {(a: any) => string} says
   * @returns {Line[]}
   */
  const lines = (kind, says) => factions.map((faction) => {
    const own = rows.map((all) => all.filter((a) => a.name.trim() === faction && says(a)));
    return { kind, faction, cells: own.map((all) => all.map(says).join(", ")), entries: own.map((all) => all[0]?.id ?? "") };
  }).filter((l) => l.cells.some(Boolean));
  const repute = heroes.map((h) => Number(levels[Number(h.lifestyle) - 1]?.repute));
  const used = (/** @type {Hero} */ h) => (Array.isArray(h.marks) ? h.marks.filter(Boolean).length : 0);
  const low = repute.map((n, i) => (n < 0 ? `${Math.max(0, -n - used(heroes[i]))} / ${-n}` : ""));
  return [
    ...lines("Enemy", (a) => (a.rating ? `${a.pool} / ${a.rating}` : "")),
    ...lines("Grudge", (a) => (a.unranked ? String(a.unranked) : "")),
    ...(low.some(Boolean) ? [{ kind: /** @type {const} */ ("Repute"), faction: "", cells: low, entries: low.map((s) => (s ? "lifestyle" : "")) }] : []),
  ];
}

/**
 * A hero's sheet with one of those points spent, or given back.
 * @param {Record<string, any>} sheet
 * @param {"Enemy"|"Grudge"|"Repute"} kind
 * @param {string} entry the Allegiance's id
 * @param {1|-1} step -1 spends, 1 gives back
 * @param {number} low the hero's low Repute, for its circles
 * @returns {Record<string, any>|null} what changes on the sheet; null when there is no such point
 */
export function stepAgainst(sheet, kind, entry, step, low = 0) {
  if (kind === "Repute") {
    const marks = Array.from({ length: Math.max(low, Array.isArray(sheet.lifestyleMarks) ? sheet.lifestyleMarks.length : 0) }, (_, i) => Boolean(sheet.lifestyleMarks?.[i]));
    const at = step < 0 ? marks.slice(0, low).indexOf(false) : marks.lastIndexOf(true);
    if (at < 0) return null;
    marks[at] = step < 0;
    return { lifestyleMarks: marks };
  }
  const row = read("allegiances", sheet.allegiances).find((a) => a.id === entry);
  if (!row) return null;
  const field = kind === "Enemy" ? "pool" : "unranked";
  const n = row[field] + step;
  if (n < 0 || (kind === "Enemy" && n > row.rating)) return null;
  return { allegiances: update("allegiances", sheet.allegiances, entry, { [field]: n }) };
}
