/**
 * Attacks that reach past one foe. Teamwork: an attack made for an ally does
 * no damage of its own; its dice wait for that ally's next attack on the same
 * foe, until the next round ends, and are lost if it misses. They are kept on
 * the combat, so they end with the fight. Extra foes: those near enough, and
 * no harder to hit than the first, that one strong attack may also strike.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { onRelay, relay } from "../relay.mjs";
import { aidLasts, bandBetween } from "./fight-math.mjs";
import { combatantOf, fight, thresholdAgainst } from "./field.mjs";
import { rulesValues } from "./rules.mjs";

const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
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
  return fight().turns.filter((/** @type {any} */ c) => c.id !== us.id && c.visible && !c.isDefeated && c.actor?.type === actor.type).map((/** @type {any} */ c) => ({ id: String(c.id), name: String(c.name) }));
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
  if (game.user?.isGM) return write(combat, data);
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
  if (data.kind === "set" && kept(combat)[data.id] && int(data.dice) > 0) return void (await combat.setFlag(MODULE_ID, FLAG, { [data.id]: { dice: int(data.dice) } }));
  const gone = (Array.isArray(data.ids) ? data.ids.map(String) : []).filter((/** @type {string} */ id) => kept(combat)[id]?.to === who.id);
  const drop = () => new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();
  if (gone.length) await combat.update(Object.fromEntries(gone.map((/** @type {string} */ id) => [`flags.${MODULE_ID}.${FLAG}.${id}`, drop()])));
}

/**
 * The foes one attack may also strike: on the other side, in the scene, near
 * enough, and with a Threshold no higher than the first one's.
 * @param {any} attacker
 * @param {"health"|"morale"} track
 * @param {{ability: string, reach: number[]}} shot
 * @param {number} threshold the first foe's
 * @param {string[]} struck the uuids of the tokens the card has already
 * @returns {{uuid: string, name: string, met: {total: number, parts: string[]}}[]}
 */
export function alsoNear(attacker, track, shot, threshold, struck) {
  const combat = fight();
  const us = combatantOf(attacker);
  if (!us) return [];
  const far = int(rulesValues().cleaveRange);
  const ranges = combat.getFlag(MODULE_ID, "field")?.ranges;
  return combat.turns
    .filter((/** @type {any} */ c) => c.actor && c.token && c.visible && !c.isDefeated && c.actor.type !== attacker.type && !struck.includes(String(c.token.uuid)) && (!far || bandBetween(ranges, us.id, c.id) <= far))
    .map((/** @type {any} */ c) => ({ uuid: String(c.token.uuid), name: String(c.name), met: thresholdAgainst(c.actor, track, attacker, shot) }))
    .filter((/** @type {any} */ x) => !x.met.out && x.met.total <= threshold);
}

export function registerTeamwork() {
  onRelay("aid", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const user = game.users?.get(userId);
    const actor = combat?.id === data?.combat ? combat?.combatants.get(String(data?.who))?.actor : null;
    // a player helps, and is helped, only as their own hero
    if (!user || !actor?.testUserPermission(user, "OWNER")) return;
    return write(combat, { ...data, kind: data.kind === "give" ? "give" : "spend" });
  });
}
