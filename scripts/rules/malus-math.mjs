/**
 * What a foe's own points are worth, by the rates of the rules. A rate the
 * rules do not hold is a point for a point, as a hero's General points are.
 */
import { whole } from "../numbers.mjs";

/** @typedef {"attack"|"general"|"investigative"} Buys attack: on an attack roll; the others: a point of an ability of that kind */

const rate = (/** @type {unknown} */ v) => (Number(v) > 0 ? Number(v) : 1);

/**
 * How many of what it buys one point makes; under one where it takes several.
 * @param {Buys} kind
 * @param {Record<string, unknown>} rules
 */
export const eachMakes = (kind, rules) => (kind === "attack" ? rate(rules.malusAttack) : 1 / rate(kind === "general" ? rules.malusGeneral : rules.malusInvestigative));

/** What counting in fractions may lose: a third taken three times is 1. */
const SLIP = 1e-9;

/**
 * What some points come to: whole ones, what is left over buys nothing.
 * @param {number} n
 * @param {number} each
 */
export const comesTo = (n, each) => Math.floor(whole(n) * each + SLIP);

/**
 * How many of some points buy something: what is left over stays where it is.
 * @param {number} n
 * @param {number} each
 */
export function usedOf(n, each) {
  let used = whole(n);
  while (used && comesTo(used - 1, each) === comesTo(used, each)) used--;
  return used;
}
