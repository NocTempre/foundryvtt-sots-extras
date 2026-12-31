/**
 * What an open question comes to: whether it is answered, whether the players
 * may see it, and which scenes wait for it. Pure, so the unit tests check it
 * without Foundry.
 */
import { trimmed } from "../text.mjs";

/** @typedef {{name: string, uuid: string}} Said an answer: its words, and what of the world it is, if anything */
/** @typedef {{uuid: string, beat: string}} Return where an answer is needed again: a scene, one part of it, or a clue */
/** @typedef {"gm"|"table"|"heroes"} Answers who answers: the GM, the table, or what the heroes did */
/**
 * @typedef {object} Question
 * @property {string} uuid its item's
 * @property {string} id its item's
 * @property {string} name the question itself
 * @property {string} book the adventure it is asked in
 * @property {string} asked the Scene it is asked in, by uuid; "" before play
 * @property {Answers} who who answers it
 * @property {boolean} critical whether a later scene does not work without the answer
 * @property {boolean|null} seen whether the players see it; null while nobody has said
 * @property {string} answer the words it is answered with; "" while it is blank
 * @property {string} about what of the world the answer is, by uuid
 * @property {Said[]} options the answers it suggests
 * @property {Return[]} returns where the answer is needed again
 * @property {string} ref the printed page it comes from
 */

/** Who may answer one, in the order they are offered. */
export const WHO = /** @type {const} */ (["gm", "table", "heroes"]);

export const isAnswered = (/** @type {Pick<Question, "answer">} */ q) => trimmed(q.answer) !== "";

/** Whether the players see a question: as it says itself, else only one the table answers. */
export const isSeen = (/** @type {Pick<Question, "seen"|"who">} */ q) => q.seen ?? q.who === "table";

/** Whether the table's board shows it: one of a scene the table has yet to reach waits for that, or for the GM to show it. */
export const isOut = (/** @type {Pick<Question, "seen"|"who">} */ q, /** @type {boolean} */ reached) => isSeen(q) && (reached || q.seen === true);

/** Whether a player may answer it: one they can see, that is the table's to answer. */
export const mayAnswer = (/** @type {Pick<Question, "seen"|"who">} */ q) => isSeen(q) && q.who === "table";

/** Whether the adventure needs an answer nobody has given yet. */
export const isOwed = (/** @type {Pick<Question, "critical"|"answer">} */ q) => q.critical && !isAnswered(q);

/**
 * Whether a blank needs a look now, by an adventure: what its own heroes will do is not known yet, while
 * what they did in another should be.
 */
export const isDue = (/** @type {Pick<Question, "critical"|"answer"|"who"|"book">} */ q, /** @type {string} */ book) => isOwed(q) && (q.who !== "heroes" || q.book !== book);

/** Whether an answer returns to a scene, to a part of it, or to a clue found in it. */
export const returnsTo = (/** @type {Pick<Question, "returns">} */ q, /** @type {string} */ scene, /** @type {Set<string>} */ clues) => q.returns.some((r) => r.uuid === scene || clues.has(r.uuid));

/** Which of the answers offered is the one given: its place, or -1 for one of the table's own. */
export const pickedOf = (/** @type {Pick<Question, "options"|"answer"|"about">} */ q) => q.options.findIndex((o) => o.name === q.answer && (o.uuid === q.about || !q.about));

/**
 * What a question holds once it is answered.
 * @param {Pick<Question, "options">} q
 * @param {{pick?: unknown, text?: unknown}} said the place of an answer offered, or words of one's own; neither takes the answer back
 * @returns {{answer: string, about: string}|null} null for an answer that was never offered
 */
export function answerFrom({ options }, { pick, text }) {
  if (pick === undefined || pick === "") return { answer: trimmed(text), about: "" };
  const at = Number(pick);
  const one = Number.isInteger(at) && at >= 0 ? options.at(at) : undefined;
  return one ? { answer: one.name, about: one.uuid } : null;
}

/**
 * A list with one row moved onto the place of another.
 * @template T
 * @param {T[]} list
 * @param {number} from
 * @param {number} to
 */
export const movedRow = (list, from, to) => (from in list && to in list ? list.toSpliced(from, 1).toSpliced(to, 0, list[from]) : list);
