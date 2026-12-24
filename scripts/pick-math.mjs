/** What a pick list's answer stands for. Pure, so the unit tests check it without Foundry. */
import { int } from "./numbers.mjs";
import { textOf } from "./text.mjs";

/** @typedef {{id: string, name: string, n: number}} Entry one of a table's values, or a custom one */

export const OFF = "";
export const CUSTOM = "custom";

/**
 * @param {{pick?: unknown, label?: unknown, n?: unknown}} got
 * @param {Entry[]} entries the table's
 * @param {string} unnamed what a custom entry with no name is called
 * @returns {Entry|null} null for Off, and for an entry the table no longer has
 */
export function picked({ pick, label, n }, entries, unnamed) {
  if (pick === CUSTOM) return { id: CUSTOM, name: textOf(label).trim() || unnamed, n: int(n) };
  return entries.find((e) => e.id === pick) ?? null;
}
