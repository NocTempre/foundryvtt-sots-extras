/**
 * Spot Frailty: how much of a target's Armor or Grit an attacker ignores. Each
 * rank ignores as much as the rules values say, on the track picked with the
 * first rank and on both from the rank the values name. A point lends it to an
 * ally against one foe: a temporary effect that names that foe.
 */
import { roleOf } from "../sheet/abilities.mjs";
import { abilityOf } from "../sheet/ability-groups.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ignores } from "./frailty-math.mjs";
import { nowOf } from "./effects.mjs";
import { nameOf, rankOf } from "./ranks.mjs";
import { rulesValues } from "./rules.mjs";
import { fight } from "./field.mjs";
import { isFoe } from "./sides.mjs";
import { int } from "../numbers.mjs";

/** @typedef {"health"|"morale"} Track */

const KEY = "spot-frailty";

/** What a foe is told apart by in an effect: its token's id where it is one of several alike. */
export const foeId = (/** @type {any} */ actor) => String(actor?.token?.id ?? actor?.id ?? "");

/**
 * What a hero's ranks ignore on each track.
 * @param {any} actor
 * @returns {Record<Track, number>}
 */
export const ignoredBy = (actor) => ignores(rankOf(actor, KEY), roleOf(abilityOf(actor, KEY), MODULE_ID).track, { each: int(rulesValues().frailtyRank), both: int(rulesValues().frailtyBoth) });

/** Whether an ability is the one these rules are for, by its key. */
export const isFrailty = (/** @type {string} */ key) => key === KEY;

/**
 * How much of a target's Armor or Grit an attacker ignores: their own ranks, or what an ally lent them against it, whichever is more.
 * @param {any} attacker
 * @param {any} target
 * @param {Track} track
 * @returns {{n: number, name: string}} name: what it comes from
 */
export function frailtyOf(attacker, target, track) {
  const own = attacker?.type === "pc" ? ignoredBy(attacker)[track] : 0;
  const lent = int(nowOf(attacker).frailty?.[track]?.[foeId(target)]);
  return { n: Math.max(own, lent), name: own || abilityOf(attacker, KEY) ? nameOf(attacker, KEY) : (game.i18n?.localize("SOTS-EXTRAS.Effects.frailty") ?? "") };
}

/**
 * The foes a point may be spent against: those in the fight, or on the scene while there is none; the one targeted first.
 * @returns {{id: string, uuid: string, name: string}[]}
 */
export function foesHere() {
  const targeted = new Set([...(/** @type {any} */ (game.user)?.targets ?? [])].map((t) => foeId(t.actor)));
  const inFight = (fight()?.turns ?? []).filter((/** @type {any} */ c) => c.actor && c.visible && !c.isDefeated && isFoe(c)).map((/** @type {any} */ c) => ({ id: foeId(c.actor), uuid: String(c.actor.uuid), name: String(c.name) }));
  const placed = () => /** @type {any[]} */ (/** @type {any} */ (globalThis).canvas?.tokens?.placeables ?? []).filter((t) => t.actor?.type === "npc" && t.visible).map((t) => ({ id: foeId(t.actor), uuid: String(t.actor.uuid), name: String(t.document.name) }));
  return (inFight.length ? inFight : placed()).sort((/** @type {any} */ a, /** @type {any} */ b) => Number(targeted.has(b.id)) - Number(targeted.has(a.id)));
}
