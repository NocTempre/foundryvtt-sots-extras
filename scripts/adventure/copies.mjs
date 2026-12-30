/**
 * The clues heroes hold, and who may know of them. Each hero who found a clue
 * has a copy of the world's Clue, which names its original in a flag. A copy
 * may be kept back: then its hero's players and the GM alone see it, on the
 * clue board and on the sheet, until one of them shows it. One copy shown is
 * the clue shown. A clue for some of the heroes is kept back unless a flag or
 * the clue itself says otherwise.
 *
 * This hides a clue in the players' windows, no more: Foundry sends every
 * browser every document.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { keptBack } from "../dashboard/clue-state.mjs";
import { CLUE, clueBy } from "./clue.mjs";

/** The flag on a copy that names its world Clue. */
export const SOURCE = "sourceClue";
/** The flag on a copy that says whether it is kept back; a copy made before there was one has none. */
export const KEPT = "kept";

/**
 * @param {any} actor
 * @returns {any[]}
 */
export const foundClues = (actor) => (actor?.items?.contents ?? []).filter((/** @type {any} */ i) => i.type === CLUE);

const namedBy = (/** @type {any} */ copy) => String(copy.getFlag(MODULE_ID, SOURCE) ?? "");

/** The world Clue a copy names, or where that one is gone, the one that stands for it since: the same key of the same adventure. */
export const sourceOf = (/** @type {any} */ copy) => /** @type {any} */ (foundry.utils.fromUuidSync(namedBy(copy))) ?? (copy.system.key ? clueBy(String(copy.system.book), String(copy.system.key)) : null);

/** @returns {Map<string, any[]>} every hero's copies by their world Clue's uuid, in the actors directory's order */
export function heldClues() {
  const held = new Map();
  for (const copy of (game.actors?.contents ?? []).flatMap(foundClues)) {
    const uuid = String(sourceOf(copy)?.uuid ?? namedBy(copy));
    held.set(uuid, [...(held.get(uuid) ?? []), copy]);
  }
  return held;
}

/**
 * The copies of a world Clue.
 * @param {any} worldClue
 * @returns {any[]}
 */
export const copiesOf = (worldClue) => (worldClue?.uuid && heldClues().get(worldClue.uuid)) || [];

/**
 * The copies heroes hold of some adventures' clues.
 * @param {(scope: string) => boolean} of whether an adventure is one of them, by the name its clues go by
 * @returns {any[]}
 */
export const copiesIn = (of) => /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc").flatMap(foundClues).filter((c) => of(String(c.system.book)));

/**
 * The actors holding a copy of a world Clue, in the actors directory's order.
 * @param {any} worldClue
 * @returns {any[]}
 */
export const findersOf = (worldClue) => copiesOf(worldClue).map((i) => i.parent);

/** Whether a copy is kept back. */
export const isKept = (/** @type {any} */ copy) => Boolean(copy.getFlag(MODULE_ID, KEPT) ?? sourceOf(copy)?.system.meant.length);

/**
 * Whether a clue is kept back, by its copies, or with none left by the mark it was found with.
 * @param {any[]} copies
 * @param {string[]|undefined} meant
 * @param {{kept?: boolean}} [mark]
 */
export const allKept = (copies, meant, mark) => keptBack(copies.map(isKept), meant, mark);

/**
 * What the whole table knows of what is found, or with a hero named, what that hero knows.
 * @param {{id: string, uuid?: string, meant?: string[]}[]} clues every clue of the adventure
 * @param {import("../dashboard/clue-state.mjs").Found} found
 * @param {string} [heroId]
 * @returns {import("../dashboard/clue-state.mjs").Found}
 */
export function openly(clues, found, heroId = "") {
  const held = heldClues();
  const hidden = new Set(clues.filter((c) => {
    const copies = held.get(String(c.uuid)) ?? [];
    return allKept(copies, c.meant, found[c.id]) && !copies.some((i) => i.parent.id === heroId);
  }).map((c) => c.id));
  return Object.fromEntries(Object.entries(found).filter(([id]) => !hidden.has(id)));
}
