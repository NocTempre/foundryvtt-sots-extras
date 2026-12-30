/**
 * Where the table stands in a scene: which beat it is on, which are done, and
 * the clues each shows.
 */
import { endingsAt } from "../adventure/scene-flag.mjs";
import { visibleClues } from "./clue-state.mjs";

/** @typedef {import("./table-record.mjs").Progress} Progress */

/**
 * How a beat stands: the one the scene is on, one done, or one ahead. A place is done once the heroes have been there.
 * @param {{id?: string, place?: boolean}} beat
 * @param {number} i its place in the scene
 * @param {number} at the place of the beat the scene is on
 * @param {string[]} [been] the places visited, by id
 */
export const stateOf = (beat, i, at, been = []) => {
  if (i === at) return "current";
  return (beat.place ? been.includes(String(beat.id)) : i < at) ? "done" : "ahead";
};

/**
 * Where a beat stands among the endings it is one of: whether it opens or closes their group on the bar, and whether it happens.
 * @param {any[]} sections
 * @param {number} i
 */
export function endingOf(sections, i) {
  const { from, to } = endingsAt(sections, i);
  return from === to ? {} : { ending: true, opens: i === from, closes: i === to, out: Boolean(sections[i].out) };
}

/**
 * Where the table stands in a scene: the clues each beat shows, the beat it is
 * on (the one the GM moved to, while the scene has it, else the first with a clue still to find), and
 * the beats still open: that one, and each played that has a clue to find.
 * @param {any} scene
 * @param {Progress} progress
 * @returns {{shown: any[][], pick: number, open: number[]}}
 */
export function standing(scene, progress) {
  const shown = scene.sections.map((/** @type {any} */ x) => visibleClues(x, progress.found));
  const kept = scene.sections.findIndex((/** @type {any} */ x) => x.id === progress.focus?.[scene.n]);
  const left = (/** @type {any[]} */ clues) => clues.some((c) => !progress.found[c.id]);
  const pick = kept >= 0 ? kept : Math.max(0, shown.findIndex(left));
  const open = shown.map((/** @type {any[]} */ _, /** @type {number} */ i) => i).filter((/** @type {number} */ i) => i === pick || (stateOf(scene.sections[i], i, pick, progress.places?.[scene.n]) === "done" && left(shown[i])));
  return { shown, pick, open };
}

/**
 * Where the table stands as those see it who don't know all that is found: the beat stays the table's, and what a clue kept back opens or leaves done is still ahead.
 * @param {any} scene
 * @param {Progress} progress
 * @param {{known: Progress["found"], seen: Progress["found"]}} what all that is found, and what they know of it
 */
export function standingSeen(scene, progress, { known, seen }) {
  const { pick } = standing(scene, { ...progress, found: known });
  const beat = scene.sections.at(pick)?.id;
  return standing(scene, { ...progress, found: seen, focus: { ...progress.focus, ...(beat ? { [scene.n]: beat } : {}) } });
}

/** Every clue of some scenes, beat by beat. */
export const cluesIn = (/** @type {any[]} */ scenes) => scenes.flatMap((x) => x.sections.flatMap((/** @type {any} */ y) => y.clues));
