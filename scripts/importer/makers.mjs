/**
 * The steps that bring a hero what no plain update can: each by its name, with
 * plain values, so the importer's report can take one long after the import.
 */
import { giveWeapons } from "../sheet/ability-item.mjs";
import { giveOrigin } from "../sheet/origin.mjs";
import { keyOf } from "../sheet/layout.mjs";

/** @typedef {[name: keyof typeof MAKERS, ...args: any[]]} Make a step's name and what it is given */

/**
 * The Profession an import brought in under a name.
 * @param {string} name
 * @returns {Promise<any>}
 */
async function professionNamed(name) {
  for (const pack of /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => p.collection.startsWith("world.sots-") && p.collection.endsWith("-professions"))) {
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
    if (def) await giveOrigin(actor, def);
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

/**
 * @param {any} doc
 * @param {Make} make
 */
export const runMake = (doc, [name, ...args]) => /** @type {(doc: any, ...args: any[]) => Promise<unknown>} */ (MAKERS[name])(doc, ...args);
