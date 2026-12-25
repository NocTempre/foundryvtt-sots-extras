/**
 * What goes on hurting someone, or makes them clumsy, after it took hold: a
 * fire that is not put out, a poison (core p. 89 and 138). Pure, so the unit
 * tests check it without Foundry.
 */
import { whole } from "../numbers.mjs";
import { textOf } from "../text.mjs";

/** @typedef {{formula: string, rounds: number|null, more: number, lower: string[], adds: number, long: boolean}} Harm formula: what each round costs; rounds: how many, none for the scene; more: on top of every hit; lower: the abilities tested with the worse of two dice; adds: to every General test; long: for the adventure */

/**
 * A round's cost as a roll: a number, or dice as the book says or as Foundry does.
 * @param {unknown} said
 */
export function harmFormula(said) {
  const text = String(/** @type {string|number|null|undefined} */ (said) ?? "").trim();
  const dice = /^(?<n>\d*)\s*d(?:ie|ice)?\s*(?<more>[+-]\s*\d+)?$/iu.exec(text);
  if (dice) return `${Number(dice[1]) || 1}d6${dice[2] ? ` ${dice[2]}` : ""}`;
  return /^\d+$|^\d*d\d+(?:\s*[+-]\s*\d+)?$/iu.test(text) ? text : "";
}

/** The names in a list as a book prints one, "A, B, or C". */
export const namesIn = (/** @type {unknown} */ said) => textOf(said).split(/,|\bor\b|\band\b/u).map((x) => x.trim()).filter(Boolean);

/**
 * What one of a poison's two effects goes on doing, by the fields of its item; null for nothing the rules count.
 * @param {Record<string, any>|undefined} fields
 * @param {"minor"|"severe"} effect
 * @returns {Harm|null}
 */
export function harmOf(fields, effect) {
  const at = (/** @type {string} */ key) => fields?.[`${effect}${key}`];
  const harm = { formula: harmFormula(at("Harm")), rounds: whole(at("Rounds")) || null, more: whole(at("More")), lower: namesIn(at("Lower")), adds: whole(at("Adds")), long: Boolean(at("Long")) };
  return harm.formula || harm.more || harm.lower.length || harm.adds ? harm : null;
}
