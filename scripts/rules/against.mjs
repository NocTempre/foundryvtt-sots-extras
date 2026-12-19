/**
 * Who stands against the heroes: each faction's Enemy and Grudge points by
 * hero, and each hero's low Repute, as the hero sheets hold them. Pure, so the
 * unit tests check it without Foundry.
 */
import { read } from "../sheet/lists.mjs";

/** @typedef {{name: string, allegiances?: unknown, lifestyle?: unknown}} Hero lifestyle: the level picked, from 1 */
/** @typedef {{kind: "Enemy"|"Grudge"|"Repute", faction: string, cells: string[]}} Line a cell per hero, "" where there is nothing */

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
  const lines = (kind, says) => factions.map((faction) => ({ kind, faction, cells: rows.map((own) => own.filter((a) => a.name.trim() === faction).map(says).filter(Boolean).join(", ")) })).filter((l) => l.cells.some(Boolean));
  const repute = heroes.map((h) => Number(levels[Number(h.lifestyle) - 1]?.repute));
  const low = repute.map((n) => (n < 0 ? String(-n) : ""));
  return [
    ...lines("Enemy", (a) => (a.rating ? `${a.pool} / ${a.rating}` : "")),
    ...lines("Grudge", (a) => (a.unranked ? String(a.unranked) : "")),
    ...(low.some(Boolean) ? [{ kind: /** @type {const} */ ("Repute"), faction: "", cells: low }] : []),
  ];
}
