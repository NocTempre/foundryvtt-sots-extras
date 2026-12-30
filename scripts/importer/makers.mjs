/**
 * The steps that bring a hero what no plain update can: each by its name, with
 * plain values, so the importer's report can take one long after the import.
 */
import { giveWeapons } from "../sheet/ability-item.mjs";
import { giveOrigin } from "../sheet/origin.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { MODULE_ID, PROFESSIONS } from "../sheet/pack.mjs";

/** @typedef {[name: keyof typeof MAKERS, ...args: any[]]} Make a step's name and what it is given */

/**
 * The Profession of a name: an imported one, else the sheet's own.
 * @param {string} name
 * @returns {Promise<any>}
 */
async function professionNamed(name) {
  const own = game.packs?.get(`${MODULE_ID}.${PROFESSIONS}`);
  const imported = /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => p.collection.startsWith("world.sots-") && p.collection.endsWith("-professions"));
  for (const pack of /** @type {any[]} */ ([...imported, ...(own ? [own] : [])])) {
    const hit = [...(await pack.getIndex())].find((/** @type {any} */ e) => keyOf(e.name) === keyOf(name));
    if (hit) return pack.getDocument(hit._id);
  }
  return null;
}

const MAKERS = {
  items: (/** @type {any} */ actor, /** @type {any[]} */ list) => actor.createEmbeddedDocuments("Item", list),
  weapons: giveWeapons,
  origin: async (/** @type {any} */ actor, /** @type {string} */ uuid) => {
    const def = await foundry.utils.fromUuid(uuid);
    if (def) await giveOrigin(actor, def, { opens: false });
  },
  /** The Profession of that name, or only the name where the sheet keeps it. */
  profession: async (/** @type {any} */ actor, /** @type {string} */ name) => {
    const def = await professionNamed(name);
    if (def) {
      await giveOrigin(actor, def);
      return;
    }
    const occupation = actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
    if (occupation) await occupation.update({ name });
    else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
  },
};

/** The steps that take a list. */
const LISTS = new Set(["items", "weapons"]);

/**
 * Steps of one kind that follow each other as one, with all their lists hold, so a hero's gear is one save.
 * @param {Make[]} makes
 * @returns {Make[]}
 */
export const together = (makes) => makes.reduce((/** @type {Make[]} */ done, make) => {
  const last = done.at(-1);
  return last?.[0] === make[0] && LISTS.has(make[0]) ? [...done.slice(0, -1), [make[0], [...last[1], ...make[1]]]] : [...done, make];
}, []);

/**
 * @param {any} doc
 * @param {Make} make
 */
export const runMake = (doc, [name, ...args]) => /** @type {(doc: any, ...args: any[]) => Promise<unknown>} */ (MAKERS[name])(doc, ...args);
