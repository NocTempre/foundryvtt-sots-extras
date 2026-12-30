/**
 * Who is in a scene, besides the heroes: whoever has a token on it, and no
 * list beside that. One person is one card however many tokens they have.
 * Hidden tokens are people the players do not see yet. The heroes are the
 * party's (party.mjs), less those taken out of the scene.
 */
import { heroesHere } from "../party.mjs";
import { countFor, freeSquares, MANY } from "../rules/muster-math.mjs";
import { isHostile } from "../rules/sides.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { moved } from "./who-math.mjs";

/** The token's place on the bar. */
const PLACE = "place";
/** Whom an import put in a scene already, by uuid: one the GM took out does not come back. */
const BROUGHT = "brought";

/** Squares in a row of tokens put down together, and the first one's column and row. */
const ROW = { x: 2, wide: 10 };
const TOP = 2;

/** @typedef {{id: string, uuid: string, actor: any, name: string, tokens: any[], hidden: boolean, foe: boolean, many: number}} Person */

/**
 * Free places on a scene for so many more tokens.
 * @param {any} scene
 * @param {number} n
 * @param {number} [from] the row to look from; by default the second one under every token there
 * @param {{x: number, y: number}[]} [others] tokens about to stand on it as well
 * @returns {{x: number, y: number}[]} in pixels
 */
export function placesOn(scene, n, from, others = []) {
  const size = Number(scene.grid?.size) || 100;
  const taken = [...scene.tokens, ...others].map((/** @type {any} */ x) => ({ x: Math.floor(x.x / size), y: Math.floor(x.y / size) }));
  const y = from ?? (taken.length ? Math.max(...taken.map((/** @type {any} */ c) => c.y)) + 2 : 2);
  return freeSquares(taken, n, { ...ROW, y }).map((c) => ({ x: c.x * size, y: c.y * size }));
}

/**
 * Everyone in a scene but the heroes, in the order of its bar.
 * @param {any} scene
 * @param {boolean} [gm] whether the hidden count too; the players' bar leaves them out
 * @returns {Person[]}
 */
export function peopleIn(scene, gm = true) {
  /** @type {Map<string, any[]>} */
  const by = new Map();
  for (const token of /** @type {any[]} */ (scene?.tokens?.contents ?? [])) {
    const actor = game.actors?.get(token.actorId);
    if (actor && (gm || !token.hidden) && !["pc", "party"].includes(String(actor.type))) by.set(actor.id, [...(by.get(actor.id) ?? []), token]);
  }
  const heroes = heroesHere(scene).length;
  const placeOf = (/** @type {any[]} */ tokens) => Math.min(...tokens.map((x) => Number(x.getFlag(MODULE_ID, PLACE) ?? Infinity)));
  const cards = [...by].map(([id, tokens]) => {
    const actor = /** @type {{uuid: string, name: string}} */ (game.actors?.get(id));
    const names = new Set(tokens.map((x) => /** @type {string} */ (x.name)));
    return {
      place: placeOf(tokens),
      id,
      uuid: actor.uuid,
      actor,
      // as the players read it on the token; the sort's own name where its tokens differ
      name: names.size === 1 ? [...names].join("") : actor.name,
      tokens,
      hidden: tokens.every((x) => x.hidden),
      foe: tokens.some(isHostile),
      many: tokens.map((x) => countFor(x.getFlag(MODULE_ID, MANY), heroes)).reduce((/** @type {number} */ a, b) => a + b, 0),
    };
  });
  // those never moved stay in the order they came, after those who were
  return cards.map((c, i) => ({ c, i })).sort((a, b) => (a.c.place === b.c.place ? a.i - b.i : a.c.place - b.c.place)).map(({ c: { place, ...c } }) => c);
}

/**
 * Puts people in a scene, each with a token the players do not see yet.
 * @param {any} scene
 * @param {any[]} actors
 * @param {object} [data] more of their tokens' data
 */
export async function bringIn(scene, actors, data = {}) {
  const at = placesOn(scene, actors.length, TOP);
  const tokens = await Promise.all(actors.map(async (a, i) => (await a.getTokenDocument({ ...at[i], hidden: true, ...data })).toObject()));
  if (tokens.length) await scene.createEmbeddedDocuments("Token", tokens);
}

/**
 * Takes someone out of a scene: their tokens there, and their place in its fights. Their actor stays.
 * @param {any} scene
 * @param {string} id the actor's
 */
export async function takeOut(scene, id) {
  const tokens = scene.tokens.filter((/** @type {any} */ x) => x.actorId === id).map((/** @type {any} */ x) => x.id);
  for (const combat of /** @type {any[]} */ (game.combats?.contents ?? [])) {
    const out = combat.combatants.filter((/** @type {any} */ c) => c.sceneId === scene.id && tokens.includes(c.tokenId)).map((/** @type {any} */ c) => c.id);
    if (out.length) await combat.deleteEmbeddedDocuments("Combatant", out);
  }
  if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens);
}

/**
 * Shows someone to the players, or hides them: all of their tokens in the scene.
 * @param {any} scene
 * @param {string} id the actor's
 * @param {boolean} hidden
 */
export async function setHidden(scene, id, hidden) {
  const changes = scene.tokens.filter((/** @type {any} */ x) => x.actorId === id && x.hidden !== hidden).map((/** @type {any} */ x) => ({ _id: x.id, hidden }));
  if (changes.length) await scene.updateEmbeddedDocuments("Token", changes);
}

/**
 * Moves someone along the scene's bar.
 * @param {any} scene
 * @param {string} id the actor's
 * @param {string} before whom they go before; nobody puts them last
 */
export async function moveTo(scene, id, before) {
  const people = peopleIn(scene);
  const order = moved(people.map((p) => p.id), id, before);
  await scene.updateEmbeddedDocuments("Token", people.flatMap((p) => p.tokens.map((x) => ({ _id: x.id, [`flags.${MODULE_ID}.${PLACE}`]: order.indexOf(p.id) }))));
}

/**
 * The people and foes a book puts in its scenes, each once: whoever has a
 * token there, as those of its fights do, or was put there by an import
 * before, is left as the GM has them.
 * @param {{scene: any, cast: string[], foes: string[]}[]} list
 */
export async function writePeople(list) {
  for (const { scene, cast, foes } of list) {
    const had = new Set(/** @type {string[]} */ (scene.getFlag(MODULE_ID, BROUGHT) ?? []));
    const owed = (/** @type {string[]} */ uuids) => [...new Set(uuids)].filter((u) => !had.has(u)).map((u) => /** @type {any} */ (foundry.utils.fromUuidSync(u, { strict: false }))).filter((a) => a && !scene.tokens.some((/** @type {any} */ x) => x.actorId === a.id));
    await bringIn(scene, owed(foes));
    // someone the book only names stands on neither side
    await bringIn(scene, owed(cast), { disposition: CONST.TOKEN_DISPOSITIONS.NEUTRAL });
    const all = [...new Set([...had, ...foes, ...cast])];
    if (all.length > had.size) await scene.setFlag(MODULE_ID, BROUGHT, all);
  }
}
