/**
 * The ready-made heroes a book or an article brings: each source's stand in a
 * world compendium of their own, for the GM to drag in those who are played.
 * What names one by the id it has there means whoever was dragged in from it.
 */
import { MODULE_ID } from "./pack.mjs";

const NAMED = /^world\.sots-.+-heroes$/u;
const stampOf = (/** @type {any} */ x) => String(x.flags?.[MODULE_ID]?.import?.id ?? "");

/** The name of the compendium a source's heroes go in. */
export const heroPackName = (/** @type {string} */ book) => `sots-${book}-heroes`;

/**
 * A compendium's heroes; Foundry forgets them after a while, and only then are they fetched again.
 * @param {any} pack
 * @returns {Promise<any[]>}
 */
export const heroesIn = async (pack) => (pack.size < pack.index.size ? await pack.getDocuments() : pack.contents).filter((/** @type {any} */ a) => a.type === "pc");

const packs = () => /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => p.documentName === "Actor" && NAMED.test(p.collection));

/**
 * The ready-made heroes this user may see, by name: those of the compendiums, and any an older import put in the world.
 * @returns {Promise<any[]>}
 */
export async function readyHeroes() {
  const stored = (await Promise.all(packs().filter((p) => p.visible).map(heroesIn))).flat();
  const there = new Set(stored.map(stampOf));
  const own = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.visible && stampOf(a) && !there.has(stampOf(a)));
  return [...stored, ...own].sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));
}

/**
 * Every hero a source brought, in the world and in its compendium, by the entry each is of; one of the compendium goes before one dragged in from it.
 * @param {string} book
 * @returns {Promise<Map<string, any>>}
 */
export async function importedHeroes(book) {
  const pack = /** @type {any} */ (game.packs?.get(`world.${heroPackName(book)}`));
  const own = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.getFlag(MODULE_ID, "import")?.book === book);
  return new Map([...own, ...(pack ? await heroesIn(pack) : [])].map((a) => [stampOf(a), a]));
}

/** The compendium entry a world hero was dragged in from, by its id; "" for any other. */
const cameFrom = (/** @type {any} */ actor) => foundry.utils.parseUuid(actor._stats?.compendiumSource ?? "")?.id ?? "";

/** Whether an id means this hero: its own, or the compendium entry's it was dragged in from. */
export const isMeant = (/** @type {any} */ actor, /** @type {string} */ id) => actor.id === id || (actor.type === "pc" && cameFrom(actor) === id);

/**
 * The world's heroes an id means; the id itself while nobody has dragged that one in.
 * @param {string} id
 * @returns {string[]}
 */
export function heroesFor(id) {
  const found = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => isMeant(a, id)).map((a) => String(a.id));
  return found.length ? found : [id];
}

/** The name of a ready-made hero nobody has dragged in yet, by its id. */
export const readyName = (/** @type {string} */ id) => /** @type {string|undefined} */ (packs().map((p) => p.index.get(id)?.name).find(Boolean));
