/**
 * The hero sheet's homes for what the book adds past the blank sheet: the
 * Lifestyle level picked from the GM's rules values, Wealth as a count, and
 * Advancement points earned and spent. Pure functions over what is stored.
 */
import { read, unspent } from "./lists.mjs";

/** How many Lifestyle levels the rules values hold (schema group lifestyle). */
export const LIFESTYLE_LEVELS = 5;

/**
 * The Lifestyle levels the GM has named, in order, the hero's pick marked.
 * A level with no name is left out: it has not been typed or imported.
 * @param {Record<string, string>} names the rules values' names
 * @param {unknown} picked the level stored on the hero, 1 up; anything else is none
 * @returns {{n: number, name: string, picked: boolean}[]}
 */
export function lifestyleLevels(names, picked) {
  const at = Math.trunc(Number(picked) || 0);
  return Array.from({ length: LIFESTYLE_LEVELS }, (_, i) => ({ n: i + 1, name: String(names?.[`lifestyle${i + 1}Name`] ?? "").trim() }))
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
