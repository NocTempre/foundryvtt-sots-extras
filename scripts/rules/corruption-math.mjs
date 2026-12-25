/**
 * What points of Corruption do to damage, read off the table's cells as the
 * GM or the import wrote them ("+2 dice +3", "4 damage", "1d6+2"). Pure, so
 * the unit tests check it without Foundry.
 */
import { textOf } from "../text.mjs";

/** The table's columns for everyone within a band, nearest first: the band is the place, counted from 1. */
export const AREAS = ["point", "close", "medium", "long"];

/** @typedef {{dice: number, flat: number}} Hurt */

/**
 * The damage a cell says; null for a blank, a dash, or words with no number.
 * @param {unknown} cell
 * @returns {Hurt|null}
 */
export function hurtIn(cell) {
  const said = textOf(cell).toLowerCase().replaceAll(/[–−—]/gu, "-");
  const dice = /(?<n>\d+)\s*(?:d6|dice|die)/u.exec(said);
  const rest = said.replace(dice?.[0] ?? "", " ");
  const flat = /(?<minus>-\s*)?(?<n>\d+)/u.exec(rest);
  if (!dice && !flat) return null;
  return { dice: Number(dice?.[1] ?? 0), flat: flat ? Number(flat[2]) * (flat[1] && dice ? -1 : 1) : 0 };
}

/**
 * What a spend does to the target alone (band 0) or to everyone within a
 * band. The table's row for the points counts; past its last row each point
 * more adds a die to that row, as one row does to the next (core p. 114, and
 * Losing Face p. 8 sets no most). With no such cell the target takes a die and
 * the bonus for each point.
 * @param {Record<string, any>[]} rows the table's
 * @param {number|undefined} bonus the rules' bonus a point
 * @param {number} points
 * @param {number} band
 * @returns {Hurt|null}
 */
export function hurtFor(rows, bonus, points, band) {
  if (points < 1) return null;
  const row = rows.filter((r) => Number(r.spend) >= 1 && Number(r.spend) <= points).sort((a, b) => Number(b.spend) - Number(a.spend)).at(0);
  const past = row && rows.every((r) => !(Number(r.spend) > Number(row.spend))) ? points - Number(row.spend) : 0;
  const hurt = hurtIn(row?.[band ? AREAS[band - 1] : "single"]);
  if (hurt) return { ...hurt, dice: hurt.dice + past };
  if (band) return null;
  return typeof bonus === "number" ? { dice: points, flat: points * bonus } : null;
}

/** The damage as a roll's formula. */
export const formulaOf = (/** @type {Hurt} */ { dice, flat }) => (dice ? `${dice}d6${flat ? ` ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}` : ""}` : String(flat));
