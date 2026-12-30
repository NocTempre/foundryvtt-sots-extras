/**
 * What the table has done and sees, in three world settings: each adventure's
 * progress, which the GM's seat reads, and the stage and the clue board, which every seat reads.
 * Which adventure runs, and which of its scenes the table is on, are read here too.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { adventures as adventureJournals, idOf, scenesOf as storedScenes } from "../adventure/scenes.mjs";
import { keepsFound } from "./board-math.mjs";
import { settled } from "./clue-state.mjs";

/** The world setting that holds each adventure's progress, by the adventure's import id. */
export const DASHBOARD = "dashboard";
/** The world setting that holds the clue board: the adventure the table runs, and each adventure's board by its journal's id. */
export const BOARD = "board";
/** The world setting that holds the stage: what the GM put in front of the table. */
export const STAGE = "stage";

/**
 * An adventure's scenes, a follow-up of a clue it lacks shown like any other.
 * @param {any} journal
 */
export const scenesOf = (journal) => settled(storedScenes(journal));

/**
 * @typedef {object} Progress one adventure's progress at the table
 * @property {number} [scene] the scene the GM has open, by number
 * @property {number[]} [visited] the scenes the table has been to, in order
 * @property {Record<string, string>} [focus] the beat each scene is on, by scene number: its id
 * @property {Record<string, string[]>} [places] the beats the heroes have been at in each scene, by id
 * @property {Record<string, string[]>} [shown] the places of each scene shown to the players, by id
 * @property {Record<string, string[]>} [opened] the paths of each scene the GM opened, by their keys (ways.mjs)
 * @property {import("./clue-state.mjs").Found} found the clues found, by id
 * @property {import("./clue-flow.mjs").Led} [led] the clues whose lead the table has and whose answer it does not, by id
 * @property {string[]} [given] kept by older worlds, no longer read
 */

/**
 * @typedef {object} Stage what the GM put in front of the table; every seat reads it
 * @property {string} [adventure] the adventure the screen runs, by its journal's id; the world's first while unset or gone
 * @property {"stage"|"map"|"board"} [mode] the middle of the screen; a fight lays over either
 * @property {string} [scene] the open scene's title
 * @property {number} [n] the open scene's number
 * @property {string} [sceneId] the open scene's Scene, where whoever is in it stands
 * @property {string|null} [presented] the journal page on the stage, by uuid
 * @property {{uuid: string, name: string, img: string, initial?: string, line: string, named?: boolean, fight?: string}|null} [speaker] who is speaking, their line, whether the players read the name of one who is hidden, and the fight it was said in
 * @property {string[]} [shown] the journal pages presented, in order, by uuid
 * @property {{key: string, name: string, who: string}[]} [tries] abilities that would find a clue still unfound
 * @property {ReturnType<typeof import("./clue-flow.mjs").playersView>} [leads] what the players know of the open scene, in their words only
 * @property {Record<string, string>} [hints] each hero's first such ability, by actor id
 * @property {TrailScene[]} [trail] the scenes the table has been to, for the players' map
 * @property {{src: string, spots: import("../adventure/picture.mjs").SpotView[]}|null} [picture] the open scene's picture and its found spots, for the players' map
 * @property {import("../adventure/ways.mjs").Told|null} [places] what the players know of the open scene's places, for their row and map
 * @property {{name: string, questions: import("../adventure/scene-flag.mjs").Question[]}|null} [opening] the title scene's name and its questions with the table's answers, while it is open
 * @property {import("../adventure/scene-flag.mjs").Question[]} [asks] the questions of any other scene, with the table's answers
 */

/** @typedef {{n: number, title: string, outs: number[], ins: number[], leads: boolean, kind: string}} TrailScene */

/** @type {Map<string, any>} each record on its way to the server, by its setting */
const saving = new Map();

/** @returns {any} a record as last saved here, though the server has yet to answer: what is saved next builds on it, never on the one before */
const recordOf = (/** @type {string} */ key) => saving.get(key) ?? /** @type {any} */ (game.settings)?.get(MODULE_ID, key) ?? {};

/** @type {Map<string, Promise<any>>} the last write of each record: the server gets them one after another, in the order they were made */
const writes = new Map();

async function saveRecord(/** @type {string} */ key, /** @type {any} */ value) {
  saving.set(key, value);
  const write = (writes.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => /** @type {any} */ (game.settings)?.set(MODULE_ID, key, value));
  writes.set(key, write);
  try {
    await write;
  } finally {
    if (saving.get(key) === value) saving.delete(key);
  }
}

/** @returns {Partial<Record<string, Progress>>} */
const allProgress = () => recordOf(DASHBOARD);

/** @returns {{run?: string, boards?: Record<string, import("./board-math.mjs").Board>}} */
export const boards = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, BOARD) ?? {};

/** Whether what a hero finds in an adventure is theirs to show: the GM's switch on its clue board, while found clues go on it. */
export const keepsNew = (/** @type {string|undefined} */ journalId) => keepsFound(boards().boards?.[String(journalId)] ?? {});

/** The clues the table has found in an adventure. */
export const foundIn = (/** @type {any} */ journal) => progressOf(idOf(journal)).found;

/**
 * @param {string} id
 * @returns {Progress}
 */
export const progressOf = (id) => ({ ...allProgress()[id], found: allProgress()[id]?.found ?? {} });

/**
 * Changes an adventure's progress, on a GM's seat alone. Read and saved in one go, so two changes at once both stay.
 * @param {string} id idOf(journal)
 * @param {(now: Progress) => Progress} change what it is now, a save on its way included; given back as it was, nothing is written
 */
export async function editProgress(id, change) {
  if (!game.user?.isGM) return;
  const now = progressOf(id);
  const next = change(now);
  if (next !== now) await saveRecord(DASHBOARD, { ...allProgress(), [id]: next });
}

/** Whether the table has played any of some adventures. */
export const hasProgress = (/** @type {(id: string) => boolean} */ of) => Object.keys(allProgress()).some(of);

/**
 * Forgets adventures that are gone from the world: what was found in them, and the stage where one of them stood on it.
 * @param {(id: string) => boolean} of whether an adventure is one of them, by idOf
 * @param {string[]} journals their journals' ids
 */
export async function forgetAdventures(of, journals) {
  if (!game.user?.isGM) return;
  if (hasProgress(of)) await saveRecord(DASHBOARD, Object.fromEntries(Object.entries(allProgress()).filter(([id]) => !of(id))));
  const { adventure } = stageNow();
  if (adventure && journals.includes(adventure)) await saveRecord(STAGE, {});
}

/** @returns {Stage} */
export const stageNow = () => recordOf(STAGE);

/**
 * Changes the stage; only the GM's seat keeps it.
 * @param {Partial<Stage>} change
 */
export async function setStage(change) {
  if (!game.user?.isGM) return;
  await saveRecord(STAGE, { ...stageNow(), ...change });
}

/** @returns {any[]} the imported adventures: GM journals whose scenes are Scenes */
export const adventures = () => {
  const told = new Set((game.scenes?.contents ?? []).map((/** @type {any} */ s) => s.getFlag(MODULE_ID, "adventure")?.journal));
  return adventureJournals().filter((/** @type {any} */ j) => told.has(j.id));
};

/** @returns {any} the adventure the screen runs: the one the GM chose, else the world's first */
export const running = () => {
  const list = adventures();
  return list.find((/** @type {any} */ j) => j.id === stageNow().adventure) ?? list[0] ?? null;
};

/** The journal of another adventure this GM prepares on the stage while the table plays its own, by id, or "". */
let apart = "";

/**
 * Puts another adventure on this GM's own screen, to prepare it; "" goes back to the one that runs.
 * @param {string} id the adventure journal's id
 */
export const prepare = (id) => {
  apart = id;
};

/** @returns {any} the adventure on this GM's screen: the one that runs, or another being prepared */
export const atHand = () => adventures().find((/** @type {any} */ j) => j.id === apart) ?? running();

/** Whether an adventure is only prepared: the table plays another, so nothing of it reaches the stage. */
export const isApart = (/** @type {any} */ journal) => Boolean(journal) && journal.id !== running()?.id;

/**
 * The number of the scene the table is on: Foundry's active one while it is this
 * adventure's, so its navigation and the screen say the same; else the one the
 * adventure was left on.
 * @param {any} journal
 * @param {{scene?: number}} progress
 * @returns {number|undefined}
 */
export const tableOn = (journal, progress) => {
  const a = /** @type {any} */ (game.scenes?.active)?.getFlag(MODULE_ID, "adventure");
  return a?.journal === journal?.id ? Number(a.n) : progress.scene;
};

/**
 * What the table is playing, for what lasts "this scene": an adventure's scene
 * stays the same one while a battle map is up for it, whether or not the GM ever
 * picked the adventure. With no adventure under way it is Foundry's active Scene.
 * @returns {string}
 */
export function sceneInPlay() {
  const active = /** @type {any} */ (game.scenes?.active);
  const a = active?.getFlag(MODULE_ID, "adventure");
  const journal = /** @type {any} */ (a ? game.journal?.get(a.journal) : running());
  const n = journal ? tableOn(journal, progressOf(idOf(journal))) : undefined;
  return n === undefined ? String(active?.id ?? "none") : `${journal.id}.${n}`;
}

/**
 * Whether a scene is played on the screen: one of an adventure's scenes. Any
 * other scene, a battle map, is played on the canvas, with the screen stepped aside.
 * @param {any} scene
 */
export const onScreen = (scene) => Boolean(scene?.getFlag?.(MODULE_ID, "adventure"));
