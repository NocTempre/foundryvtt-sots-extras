/**
 * A book's ready-made effects: what a spend buys, a poison does or a Maneuver
 * leaves. The register says what each changes in the module's own words; its
 * name is read at its place on the page. Pure, so the unit tests check it.
 */
import { ruleValue } from "./rules-fields.mjs";

/** @typedef {import("./register.mjs").Op} Op */
/**
 * @typedef {object} EffectRow a row of the effects table (scripts/rules/tables/effects.mjs), but for these
 * @property {string} key neutral, or the module's own where its rules know the effect by it
 * @property {number} page the page its name is on
 * @property {Op} name its place on the page
 * @property {string} icon one of Foundry's, by its file's name
 * @property {Op} [n] its number, where no rules value has it
 */

/**
 * The rows of the effects table a book gives; one whose name is not found is left out.
 * @param {(EffectRow & Record<string, unknown>)[]} rows
 * @param {(op: Op, page: number) => unknown} read
 * @returns {{rows: Record<string, unknown>[], misses: string[]}}
 */
export function effectsFrom(rows, read) {
  const found = rows.map(({ page, name, icon, n, ...row }) => {
    const said = ruleValue(read(name, page));
    return { ...row, name: typeof said === "string" ? said.charAt(0).toUpperCase() + said.slice(1) : "", icon: `icons/svg/${icon}.svg`, ...(n ? { n: ruleValue(read(n, page)) } : {}) };
  });
  return { rows: found.filter((r) => r.name), misses: found.filter((r) => !r.name).map((r) => r.key) };
}
