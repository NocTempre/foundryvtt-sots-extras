/**
 * What makes one stand firmer for a round. A hero's Investigative point: Armor
 * or Grit of at least the rules' value, or a Threshold raised by the rules'
 * value. A foe's special: its Thresholds raised by the special's own number,
 * or every hit halved. Kept on the actor with the combat and round it was spent in, so it ends when the
 * round does. Only in combat: outside one there is no round to last.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { rulesValues } from "./rules.mjs";
import { withWorn } from "./worn.mjs";

/** The stats a spend can raise, and the rules value each takes. */
export const BOOSTS = /** @type {const} */ ({ armor: "spendSoak", grit: "spendSoak", hitThreshold: "spendThreshold", moraleThreshold: "spendThreshold" });

/** @typedef {keyof typeof BOOSTS} Boost */

const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * The boosts a spend can buy now: those whose rules value is set, in combat.
 * @returns {Boost[]}
 */
export function boostsOffered() {
  const rules = rulesValues();
  if (!game.combat?.started) return [];
  return /** @type {Boost[]} */ (Object.keys(BOOSTS)).filter((k) => typeof rules[BOOSTS[k]] === "number");
}

/**
 * Raises a stat for the rest of this round.
 * @param {any} actor
 * @param {Boost} key
 */
export async function boostForRound(actor, key) {
  if (key in BOOSTS) await keep(actor, { stats: { [key]: true } });
}

/**
 * A special's hold on the round: its Thresholds raised, or its hits halved.
 * @param {any} actor
 * @param {{threshold: number, half: boolean}} round
 */
export async function holdForRound(actor, { threshold, half }) {
  if (threshold || half) await keep(actor, { ...(threshold ? { threshold } : {}), ...(half ? { half } : {}) });
}

/**
 * What an actor has for this round, or null.
 * @param {any} actor
 * @returns {any}
 */
function keptNow(actor) {
  const kept = actor?.getFlag?.(MODULE_ID, "boost");
  const combat = game.combat;
  return kept && combat && kept.combat === combat.id && kept.round === combat.round ? kept : null;
}

/**
 * @param {any} actor
 * @param {{stats?: Record<string, boolean>, threshold?: number, half?: boolean}} more
 */
async function keep(actor, more) {
  const combat = game.combat;
  if (!combat?.started) return;
  // a round gone by left its stats under the same flag: each is written over, not merged into
  const now = keptNow(actor) ?? {};
  const stats = Object.fromEntries(Object.keys(BOOSTS).map((k) => [k, Boolean(now.stats?.[k] || more.stats?.[k])]));
  await actor.setFlag(MODULE_ID, "boost", { combat: combat.id, round: combat.round, stats, threshold: more.threshold ?? now.threshold ?? 0, half: more.half ?? now.half ?? false });
}

/** Whether every hit on an actor is halved this round. */
export const halvedNow = (/** @type {any} */ actor) => keptNow(actor)?.half === true;

/**
 * A stat as it stands this round: the sheet's value with what is worn, raised by any boost
 * bought this round.
 * @param {any} actor
 * @param {string} key a stats key: hitThreshold, moraleThreshold, armor or grit
 * @param {{ability?: string, tags?: string[]}} [attack] the attack it meets, if one does
 * @returns {number}
 */
export function statNow(actor, key, attack) {
  const kept = keptNow(actor);
  const base = withWorn(actor, key, attack) + (key === "hitThreshold" || key === "moraleThreshold" ? num(kept?.threshold) : 0);
  if (!kept?.stats?.[key]) return base;
  const by = rulesValues()[BOOSTS[/** @type {Boost} */ (key)]];
  if (typeof by !== "number") return base;
  return key === "armor" || key === "grit" ? Math.max(base, by) : base + by;
}
