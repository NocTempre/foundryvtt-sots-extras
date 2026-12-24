/**
 * The players' clue board: what is on it, where each card sits, and what a
 * change by a seat makes of it. Pure, so the unit tests check it without
 * Foundry. Every seat can read the whole record, so nothing goes in it that a
 * player may not read.
 */

/**
 * @typedef {object} Card a found lead or clue, as the players may read it
 * @property {string} id its clue's
 * @property {number} scene the scene's number, for each seat to name
 * @property {string} text the lead or what was learned
 * @property {string} by who found it
 * @property {boolean} known whether it is learned, or a lead still open
 */
/** @typedef {{scene: number, text: string, by: string}} Note a card a player wrote */
/**
 * @typedef {object} Board
 * @property {boolean} [give] whether found clues go on it; they do while unset
 * @property {boolean} [auto] whether the links the GM set are drawn
 * @property {Card[]} [cards] what is found
 * @property {[string, string][]} [links] the GM's links with both ends found, while `auto`
 * @property {Record<string, {note: string}>} [threads] the players' own, by the two cards they tie
 * @property {Record<string, Note>} [notes] the cards the players wrote
 * @property {string} [table] the table's own notes
 */
/** @typedef {{x: number, y: number, w: number, h: number}} Box */

/** The most a card, a thread's note and the table's notes hold, and the most cards the players may write. */
export const MOST = { card: 600, thread: 120, table: 20_000, cards: 100 };
/** A card's width, its least and most height, the gaps between cards, the room over the first, and how deep a column goes. */
export const SIZE = { w: 204, h: 108, most: 528, gapX: 60, gapY: 48, top: 72, deep: 528 };

/** A thread's key: the two cards it ties, the same whichever was picked first. */
export const threadKey = (/** @type {string} */ a, /** @type {string} */ b) => JSON.stringify([a, b].sort((x, y) => (x < y ? -1 : Number(x > y))));

/** The two cards a thread's key names. */
export const threadEnds = (/** @type {string} */ key) => /** @type {[string, string]} */ (JSON.parse(key));

/**
 * A record without one of its keys.
 * @template T
 * @param {Record<string, T>} record
 * @param {string} key
 * @returns {Record<string, T>}
 */
const without = (record, key) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

/**
 * What stands on the board: the found clues while they are given, and the written cards.
 * @param {Board} board
 * @returns {{id: string, scene: number, text: string, by: string, kind: "clue"|"lead"|"note"}[]}
 */
export const standing = (board) => [
  ...(board.give === false ? [] : (board.cards ?? [])).map((c) => ({ id: c.id, scene: c.scene, text: c.text, by: c.by, kind: /** @type {"clue"|"lead"} */ (c.known ? "clue" : "lead") })),
  ...Object.entries(board.notes ?? {}).map(([id, n]) => ({ id, ...n, kind: /** @type {const} */ ("note") })),
];

/**
 * The threads to draw: the players', then the GM's links no player has drawn.
 * One whose card is off the board for now is kept, not drawn.
 * @param {Board} board
 * @returns {{key: string, ends: [string, string], note: string, mine: boolean}[]}
 */
export function threadsOf(board) {
  const on = new Set(standing(board).map((c) => c.id));
  const drawn = Object.entries(board.threads ?? {}).map(([key, x]) => ({ key, ends: threadEnds(key), note: x.note, mine: true }));
  const given = (board.auto ? (board.links ?? []) : []).map((ends) => ({ key: threadKey(...ends), ends, note: "", mine: false })).filter((x) => !(x.key in (board.threads ?? {})));
  return [...drawn, ...given].filter((x) => x.ends.every((id) => on.has(id)));
}

/**
 * @typedef {{do: "tie"|"cut", a: string, b: string}
 *   | {do: "say", a: string, b: string, text: string}
 *   | {do: "write", scene: number, text: string}
 *   | {do: "edit", id: string, text: string}
 *   | {do: "erase", id: string}
 *   | {do: "table", text: string}} Change
 */

/**
 * The board after a seat's change, or null when the change cannot be made.
 * What a seat sends is taken as text of a length, about cards that are there.
 * @param {Board} board
 * @param {any} change a Change, as sent
 * @param {{id: string, by: string}} as the id a new card gets, and who is writing
 * @returns {Board|null}
 */
export function changed(board, change, { id, by }) {
  const text = String(change?.text ?? "").trim();
  const notes = board.notes ?? {};
  const threads = board.threads ?? {};
  const on = new Set(standing(board).map((c) => c.id));
  const [a, b] = [String(change?.a), String(change?.b)];
  const key = threadKey(a, b);
  switch (change?.do) {
    case "tie":
      return a !== b && on.has(a) && on.has(b) && !Object.hasOwn(threads, key) ? { ...board, threads: { ...threads, [key]: { note: "" } } } : null;
    case "cut":
      return Object.hasOwn(threads, key) ? { ...board, threads: without(threads, key) } : null;
    case "say":
      return Object.hasOwn(threads, key) ? { ...board, threads: { ...threads, [key]: { note: text.slice(0, MOST.thread) } } } : null;
    case "write":
      return Number.isInteger(change.scene) && Object.keys(notes).length < MOST.cards ? { ...board, notes: { ...notes, [id]: { scene: change.scene, text: text.slice(0, MOST.card), by } } } : null;
    case "edit":
      return Object.hasOwn(notes, change.id) ? { ...board, notes: { ...notes, [change.id]: { ...notes[change.id], text: text.slice(0, MOST.card) } } } : null;
    case "erase":
      return !Object.hasOwn(notes, change.id) ? null : { ...board, notes: without(notes, change.id), threads: Object.fromEntries(Object.entries(threads).filter(([k]) => !threadEnds(k).includes(change.id))) };
    case "table":
      return { ...board, table: String(change.text ?? "").slice(0, MOST.table) };
    default:
      return null;
  }
}

/** What a card needs over and under its text, for each line of it, and how many letters a line holds. */
const LINES = { over: 46, each: 19, holds: 23 };

/** How tall a card must be to show its text: a found one grows with it, up to a point; one the players write stays as it is while they type. */
const tall = (/** @type {{kind?: string, text?: string}} */ { kind, text = "" }) => (kind === "note" ? SIZE.h : Math.min(SIZE.most, Math.max(SIZE.h, LINES.over + LINES.each * Math.ceil(text.length / LINES.holds))));

/**
 * Where each card sits: a band for each scene, left to right, its cards down
 * and then across in the order given. The same on every seat.
 * @param {{id: string, scene: number, kind?: string, text?: string}[]} cards
 * @returns {{w: number, h: number, bands: {scene: number, x: number, w: number}[], boxes: Box[]}}
 */
export function layout(cards) {
  const { w, gapX, gapY, top, deep } = SIZE;
  const bands = [];
  /** @type {Map<string, Box>} */
  const at = new Map();
  let x = 0;
  for (const scene of [...new Set(cards.map((c) => c.scene))].sort((p, q) => p - q)) {
    const from = x;
    let y = top;
    for (const c of cards.filter((k) => k.scene === scene)) {
      const h = tall(c);
      if (y > top && y + h > top + deep) {
        x += w + gapX;
        y = top;
      }
      at.set(c.id, { x: x + gapX / 2, y, w, h });
      y += h + gapY;
    }
    x += w + gapX;
    bands.push({ scene, x: from, w: x - from });
  }
  return { w: x, h: top + deep + gapY, bands, boxes: cards.map((c) => /** @type {Box} */ (at.get(c.id))) };
}
