/**
 * What a one-of-a-kind weapon does to an attack's numbers, as pure math over
 * its tags (fight-math.mjs reads them).
 */
import { tagNumber } from "./fight-math.mjs";
import { FACES } from "../numbers.mjs";

/**
 * The rules an attack is read by: a weapon with a smaller Critical step needs less for each die.
 * @template {{critMargin?: number, critStep?: number}} T
 * @param {T} rules
 * @param {string[]} tags
 * @returns {T}
 */
export function steppedRules(rules, tags) {
  const n = tagNumber(tags, "critical step");
  if (!n || typeof rules.critMargin !== "number") return rules;
  return { ...rules, critMargin: Math.min(rules.critMargin, n), ...(rules.critStep ? { critStep: Math.min(rules.critStep, n) } : {}) };
}

/**
 * The most a damage formula can come to: every die a 6, its modifiers as they are.
 * @param {string} formula dice and whole numbers, added or taken off
 */
export function mostOf(formula) {
  return [...formula.matchAll(/(?<sign>[+-]?)\s*(?<n>\d+)(?<die>d6)?(?:min\d+)?/gu)].reduce((sum, [, sign, n, die]) => sum + (sign === "-" ? -1 : 1) * Number(n) * (die ? FACES : 1), 0);
}
