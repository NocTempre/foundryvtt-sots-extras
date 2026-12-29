/**
 * The players' clue board: found leads and clues by scene, the cards the
 * players write, and the threads they tie between them. One world setting
 * keeps it, which every seat reads, so the active GM's seat alone writes it:
 * what the table has found, and each change a player asks for.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { seatName } from "../adventure/scene-names.mjs";
import { onRelay, relay } from "../relay.mjs";
import { MOST, SIZE, changed, layout, standing, threadsOf } from "./board-math.mjs";
import { route } from "./route-math.mjs";
import { esc, words, startOf } from "../text.mjs";

/** @typedef {import("./board-math.mjs").Board} Board */

/** The world setting: the adventure the table runs, and each adventure's board by its journal's id. */
export const BOARD = "board";

const b = words("Board");

/** @returns {{run?: string, boards?: Record<string, Board>}} */
const stored = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, BOARD) ?? {};

/** @returns {Board} the running adventure's board */
export const boardNow = () => stored().boards?.[String(stored().run)] ?? {};

/** The changes wait for one another here. */
const DESK = {};

/**
 * Makes one change to the running adventure's board, on the GM's seat.
 * @param {(board: Board) => Board|null} make
 * @param {string} [run] the adventure to turn to first
 */
const change = (make, run) => inTurn(DESK, async () => {
  if (!game.user?.isGM) return;
  const was = stored();
  const at = run ?? was.run;
  const next = at && make(was.boards?.[at] ?? {});
  if (!at || !next) return;
  // an adventure deleted from the world takes its board with it
  const kept = Object.fromEntries(Object.entries(was.boards ?? {}).filter(([id]) => game.journal?.has(id)));
  const boards = { ...kept, [at]: next };
  if (at === was.run && JSON.stringify(boards) === JSON.stringify(was.boards)) return;
  await /** @type {any} */ (game.settings).set(MODULE_ID, BOARD, { run: at, boards });
});

/**
 * Puts on the board what the table has found, and the GM's links while they are drawn for the players.
 * @param {string} run the adventure's journal's id
 * @param {Pick<Required<Board>, "cards"|"links">} found
 */
export async function publish(run, { cards, links }) {
  if (game.users?.activeGM?.isSelf) await change((was) => ({ ...was, cards: was.give === false ? [] : cards, links: was.auto && was.give !== false ? links : [] }), run);
}

/**
 * Turns one of the GM's two switches: whether found clues go on the board, and whether the GM's links are drawn.
 * What is switched off leaves the players' seats at once; the GM's next redraw puts back what is switched on.
 * @param {"give"|"auto"} field
 */
export const flip = (field) => change((was) => (field === "give" ? { ...was, give: was.give === false, cards: [], links: [] } : { ...was, auto: !was.auto, links: [] }));

/** What the players wrote on an adventure's board: their cards, their threads and the table's notes. */
export function writtenOn(/** @type {string} */ run) {
  const { notes = {}, threads = {}, table = "" } = stored().boards?.[run] ?? {};
  return Object.keys(notes).length + Object.keys(threads).length + Number(Boolean(table));
}

/** Takes what the players wrote off an adventure's board, whichever adventure is up. */
export const wipe = (/** @type {string} */ run) => inTurn(DESK, async () => {
  const was = stored();
  const board = was.boards?.[run];
  if (!game.user?.isGM || !board) return;
  const { notes, threads, table, ...rest } = board;
  await /** @type {any} */ (game.settings).set(MODULE_ID, BOARD, { ...was, boards: { ...was.boards, [run]: rest } });
});

/** @param {import("./board-math.mjs").Change} what a change this seat asks for */
export const ask = (what) => relay("board", what);

/** How much of a card's text names it. */
const NAME = 40;
const short = (/** @type {string} */ text) => startOf(text, NAME);

/** The name a seat's cards carry. */
const writerOf = (/** @type {any} */ user) => String(user?.character?.name ?? user?.name ?? "");

/** Whether a card goes: one's own at once, another's once this seat is sure. */
export async function mayErase(/** @type {string} */ id) {
  const note = boardNow().notes?.[id];
  if (!note || note.by === writerOf(game.user)) return true;
  const title = b("Erase");
  return Boolean(await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title }, content: `${boardHead({ name: title, color: paletteColor("clue"), icon: paletteIcon("clue") })}<p>${esc(b("EraseSure", { name: note.by, text: short(note.text) || b("Empty") }))}</p>`, rejectClose: false })));
}

/** The Scene of the running adventure with a number. */
const sceneAt = (/** @type {number} */ n) => (game.scenes?.contents ?? []).find((/** @type {any} */ x) => {
  const a = x.getFlag(MODULE_ID, "adventure");
  return a?.journal === stored().run && Number(a.n) === n;
});

/** The last drawing: threads are laid again only when a card or a thread moved. */
let last = { key: "", paths: /** @type {ReturnType<typeof route>} */ ([]) };

/**
 * The board as this seat sees it.
 * @param {{tie: string, thread: string}} at the card whose pin this seat picked first, and the thread it picked
 */
export function boardView({ tie, thread }) {
  const board = boardNow();
  const cards = standing(board);
  const { w, h, bands, boxes } = layout(cards);
  const threads = threadsOf(board);
  const place = new Map(cards.map((c, i) => [c.id, i]));
  const pairs = threads.map((x) => /** @type {[number, number]} */ (x.ends.map((id) => place.get(id))));
  const key = JSON.stringify([boxes, pairs]);
  if (key !== last.key) last = { key, paths: pairs.length ? route({ w, h, top: SIZE.top / 2 }, boxes, pairs) : [] };
  const named = new Map(cards.map((c) => [c.id, short(c.text) || b("Empty")]));
  const between = (/** @type {[string, string]} */ [from, to]) => ({ from: named.get(from), to: named.get(to) });
  const picked = threads.find((x) => x.mine && x.key === thread);
  const armed = place.has(tie) ? tie : "";
  const helpWord = () => {
    if (cards.length > 1) return "Help";
    if (cards.length) return "HelpOne";
    return board.give === false ? "HelpOwn" : "HelpEmpty";
  };
  return {
    w,
    h,
    empty: !cards.length,
    bands: bands.map((x) => ({ ...x, title: seatName(sceneAt(x.scene)) || game.i18n?.format("SOTS-EXTRAS.Dashboard.SceneN", { n: String(x.scene) }) })),
    cards: cards.map((c, i) => {
      const footOf = () => {
        if (c.kind === "note") return b("NoteBy", { name: c.by });
        if (c.kind === "lead") return b("Open");
        return c.by ? b("FoundBy", { name: c.by }) : "";
      };
      return ({
        ...c,
        ...boxes[i],
        written: c.kind === "note",
        foot: footOf(),
        armed: c.id === armed,
        pin: b("Pin", { name: named.get(c.id) }),
      });
    }),
    threads: threads.map((x, i) => ({ ...x, ...last.paths[i], x: last.paths[i].at[0], y: last.paths[i].at[1], picked: x === picked, label: b(x.mine ? "Thread" : "GivenThread", between(x.ends)) })),
    picked: picked && { key: picked.key, note: picked.note, label: b("Thread", between(picked.ends)) },
    help: armed ? b("TieNow", { name: named.get(armed) }) : b(helpWord()),
    most: MOST,
    give: board.give !== false,
    auto: Boolean(board.auto),
  };
}

export function registerBoard(/** @type {() => void} */ rerender) {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, BOARD, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
  });
  onRelay("board", (/** @type {any} */ what, /** @type {string} */ userId) => {
    const user = /** @type {any} */ (game.users?.get(userId));
    if (!user) return undefined;
    if (what?.do === "write" && !sceneAt(what.scene)) return undefined;
    return change((was) => changed(was, what, { id: foundry.utils.randomID(), by: writerOf(user) }));
  });
}
