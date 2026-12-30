/**
 * How each fight of an adventure stood before it began, kept on its Scene
 * (`flags.sots-extras.stood`): its name, whoever was saved in it and their
 * tokens. What a fight does to them, down to the tokens of the fallen, can so
 * be taken back when the adventure is reset, without the book it came from.
 * A fight begun before the module kept this is only marked (`refight`) for the
 * next import to bring again.
 */
import { deleteFights } from "../rules/fight-delete.mjs";
import { JOINED } from "../rules/muster.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";

/** @typedef {{id: string, combat: any, combatants: any[], tokens: any[]}} Stood */

const STOOD = "stood";
const AGAIN = "refight";

const stoodOn = (/** @type {any} */ scene) => /** @type {Stood[]} */ (scene.getFlag(MODULE_ID, STOOD) ?? []);
const importId = (/** @type {any} */ doc) => String(doc.getFlag(MODULE_ID, "import")?.id ?? "");
const fightsOn = (/** @type {any} */ scene) => /** @type {any[]} */ (game.combats?.contents ?? []).filter((c) => c.scene === scene);
const hasBegun = (/** @type {any} */ combat) => combat.started || Boolean(combat.getFlag(MODULE_ID, "begun"));

/** The fights an import should bring again though the scene has had them, by their import ids. */
export const againOn = (/** @type {any} */ scene) => new Set(/** @type {string[]} */ (scene.getFlag(MODULE_ID, AGAIN) ?? []));

/** Notes that an import brought them. */
export const broughtAgain = (/** @type {any} */ scene) => (scene.getFlag(MODULE_ID, AGAIN) ? scene.update({ [`flags.${MODULE_ID}.${AGAIN}`]: removal() }) : undefined);

/** Keeps how a fight stands, as its first round is about to start. */
function keep(/** @type {any} */ combat) {
  const { scene } = combat;
  if (!scene?.getFlag(MODULE_ID, "adventure")) return;
  const { combatants, ...data } = combat.toObject();
  // the heroes join as it begins, whoever they are by then
  const saved = combatants.filter((/** @type {any} */ c) => c.sceneId === scene.id && scene.tokens.has(c.tokenId) && /** @type {any} */ (game.actors?.get(c.actorId))?.type !== "pc");
  if (!saved.length) return;
  const tokens = saved.map((/** @type {any} */ c) => scene.tokens.get(c.tokenId).toObject());
  const stood = { id: String(combat.id), combat: { ...data, active: false }, combatants: saved, tokens };
  void inTurn(scene, () => scene.setFlag(MODULE_ID, STOOD, [...stoodOn(scene).filter((s) => s.id !== stood.id), stood]));
}

/** The import's fights a scene had that are neither in the world nor kept. */
function lostOn(/** @type {any} */ scene) {
  const there = new Set([...fightsOn(scene).filter((c) => !hasBegun(c)).map(importId), ...stoodOn(scene).map((s) => String(s.combat.flags?.[MODULE_ID]?.import?.id ?? "")), ...againOn(scene)]);
  return /** @type {string[]} */ (scene.getFlag(MODULE_ID, "fights") ?? []).filter((id) => !there.has(id));
}

/**
 * What a reset would do to a scene's fights.
 * @param {any} scene
 * @returns {{again: number, lost: number, over: number}} again: set up as they stood; lost: brought again only by an import; over: made by hand and under way from before this was kept, which only end
 */
export function fightsPlayed(scene) {
  const kept = new Set(stoodOn(scene).map((s) => s.id));
  return { again: kept.size, lost: lostOn(scene).length, over: fightsOn(scene).filter((c) => hasBegun(c) && !kept.has(c.id) && !importId(c)).length };
}

/** Sets one fight up as it stood; a foe deleted from the world since stays out of it. */
async function setUp(/** @type {any} */ scene, /** @type {Stood} */ { combat, combatants, tokens }) {
  const there = tokens.filter((x) => game.actors?.has(x.actorId));
  const ids = new Set(there.map((x) => x._id));
  await scene.createEmbeddedDocuments("Token", there, { keepId: true });
  const made = await /** @type {any} */ (CONFIG).Combat.documentClass.create(combat, { keepId: true });
  // added to the fight, not made with it, as they first were (fights.mjs)
  await made.createEmbeddedDocuments("Combatant", combatants.filter((c) => ids.has(c.tokenId)), { keepId: true });
}

/**
 * Takes back every fight of a scene that has begun.
 * @param {any} scene
 */
export async function resetFights(scene) {
  const stood = stoodOn(scene);
  const lost = lostOn(scene);
  await deleteFights(fightsOn(scene).filter(hasBegun));
  const own = new Set(stood.flatMap((s) => s.tokens.map((x) => String(x._id))));
  const books = new Set([...lost, ...stood.map((s) => String(s.combat.flags?.[MODULE_ID]?.import?.id ?? ""))].filter(Boolean));
  const fought = new Set(stood.map((s) => s.id));
  // those one token became as the fight began say which it was, and the heroes it put in the scene which fight
  const gone = scene.tokens.filter((/** @type {any} */ x) => own.has(x.id) || own.has(String(x.getFlag(MODULE_ID, "from"))) || books.has(importId(x)) || fought.has(String(x.getFlag(MODULE_ID, JOINED)))).map((/** @type {any} */ x) => x.id);
  if (gone.length) await scene.deleteEmbeddedDocuments("Token", gone);
  for (const fight of stood) await setUp(scene, fight);
  if (stood.length || lost.length) await scene.update({ [`flags.${MODULE_ID}.${STOOD}`]: removal(), ...(lost.length ? { [`flags.${MODULE_ID}.${AGAIN}`]: [...againOn(scene), ...lost] } : {}) });
}

export function registerFightKept() {
  Hooks.on("preUpdateCombat", (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (changes.round === 1 && game.user?.isGM && !hasBegun(combat)) keep(combat);
  });
}
