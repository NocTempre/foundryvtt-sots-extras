/**
 * The other shapes a stat block prints for one foe, such as a person and the
 * beast they turn into, as the foe keeps them (rules/foe-forms.mjs). Pure, so
 * the unit tests check it without Foundry.
 */
import { TRACKS } from "../sheet/layout.mjs";
import { hash } from "../hash.mjs";

/** @typedef {import("../rules/foe-forms.mjs").Form} Form */
/** @typedef {import("../rules/foe-forms.mjs").Kept} Kept */

const FOE = "flags.sots-extras.foe.";
const ID = 16;

/** An id Foundry takes, the same at every import. */
export const idFor = (/** @type {string} */ name) => ["a", "b", "c"].map((part) => hash(`${part}.${name}`)).join("").padEnd(ID, "0").slice(0, ID);

/**
 * The parts of an update whose paths start one way, by what comes after.
 * @param {Record<string, any>} update
 * @param {string} path
 */
const under = (update, path) => Object.fromEntries(Object.entries(update).flatMap(([key, v]) => (key.startsWith(path) ? [[key.slice(path.length), v]] : [])));

/**
 * What a form keeps while the foe is in another.
 * @param {Record<string, any>} update the values of the form, by their paths on a foe
 * @param {any[]} items its attacks and specials
 * @param {string} name one of a kind among the world's forms, for the items' ids
 * @returns {Kept}
 */
export function keptFrom(update, items, name) {
  /** @type {Record<string, any>} */
  const alt = {};
  for (const [key, v] of Object.entries(under(update, `${FOE}alt.`))) {
    const [stat, part] = /** @type {[string, string]} */ (key.split("."));
    alt[stat] = { ...alt[stat], [part]: v };
  }
  return {
    stats: under(update, "system.stats."),
    tracks: Object.fromEntries(TRACKS.flatMap(({ key }) => {
      const track = under(update, `system.resources.${key}.`);
      return "max" in track ? [[key, /** @type {import("../rules/form-math.mjs").Track} */ (track)]] : [];
    })),
    pools: update[`${FOE}pools`] ?? [],
    alt,
    perHero: under(update, `${FOE}perHero.`),
    none: under(update, `${FOE}none.`),
    items: items.map((item, i) => ({ ...item, _id: idFor(`${name}.${i}`) })),
  };
}

/**
 * A foe's forms: the one its own numbers are for first, then each of the others.
 * @param {string} id the foe's stamp
 * @param {string} called what the first is called, where the book says
 * @param {{name: string, update: Record<string, any>, items: any[]}[]} others
 * @returns {Form[]}
 */
export const formsFrom = (id, called, others) => [
  { id: idFor(id), name: called },
  ...others.map(({ name, update, items }, i) => ({ id: idFor(`${id}.${i}`), name, kept: keptFrom(update, items, `${id}.${i}`) })),
];
