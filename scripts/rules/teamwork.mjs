/**
 * Attacks that reach past one foe. Teamwork: an attack made for an ally does
 * no damage of its own; its dice wait for that ally's next attack on the same
 * foe, until the next round ends, and are lost if it misses. They are kept on
 * the combat, so they end with the fight. Extra foes: those near enough to
 * the first, and no harder to hit, that one strong attack may also strike.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { lacksTrack } from "../sheet/layout.mjs";
import { onRelay, relay } from "../relay.mjs";
import { aidLasts } from "./fight-math.mjs";
import { askedFor, bandNames, combatantOf, fight, thresholdAgainst } from "./field.mjs";
import { within } from "./range-math.mjs";
import { aroundOf, rangesOf } from "./range-moves.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe } from "./sides.mjs";
import { int } from "../numbers.mjs";
import { removal } from "../sheet/writes.mjs";

const FLAG = "aid";

/** @typedef {{by: string, to: string, against: string, dice: number, round: number}} Aid by: the helper's name; to and against: combatants */

/** @returns {Record<string, Aid>} */
const kept = (/** @type {any} */ combat) => combat?.getFlag(MODULE_ID, FLAG) ?? {};

/**
 * The allies an attacker may make a teamwork attack for, once the rules say what one gives.
 * @param {any} actor
 * @returns {{id: string, name: string}[]}
 */
export function alliesOf(actor) {
  const us = combatantOf(actor);
  if (!us || int(rulesValues().teamDice) < 1) return [];
  return fight().turns.filter((/** @type {any} */ c) => c.id !== us.id && c.visible && !c.isDefeated && c.actor && isFoe(c) === isFoe(us)).map((/** @type {any} */ c) => ({ id: String(c.id), name: String(c.name) }));
}

/**
 * The help waiting for an actor's next attack: on one foe, or on any.
 * @param {any} actor
 * @param {any} [target]
 * @returns {(Aid & {id: string, foe: string})[]}
 */
export function aidFor(actor, target) {
  const combat = fight();
  const [us, them] = [combatantOf(actor), target ? combatantOf(target) : null];
  if (!us || (target && !them)) return [];
  return Object.entries(kept(combat))
    .filter(([, a]) => a && a.to === us.id && (!them || a.against === them.id) && aidLasts(a.round, int(combat.round)))
    .map(([id, a]) => ({ id, ...a, foe: String(combat.combatants.get(a.against)?.name ?? "") }));
}

/**
 * Hands an ally the dice of a teamwork attack, here or on the GM's client.
 * @param {any} actor the helper
 * @param {string} to the ally's combatant
 * @param {any} target the foe
 * @param {number} dice
 */
export async function giveAid(actor, to, target, dice) {
  const [us, them] = [combatantOf(actor), combatantOf(target)];
  if (us && them && dice > 0) await ask({ kind: "give", who: us.id, to, against: them.id, dice });
}

/**
 * Takes help off the fight once its attack is made, whether or not it hit.
 * @param {any} actor the one it was given to
 * @param {string[]} ids
 */
export async function spendAid(actor, ids) {
  const us = combatantOf(actor);
  if (us && ids.length) await ask({ kind: "spend", who: us.id, ids });
}

/**
 * The GM sets the dice a piece of help holds; none takes it away.
 * @param {any} c whose it is
 * @param {string} id
 * @param {number} dice
 */
export async function setAid(c, id, dice) {
  if (game.user?.isGM) await write(fight(), { kind: int(dice) > 0 ? "set" : "spend", who: c.id, id, ids: [id], dice });
}

/** @param {any} data */
async function ask(data) {
  const combat = fight();
  if (game.user?.isGM) {
    await write(combat, data);
    return;
  }
  await relay("aid", { ...data, combat: combat.id });
}

/**
 * @param {any} combat
 * @param {any} data
 */
async function write(combat, data) {
  const who = combat?.combatants.get(String(data.who));
  if (!who) return;
  if (data.kind === "give") {
    if (!combat.combatants.has(String(data.to)) || !combat.combatants.has(String(data.against))) return;
    await combat.setFlag(MODULE_ID, FLAG, { [foundry.utils.randomID()]: { by: String(who.name), to: String(data.to), against: String(data.against), dice: Math.max(1, int(data.dice)), round: int(combat.round) } });
    return;
  }
  if (data.kind === "set" && kept(combat)[data.id] && int(data.dice) > 0) {
    await combat.setFlag(MODULE_ID, FLAG, { [data.id]: { dice: int(data.dice) } });
    return;
  }
  const gone = (Array.isArray(data.ids) ? data.ids.map(String) : []).filter((/** @type {string} */ id) => kept(combat)[id]?.to === who.id);
  if (gone.length) await combat.update(Object.fromEntries(gone.map((/** @type {string} */ id) => [`flags.${MODULE_ID}.${FLAG}.${id}`, removal()])));
}

/**
 * The foes one attack may also strike: on the other side, in the scene, near
 * enough to the first one struck, however far from the attacker, and with a
 * Threshold no higher. How far two foes are from each other is never set, so
 * those the maps only allow are said to be so, for the attacker to decide.
 * @param {any} attacker
 * @param {"health"|"morale"} track
 * @param {{ability: string, reach: number[], most?: number}} shot
 * @param {{actor: any, threshold: number}} first the one struck first, and the Threshold the attack met
 * @param {string[]} struck the uuids of the tokens the card has already
 * @returns {{uuid: string, name: string, maybe: boolean}[]}
 */
export function alsoNear(attacker, track, shot, first, struck) {
  const combat = fight();
  const [us, them] = [combatantOf(attacker), combatantOf(first.actor)];
  if (!us || !them) return [];
  const far = bandNames().length ? int(rulesValues().cleaveRange) : 0;
  const [field, around] = [rangesOf(combat), aroundOf(combat)];
  // how far off the attacker is makes either harder to hit, and says nothing of how hard one is beside the other
  const met = (/** @type {any} */ actor) => thresholdAgainst(actor, track, attacker, shot);
  const raised = (/** @type {ReturnType<typeof met>} */ m) => m.rows.find((r) => r.key === "range")?.n ?? 0;
  const most = first.threshold - raised(met(first.actor));
  return combat.turns
    .filter((/** @type {any} */ c) => c.actor && c.token && c.visible && !c.isDefeated && !lacksTrack(c.actor, track) && isFoe(c) !== isFoe(us) && !struck.includes(String(c.token.uuid)) && met(c.actor).total - raised(met(c.actor)) <= most)
    .map((/** @type {any} */ c) => ({ uuid: String(c.token.uuid), name: String(c.name), at: far ? within(field, around, String(them.id), String(c.id), far) : "near" }))
    .filter((/** @type {any} */ x) => x.at !== "no")
    .map((/** @type {any} */ { uuid, name, at }) => ({ uuid, name, maybe: at === "maybe" }));
}

export function registerTeamwork() {
  onRelay("aid", (/** @type {any} */ data, /** @type {string} */ userId) => {
    // a player helps, and is helped, only as their own hero
    const combat = askedFor(data, String(data?.who), userId);
    if (!combat) return undefined;
    return write(combat, { ...data, kind: data.kind === "give" ? "give" : "spend" });
  });
}
