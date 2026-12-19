/**
 * What gear does while it is worn or held: its own numbers, kept on the item
 * (an equipment category's fields, a weapon's tags), count on the hero's
 * Armor, Grit, Threshold and tests. Nothing is written to the hero, so taking
 * it off is all it takes. The item's `worn` flag says it is on.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { hasTag, tagNumber } from "./fight-math.mjs";

/** The fields that do something while the item is on. */
const DOES = /** @type {const} */ (["armor", "grit", "exposed", "swim", "meets", "corruption", "maneuver"]);
/** @typedef {typeof DOES[number]} Does */

const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * What an item gives of one kind: a number, or 1 for a yes.
 * @param {any} item
 * @param {Does} key
 * @returns {number}
 */
function gives(item, key) {
  if (item?.type === "equipment") return Math.max(0, int(item.system?.fields?.[key]));
  // a weapon says it with its tags; what it adds to a Maneuver to Daze is the weapon's own business
  const tags = [...(item?.system?.tags ?? [])];
  return key === "exposed" ? tagNumber(tags, "exposed") : key === "maneuver" && hasTag(tags, "stun") ? tagNumber(tags, "stun") : 0;
}

/** Whether an item does anything while it is on, so the sheet offers to put it on. */
export const wearable = (/** @type {any} */ item) => (item?.type === "equipment" ? DOES : /** @type {Does[]} */ (["exposed"])).some((key) => gives(item, /** @type {Does} */ (key)) > 0);

export const isWorn = (/** @type {any} */ item) => item?.getFlag?.(MODULE_ID, "worn") === true;

/**
 * The items an actor has on that give something, the most first.
 * @param {any} actor
 * @param {Does} key
 * @returns {{id: string, name: string, n: number}[]}
 */
export const wornFor = (actor, key) =>
  /** @type {any[]} */ (actor?.items?.contents ?? []).filter((i) => isWorn(i) && gives(i, key) > 0).map((i) => ({ id: i.id, name: i.name, n: gives(i, key) })).sort((a, b) => b.n - a.n);

/**
 * A stat with what is worn: the best Armor or Grit counts, never two together,
 * and what leaves the hero open lowers the Health Threshold.
 * @param {any} actor
 * @param {string} key a stats key: hitThreshold, moraleThreshold, armor or grit
 * @returns {number}
 */
export function withWorn(actor, key) {
  const own = int(actor?.system?.stats?.[key]);
  if (key === "armor" || key === "grit") return Math.max(own, wornFor(actor, key)[0]?.n ?? 0);
  return key === "hitThreshold" ? own - wornFor(actor, "exposed").reduce((sum, w) => sum + w.n, 0) : own;
}

/**
 * What can add to a Maneuver's Difficulty: what is on, and the weapon in hand. They do not add up, so one is picked.
 * @param {any} actor
 * @param {any[]} weapons the ones the attack may be made with
 */
export const maneuverHelp = (actor, weapons) => [...wornFor(actor, "maneuver"), ...weapons.filter((w) => gives(w, "maneuver") > 0).map((w) => ({ id: String(w.id), name: String(w.name), n: gives(w, "maneuver") }))];

/** Corruption points gear on the hero still lends this adventure. */
export const lent = (/** @type {any} */ actor) => wornFor(actor, "corruption").map((w) => ({ ...w, n: w.n - int(actor.items.get(w.id)?.getFlag(MODULE_ID, "lent")) })).filter((w) => w.n > 0);

/**
 * Spends points a piece of gear lends.
 * @param {any} item
 * @param {number} n
 */
export const spendLent = (item, n) => item.setFlag(MODULE_ID, "lent", int(item.getFlag(MODULE_ID, "lent")) + n);

/**
 * Puts an item on or takes it off. One thing goes in one place: whatever was in the same place comes off.
 * @param {any} item
 */
export async function wear(item) {
  const on = !isWorn(item);
  const place = (/** @type {any} */ i) => String(i.system?.fields?.location ?? "").trim().toLowerCase();
  const was = on && place(item) && !/any|\bor\b/.test(place(item)) ? item.parent.items.filter((/** @type {any} */ i) => i !== item && isWorn(i) && place(i) === place(item)) : [];
  await item.parent.updateEmbeddedDocuments("Item", [item, ...was].map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.worn`]: i === item && on })));
}
