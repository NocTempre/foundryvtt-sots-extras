/**
 * A bonded animal (core p. 32): a Non-Player Character with the "bond" effect
 * on it, which names its hero. It stands with the heroes, the hero's players
 * may act for it, its attacks may spend the hero's Warfare, and the effect's
 * number is its Damage Modifier. All of it ends with the effect.
 */
import { abilityKey } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { NOW } from "./effect-math.mjs";
import { effectsOn, nowOf } from "./effects.mjs";
import { int } from "../numbers.mjs";

/** The stat a bond changes. */
export const BOND = "bond";

const bonds = (/** @type {any} */ effect) => effect.system?.changes?.some((/** @type {any} */ c) => c.key === `${NOW}.${BOND}`);
const heroIn = (/** @type {any} */ effect) => String(effect.getFlag(MODULE_ID, "from") ?? "");

/**
 * Whom an animal is bonded to.
 * @param {any} actor
 * @returns {{n: number, hero: any, warfare: any}|null} n: its Damage Modifier; warfare: the hero's ability it attacks with
 */
export function bondOf(actor) {
  const effect = actor?.type === "npc" ? effectsOn(actor).find(bonds) : null;
  const hero = effect ? /** @type {any} */ (foundry.utils.fromUuidSync(heroIn(effect), { strict: false })) : null;
  return hero ? { n: int(nowOf(actor)[BOND]), hero, warfare: hero.items.find((/** @type {any} */ i) => abilityKey(i, MODULE_ID) === "warfare") ?? null } : null;
}

/** The animals a hero of this user may bond with: any Non-Player Character the GM lets them see. */
export const animals = () => /** @type {any[]} */ (game.actors?.filter((/** @type {any} */ a) => a.type === "npc" && a.testUserPermission(game.user, "LIMITED")) ?? []).sort((a, b) => a.name.localeCompare(b.name));

/** Everyone who may have a bond of their own: each Non-Player Character, and each token that is a copy of one with effects of its own. */
const everyone = () => [
  ...(game.actors?.filter((/** @type {any} */ a) => a.type === "npc") ?? []),
  ...[...(game.scenes ?? [])].flatMap((/** @type {any} */ s) => [...s.tokens]).filter((/** @type {any} */ x) => !x.actorLink && x.delta?._source?.effects?.length).map((/** @type {any} */ x) => x.actor).filter(Boolean),
];

/**
 * The bonds these heroes have, whole, for an Undo.
 * @param {any[]} heroes
 * @returns {import("./undo.mjs").Ended[]}
 */
export function bondsOf(heroes) {
  const ids = new Set(heroes.map((h) => String(h.uuid)));
  // a copy shows its own actor's effects too: each is counted where it is kept
  return everyone().flatMap((a) => effectsOn(a).filter((e) => bonds(e) && ids.has(heroIn(e)) && (!a.token || a.token.delta._source.effects.some((/** @type {any} */ x) => x._id === e.id))).map((e) => ({ on: String(a.uuid), data: e.toObject() })));
}

/**
 * Ends bonds.
 * @param {import("./undo.mjs").Ended[]} list
 */
export async function endBonds(list) {
  for (const { on, data } of list) await /** @type {any} */ (foundry.utils.fromUuidSync(on, { strict: false }))?.effects.get(data._id)?.delete();
}

/** Writes who may act for an actor; the whole list, so one taken out is gone. */
const allow = (/** @type {any} */ actor, /** @type {Record<string, number>} */ ownership) => actor.update({ ownership }, { recursive: false, diff: false });

/** The hero's players act for the animal; what each could do before is kept on the bond. */
const lend = (/** @type {any} */ effect) => inTurn(effect.parent, async () => {
  const actor = effect.parent;
  const hero = /** @type {any} */ (foundry.utils.fromUuidSync(heroIn(effect), { strict: false }));
  if (!hero || !actor.effects.has(effect.id)) return;
  const { OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const lent = Object.fromEntries((/** @type {any[]} */ (game.users?.contents ?? [])).filter((/** @type {any} */ u) => !u.isGM && hero.testUserPermission(u, "OWNER") && !actor.testUserPermission(u, "OWNER")).map((/** @type {any} */ u) => [u.id, actor.ownership[u.id] ?? null]));
  await effect.setFlag(MODULE_ID, "lent", lent);
  if (Object.keys(lent).length) await allow(actor, { ...actor.ownership, ...Object.fromEntries(Object.keys(lent).map((id) => [id, OWNER])) });
});

/** The bond is over: each of them may do what they could before it. */
const takeBack = (/** @type {any} */ effect) => inTurn(effect.parent, async () => {
  const actor = effect.parent;
  const lent = /** @type {Record<string, number|null>} */ (effect.getFlag(MODULE_ID, "lent") ?? {});
  const { OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  // one the GM changed since stays as the GM has it
  const mine = Object.entries(lent).filter(([id]) => actor.ownership[id] === OWNER);
  if (!mine.length) return;
  const ownership = { ...actor.ownership };
  for (const [id, was] of mine) {
    if (was === null) Reflect.deleteProperty(ownership, id);
    else ownership[id] = was;
  }
  await allow(actor, ownership);
});

export function registerBond() {
  const mine = (/** @type {any} */ effect) => effect.parent?.type === "npc" && bonds(effect) && game.users?.activeGM?.isSelf;
  Hooks.on("createActiveEffect", (/** @type {any} */ effect) => {
    if (mine(effect)) void lend(effect);
  });
  Hooks.on("deleteActiveEffect", (/** @type {any} */ effect) => {
    if (mine(effect)) void takeBack(effect);
  });
}
