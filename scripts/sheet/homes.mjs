/**
 * The hero sheet's homes for what the book adds past the blank sheet: the
 * Lifestyle level picked from the GM's rules values, Wealth as a count, and
 * Advancement points earned and spent. Pure functions over what is stored.
 */
import { read, unspent } from "./lists.mjs";

/**
 * The Lifestyle levels the GM has named, in the order of the rules table, the
 * hero's pick marked. A row with no name is left out.
 * @param {{name?: unknown}[]} rows the lifestyle table's rows
 * @param {unknown} picked the level stored on the hero, 1 up; anything else is none
 * @returns {{n: number, name: string, picked: boolean}[]}
 */
export function lifestyleLevels(rows, picked) {
  const at = Math.trunc(Number(picked) || 0);
  return (Array.isArray(rows) ? rows : [])
    .map((r, i) => ({ n: i + 1, name: String(r?.name ?? "").trim() }))
    .filter((l) => l.name)
    .map((l) => ({ ...l, picked: l.n === at }));
}

/**
 * Wealth as a count. An older sheet kept typed text: its leading number
 * stands, and text with none reads as 0.
 * @param {unknown} stored
 */
export const wealthOf = (stored) => Math.max(0, Math.trunc(Number.parseInt(String(stored ?? ""), 10) || 0));

/**
 * Advancement points as the sheet shows them: earned, each spend, and what is left.
 * @param {any} sheet the hero's sheet flags
 */
export function advancement(sheet) {
  const earned = Math.max(0, Math.trunc(Number(sheet?.advanceEarned) || 0));
  return { earned, advances: read("advances", sheet?.advances), left: unspent(earned, sheet?.advances) };
}

/**
 * A list of links (registry keys or document uuids) with one more, once.
 * @param {unknown} list as stored
 * @param {string} link
 * @returns {string[]}
 */
export function addLink(list, link) {
  const now = Array.isArray(list) ? list.filter((v) => typeof v === "string" && v) : [];
  return link && !now.includes(link) ? [...now, link] : now;
}

/**
 * A list of links without one.
 * @param {unknown} list as stored
 * @param {string} link
 * @returns {string[]}
 */
export const dropLink = (list, link) => addLink(list, "").filter((v) => v !== link);
