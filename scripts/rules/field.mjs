/**
 * The field of a fight: how far apart each two combatants are, the cover each
 * one has, and who was surprised. Kept on the combat, so it ends with it.
 * The one who is up, or the GM, sets it from the fight screen; every attack
 * reads it here. Each part is offered once its rules are set (the ranges'
 * names, the most cover gives, what surprise costs), so a world without them
 * shows nothing.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { SOAK, THRESHOLD } from "../sheet/damage-math.mjs";
import { onRelay, relay } from "../relay.mjs";
import { bandBetween, coverPenalty, pairKey, shotAt, tagNumber, tooNear } from "./fight-math.mjs";
import { knows } from "./name-math.mjs";
import { altNow } from "./foe-alt.mjs";
import { statNow } from "./round-boost.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";

/** @typedef {"health"|"morale"} Track */
/** @typedef {{total: number, parts: string[]}} Sum */

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Field.${key}`, data) ?? key;
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const FLAG = "field";

/** The fight that is on, or null. */
export const fight = () => /** @type {any} */ (game.combat?.started ? game.combat : null);
const kept = (/** @type {any} */ combat) => combat?.getFlag(MODULE_ID, FLAG) ?? {};

/** The names of the bands, nearest first; none until the ranges table has them. */
export const bandNames = () => {
  const names = getTable("ranges").map((r) => String(r.name ?? ""));
  return names.some(Boolean) ? names : [];
};

/**
 * Who an actor is in the fight that is on.
 * @param {any} actor
 */
export const combatantOf = (actor) => fight()?.combatants.find((/** @type {any} */ c) => c.actor && (c.actor === actor || c.actor.uuid === actor?.uuid)) ?? null;

/**
 * The bands an attack is made for: its weapon's own, else the rules' for
 * words and for sorcery.
 * @param {string} ability the combat ability's key
 * @param {any} [weapon] the attack item
 * @returns {number[]}
 */
export function reachOf(ability, weapon) {
  const own = /** @type {number[]} */ ([...(weapon?.system?.ranges ?? [])]);
  if (own.length) return own;
  const band = int(rulesValues()[ability === "sway" ? "swayRange" : ability === "sorcery" ? "sorceryRange" : ""]);
  return band ? [band] : [];
}

/**
 * A target's Threshold against one attack, and what made it: the sheet's, the
 * cover it has, and how far off it is.
 * @param {any} target
 * @param {Track} track
 * @param {any} attacker
 * @param {{ability: string, reach: number[]}} shot
 * @returns {Sum & {out: boolean}}
 */
export function thresholdAgainst(target, track, attacker, { ability, reach }) {
  let total = statNow(target, THRESHOLD[track], { ability });
  const parts = [];
  const other = otherSays(target, THRESHOLD[track], { ability });
  if (other) parts.push(other);
  const combat = fight();
  const [them, us] = [combatantOf(target), combatantOf(attacker)];
  const cover = them ? int(kept(combat).cover?.[them.id]?.[track]) : 0;
  if (cover) {
    total += cover;
    parts.push(t(cover < 0 ? "Exposed" : "Covered", { n: cover }));
  }
  // a sorcerer who knows the target's true name
  const ease = int(rulesValues().trueNameEase);
  if (ease && ability === "sorcery" && knows(attacker?.getFlag?.(MODULE_ID, "names")?.known, target.getFlag(MODULE_ID, "names")?.own)) {
    total -= ease;
    parts.push(t("TrueName", { n: ease }));
  }
  const at = them && us ? bandBetween(kept(combat).ranges, us.id, them.id) : 0;
  const rise = int(rulesValues().rangeRaise);
  // only a weapon is too near to use; words and sorcery are not
  const near = !["sway", "sorcery"].includes(ability) && tooNear(reach, at);
  const { raise, out } = near ? { raise: rise, out: false } : shotAt(reach, at, rise);
  if (raise) {
    total += raise;
    parts.push(t("Range", { name: bandNames()[at - 1] ?? "", n: raise }));
  }
  if (out) parts.push(t("Out", { name: bandNames()[at - 1] ?? "" }));
  return { total, parts, out };
}

/**
 * When a foe's other number holds, in the words its sheet says it with; empty while it does not.
 * @param {any} target
 * @param {string} stat a stats key
 * @param {{ability?: string, tags?: string[]}} attack
 */
export function otherSays(target, stat, attack) {
  const alt = target?.getFlag?.(MODULE_ID, "foe")?.alt?.[stat];
  return altNow(alt, attack) === null ? "" : String(alt.when ?? "").trim();
}

/**
 * What the fight takes off a roll: being surprised, and for an attack the
 * cover it is made from.
 * @param {any} actor
 * @param {Track[]} tracks what an attack hurts; none for another test
 * @returns {Sum}
 */
export function fieldPenalty(actor, tracks) {
  const combat = fight();
  const us = combatantOf(actor);
  const parts = [];
  let total = 0;
  if (!us) return { total, parts };
  const raise = int(rulesValues().surpriseRaise);
  if (raise && kept(combat).surprised?.[us.id] === combat.round) {
    total += raise;
    parts.push(t("IsSurprised", { n: raise }));
  }
  const cover = tracks.length ? coverPenalty(kept(combat).cover?.[us.id], tracks) : 0;
  if (cover) {
    total += cover;
    parts.push(t("Covered", { n: cover }));
  }
  return { total, parts };
}

/**
 * A target's Armor or Grit against one attack: a weapon that pierces ignores
 * some of the Armor.
 * @param {any} target
 * @param {Track} track
 * @param {string[]} tags the attack's
 * @param {string} [ability] the attack's
 */
export const soakAgainst = (target, track, tags, ability) => Math.max(0, statNow(target, SOAK[track], { ability, tags }) - (track === "health" ? tagNumber(tags, "armor-piercing") : 0));

/**
 * What the fight screen offers to set for the combatant whose card is open:
 * its cover on each track and whether it was surprised.
 * @param {any} combat
 * @param {any} c
 */
export function standing(combat, c) {
  const rules = rulesValues();
  const most = int(rules.coverMost);
  const least = -int(rules.coverExposed);
  const options = (/** @type {Track} */ track) => {
    const now = int(kept(combat).cover?.[c.id]?.[track]);
    return Array.from({ length: most - least + 1 }, (_, i) => least + i).map((n) => ({ n, label: t(n < 0 ? "Exposed" : n ? "Covered" : "Partial", { n }), on: n === now }));
  };
  return {
    cover: most ? /** @type {Track[]} */ (["health", "morale"]).map((track) => ({ track, label: t(`Cover.${track}`), options: options(track) })) : [],
    surprise: rules.surpriseRaise && int(combat.round) <= 1 ? { on: kept(combat).surprised?.[c.id] === combat.round } : null,
  };
}

/**
 * The band between the one whose card is open and another, as a pick.
 * @param {any} combat
 * @param {any} from
 * @param {any} to
 */
export function rangePick(combat, from, to) {
  const names = bandNames();
  if (!names.length || !from || from.id === to.id) return null;
  const at = bandBetween(kept(combat).ranges, from.id, to.id);
  return { at, label: t("From", { a: String(from.name), b: String(to.name) }), name: names[at - 1] ?? "", may: Boolean(from.isOwner), options: names.map((name, i) => ({ n: i + 1, name, on: i + 1 === at })) };
}

/**
 * Sets a part of the field, here or on the GM's client.
 * @param {{kind: "range"|"cover"|"surprised", a: string, b?: string, track?: string, n: number}} change whose it is, the other of a distance, and the band, the cover or 1 for surprised
 */
export async function setField(change) {
  const combat = fight();
  if (!combat) return;
  if (game.user?.isGM) return write(combat, change);
  await relay("field", { ...change, combat: combat.id });
}

/**
 * @param {any} combat
 * @param {{kind: string, a: string, b?: string, track?: string, n: number}} change
 */
async function write(combat, { kind, a, b, track, n }) {
  const field = kept(combat);
  const value = int(n);
  if (!combat.combatants.has(a)) return;
  if (kind === "range" && b && combat.combatants.has(b) && value >= 0 && value <= bandNames().length) await combat.setFlag(MODULE_ID, FLAG, { ranges: { ...field.ranges, [pairKey(a, b)]: value } });
  else if (kind === "cover" && (track === "health" || track === "morale") && value >= -int(rulesValues().coverExposed) && value <= int(rulesValues().coverMost)) await combat.setFlag(MODULE_ID, FLAG, { cover: { ...field.cover, [a]: { ...field.cover?.[a], [track]: value } } });
  // surprise lasts the round it is set in
  else if (kind === "surprised") await combat.setFlag(MODULE_ID, FLAG, { surprised: { ...field.surprised, [a]: value ? combat.round : 0 } });
}

export function registerField() {
  onRelay("field", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const user = game.users?.get(userId);
    const c = combat?.id === data?.combat ? combat?.combatants.get(String(data?.a)) : null;
    // a player sets only what their own combatant stands in
    if (!user || !c?.actor || !(user.isGM || c.actor.testUserPermission(user, "OWNER"))) return;
    return write(combat, { kind: String(data.kind), a: String(data.a), b: String(data.b ?? ""), track: String(data.track ?? ""), n: Number(data.n) });
  });
}
