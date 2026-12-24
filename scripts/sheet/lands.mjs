/**
 * A hero in another land: the Allegiances of the last one are set aside whole
 * and wait there, and the hero places as many ranks in the new one. Those in
 * use stay where every other part of the sheet reads them. Pure functions
 * over the sheet's flags; home is the land with no name.
 */
import { read } from "./lists.mjs";
import { trimmed } from "../text.mjs";

/** @typedef {{land: string, list: any[]}} Aside the Allegiances kept for a land the hero is not in */


/**
 * @param {any} sheet the hero's flags
 * @returns {Aside[]}
 */
const asideOf = (sheet) => (Array.isArray(sheet?.aside) ? sheet.aside : []).map((/** @type {any} */ a) => ({ land: trimmed(a?.land), list: read("allegiances", a?.list) }));

/**
 * What changes on the sheet as the hero comes to a land; nothing for the one they are in.
 * @param {any} sheet the hero's flags
 * @param {string} to
 */
export function comeTo(sheet, to) {
  const [from, land] = [trimmed(sheet?.land), trimmed(to)];
  if (from === land) return {};
  const aside = asideOf(sheet);
  return {
    land,
    allegiances: aside.find((a) => a.land === land)?.list ?? [],
    aside: [...aside.filter((a) => a.land !== land && a.land !== from), { land: from, list: read("allegiances", sheet?.allegiances) }],
  };
}

const ranks = (/** @type {any[]} */ list, /** @type {string} */ side) => list.filter((a) => a.side === side).reduce((n, a) => n + a.rating, 0);

/**
 * What the sheet says of the lands: where the hero is, what waits elsewhere,
 * and the ranks still to place here, as many as the hero has at home.
 * @param {any} sheet the hero's flags
 * @returns {{land: string, aside: {land: string, names: string}[], allies: number, enemies: number}|null} null for a hero who never left home
 */
export function landsOf(sheet) {
  const [land, aside] = [trimmed(sheet?.land), asideOf(sheet)];
  if (!land && !aside.length) return null;
  const [home, here] = [aside.find((a) => !a.land)?.list ?? [], read("allegiances", sheet?.allegiances)];
  const toPlace = (/** @type {string} */ side) => (land ? Math.max(0, ranks(home, side) - ranks(here, side)) : 0);
  return {
    land,
    aside: aside.filter((a) => a.list.length).map((a) => ({ land: a.land, names: a.list.map((x) => `${x.name}${x.rating ? ` ${x.side === "for" ? "+" : "−"}${x.rating}` : ""}`).join(", ") })),
    allies: toPlace("for"),
    enemies: toPlace("against"),
  };
}
