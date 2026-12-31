/**
 * The players' Adventure board: what is on it, where each card sits, and what a
 * change by a seat makes of it. Pure, so the unit tests check it without
 * Foundry. Every seat can read the whole record, so nothing goes in it that a
 * player may not read.
 */
import { textOf } from "../text.mjs";

/**
 * @typedef {object} Card a found lead or clue, as the players may read it
 * @property {string} id its clue's
 * @property {number} scene the scene's number, for each seat to name
 * @property {string} text the lead or what was learned
 * @property {string} by who found it
 * @property {boolean} known whether it is learned, or a lead still open
 * @property {boolean} [core] whether it is a core clue, while the players may know that
 */
/** @typedef {{scene: number, text: string, by: string}} Note a card a player wrote */
/**
 * @typedef {object} Board
 * @property {boolean} [give] whether found clues go on it; they do while unset
 * @property {boolean} [keep] whether a clue found from now on is seen by its finder alone until it is shown
 * @property {boolean} [auto] whether the links the GM set are drawn
 * @property {Card[]} [cards] what is found
 * @property {[string, string][]} [links] the GM's links with both ends found, while `auto`
 * @property {Record<string, {note: string}>} [threads] the players' own, by the two cards they tie
 * @property {Record<string, Note>} [notes] the cards the players wrote
 * @property {string} [table] the table's own notes
 */
/** @typedef {{id: string, scene: number, text: string, by: string}} Kept a clue this seat sees and the table does not: `by` names those who hold it */
/** @typedef {{id: string, scene: number, text: string, answer: string, field: boolean, own: boolean, typed: boolean, returns: string, secret: boolean, view?: any}} Asked an open question this seat sees: whether it has a field to answer in here, and one for words of one's own; typed: whether its answer stands in that one; returns: where its answer does, for the GM; secret: whether the GM alone sees it; view: how a seat draws it */
/** @typedef {{id: string, scene: number, text: string, foot: string, open: boolean, shown: boolean, secret: boolean}} Reward one of the adventure's own rewards, as this seat sees it: open: whether it is still to be given; shown: whether the players see it before that; secret: whether the GM alone sees it */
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

/** Whether a clue found from now on waits for its finder to show it: moot while found clues are off the board. */
export const keepsFound = (/** @type {Board} */ board) => Boolean(board.keep) && board.give !== false;

/** @typedef {{id: string, scene: number, text: string, by: string, kind: "clue"|"lead"|"note"|"kept"|"question"|"reward", core?: boolean, loose?: boolean}} Standing a card as it stands: a loose one no thread can tie, since the table has no card for it */

/**
 * What stands on the board: the open questions, the found clues while they are given, and the written cards. A clue kept back
 * takes the place of its lead on the seats that see it, or stands last in its scene; the rewards come after all else.
 * @param {Board} board
 * @param {Kept[]} [kept] what this seat sees and the table does not
 * @param {Asked[]} [asked]
 * @param {Reward[]} [rewards]
 * @returns {(Standing & Partial<Asked> & Partial<Reward>)[]}
 */
export function standing(board, kept = [], asked = [], rewards = []) {
  const own = new Map(board.give === false ? [] : kept.map((c) => [c.id, { ...c, kind: /** @type {const} */ ("kept") }]));
  const found = (board.give === false ? [] : (board.cards ?? [])).map((c) => (c.known ? undefined : own.get(c.id)) ?? { id: c.id, scene: c.scene, text: c.text, by: c.by, kind: /** @type {"clue"|"lead"} */ (c.known ? "clue" : "lead"), ...(c.core ? { core: true } : {}) });
  const on = new Set(found.map((c) => c.id));
  return [
    ...asked.map((x) => ({ ...x, by: "", kind: /** @type {const} */ ("question"), ...(x.secret ? { loose: true } : {}) })),
    ...found,
    ...Object.entries(board.notes ?? {}).map(([id, n]) => ({ id, ...n, kind: /** @type {const} */ ("note") })),
    ...[...own.values()].filter((c) => !on.has(c.id)).map((c) => ({ ...c, loose: true })),
    ...rewards.map((r) => ({ ...r, by: "", kind: /** @type {const} */ ("reward"), loose: true })),
  ];
}

/**
 * The threads to draw: the players', then the GM's links no player has drawn.
 * One whose card is off the board for now is kept, not drawn.
 * @param {Board} board
 * @param {string[]} [asked] the open questions the table sees, by id
 * @returns {{key: string, ends: [string, string], note: string, mine: boolean}[]}
 */
export function threadsOf(board, asked = []) {
  const on = new Set([...asked, ...standing(board).map((c) => c.id)]);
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
 *   | {do: "show", id: string}
 *   | {do: "table", text: string}} Change
 */

/** What was sent, as text without the space around it, no longer than it may be. */
const cut = (/** @type {unknown} */ text, /** @type {number} */ most) => textOf(text).trim().slice(0, most);

/** What a seat may change, and what it makes of the board: null when it cannot be made. */
const CHANGES = /** @type {Partial<Record<string, (board: Board, change: any, as: {id: string, by: string, asked?: string[]}) => Board|null>>} */ ({
  tie(board, { a, b }, { asked = [] }) {
    const threads = board.threads ?? {};
    const key = threadKey(String(a), String(b));
    const on = new Set([...asked, ...standing(board).map((c) => c.id)]);
    const may = String(a) !== String(b) && on.has(String(a)) && on.has(String(b)) && !Object.hasOwn(threads, key);
    return may ? { ...board, threads: { ...threads, [key]: { note: "" } } } : null;
  },
  cut(board, { a, b }) {
    const { threads = {} } = board;
    const key = threadKey(String(a), String(b));
    return Object.hasOwn(threads, key) ? { ...board, threads: without(threads, key) } : null;
  },
  say(board, { a, b, text }) {
    const { threads = {} } = board;
    const key = threadKey(String(a), String(b));
    return Object.hasOwn(threads, key) ? { ...board, threads: { ...threads, [key]: { note: cut(text, MOST.thread) } } } : null;
  },
  write(board, { scene, text }, { id, by }) {
    const { notes = {} } = board;
    return Number.isInteger(scene) && Object.keys(notes).length < MOST.cards ? { ...board, notes: { ...notes, [id]: { scene, text: cut(text, MOST.card), by } } } : null;
  },
  edit(board, { id, text }) {
    const { notes = {} } = board;
    return Object.hasOwn(notes, id) ? { ...board, notes: { ...notes, [id]: { ...notes[id], text: cut(text, MOST.card) } } } : null;
  },
  erase(board, { id }) {
    const { notes = {}, threads = {} } = board;
    if (!Object.hasOwn(notes, id)) return null;
    return { ...board, notes: without(notes, id), threads: Object.fromEntries(Object.entries(threads).filter(([k]) => !threadEnds(k).includes(id))) };
  },
  table: (board, { text }) => ({ ...board, table: String(text ?? "").slice(0, MOST.table) }),
});

/**
 * The board after a seat's change, or null when the change cannot be made.
 * What a seat sends is taken as text of a length, about cards that are there.
 * @param {Board} board
 * @param {any} change a Change, as sent
 * @param {{id: string, by: string, asked?: string[]}} as the id a new card gets, who is writing, and the open questions the table sees
 * @returns {Board|null}
 */
export function changed(board, change, as) {
  const what = String(change?.do);
  return Object.hasOwn(CHANGES, what) ? (CHANGES[what]?.(board, change, as) ?? null) : null;
}

/** What a card needs over and under its text in the largest frame it may have, for each line of it, and how many letters a line holds; the strip with the button on one kept back, and that on a reward. */
const LINES = { over: 62, each: 19, holds: 21, strip: 50, eye: 34 };

/** The same of an open question, whose double frame leaves its lines less room; each field, and the strip of one the GM alone sees. */
const ASKED = { over: 68, each: 19, holds: 21, field: 36, strip: 38 };

/** How tall an open question must be to show it, its answer or the fields for one, and what stands under them. */
function askedTall(/** @type {Partial<Asked>} */ { text = "", answer = "", field, own, typed, returns, secret }) {
  const lines = (/** @type {string} */ words) => ASKED.each * Math.max(1, Math.ceil(words.length / ASKED.holds));
  // a field grows with the words typed in it
  const said = field ? ASKED.field * (own ? 2 : 1) + (typed ? lines(answer) - ASKED.each : 0) : lines(answer);
  return Math.min(SIZE.most, ASKED.over + lines(text) + said + (returns ? ASKED.each : 0) + (secret ? ASKED.strip : 0));
}

/** How tall a card must be to show its text: a found one grows with it, up to a point; one the players write stays as it is while they type. */
function cardTall(/** @type {{kind?: string, text?: string, foot?: string} & Partial<Reward>} */ { kind, text = "", foot = "", secret }) {
  if (kind === "note") return SIZE.h;
  const lines = (/** @type {string} */ words) => LINES.each * Math.ceil(words.length / LINES.holds);
  // a reward says under it what it waits for
  const under = { kept: LINES.strip, reward: Math.max(0, lines(foot) - LINES.each) + (secret ? LINES.eye : 0) }[String(kind)] ?? 0;
  return Math.min(SIZE.most, Math.max(SIZE.h, LINES.over + lines(text)) + under);
}

const tall = (/** @type {{kind?: string, text?: string} & Partial<Asked>} */ card) => (card.kind === "question" ? askedTall(card) : cardTall(card));

/**
 * Where each card sits: a band for each scene, left to right, its cards down
 * and then across in the order given. The same on every seat, but for a clue kept back.
 * @param {({id: string, scene: number, kind?: string, text?: string} & Partial<Asked> & Partial<Reward>)[]} cards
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
