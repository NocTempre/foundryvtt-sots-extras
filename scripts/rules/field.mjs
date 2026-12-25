/**
 * The field of a fight: how far apart each two combatants are, kept on the
 * combat, and the cover each one has and who was surprised, which are
 * temporary effects on them (effects.mjs) and end with it.
 * The one who is up, or the GM, sets it from the fight screen; every attack
 * reads it here. Each part is offered once its rules are set (the ranges'
 * names, the most cover gives, what surprise costs), so a world without them
 * shows nothing.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { SOAK, THRESHOLD } from "../sheet/damage-math.mjs";
import { onRelay, relay } from "../relay.mjs";
import { kindOf, nowOf, swap } from "./effects.mjs";
import { bandBetween, coverPenalty, shotAt, PIERCES, tagNumber, tooNear } from "./fight-math.mjs";
import { correct, fieldOf } from "./range-math.mjs";
import { knows } from "./name-math.mjs";
import { altHits, altNow } from "./foe-alt.mjs";
import { againstFoe } from "./sides.mjs";
import { statNow } from "./round-boost.mjs";
import { rulesValues } from "./rules.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { getTable } from "./table-store.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { signed } from "../sheet/how-math.mjs";

/** @typedef {"health"|"morale"} Track */
/** @typedef {{total: number, parts: string[], rows: import("../sheet/how-math.mjs").Row[]}} Sum parts: what made it, in words; rows: the same with what each adds, none for a word alone */

const t = words("Field");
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
  const rangeKey = () => {
    if (ability === "sway") return "swayRange";
    return ability === "sorcery" ? "sorceryRange" : "";
  };
  const band = int(rulesValues()[rangeKey()]);
  return band ? [band] : [];
}

/** The band two actors in the fight stand apart, the nearest being 1; 0 while it is not set. */
export function bandTo(/** @type {any} */ one, /** @type {any} */ other) {
  const [us, them] = [combatantOf(one), combatantOf(other)];
  return us && them ? bandBetween(kept(fight()).ranges, us.id, them.id) : 0;
}

/** The last band a weapon can be thrown to, by its tag: 0 for one that is not thrown. */
export const thrownTo = (/** @type {Iterable<string>|undefined} */ tags) => tagNumber([...(tags ?? [])], "thrown");

/**
 * A target's Threshold against one attack, and what made it: the sheet's, the
 * cover it has, and how far off it is.
 * @param {any} target
 * @param {Track} track
 * @param {any} attacker
 * @param {{ability: string, reach: number[], most?: number}} shot most: the last band it can be thrown to
 * @returns {Sum & {own: number, out: boolean, at: number}} own: the sheet's number, before the rest; at: the band between them, 0 while it is not set
 */
export function thresholdAgainst(target, track, attacker, { ability, reach, most }) {
  const own = statNow(target, THRESHOLD[track], { ability });
  /** @type {import("../sheet/how-math.mjs").Row[]} */
  const rows = [];
  const other = otherSays(target, THRESHOLD[track], { ability });
  if (other) rows.push({ text: other });
  const cover = int(nowOf(target).cover?.[track]);
  if (cover) {
    rows.push({ key: "cover", n: cover, text: t(cover < 0 ? "Exposed" : "Covered", { n: cover }) });
  }
  // a sorcerer who knows the target's true name
  const ease = int(rulesValues().trueNameEase);
  if (ease && ability === "sorcery" && knows(attacker?.getFlag?.(MODULE_ID, "names")?.known, target.getFlag(MODULE_ID, "names")?.own)) {
    rows.push({ key: "name", n: -ease, text: t("TrueName", { n: ease }) });
  }
  // what this attacker knows of the target, such as from a vision
  const open = againstFoe(nowOf(attacker).open, target);
  if (open) rows.push({ key: "open", n: -open, text: t("Open", { n: open }) });
  const at = bandTo(attacker, target);
  const { raise, out } = rangeAt(ability, reach, at, most);
  if (raise) {
    rows.push({ key: "range", n: raise, text: t("Range", { name: bandNames()[at - 1] ?? "", n: raise }) });
  }
  if (out) rows.push({ text: t("Out", { name: bandNames()[at - 1] ?? "" }) });
  return { total: own + rows.reduce((n, r) => n + (r.n ?? 0), 0), own, rows, parts: rows.map((r) => r.text), out, at };
}

/**
 * What the cover rules offer, as a pick: from no cover at all to the fullest. None while they hold no number.
 * @returns {import("../pick-math.mjs").Entry[]}
 */
export function coverEntries() {
  const rules = rulesValues();
  const most = int(rules.coverMost);
  const least = -int(rules.coverExposed);
  return most ? Array.from({ length: most - least + 1 }, (_, i) => least + i).map((n) => ({ id: String(n), name: coverSays(n).replace(/\s*[+−-]\d+$/u, ""), n })) : [];
}

const coverSays = (/** @type {number} */ n) => {
  const coverWord = () => {
    if (n < 0) return "Exposed";
    return n ? "Covered" : "Partial";
  };
  return t(coverWord(), { n });
};

/**
 * What each range adds to an attack made for some of them.
 * @param {string} ability
 * @param {number[]} reach
 * @param {number} [most] the last band it can be thrown to
 * @returns {import("../pick-math.mjs").Entry[]}
 */
export const rangeEntries = (ability, reach, most) => bandNames().map((name, i) => ({ id: String(i + 1), name: t("AtRange", { name }), n: rangeAt(ability, reach, i + 1, most).raise }));

/**
 * What one range does to an attack made for some of them.
 * @param {string} ability
 * @param {number[]} reach
 * @param {number} at
 * @param {number} [most] the last band it can be thrown to
 */
export function rangeAt(ability, reach, at, most) {
  const rise = int(rulesValues().rangeRaise);
  // only a weapon is too near to use; words and sorcery are not
  return !["sway", "sorcery"].includes(ability) && tooNear(reach, at) ? { raise: rise, out: false } : shotAt(reach, at, rise, int(rulesValues().handRange), most);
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
 * What is in effect on someone that takes off a roll: being surprised,
 * whatever else makes their tests harder, and for an attack the cover it is
 * made from, and what a foe's tactics cost one ability. A hero's bands and lack of air are band-watch.mjs's.
 * @param {any} actor
 * @param {Track[]} tracks what an attack hurts; none for another test
 * @param {string} [ability] the key of the one rolled
 * @returns {import("../sheet/how-math.mjs").Row[]}
 */
export function fieldPenalty(actor, tracks, ability = "") {
  const { surprised, harder, harderFor, dazed, climate, cover: behind } = nowOf(actor);
  /** @type {import("../sheet/how-math.mjs").Row[]} */
  const rows = [];
  if (int(surprised)) rows.push({ key: "surprised", n: int(surprised), text: t("IsSurprised", { n: signed(int(surprised)) }) });
  if (int(harder)) rows.push({ key: "harder", n: int(harder), text: t("Harder", { n: signed(int(harder)) }) });
  const tactics = int(harderFor?.[ability]);
  if (tactics) rows.push({ key: "tactics", n: tactics, text: t("Tactics", { n: signed(int(tactics)) }) });
  if (int(dazed) && actor.type !== "pc") rows.push({ key: "dazed", n: int(dazed), text: t("Dazed", { n: signed(int(dazed)) }) });
  if (int(climate) && actor.type !== "pc") rows.push({ key: "climate", n: int(climate), text: t("AsHurt", { n: signed(int(climate)) }) });
  const guard = tracks.length ? altHits(actor.getFlag?.(MODULE_ID, "foe")?.alt) : { n: 0, when: "" };
  if (guard.n) rows.push({ key: "guard", n: guard.n, text: t(guard.when ? "GuardWhen" : "Guard", { n: signed(guard.n), when: guard.when }) });
  const cover = tracks.length ? coverPenalty(behind, tracks) : 0;
  if (cover) rows.push({ key: "ownCover", n: cover, text: t("Covered", { n: cover }) });
  return rows;
}

/**
 * A target's Armor or Grit against one attack: one that pierces ignores some
 * of it.
 * @param {any} target
 * @param {Track} track
 * @param {string[]} tags the attack's
 * @param {string} [ability] the attack's
 */
export const soakAgainst = (target, track, tags, ability) => Math.max(0, statNow(target, SOAK[track], { ability, tags }) - tagNumber(tags, PIERCES[track]));

/**
 * What the fight screen offers to set for the combatant whose card is open:
 * its cover on each track and whether it was surprised.
 * @param {any} combat
 * @param {any} c
 */
export function standing(combat, c) {
  const rules = rulesValues();
  const options = (/** @type {Track} */ track) => {
    const now = int(nowOf(c.actor).cover?.[track]);
    return coverEntries().map(({ n }) => ({ n, label: coverSays(n), on: n === now }));
  };
  return {
    cover: int(rules.coverMost) ? /** @type {Track[]} */ (["health", "morale"]).map((track) => ({ track, label: t(`Cover.${track}`), options: options(track) })) : [],
    surprise: rules.surpriseRaise && int(combat.round) <= 1 ? { on: int(nowOf(c.actor).surprised) > 0 } : null,
  };
}

/**
 * Sets the band between two, here or on the GM's client.
 * @param {{a: string, b: string, n: number}} change
 */
export async function setRange(change) {
  const combat = fight();
  if (!combat) return undefined;
  if (game.user?.isGM) return write(combat, change);
  await relay("field", { ...change, combat: combat.id });

  return undefined;
}

/**
 * Gives someone cover on a track in place of what they had, below 0 for standing in the open; 0 for neither.
 * What a surprise leaves open lasts the first round, as the surprise does (core p. 77).
 * @param {any} actor
 * @param {string|undefined} track
 * @param {number} n
 */
export async function setCover(actor, track, n) {
  const ids = track === "morale" ? ["coverMorale", "exposedMorale"] : ["cover", "exposed"];
  const kind = n ? kindOf(ids[n < 0 ? 1 : 0], Math.abs(n)) : null;
  return swap(actor, ids, kind && n < 0 && int(nowOf(actor).surprised) ? { ...kind, lasts: "round" } : kind);
}

/**
 * Says someone was surprised, for the round, or takes it off.
 * @param {any} actor
 * @param {boolean} on
 */
export const setSurprised = (actor, on) => swap(actor, ["surprised"], on ? kindOf("surprised") : null);

/**
 * @param {any} combat
 * @param {{a: string, b: string, n: number}} change
 */
function write(combat, { a, b, n }) {
  const value = int(n);
  if (combat.combatants.has(a) && combat.combatants.has(b) && value >= 0 && value <= bandNames().length) return inTurn(combat, () => combat.setFlag(MODULE_ID, FLAG, correct(fieldOf(kept(combat)), a, b, value)));

  return undefined;
}

export function registerField() {
  onRelay("field", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const user = game.users?.get(userId);
    const c = combat?.id === data?.combat ? combat?.combatants.get(String(data?.a)) : null;
    // a player sets only what their own combatant stands in
    if (!user || !c?.actor || !(user.isGM || c.actor.testUserPermission(user, "OWNER"))) return undefined;
    return write(combat, { a: String(data.a), b: String(data.b), n: Number(data.n) });
  });
}

/**
 * The fight a player's request is about, where it is the one that is on and the combatant is theirs; null for any other.
 * @param {any} data the request, with the fight's id as `combat`
 * @param {string} id the combatant
 * @param {string} userId who asks
 */
export function askedFor(data, id, userId) {
  const combat = fight();
  const user = game.users?.get(userId);
  const actor = combat?.id === data?.combat ? combat?.combatants.get(id)?.actor : null;
  return user && actor?.testUserPermission(user, "OWNER") ? combat : null;
}

/** The uuids of the actors whose tokens this user has selected. */
export const selectedActors = () => new Set((/** @type {any} */ (globalThis).canvas?.tokens?.controlled ?? []).map((/** @type {any} */ x) => x.actor?.uuid));
