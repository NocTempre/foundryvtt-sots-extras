/**
 * The players' Adventure board: found leads and clues by scene, the cards the
 * players write, and the threads they tie between them. One world setting
 * keeps it, which every seat reads, so the active GM's seat alone writes it:
 * what the table has found, and each change a player asks for.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { seatName } from "../adventure/scene-names.mjs";
import { CLUE, clueBy } from "../adventure/clue.mjs";
import { allKept, copiesOf, heldClues, isKept } from "../adventure/copies.mjs";
import { beatsOf } from "../adventure/beats.mjs";
import { questionItems, questionOf, questionView } from "../adventure/question.mjs";
import { isOut } from "../adventure/question-math.mjs";
import { ANYONE, onRelay, relay } from "../relay.mjs";
import { MOST, SIZE, changed, keepsFound, layout, standing, threadsOf } from "./board-math.mjs";
import { route } from "./route-math.mjs";
import { openGrants, rewardCards, turnReward } from "../rules/grants.mjs";
import { TITLE_N } from "../adventure/scene-flag.mjs";
import { BOARD, boards, stageNow } from "./table-record.mjs";
import { esc, listOf, words, startOf } from "../text.mjs";

/** @typedef {import("./board-math.mjs").Board} Board */

const b = words("Board");
const say = words("Question");

/** @returns {Board} the running adventure's board */
export const boardNow = () => boards().boards?.[String(boards().run)] ?? {};

/** The changes wait for one another here. */
const DESK = {};

const inWorld = (/** @type {string} */ id) => Boolean(game.journal?.has(id));

/** The boards but those of adventures deleted from the world. */
const stillHere = (/** @type {Record<string, Board>} */ all = {}) => Object.fromEntries(Object.entries(all).filter(([id]) => inWorld(id)));

/** Drops the boards of adventures deleted from the world. */
export const clearBoards = () => inTurn(DESK, async () => {
  const was = boards();
  const left = stillHere(was.boards);
  if (!game.user?.isGM || Object.keys(left).length === Object.keys(was.boards ?? {}).length) return;
  await /** @type {any} */ (game.settings).set(MODULE_ID, BOARD, { ...(was.run && inWorld(was.run) ? { run: was.run } : {}), boards: left });
});

/**
 * Makes one change to the running adventure's board, on the GM's seat.
 * @param {(board: Board) => Board|null} make
 * @param {string} [run] the adventure to turn to first
 */
const change = (make, run) => inTurn(DESK, async () => {
  if (!game.user?.isGM) return;
  const was = boards();
  const at = run ?? was.run;
  const next = at && make(was.boards?.[at] ?? {});
  if (!at || !next) return;
  const all = { ...stillHere(was.boards), [at]: next };
  if (at === was.run && JSON.stringify(all) === JSON.stringify(was.boards)) return;
  await /** @type {any} */ (game.settings).set(MODULE_ID, BOARD, { run: at, boards: all });
});

/** The cards with a core clue behind them, as this GM's seat last read them. */
let coreCards = /** @type {Set<string>} */ (new Set());

/**
 * Puts on the board what the table has found, and the GM's links while they are drawn for the players.
 * @param {string} run the adventure's journal's id
 * @param {Pick<Required<Board>, "cards"|"links"> & {cores: string[]}} found cores: the cards with a core clue behind them, which this seat keeps to itself
 */
export async function publish(run, { cards, links, cores }) {
  coreCards = new Set(cores);
  if (game.users?.activeGM?.isSelf) await change((was) => ({ ...was, cards: was.give === false ? [] : cards, links: was.auto && was.give !== false ? links : [] }), run);
}

/**
 * Turns one of the GM's switches: whether found clues go on the board, whether the GM's links are drawn, and whether a finder keeps a new clue until it is shown.
 * What is switched off leaves the players' seats at once; the GM's next redraw puts back what is switched on.
 * @param {"give"|"auto"|"keep"} field
 */
export const flip = (field) => change((was) => {
  if (field === "keep") return { ...was, keep: !was.keep };
  return field === "give" ? { ...was, give: was.give === false, cards: [], links: [] } : { ...was, auto: !was.auto, links: [] };
});

/** What the players wrote on an adventure's board: their cards, their threads and the table's notes. */
export function writtenOn(/** @type {string} */ run) {
  const { notes = {}, threads = {}, table = "" } = boards().boards?.[run] ?? {};
  return Object.keys(notes).length + Object.keys(threads).length + Number(Boolean(table));
}

/** Takes what the players wrote off an adventure's board, whichever adventure is up. */
export const wipe = (/** @type {string} */ run) => inTurn(DESK, async () => {
  const was = boards();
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

/** Where each Scene of the running adventure stands in it. */
const scenesNow = () => (game.scenes?.contents ?? []).map((/** @type {any} */ doc) => ({ doc, a: doc.getFlag(MODULE_ID, "adventure") })).filter(({ a }) => a?.journal === boards().run);

/** The Scene of the running adventure with a number. */
const sceneAt = (/** @type {number} */ n) => scenesNow().find(({ a }) => Number(a.n) === n)?.doc;

/**
 * The clues kept back that this seat sees: every one for the GM, for a player those of the heroes they own.
 * They are read from the heroes' own copies, so that no setting tells of them.
 * @returns {import("./board-math.mjs").Kept[]}
 */
function keptHere() {
  const scenes = scenesNow().map(({ a }) => ({ n: Number(a.n), book: String(a.book), keys: new Set(beatsOf(a).flatMap((x) => x.clues)) }));
  return [...heldClues()].flatMap(([uuid, copies]) => {
    const [copy] = copies;
    if (!uuid || !copies.every(isKept) || !copies.some((i) => i.parent.isOwner)) return [];
    const { book, key, text, lead } = copy.system;
    const id = String(key || uuid.split(".").at(-1));
    const at = scenes.find((x) => x.book === book && x.keys.has(id));
    return at ? [{ id, scene: at.n, text: String(text).trim() || String(lead), by: copies.map((i) => i.parent.name).join(", ") }] : [];
  });
}

/**
 * Shows the whole table a clue that is kept back, for the GM or a player of a hero who holds it, and says so in chat.
 * @param {string} id the clue's id on the board
 * @param {any} user who asks
 */
async function show(id, user) {
  const books = new Set(scenesNow().map(({ a }) => String(a.book)));
  const world = [...books].map((book) => clueBy(book, id)).find(Boolean);
  const copies = copiesOf(world);
  if (!copies.length || !allKept(copies, []) || !(user.isGM || copies.some((i) => i.parent.testUserPermission(user, "OWNER")))) return;
  const { showClue } = await import("../adventure/found.mjs");
  await showClue(copies);
  const { text, lead } = copies[0].system;
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({ content: `<div class="sots-extras sots-look"><p>${esc(b("Shown", { name: copies.map((i) => i.parent.name).join(", ") }))}</p><ul><li>${esc(String(text).trim() || String(lead))}</li></ul></div>` }));
}

/** The running adventure's open questions, each in the scene it is asked in; one from before play stands before them all. out: whether the whole table sees it here */
function questionsNow() {
  const { n: here, trail = [] } = stageNow();
  const been = new Set([TITLE_N, Number(here), ...trail.map((/** @type {{n: number}} */ x) => x.n)]);
  const scenes = scenesNow();
  const n = new Map(scenes.map(({ doc, a }) => [String(doc.uuid), Number(a.n)]));
  return [...new Set(scenes.map(({ a }) => String(a.book)))].flatMap((book) => questionItems(book).map(questionOf).map((q) => {
    const at = n.get(q.asked) ?? TITLE_N;
    return { q, book, n: at, out: isOut(q, been.has(at)) };
  }));
}

/** Those the whole table sees, by id: what a thread may be tied to. */
const askedOfAll = () => questionsNow().filter(({ out }) => out).map(({ q }) => q.id);

/** The questions this seat sees as the board's cards: every one for the GM. */
const askedHere = () => questionsNow().filter(({ out }) => game.user?.isGM || out).map(({ q, book, n, out }) => {
  const view = questionView(q, book, "board");
  const own = Boolean(view.own);
  const typed = own || !view.picks;
  const { open, back = [] } = view;
  return { view, id: q.id, scene: n, text: q.name, answer: q.answer || say("Unknown"), field: open && (q.who === "table" || !view.answered), own, typed, returns: back.length ? say("CardReturns", { where: listOf(back) }) : "", secret: !out };
});

/** The running adventure's own rewards that this seat sees, in its last scene, since they come at its end. */
function rewardsHere() {
  const last = Math.max(TITLE_N, ...scenesNow().map(({ a }) => Number(a.n)));
  return rewardCards(String(boards().run)).map(({ key, text, when, given, shown }) => {
    const footOf = () => {
      if (given === null) return when || b("RewardOpen");
      return given ? b("RewardGiven", { name: given }) : b("RewardParty");
    };
    return { id: key, scene: last, text, foot: footOf(), open: given === null, shown, secret: given === null && !shown };
  });
}

/** Shows the players a reward of the running adventure, or hides it again. */
export const turnPromise = (/** @type {string} */ key) => turnReward(String(boards().run), key);

/** Opens what gives the running adventure's rewards. */
export const giveRewards = () => openGrants({ reason: "end", adventure: String(boards().run) });

/** The running adventure's core clues, for the GM: the board tells the players of one only where they may know. */
function coresNow() {
  if (!game.user?.isGM) return () => false;
  const books = [...new Set(scenesNow().map(({ a }) => String(a.book)))];
  return (/** @type {{id: string}} */ { id }) => coreCards.has(id) || books.some((book) => clueBy(book, id)?.system.core);
}

/**
 * What a card is, and whether the adventure needs it, as its two marks.
 * @param {ReturnType<typeof standing>[number]} c
 * @param {boolean} core
 */
function marksOf(c, core) {
  if (c.kind === "note") return {};
  if (c.kind === "question") return { mark: { key: c.view.mark, label: c.view.whoSays }, need: game.user?.isGM && c.view.critical ? { key: "critical", label: say("Critical") } : null };
  if (c.kind === "reward") return { mark: { key: "reward", label: b("Reward") } };
  return { mark: { key: "clue", label: b("Clue") }, need: core ? { key: "core", label: game.i18n?.localize("SOTS-EXTRAS.Dashboard.Core") ?? "" } : null };
}

/** Who sees a clue kept back, as this seat reads it. */
const keptBy = (/** @type {string} */ names) => (game.user?.isGM || names !== game.user?.character?.name ? b("OnlyThey", { name: names }) : b("OnlyMe"));

/** The last drawing: threads are laid again only when a card or a thread moved. */
let last = { key: "", paths: /** @type {ReturnType<typeof route>} */ ([]) };

/**
 * The board as this seat sees it.
 * @param {{tie: string, thread: string}} at the card whose pin this seat picked first, and the thread it picked
 */
export function boardView({ tie, thread }) {
  const board = boardNow();
  const cards = standing(board, keptHere(), askedHere(), rewardsHere());
  const isCore = coresNow();
  const { w, h, bands, boxes } = layout(cards);
  const threads = threadsOf(board, askedOfAll());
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
    bands: bands.map((x) => ({ ...x, title: x.scene === TITLE_N ? say("Before") : seatName(sceneAt(x.scene)) || game.i18n?.format("SOTS-EXTRAS.Dashboard.SceneN", { n: String(x.scene) }) })),
    cards: cards.map((c, i) => {
      const footOf = () => {
        if (c.kind === "note") return b("NoteBy", { name: c.by });
        if (c.kind === "kept") return keptBy(c.by);
        if (c.kind === "lead") return b("Open");
        if (c.kind === "reward") return c.foot ?? "";
        if (c.kind === "question" && !c.view.answered) return c.secret ? "" : say("CardOpen");
        if (c.kind === "question") return c.secret ? "" : (c.view.whoSays ?? "");
        return c.by ? b("FoundBy", { name: c.by }) : "";
      };
      return ({
        ...c,
        ...boxes[i],
        written: c.kind === "note",
        kept: c.kind === "kept",
        question: c.kind === "question" && c.view,
        reward: c.kind === "reward",
        ...marksOf(c, Boolean(c.core) || isCore(c)),
        foot: footOf(),
        hint: c.loose && c.kind !== "reward" ? [footOf(), b("TieLater")].filter(Boolean).join(". ") : footOf(),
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
    keep: keepsFound(board),
  };
}

export function registerBoard(/** @type {() => void} */ rerender) {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, BOARD, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
  });
  // a hero's copy given, shown or taken changes what a seat sees
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ item) => {
      if (item.type === CLUE && item.parent) rerender();
    });
  }
  // a reward given, shown or changed is on the adventure's journal
  Hooks.on(/** @type {any} */ ("updateJournalEntry"), (/** @type {any} */ journal, /** @type {any} */ made) => {
    if (journal.id === boards().run && made.flags?.[MODULE_ID]?.rewards) rerender();
  });
  // every player writes on the board; whose clue may be shown is asked in show()
  onRelay("board", ANYONE, (what, user) => {
    if (what?.do === "show") return inTurn(DESK, () => show(String(what.id), user));
    if (what?.do === "write" && !sceneAt(what.scene)) return undefined;
    return change((was) => changed(was, what, { id: foundry.utils.randomID(), by: writerOf(user), asked: askedOfAll() }));
  });
}
