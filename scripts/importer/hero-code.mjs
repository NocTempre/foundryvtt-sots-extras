/**
 * A hero out of the code the online hero generator gives on its Import/Export
 * tab (monstar.co.nz/matt/sotsgen), as the places of an official sheet, so it
 * goes through the same check onto the hero. The code is parts between bars
 * in a fixed order, each rating one character. Pure.
 */
import { GENERAL, INVESTIGATIVE, keyOf } from "../sheet/layout.mjs";

/** @typedef {import("./sheet-places.mjs").Value} Value */

/** The parts of a code, in their order. */
const FIELDS = ["version", "settings", "basics", "adjectives", "sides", "general", "investigative", "spheres", "gear"];
/** The versions whose parts stand as read here, and how many each has: the later one ends with a picture's key. */
const PARTS = new Map([["2.0", FIELDS.length], ["2.1", FIELDS.length + 1]]);
/** The generator's order of the ability groups; the abilities in each are in the sheet's own. */
const GROUPS = ["Social", "Sentinel", "Sorcerer", "Thief", "Warrior"];
/** One character a number: 0 to 9, then a for 10 and on; a blank is _. */
const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const TRACKS = ["Health", "Morale"];

const listOf = (/** @type {string} */ part) => part.split("`").map((s) => s.trim());
const filled = (/** @type {string[]} */ list) => list.filter(Boolean);

/** Allies or enemies, a name said again for each rank, as lines of the page after a sheet. */
function sideLines(/** @type {string} */ names, /** @type {"Ally"|"Enemy"} */ side) {
  /** @type {Map<string, number>} */
  const ranks = new Map();
  for (const name of filled(names.split("~").map((s) => s.trim()))) ranks.set(name, (ranks.get(name) ?? 0) + 1);
  return [...ranks].map(([name, n]) => `${side}: ${name} ${n}`);
}

/**
 * @param {string} code
 * @returns {Record<string, Value>|null} the values by place; null for anything but a whole code of a version known here
 */
export function readCode(code) {
  const parts = code.trim().split("|");
  if (parts.length !== PARTS.get(parts[0])) return null;
  const [, , basics, adjectives, sides, general, investigative, spheres, gear] = parts;
  const [name = "", profession = "", , best1 = "", best2 = "", best3 = "", kinds = ""] = listOf(basics);
  const [frailty, sorcery, , armor] = kinds;
  const [tracks = "", generals = ""] = listOf(general);
  const groups = listOf(investigative);
  const [allies = "", enemies = ""] = sides.split("`");
  const printed = GROUPS.map((group) => INVESTIGATIVE.find((g) => g.group === group)?.abilities ?? []);
  const whole = tracks.length === TRACKS.length && generals.length === GENERAL.length && groups.length === printed.length && printed.every((list, i) => list.length === groups[i].length);
  if (!whole) return null;

  /** @type {Record<string, Value>} */
  const values = { name, profession, adjectives: filled(listOf(adjectives)).join(", "), gear: filled(listOf(gear)).join("; "), spheres: filled(listOf(spheres)).join("\n") };
  values["more.best"] = filled([best1, best2, best3]).join("\n");
  values["more.allegiances"] = [...sideLines(allies, "Ally"), ...sideLines(enemies, "Enemy")].join("\n");
  const rating = (/** @type {string} */ c) => Math.max(0, DIGITS.indexOf(c));
  TRACKS.forEach((track, i) => {
    values[track.toLowerCase()] = rating(tracks[i]);
  });
  const ranked = [...GENERAL.map((a, i) => /** @type {const} */ ([a.name, generals[i]])), ...printed.flatMap((list, g) => list.map((a, i) => /** @type {const} */ ([a, groups[g][i]])))];
  for (const [ability, c] of ranked) values[`ability.${keyOf(ability)}`] = rating(c);
  if (DIGITS.includes(armor || "_")) values.armor = String(rating(armor));
  // it always says which track these are for; that means something only to a hero who has them
  const aim = (/** @type {string} */ what, /** @type {string} */ ability, /** @type {string} */ c) => {
    if (values[`ability.${keyOf(ability)}`]) for (const [i, track] of TRACKS.entries()) values[`${what}${track}`] = rating(c) === i;
  };
  aim("spheres", "Sorcery", sorcery);
  aim("frailty", "Spot Frailty", frailty);
  return values;
}
