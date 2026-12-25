/**
 * The hero sheet's homes for what the book adds past the blank sheet:
 * Wealth as a count, and Advancement points earned and spent. Pure functions over what is stored.
 */
import { read, unspent } from "./lists.mjs";
import { whole } from "../numbers.mjs";
import { MODULE_ID } from "./pack.mjs";
import { textOf } from "../text.mjs";

/**
 * Wealth as a count. An older sheet kept typed text: its leading number
 * stands, and text with none reads as 0.
 * @param {unknown} stored
 */
export const wealthOf = (stored) => Math.max(0, Math.trunc(Number.parseInt(textOf(stored), 10) || 0));

/**
 * Advancement points as the sheet shows them: earned, each spend, and what is left.
 * @param {any} sheet the hero's sheet flags
 */
export function advancement(sheet) {
  const earned = whole(sheet?.advanceEarned);
  return { earned, advances: read("advances", sheet?.advances), left: unspent(earned, sheet?.advances) };
}

/**
 * How many adventures a hero has finished: the number on the sheet, or, while
 * nobody has put one there, as many as the points earned come to.
 * @param {any} sheet the hero's sheet flags
 * @param {number} each the points one adventure gives
 */
export const finishedOf = (sheet, each) => (Number.isInteger(sheet?.finished) ? whole(sheet.finished) : Math.floor(whole(sheet?.advanceEarned) / Math.max(1, each)));

/**
 * Points laid out by what one thing costs: the groups that buy one, what is over, and how many that is short of the next.
 * @param {number} n
 * @param {number} size a cost of 0 makes no groups
 */
export function inGroups(n, size) {
  if (size < 1) return { groups: 0, over: n, short: 0 };
  return { groups: Math.floor(n / size), over: n % size, short: size - (n % size) };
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

/** What a hero's sheet keeps beside the system's own data. */
export const sheetOf = (/** @type {any} */ actor) => actor?.getFlag(MODULE_ID, "sheet") ?? {};
