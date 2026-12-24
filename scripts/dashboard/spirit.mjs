/**
 * The spirit world on the scene screen: which heroes are there, and which only
 * see it. Each is a temporary effect on the hero (rules/effects.mjs), so its
 * length is the GM's to change and either ends with it. A hero who is there
 * shows it by their portrait's frame, never by a token beside it as well.
 */
import { partyHeroes } from "../party.mjs";
import { fixedId } from "../rules/effect-math.mjs";
import { endOf, kindOf, onNow, putOn, swap } from "../rules/effects.mjs";

/** The effect of being in the spirit world, and the one of seeing it from outside, by their keys in the effects table. */
const THERE = "spirit";
const SEES = "spiritSeen";

/** The id the effect of being there has on every hero. */
export const THERE_ID = fixedId(THERE);

const on = (/** @type {any} */ actor, /** @type {string} */ key) => Boolean(onNow(actor, key)?.active);

/** Whether a hero is in the spirit world. */
export const isThere = (/** @type {any} */ actor) => on(actor, THERE);

/** How long a hero stays there, in words, or "" for one who is not there. */
export const staysFor = (/** @type {any} */ actor) => (isThere(actor) ? endOf(onNow(actor, THERE)) : "");

/** Whether every hero at the table is. */
export const allThere = () => partyHeroes().length > 0 && partyHeroes().every(isThere);

/**
 * How a seat looks at the scene: through a hero, or for a GM who looks through none, as the whole table.
 * @param {any} hero
 * @returns {{seen: boolean, across: boolean}} seen: the scene takes the spirit world's look; across: the seat's own side is the spirit world's
 */
export function lookOf(hero) {
  const across = hero ? isThere(hero) : Boolean(game.user?.isGM) && allThere();
  return { seen: across || on(hero, SEES), across };
}

/**
 * Takes heroes into the spirit world, or brings them back.
 * @param {any[]} heroes
 * @param {boolean} go
 */
export async function crossOver(heroes, go) {
  const ready = kindOf(THERE);
  if (go && !ready) return;
  await Promise.all(heroes.filter((a) => isThere(a) !== go).map(async (a) => { await (go && ready ? putOn(a, ready) : swap(a, [THERE])); }));
}
