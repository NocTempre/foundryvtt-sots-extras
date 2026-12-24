/**
 * A foe's special as its item has it: what it does and how often it can be
 * used. An item no list was ever filled in on (null, not an empty list) says
 * what an older version's fields do, else what the special it was copied from
 * does, so foes brought in before the list began need nothing done to them.
 */
import { keyOf } from "../sheet/layout.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { BACK, doesBefore, paidFor, standing, wholeRow } from "./does-math.mjs";

/** @typedef {import("./does-math.mjs").Does} Does */

const isSpecial = (/** @type {any} */ item) => item?.type === `${MODULE_ID}.ability` && item.system.kind === "special";
/** The special an item was copied from, while the world has it. */
const madeFrom = (/** @type {any} */ item) => {
  const from = /** @type {any} */ (foundry.utils.fromUuidSync(String(item.getFlag?.(MODULE_ID, "source") ?? ""), { strict: false }));
  return isSpecial(from) && from !== item ? from : null;
};

/**
 * What a special does, row by row.
 * @param {any} item
 * @returns {Does[]}
 */
export function doesOf(item) {
  const s = item.system;
  if (s.does) return s.does.map(wholeRow);
  const before = doesBefore(s);
  const from = before.length ? null : madeFrom(item);
  return from ? paidFor(doesOf(from), Number(s.cost) || 0) : before;
}

/**
 * How often a special can be used, 0 for no limit, and when its uses come back.
 * @param {any} item
 * @returns {import("./does-math.mjs").Allowed}
 */
export function allowedOf(item) {
  const { most, back } = item.system.uses;
  const from = most === null ? madeFrom(item) : null;
  return from ? allowedOf(from) : { most: Math.max(0, Number(most) || 0), back: BACK.includes(back) ? back : BACK[0] };
}

/**
 * The numbers a foe's specials have ready for a roll, those left open or turned off left out.
 * @param {any} actor
 * @param {"maneuver"|"test"} stat
 * @param {string} [name] the ability tested, by its name
 * @returns {{id: string, name: string, n: number}[]}
 */
export const readyOn = (actor, stat, name = "") =>
  standingOn(actor).flatMap(({ item, rows }) => rows.filter((r) => r.stat === stat && r.n && (!r.of || !name || r.of === keyOf(name))).map((r) => ({ id: String(item.id), name: String(item.name), n: Number(r.n) })));

/** Whether the GM turned off what a special always does. */
export const isOff = (/** @type {any} */ item) => item.getFlag(MODULE_ID, "off") === true;

/** A foe's specials that do something without being used, with those rows. */
export const standingOn = (/** @type {any} */ actor) =>
  /** @type {{item: any, rows: Does[]}[]} */ (actor?.type === "npc" ? [...(actor.items ?? [])].filter((i) => isSpecial(i) && !isOff(i)).map((item) => ({ item, rows: standing(doesOf(item)) })).filter((x) => x.rows.length) : []);
