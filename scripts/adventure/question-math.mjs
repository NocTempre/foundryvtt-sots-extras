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

/** @typedef {Record<string, string>} Row a suggestion, or where an answer returns */
/** @typedef {{at: number, row: Row}} Seen a row as whoever changes it saw it, and its place then */
/** @typedef {{does: "add", row: Row}|({does: "set", to: Row}|{does: "move", onto: Seen}|{does: "remove"}) & Seen} RowChange */

const same = (/** @type {Row} */ a, /** @type {Row} */ b) => Object.keys(a).every((k) => a[k] === b[k]);

/** Where a row someone saw is now: another GM may have moved it since; -1 where it is gone. */
export const rowNow = (/** @type {Row[]} */ rows, /** @type {Seen} */ { at, row }) => (at in rows && same(rows[at], row) ? at : rows.findIndex((r) => same(r, row)));

/**
 * One of a question's lists with a change made to the very row it was meant for, or as it is where that row is gone.
 * @param {Row[]} rows
 * @param {RowChange} change
 * @returns {Row[]}
 */
export function changedRows(rows, change) {
  // a scene or a clue is told of once
  if (change.does === "add") return change.row.uuid && rows.some((r) => r.uuid === change.row.uuid) ? rows : [...rows, change.row];
  const at = rowNow(rows, change);
  if (at < 0) return rows;
  if (change.does === "set") return rows.with(at, { ...rows[at], ...change.to });
  if (change.does === "remove") return rows.toSpliced(at, 1);
  return movedRow(rows, at, rowNow(rows, change.onto));
}

/** Which of the answers offered is the one given: its place, or -1 for one of the table's own. */
export const pickedOf = (/** @type {Pick<Question, "options"|"answer"|"about">} */ q) => q.options.findIndex((o) => o.name === q.answer && (o.uuid === q.about || !q.about));

/**
 * What a question holds once it is answered.
 * @param {Pick<Question, "options">} q
 * @param {{pick?: Said, text?: unknown}} said the answer offered that was picked, or words of one's own; neither takes the answer back
 * @returns {{answer: string, about: string}|null} null for an answer that is not offered
 */
export function answerFrom({ options }, { pick, text }) {
  if (!pick) return { answer: trimmed(text), about: "" };
  const one = options.find((o) => same(o, pick));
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
