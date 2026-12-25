/**
 * The parts of a montage's rounds and whose turn each is. Pure, so the unit
 * tests check it without Foundry.
 */
import { CUSTOM } from "../pick-math.mjs";

/** @typedef {{label: string, asks: string, who: string}} Part a part of a round: its name, what it asks, and who tells it (the montage table's choices) */
/** @typedef {{beat: string, who: string[], said: string[], parts: Part[]}} Round the beat it was told in, by its id, empty for the whole scene; whose turn each part is, by the hero's id, empty for the GM or nobody yet; what was said; and the parts as they were when the round began */

/** A part told by whoever told the one before it. */
const SAME = "samePlayer";
/** A part the GM may take. */
const OR_GM = "playerOrGm";

/** A list as it is at rest, or as a form keyed it by place. */
const listed = (/** @type {any} */ v) => (Array.isArray(v) ? v : Object.values(v ?? {}));

/**
 * Parts made whole, however they were stored.
 * @param {unknown} list
 * @returns {Part[]}
 */
export const partsFrom = (list) => listed(list).map((p) => ({ label: String(p?.label ?? ""), asks: String(p?.asks ?? ""), who: String(p?.who || "nextPlayer") }));

/** Those that say anything: a line added and not filled in yet asks nobody. */
export const askedOf = (/** @type {Part[]} */ parts) => parts.filter((p) => p.label.trim() || p.asks.trim());

/**
 * The kind a scene or a beat is told as: a key of the montage table, "custom" for parts of its own, or empty for no montage.
 * @param {unknown} mark
 */
export const montagePick = (mark) => (typeof mark === "string" && !["true", "false"].includes(mark) ? mark : "");

/** Whether a part follows the one before it. */
export const follows = (/** @type {Part[]} */ parts, /** @type {number} */ i) => i > 0 && parts[i]?.who === SAME;

export const gmMay = (/** @type {Part|undefined} */ part) => part?.who === OR_GM;

/**
 * Rounds made whole, however they were stored; one that kept no parts says nothing.
 * @param {unknown} list
 * @returns {Round[]}
 */
export const roundsFrom = (list) => listed(list).map((r) => {
  const parts = partsFrom(r?.parts);
  /** @type {string[]} */
  const who = [];
  for (const i of parts.keys()) who.push(follows(parts, i) ? who[i - 1] : String(r?.who?.[i] ?? ""));
  return { beat: String(r?.beat ?? ""), parts, who, said: parts.map((_, i) => String(r?.said?.[i] ?? "")) };
}).filter((r) => r.parts.length);

/**
 * Whose turn each part of the next round is: round the table, on from the last to speak.
 * @param {string[]} heroes
 * @param {{who: string[]}[]} rounds the rounds so far
 * @param {Part[]} parts
 * @returns {string[]}
 */
export function montageTurns(heroes, rounds, parts) {
  const last = rounds.flatMap((r) => r.who).findLast((id) => heroes.includes(id));
  let at = last === undefined ? 0 : heroes.indexOf(last) + 1;
  /** @type {string[]} */
  const who = [];
  for (const i of parts.keys()) who.push(follows(parts, i) ? who[i - 1] : (heroes[at++ % heroes.length] ?? ""));
  return who;
}

/**
 * Gives what turns from a kind of the table to parts of its own that kind's parts to start from, unless it has some from before.
 * @param {any} now the scene's or beat's change
 * @param {any} was what it held
 * @param {(key: string) => unknown} kind a kind's parts in the table
 */
export function startCustom(now, was, kind) {
  if (montagePick(now?.montage) !== CUSTOM || !montagePick(was?.montage) || was.montage === CUSTOM || askedOf(partsFrom(was.montageParts)).length) return;
  const parts = partsFrom(kind(was.montage));
  if (parts.length) now.montageParts = parts;
}
