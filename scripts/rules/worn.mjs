/**
 * What gear does while it is worn or held: its own numbers, kept on the item
 * (an equipment category's fields, a weapon's tags), count on the hero's
 * Armor, Grit, Threshold and tests. Nothing is written to the hero, so taking
 * it off is all it takes. The item's `worn` flag says it is on.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { allowedOf } from "./does.mjs";
import { hasTag, tagNumber } from "./fight-math.mjs";
import { altNow } from "./foe-alt.mjs";
import { complete, wholeRow } from "./ranks-math.mjs";
import { int } from "../numbers.mjs";
import { textOf } from "../text.mjs";

/** The fields that do something while the item is on. */
const DOES = /** @type {const} */ (["armor", "grit", "exposed", "swim", "meets", "corruption", "maneuver", "spheres", "pool", "eases", "sway", "half", "recoil", "cures"]);
/** The ones that are words: they count once there are any. */
const WORDS = new Set(["spheres", "cures"]);
/** @typedef {typeof DOES[number]} Does */

const words = (/** @type {unknown} */ v) => textOf(v).split(/,|\band\b|\bor\b/u).map((w) => w.trim()).filter(Boolean);

/**
 * What an item gives of one kind: a number, or 1 for a yes.
 * @param {any} item
 * @param {Does} key
 * @returns {number}
 */
function gives(item, key) {
  if (item?.type === "equipment") {
    const value = item.system?.fields?.[key];
    return WORDS.has(key) ? Number(words(value).length > 0) : Math.max(0, int(value));
  }
  // a weapon says it with its tags; what it adds to a Maneuver to Daze is the weapon's own business
  const tags = [...(item?.system?.tags ?? [])];
  if (key === "exposed") return tagNumber(tags, "exposed");
  return key === "maneuver" && hasTag(tags, "stun") ? tagNumber(tags, "stun") : 0;
}

/** What an item does to ranks and points: the rows the GM filled in on it, whole ones alone (ranks-math.mjs). */
export const ranksOn = (/** @type {any} */ item) => {
  const rows = item?.getFlag?.(MODULE_ID, "ranks");
  return (Array.isArray(rows) ? rows : []).map(wholeRow).filter(complete);
};

/** Whether an item does anything while it is on, so the sheet offers to put it on. */
export const wearable = (/** @type {any} */ item) => ranksOn(item).some((r) => r.kind !== "points") || (item?.type === "equipment" ? DOES : /** @type {Does[]} */ (["exposed"])).some((key) => gives(item, /** @type {Does} */ (key)) > 0);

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
 * A stat with what is worn, or a foe's other number where that holds: the best Armor or Grit counts, never two together,
 * and what leaves the hero open lowers the Health Threshold.
 * @param {any} actor
 * @param {string} key a stats key: hitThreshold, moraleThreshold, armor or grit
 * @param {{ability?: string, tags?: string[]}} [attack] the attack it meets, if one does
 * @returns {number}
 */
export function withWorn(actor, key, attack) {
  const own = int(altNow(actor?.getFlag?.(MODULE_ID, "foe")?.alt?.[key], attack) ?? actor?.system?.stats?.[key]);
  if (key === "armor" || key === "grit") return Math.max(own, wornFor(actor, key)[0]?.n ?? 0);
  return key === "hitThreshold" ? own - wornFor(actor, "exposed").reduce((sum, w) => sum + w.n, 0) : own;
}

/**
 * What can add to a Maneuver's Difficulty: what is on, and the weapon in hand. They do not add up, so one is picked.
 * @param {any} actor
 * @param {any[]} weapons the ones the attack may be made with
 */
export const maneuverHelp = (actor, weapons) => [...readyFor(actor, "maneuver"), ...weapons.filter((w) => gives(w, "maneuver") > 0).map((w) => ({ id: String(w.id), name: String(w.name), n: gives(w, "maneuver") }))];

/** Corruption points gear on the hero still lends this adventure. */
export const lent = (/** @type {any} */ actor) => wornFor(actor, "corruption").map((w) => ({ ...w, n: w.n - int(actor.items.get(w.id)?.getFlag(MODULE_ID, "lent")) })).filter((w) => w.n > 0);

/**
 * Spends points a piece of gear lends.
 * @param {any} item
 * @param {number} n
 */
export const spendLent = (item, n) => item.setFlag(MODULE_ID, "lent", int(item.getFlag(MODULE_ID, "lent")) + n);

/** @typedef {{most: number, used: number, left: number, ready: boolean, renews: boolean, price: number, each: boolean, wealth: number}} Uses ready: it can be used now; price: the tokens that recharge it whole; wealth: the Wealth given away that does; each: a token gives back one */

/**
 * What an item's own numbers say of its uses: gear's fields, or a weapon's tags.
 * @param {any} item
 */
function limitsOf(item) {
  if (item?.type === "equipment") {
    const f = item.system?.fields ?? {};
    const wealth = int(f.wealth);
    return { most: Math.max(int(f.uses), words(f.cures).length, int(f.pool), int(f.favor), Math.min(1, wealth)), rests: Boolean(f.scene), renews: Boolean(f.renews), price: 0, each: int(f.pool) > 0, wealth: Math.max(0, wealth) };
  }
  const tags = [...(item?.system?.tags ?? [])];
  return { most: Math.max(tagNumber(tags, "uses"), tagNumber(tags, "shatters"), Math.min(1, tagNumber(tags, "surge"))), rests: hasTag(tags, "once a scene"), renews: hasTag(tags, "renews"), price: tagNumber(tags, "recharge"), each: false, wealth: 0 };
}

/**
 * How often an item can be used, and how often it still can: a number of its
 * own, a bonus a use, points it lends, or a weapon's tags. Null for what never runs out.
 * @param {any} item
 * @returns {Uses|null}
 */
export function usesOf(item) {
  const isSpecial = item?.system?.kind === "special";
  const { most, rests, ...limits } = isSpecial ? { most: allowedOf(item).most, rests: false, renews: false, price: 0, each: false, wealth: 0 } : limitsOf(item);
  if (most < 1) return null;
  const used = Math.max(0, Math.min(most, int(item.getFlag(MODULE_ID, "used"))));
  const resting = rests && item.getFlag(MODULE_ID, "usedScene") === true;
  return { most, used, left: most - used, ready: used < most && !resting, ...limits };
}

/**
 * What is on, gives this, and can be used now.
 * @param {any} actor
 * @param {Does} key
 */
export const readyFor = (actor, key) => wornFor(actor, key).filter((w) => usesOf(actor.items.get(w.id))?.ready ?? true);

/**
 * The charm that halves a hit for its wearer: one an adventure, however many are carried.
 * @param {any} actor
 */
export const charmOver = (actor) => (wornFor(actor, "half").some((w) => actor.items.get(w.id)?.getFlag(MODULE_ID, "usedNow")) ? null : (readyFor(actor, "half")[0] ?? null));

/** The bonus the next use gives to resist a disease, and the item it is from. */
export const cureFor = (/** @type {any} */ actor) => {
  const w = readyFor(actor, "cures").at(0);
  const item = w && actor.items.get(w.id);
  const n = w && item ? int(words(item.system.fields.cures)[usesOf(item)?.used ?? 0]?.replace("+", "")) : 0;
  return w && n > 0 ? { id: w.id, name: w.name, n } : null;
};

/** @typedef {{id: string, name: string, from: string, track: "health"|"morale"|"", modifier: number, own: boolean}} LentSphere id: the item's; track: "" where the hero's own Sorcery says; own: only the item's own Corruption points go with it */

/**
 * The Spheres gear on the hero opens.
 * @param {any} actor
 * @returns {LentSphere[]}
 */
export const spheresLent = (actor) =>
  wornFor(actor, "spheres").flatMap((w) => {
    const f = actor.items.get(w.id).system.fields;
    const whichTrack = () => {
      if (/morale/iu.test(f.hurts ?? "")) return "morale";
      return /health/iu.test(f.hurts ?? "") ? "health" : "";
    };
    const track = whichTrack();
    return words(f.spheres).map((name) => ({ id: w.id, name, from: w.name, track, modifier: int(f.modifier), own: int(f.corruption) > 0 }));
  });

/**
 * What using an item rolls: its own words, a range such as 1-6 as the die that gives it. Null for one that rolls nothing.
 * @param {any} item
 * @returns {{formula: string, what: string}|null}
 */
export function rollsOf(item) {
  const said = item?.type === "equipment" ? String(item.system?.fields?.rolls ?? "").trim() : "";
  const [, low, high, what = ""] = (/^(?<low>\d+)\s*[-–−]\s*(?<high>\d+)\s*(?<what>.*)$/u.exec(said)) ?? [];
  if (high) return int(high) < int(low) ? null : { formula: `1d${int(high) - int(low) + 1}${int(low) > 1 ? ` + ${int(low) - 1}` : ""}`, what };
  const [, dice = "", rest = ""] = (/^(?<dice>\d+d\d+(?:\s*[+-]\s*\d+)?)\s*(?<rest>.*)$/iu.exec(said)) ?? [];
  return dice ? { formula: dice, what: rest } : null;
}

/**
 * The places on the body an item takes up, as its Location says: each hand by itself, or the words as they stand.
 * None for one that may go in several.
 * @param {any} item
 * @returns {string[]}
 */
export function placesOf(item) {
  const said = String(item?.system?.fields?.location ?? "").toLowerCase().replaceAll(/[-‐‑–—\s]+/gu, " ").trim();
  if (!said || /\bany\b|\bor\b/u.test(said)) return [];
  const hands = ["primary", "off hand"].filter((h) => said.includes(h));
  return hands.length ? hands : [said];
}

/**
 * Puts an item on or takes it off. One thing goes in one place: whatever was in the same place comes off.
 * @param {any} item
 */
export async function wear(item) {
  const on = !isWorn(item);
  const places = placesOf(item);
  const was = on ? item.parent.items.filter((/** @type {any} */ i) => i !== item && isWorn(i) && placesOf(i).some((p) => places.includes(p))) : [];
  await item.parent.updateEmbeddedDocuments("Item", [item, ...was].map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.worn`]: i === item && on })));
}
