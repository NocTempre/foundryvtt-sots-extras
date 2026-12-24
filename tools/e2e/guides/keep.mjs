/** What puts a world back after a guide walk, worked out apart from Foundry (page.mjs reads and writes). */
import { isDeepStrictEqual } from "node:util";

export const EMPTY = { rules: {}, rulesBooks: {}, books: {}, readings: [], library: [], art: {}, themeArt: "", dashboard: {}, stage: {}, board: {}, fonts: {}, style: {}, officialSheets: { shared: false, list: [] }, contest: {}, grantSetups: {}, party: "" };

/** An example's name. */
const MADE = /^Example /u;

/** @typedef {{id: string, name: string, folder?: string}} Doc `folder`: the name of the folder it is in */
/** @typedef {{settings: Record<string, unknown>, docs: Record<string, Doc[]>, characters: Record<string, string>, scene: string}} World `characters`: each user's hero */
/** @typedef {{id: string, was: World}} Copy a walk's own scene, and the world it was made in */
/** @typedef {{settings: Record<string, unknown>, remove: Record<string, string[]>, characters: Record<string, unknown>, scene: string, copies: string[]}} Mend */

/** @returns {Record<string, unknown>} those of the wanted values that are not held now */
export const differing = (/** @type {Record<string, unknown>} */ now, /** @type {Record<string, unknown>} */ wanted) => Object.fromEntries(Object.entries(wanted).filter(([k, v]) => !isDeepStrictEqual(now[k], v)));

/**
 * The oldest copy is the world's own: a later one was taken of a world already
 * emptied. Only a document made since and named as an example, or in a folder that is, goes.
 * @param {World} now
 * @param {Copy[]} copies oldest first
 * @returns {Mend | null} null where no walk left anything
 */
export function mend(now, copies) {
  if (!copies.length) return null;
  const { was } = copies[0];
  const mine = new Set(copies.map((c) => c.id));
  const remove = Object.fromEntries(Object.entries(was.docs).map(([kind, had]) => {
    const old = new Set(had.map((d) => d.id));
    return [kind, (now.docs[kind] ?? []).filter((d) => (MADE.test(d.name) || MADE.test(d.folder ?? "")) && !old.has(d.id) && !mine.has(d.id)).map((d) => d.id)];
  }));
  return { settings: was.settings, remove, characters: differing(now.characters, was.characters), scene: was.scene, copies: copies.map((c) => c.id) };
}
