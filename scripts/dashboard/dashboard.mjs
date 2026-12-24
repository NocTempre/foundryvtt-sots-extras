/**
 * The scene screen: the open scene's art over the whole canvas, under
 * Foundry's own frame, the same for GM and players. On it stand what is
 * presented, who speaks and the cast, or at Map the scenes joined by their
 * links. It has no bar of its own: what it shows is picked from a group in
 * Foundry's scene controls, whose lists (clues, handouts, notes) open one at a
 * time in a drawer beside them; scenes and adventures are picked and added in
 * Foundry's scene navigation, never here, and the GM's beat sits under it. In a fight the
 * carousel (carousel.mjs) takes the stage's place, and Foundry's combat
 * tracker starts and ends it.
 *
 * Seats read different things. The GM's seat reads the adventure journal and
 * the table's progress, and keeps the stage: a world setting holding only what
 * the GM put in front of the table. A player's seat reads that, the shared
 * clue board, the heroes and the tokens players can see, never the
 * adventure journal.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { openGrants } from "../rules/grants.mjs";
import { pursuit } from "../rules/chase.mjs";
import { openPursuit } from "../rules/chase-app.mjs";
import { contest, contestsOffered, openContest } from "../rules/contest.mjs";
import { hazardsOffered, openHazards } from "../rules/hazards.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { ABILITIES, abilityKey } from "../sheet/abilities.mjs";
import { LOW_KEY } from "../sheet/life-math.mjs";
import { lowChoice, lowRepute } from "../sheet/lifestyle.mjs";
import { read } from "../sheet/lists.mjs";
import { allegianceName } from "../adventure/allegiances.mjs";
import { coreOwed, finders, foundBy, freeLeads, halves, isOpen, linkNames, lookWith, settled, tries, visibleClues } from "./clue-state.mjs";
import { openerRule } from "./clue-chains.mjs";
import { boardOf, exitsOf, playersView, recordFor, stateOf as clueState, waysOut, withFacts, writtenLeads } from "./clue-flow.mjs";
import { allThere, crossOver, haunt, lookOf, ON_CARD, sideOf } from "./spirit.mjs";
import { ask, boardNow, boardView, flip, publish, registerBoard } from "./board.mjs";
import { CLUE, clueName, finderName, openClue } from "../adventure/clue.mjs";
import { threadEnds, threadKey } from "./board-math.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { heroesHere, isUnseen, partyHeroes } from "../party.mjs";
import { art, cardWords, castCards, initial, leave, offered, place, turnEye, wireBar } from "./cast-bar.mjs";
import { placeCarousel } from "./carousel.mjs";
import { adventures as adventureJournals, idOf, scenesOf as storedScenes } from "../adventure/scenes.mjs";
import { edgesOf, mapSvg } from "../importer/adventure.mjs";
import { asksHtml, wireAsks } from "../adventure/beat-asks.mjs";
import { beatsOf } from "../adventure/beats.mjs";
import { addRound, askTurn, dropRound, editTurn, montageView } from "../adventure/montage.mjs";
import { dropBeat, endingsAt, questionsOf, stepBeat, withEndings } from "../adventure/scene-flag.mjs";
import { pictureView } from "../adventure/picture.mjs";
import { roomsSeen, roomsTold, roomsView, wireRooms } from "../adventure/rooms.mjs";
import { handoutOf, shownWith } from "../adventure/handouts.mjs";
import { playerName } from "../adventure/scene-names.mjs";
import { newAdventure, newScene, screenParts, wire } from "../adventure/scene-edit.mjs";
import { RedrawsParts } from "../sheet/parts.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { shownOn } from "../rules/effects.mjs";
import { setEffect } from "../rules/in-effect.mjs";
import { nameOf, ranksNow } from "../rules/ranks.mjs";
import { hallRanks } from "../rules/sanctum.mjs";
import { cleanseScar, enterScar, scarView, setScar } from "../rules/scars.mjs";
import { setQuestions } from "../adventure/title.mjs";
import { esc, words, startOf } from "../text.mjs";
import { int } from "../numbers.mjs";
import { actorWith } from "../find.mjs";

/** How much of a clue's text names it. */
const NAME = 60;
/** What a key that stands for an ally starts with. */
const ALLY = "ally:";
/** The gap round what the screen draws, in pixels, and the room Foundry's own parts take where they are not there to measure. */
const GAP = 8;
const BARE = { controls: 88, sidebar: 48, hotbar: 144 };
/** The room a fight needs beside the chat's pop-ups, in letters' heights. */
const FIGHT = 52;
/** The least height of a beat's note, in pixels. */
const NOTE = 48;
/** How long, in thousandths of a second, changes to the scenes settle, and Foundry's list of them slides. */
const SETTLES = 250;
const SLIDES = 300;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The world setting that holds each adventure's progress, by the adventure's import id. */
export const DASHBOARD = "dashboard";
/** The world setting that holds the stage: what the GM put in front of the table. */
export const STAGE = "stage";

const t = words("Dashboard");
const s = words("Screen");

/**
 * An adventure's scenes, a follow-up of a clue it lacks shown like any other.
 * @param {any} journal
 */
export const scenesOf = (journal) => settled(storedScenes(journal));

/**
 * @typedef {object} Progress one adventure's progress at the table
 * @property {number} [scene] the scene the GM has open, by number
 * @property {number[]} [visited] the scenes the table has been to, in order
 * @property {Record<string, number>} [beat] the beat each scene is on, by scene number
 * @property {Record<string, string[]>} [places] the places the heroes have been in each scene, by the beats' ids
 * @property {import("./clue-state.mjs").Found} found the clues found, by id
 * @property {import("./clue-flow.mjs").Led} [led] the clues whose lead the table has and whose answer it does not, by id
 * @property {string[]} [given] the free leads the table was given, by id: one the GM takes back is not given again
 */

/**
 * @typedef {object} Stage what the GM put in front of the table; every seat reads it
 * @property {string} [adventure] the adventure the screen runs, by its journal's id; the world's first while unset or gone
 * @property {"stage"|"map"|"board"} [mode] the middle of the screen; a fight lays over either
 * @property {string} [scene] the open scene's title
 * @property {number} [n] the open scene's number
 * @property {string} [sceneId] the open scene's Scene, where whoever is in it stands
 * @property {string|null} [presented] the journal page on the stage, by uuid
 * @property {{uuid: string, name: string, img: string, initial?: string, line: string, fight?: string}|null} [speaker] who is speaking, their line, and the fight it was said in
 * @property {string[]} [shown] the journal pages presented, in order, by uuid
 * @property {{key: string, name: string, who: string}[]} [tries] abilities that would find a clue still unfound
 * @property {ReturnType<typeof playersView>} [leads] what the players know of the open scene, in their words only
 * @property {Record<string, string>} [hints] each hero's first such ability, by actor id
 * @property {TrailScene[]} [trail] the scenes the table has been to, for the players' map
 * @property {{src: string, spots: import("../adventure/picture.mjs").SpotView[]}|null} [picture] the open scene's picture and its found spots, for the players' map
 * @property {import("../adventure/room-math.mjs").Rooms|null} [rooms] what the players know of the open scene's rooms, for their map
 * @property {{name: string, questions: import("../adventure/scene-flag.mjs").Question[]}|null} [opening] the title scene's name and its questions with the table's answers, while it is open
 * @property {import("../adventure/scene-flag.mjs").Question[]} [asks] the questions of any other scene, with the table's answers
 */

/** @typedef {{n: number, title: string, outs: number[], ins: number[], leads: boolean, kind: string}} TrailScene */

/** What the players may read a typed scene as: its navigation name, never the printed one. */
const told = (/** @type {{scene: string}|null|undefined} */ x) => playerName(game.scenes?.get(x?.scene ?? ""));

/**
 * The scenes the table has been to, joined only by the links between them: what a player's map may show.
 * @param {any[]} scenes
 * @param {number[]} visited
 * @returns {TrailScene[]}
 */
const trailOf = (scenes, visited) => {
  const been = new Set(visited);
  return scenes.filter((x) => been.has(x.n)).map((x) => ({ n: x.n, title: told(x), outs: x.outs.filter((/** @type {number} */ n) => been.has(n)), ins: x.ins.filter((/** @type {number} */ n) => been.has(n)), leads: true, kind: "" }));
};

/**
 * The map's drawing: scenes joined by their links, each box marked current, visited or not reached.
 * @param {TrailScene[]} scenes
 * @param {number|undefined} current
 * @param {number[]} visited
 * @param {boolean} [key] whether the legend goes under it: it speaks to the GM checking the links
 */
const graphOf = (scenes, current, visited, key = false) =>
  mapSvg(scenes, edgesOf(scenes), key ? { solid: game.i18n?.localize("SOTS-EXTRAS.Scene.MapSolid") ?? "", faded: game.i18n?.localize("SOTS-EXTRAS.Scene.MapFaded") ?? "", dashed: game.i18n?.localize("SOTS-EXTRAS.Scene.MapDashed") ?? "", waiting: game.i18n?.localize("SOTS-EXTRAS.Scene.MapWaiting") ?? "", starts: game.i18n?.localize("SOTS-EXTRAS.Scene.Starts") ?? "" } : undefined).replace(
    /<g data-sots-scene="(?<n>\d+)">/gu,
    (_m, n) => {
      const standOf = () => {
        if (Number(n) === current) return "current";
        return visited.includes(Number(n)) ? "visited" : "unreached";
      };
      return `<g data-sots-scene="${n}" class="is-${standOf()}">`;
    },
  );

/**
 * A player's map: the scenes the table has been to and the open scene's found spots, from the stage, never the adventure journal.
 * @param {Stage} stage
 * @param {boolean} graph the seat asked for the scenes over the picture
 */
function playerMap(stage, graph) {
  const whichTrail = () => {
    if (stage.trail?.length) return stage.trail;
    return stage.n ? [{ n: stage.n, title: stage.scene ?? "", outs: [], ins: [], leads: true, kind: "" }] : [];
  };
  const trail = whichTrail();
  const picture = stage.picture ?? null;
  const rooms = roomsSeen(stage.rooms);
  const drawn = Boolean(picture ?? rooms);
  if (!trail.length && !drawn) return null;
  const kind = drawn && !graph ? "picture" : "graph";
  return { kind, drawn, rooms, picture, svg: trail.length ? graphOf(trail, stage.n, trail.map((x) => x.n)) : "", scene: stage.scene ?? "", beats: [], fight: Boolean(/** @type {any} */ (game).combat?.started) };
}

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

/** The clues the table has found in an adventure. */
export const foundIn = (/** @type {any} */ journal) => progressOf(idOf(journal)).found;

/**
 * @param {string} id
 * @returns {Progress}
 */
const progressOf = (id) => ({ ...allProgress()[id], found: allProgress()[id]?.found ?? {} });

/**
 * @param {string} id
 * @param {Progress} progress
 */
async function saveProgress(id, progress) {
  await saveRecord(DASHBOARD, { ...allProgress(), [id]: progress });
}

/**
 * How a beat stands: the one the scene is on, one done, or one ahead. A place is done once the heroes have been there.
 * @param {{id?: string, place?: boolean}} beat
 * @param {number} i its place in the scene
 * @param {number} at the beat the scene is on
 * @param {string[]} [been] the places visited, by id
 */
const stateOf = (beat, i, at, been = []) => {
  if (i === at) return "current";
  return (beat.place ? been.includes(String(beat.id)) : i < at) ? "done" : "ahead";
};

/**
 * Where a beat stands among the endings it is one of: whether it opens or closes their group on the bar, and whether it happens.
 * @param {any[]} sections
 * @param {number} i
 */
function endingOf(sections, i) {
  const { from, to } = endingsAt(sections, i);
  return from === to ? {} : { ending: true, opens: i === from, closes: i === to, out: Boolean(sections[i].out) };
}

/**
 * Where the table stands in a scene: the clues each beat shows, the beat it is
 * on (the one the GM moved to, else the first with a clue still to find), and
 * the beats still open: that one, and each played that has a clue to find.
 * @param {any} scene
 * @param {Progress} progress
 * @returns {{shown: any[][], pick: number, open: number[]}}
 */
function standing(scene, progress) {
  const shown = scene.sections.map((/** @type {any} */ x) => visibleClues(x, progress.found));
  const kept = progress.beat?.[scene.n];
  const left = (/** @type {any[]} */ clues) => clues.some((c) => !progress.found[c.id]);
  const pick = kept !== undefined ? Math.min(Math.max(0, kept), Math.max(0, shown.length - 1)) : Math.max(0, shown.findIndex(left));
  const open = shown.map((/** @type {any[]} */ _, /** @type {number} */ i) => i).filter((/** @type {number} */ i) => i === pick || (stateOf(scene.sections[i], i, pick, progress.places?.[scene.n]) === "done" && left(shown[i])));
  return { shown, pick, open };
}

const cluesIn = (/** @type {any[]} */ scenes) => scenes.flatMap((x) => x.sections.flatMap((/** @type {any} */ y) => y.clues));

/** A text cut short at a word, for a row or a name. */

/** A clue's name on a row: the one the GM gave it, or how it starts, since the row says who finds it. */
export function rowName(/** @type {any} */ c) {
  const { lead, learn } = halves(c);
  const printed = clueName(c, finderName);
  if (c.name && c.name !== printed) return String(c.name);
  return startOf(lead || learn, NAME) || t("Manage.NoText");
}

/** What the middle shows: the stage, unless told the map or the clue board. */
const modeOf = (/** @type {string|null|undefined} */ mode) => (mode === "map" || mode === "board" ? mode : "stage");

/** @returns {Stage} */
const stageNow = () => recordOf(STAGE);

/**
 * Changes the stage; only the GM's seat keeps it.
 * @param {Partial<Stage>} change
 */
async function setStage(change) {
  if (!game.user?.isGM) return;
  await saveRecord(STAGE, { ...stageNow(), ...change });
}

/** @returns {any[]} the imported adventures: GM journals whose scenes are Scenes */
const adventures = () => adventureJournals().filter((/** @type {any} */ j) => scenesOf(j).length);

/** @returns {any} the adventure the screen runs: the one the GM chose, else the world's first */
export const running = () => {
  const list = adventures();
  return list.find((/** @type {any} */ j) => j.id === stageNow().adventure) ?? list[0] ?? null;
};

/**
 * The number of the scene the table is on: Foundry's active one while it is this
 * adventure's, so its navigation and the screen say the same; else the one the
 * adventure was left on.
 * @param {any} journal
 * @param {{scene?: number}} progress
 * @returns {number|undefined}
 */
const tableOn = (journal, progress) => {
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

/** Whose card something on the bar is in. */
const actorOn = (/** @type {HTMLElement} */ target) => game.actors?.get(String(target.closest(".sots-screen-tile")?.getAttribute("data-id")));

/** What is in effect on a hero, as the tokens on their tile; who owns the hero may end it. Spirits and their world are on the card itself instead. */
const tokensOf = (/** @type {any} */ actor) => ({ effects: shownOn(actor).filter((e) => !ON_CARD.includes(e.id)), mine: Boolean(actor?.isOwner), ...sideOf(actor) });

/**
 * The factions a hero knows things about, by uuid: a rank as an Ally or as an
 * Enemy finds clues alike, a Favor or a Grudge does not (the online article on
 * politics). One on both sides is held at its higher rank.
 * @param {any} actor
 * @returns {Map<string, {name: string, rank: number}>}
 */
function factionsOf(actor) {
  const held = new Map();
  for (const e of read("allegiances", actor.getFlag(MODULE_ID, "sheet")?.allegiances)) {
    if (e.uuid && e.rating > (held.get(e.uuid)?.rank ?? 0)) held.set(e.uuid, { name: e.name, rank: e.rating });
  }
  return held;
}

/**
 * The heroes at the table, as the clue tools read them.
 * @param {any[]} [actors] the party's, or those of it in a scene
 * @returns {(import("./clue-state.mjs").Hero & {img: string})[]}
 */
export function heroes(actors = partyHeroes()) {
  const general = Math.max(1, int(rulesValues().clueGeneral));
  return actors.map((a) => {
    /** @type {Record<string, number>} */
    const ratings = {};
    /** @type {Record<string, number>} */
    const least = {};
    for (const item of a.items) {
      if (item.type !== "investigativeAbility" && item.type !== "generalAbility") continue;
      const key = abilityKey(item, MODULE_ID);
      // an Investigative ability's ranks are what the items on the hero make them
      if (!key || item.type === "investigativeAbility") continue;
      ratings[key] = Number(item.system.rating ?? 0);
      least[key] = general;
    }
    for (const [key, r] of Object.entries(ranksNow(a))) ratings[key] = r?.n ?? 0;
    ratings[LOW_KEY] = lowRepute(a);
    const held = factionsOf(a);
    /** @type {Record<string, string>} what the sanctum the hero is in finds a clue by, and where in it */
    const halls = {};
    for (const h of hallRanks(a)) {
      const own = h.uuid ? (held.get(h.uuid)?.rank ?? 0) : (ratings[h.key] ?? 0);
      if (h.rank <= own) continue;
      halls[h.uuid || h.key] = h.where;
      if (h.uuid) held.set(h.uuid, { name: h.where, rank: h.rank });
      else ratings[h.key] = h.rank;
    }
    return { id: String(a.id), name: String(a.name), img: art(a.img), ratings, least, allies: [...held.keys()], allyRanks: Object.fromEntries([...held].map(([uuid, { rank }]) => [uuid, rank])), halls };
  });
}

/**
 * What a hero can look with: each Investigative ability with a rank, and each Allegiance with one, for or against them.
 * @param {any} actor
 * @returns {{key: string, name: string}[]}
 */
function looksOf(actor) {
  const abilities = Object.entries(ranksNow(actor)).filter(([, r]) => (r?.n ?? 0) > 0).map(([key]) => ({ key, name: nameOf(actor, key) }));
  const own = new Set(abilities.map((a) => a.key));
  const halls = hallRanks(actor).filter((h) => !h.uuid && !own.has(h.key)).map((h) => ({ key: h.key, name: h.where }));
  const allies = [...factionsOf(actor)].map(([uuid, { name }]) => ({ key: `ally:${uuid}`, name }));
  const low = lowRepute(actor) ? [{ key: LOW_KEY, name: lowChoice().label }] : [];
  return [...abilities, ...halls, ...low, ...allies].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Says what the table found in chat, in the players' words only; or tells the GMs alone, with a hero's own players where one is named.
 * @param {string} head
 * @param {{text: string}[]} clues
 * @param {boolean} [gmOnly]
 * @param {any} [hero]
 */
async function say(head, clues, gmOnly = false, hero = null) {
  const list = clues.length ? `<ul>${clues.map((c) => `<li>${esc(c.text)}</li>`).join("")}</ul>` : "";
  const whisper = gmOnly ? (game.users?.filter((/** @type {any} */ u) => u.isGM || hero?.testUserPermission(u, "OWNER")) ?? []).map((/** @type {any} */ u) => u.id) : [];
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({ content: `<div class="sots-extras sots-look"><p>${esc(head)}</p>${list}</div>`, whisper }));
}

/** Every ability's name by its sheet key: the printed one, or what a hero's own item calls it. */
export function abilityNames() {
  /** @type {Record<string, string>} */
  const names = { ...Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])), [LOW_KEY]: lowChoice().label };
  for (const a of game.actors?.contents ?? []) {
    for (const item of /** @type {any} */ (a).items) {
      const key = item.type === "investigativeAbility" || item.type === "generalAbility" ? abilityKey(item, MODULE_ID) : "";
      if (key) names[key] = String(item.name);
    }
  }
  return names;
}

/**
 * The room the screen's panels have inside Foundry's frame: right of the scene
 * controls, under the scene navigation's row, left of the sidebar and above
 * the hotbar and the player list. Chat pop-ups float over it, as they do over the canvas.
 * @returns {{left: number, top: number, right: number, bottom: number}}
 */
function fit() {
  const edge = (/** @type {string} */ sel, /** @type {"right"|"left"|"top"|"bottom"} */ side, /** @type {number} */ fallback) => {
    const box = document.querySelector(sel)?.getBoundingClientRect();
    return box?.width ? box[side] : fallback;
  };
  // collapsed, the navigation is one row of scene buttons above the panels; expanded, its column is kept clear beside them
  const rows = [...document.querySelectorAll("#scene-navigation li, .sots-nav-tools")].map((li) => li.getBoundingClientRect()).filter((r) => r.width && r.height);
  const expanded = Boolean(document.querySelector("#scene-navigation.expanded"));
  const scenes = [...document.querySelectorAll("#scene-navigation li")].map((li) => li.getBoundingClientRect().right);
  const left = Math.max(edge("#scene-controls", "right", BARE.controls), ...(expanded ? [edge("#scene-navigation", "right", 0), ...scenes] : []));
  return {
    left: left + GAP,
    top: Math.max(GAP, ...rows.slice(0, 1).map((r) => r.bottom), edge(".sots-nav-tools", "bottom", 0)) + GAP,
    right: edge("#sidebar", "left", window.innerWidth - BARE.sidebar) - GAP,
    bottom: Math.min(edge("#hotbar", "top", window.innerHeight - BARE.hotbar), edge("#players", "top", window.innerHeight)) - GAP,
  };
}

/**
 * Whether a scene is played on the screen: one of an adventure's scenes. Any
 * other scene, a battle map, is played on the canvas, with the screen stepped aside.
 * @param {any} scene
 */
const onScreen = (scene) => Boolean(scene?.getFlag?.(MODULE_ID, "adventure"));

/** The screen itself, one for each seat. */
export class DashboardApp extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-dashboard",
    classes: ["sots-extras", "sots-dashboard"],
    // no frame and no close: the screen is the scene, in the canvas's place under Foundry's own frame
    window: { title: "SOTS-EXTRAS.Screen.Title", frame: false, resizable: false, minimizable: false },
    position: { width: 928, height: 604 },
    actions: {
      state: DashboardApp.#onState,
      clueRead: DashboardApp.#onClueRead,
      earlier: DashboardApp.#onEarlier,
      cores: DashboardApp.#onCores,
      look: DashboardApp.#onLook,
      // never `tab`: Foundry keeps that action for its own tabs
      beatTo: DashboardApp.#onBeatTo,
      beatBack: DashboardApp.#onBeatBack,
      beatNext: DashboardApp.#onBeatNext,
      beatAdd: DashboardApp.#onBeatAdd,
      beatRemove: DashboardApp.#onBeatRemove,
      beatPlace: DashboardApp.#onBeatPlace,
      beatMontage: DashboardApp.#onBeatMontage,
      beatEither: DashboardApp.#onBeatEither,
      beatNoteEdit: DashboardApp.#onBeatNoteEdit,
      unseat: DashboardApp.#onUnseat,
      castOpen: DashboardApp.#onCastOpen,
      castAdd: DashboardApp.#onCastAdd,
      endEffect: DashboardApp.#onEndEffect,
      spirit: { handler: DashboardApp.#onSpirit, buttons: [0, 2] },
      cross: DashboardApp.#onCross,
      montageAdd: DashboardApp.#onMontage,
      montageRemove: DashboardApp.#onMontage,
      montageAsk: DashboardApp.#onMontage,
      show: DashboardApp.#onShow,
      scarEnter: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void enterScar(game.scenes?.get(String(target.dataset.scene))); },
      scarCleanse: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void cleanseScar(game.scenes?.get(String(target.dataset.scene))); },
      unshow: DashboardApp.#onUnshow,
      page: DashboardApp.#onPage,
      mapKind: DashboardApp.#onMapKind,
      picture: DashboardApp.#onPicture,
      fold: DashboardApp.#onFold,
      speak: DashboardApp.#onSpeak,
      say: DashboardApp.#onSay,
      eye: DashboardApp.#onEye,
      newAdventure: () => { void beginAdventure(); },
      newScene: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void beginScene(target.dataset.journal); },
      importer: DashboardApp.#onImporter,
      hints: DashboardApp.#onHints,
      freeLeads: DashboardApp.#onFreeLeads,
      lookWith: DashboardApp.#onLookWith,
      manage: DashboardApp.#onManage,
      clueOpen: openClue,
      questionAdd: DashboardApp.#onQuestionAdd,
      questionRemove: DashboardApp.#onQuestionRemove,
      boardPin: DashboardApp.#onBoardPin,
      boardThread: DashboardApp.#onBoardThread,
      boardCut: DashboardApp.#onBoardCut,
      boardWrite: () => { void ask({ do: "write", scene: Number(stageNow().n), text: "" }); },
      boardErase: DashboardApp.#onBoardErase,
      boardFlip: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void flip(target.dataset.field === "auto" ? "auto" : "give"); },
    },
  });

  /** The frame, then the drawers and the stage's parts: a change redraws only the parts that show it (parts.mjs). */
  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/dashboard.hbs` },
    ...Object.fromEntries(["lead", "clues", "handouts", "cast", "pages", "notes", "view", "speaker", "strip"].map((id) => {
      const scrollsIn = () => {
        if (id === "view") return [".sots-board-wall", ".sots-room-menu"];
        if (["clues", "handouts", "cast", "notes"].includes(id)) return [".sots-screen-scroll"];
        return id === "strip" ? [".sots-screen-strip", ".sots-screen-add-rows"] : [];
      };
      return [id, {
        template: `modules/${MODULE_ID}/templates/screen-${id}.hbs`,
        scrollable: scrollsIn(),
        templates: ({ view: ["screen-board", "screen-rooms", "questions"], clues: ["questions"] }[id] ?? []).map((n) => `modules/${MODULE_ID}/templates/${n}.hbs`),
      }];
    })),
  };

  /** @param {any} [options] */
  constructor(options = {}) {
    super(options);
    window.addEventListener("resize", () => {
      this.refit();
    });
  }

  /**
   * Lays the screen over the whole window, its panels kept inside the room
   * Foundry's frame leaves, and gives the fight's carousel the stage's place.
   */
  refit() {
    // a screen another has replaced still hears the window resize: only the one in the page lays out
    if (!this.rendered || !this.element.isConnected) return;
    const { innerWidth: w, innerHeight: h } = window;
    const box = fit();
    this.setPosition({ left: 0, top: 0, width: w, height: h });
    // over the map or the canvas the carousel is a small row at the top; over the stage it is the stage
    const small = this.view !== "stage";
    const row = placeCarousel(small ? { large: false, left: Math.max(box.left, ...[...document.querySelectorAll(".sots-nav-tools")].map((e) => e.getBoundingClientRect().right + GAP)), top: 0, right: box.right } : null);
    const top = ["map", "board"].includes(this.view) ? Math.max(box.top, row + GAP) : box.top;
    this.element.style.padding = `${top}px ${Math.max(0, w - box.right)}px ${Math.max(0, h - box.bottom)}px ${box.left}px`;
    const stage = this.element.querySelector(".sots-screen-stage")?.getBoundingClientRect();
    if (!small && stage) {
      // clear of the chat's pop-ups where the fight still has room beside them
      const chat = document.querySelector("#chat-notifications")?.getBoundingClientRect().left || stage.right;
      const right = chat - stage.left >= FIGHT * Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ? Math.min(stage.right, chat - GAP) : stage.right;
      // above the small view of a hero, where one is open
      const dock = (document.querySelector("#sots-extras-mini")?.getBoundingClientRect().top ?? Infinity) - GAP;
      // under the beats, which stay in reach during a fight
      const beats = this.element.querySelector(".sots-screen-beats")?.getBoundingClientRect().bottom;
      placeCarousel({ large: true, left: stage.left, top: beats ? beats + GAP : stage.top, right, bottom: Math.min(stage.bottom, dock) });
    }
  }

  /** What this seat looks at: the stage, the map, or the canvas with the screen stepped aside. */
  get view() {
    if (this.#board) return "canvas";
    return modeOf(this.#mode ?? stageNow().mode);
  }

  /** The moment the open drawer is kept for: each has its own, and so has every fight, so one opens clear and the GM's clues come back after it. */
  get #moment() {
    if (this.#board) return "canvas";
    const combat = /** @type {any} */ (game).combat;
    if (combat?.started) return `fight.${combat.id}`;
    return this.#prep != null ? "prep" : "rest";
  }

  /** The drawer open beside the scene controls, or "". */
  get pane() {
    return this.#panes[this.#moment] ?? (game.user?.isGM ? { rest: "clues", prep: "cast" }[this.#moment] ?? "" : "");
  }

  /**
   * Opens a drawer, or closes the one that is open.
   * @param {string} pane
   */
  async togglePane(pane) {
    this.#panes[this.#moment] = this.pane === pane ? "" : pane;
    await this.render();
  }

  /**
   * Switches what this seat looks at. Stage, Map and Clue board are the table's when the GM picks them, a player's only their own; the canvas is each seat's own.
   * @param {string} view
   */
  async setView(view) {
    await this.setBoard(view === "canvas");
    if (view === "canvas") return;
    const mode = modeOf(view);
    if (game.user?.isGM) {
      this.#mode = null;
      if ((stageNow().mode ?? "stage") !== mode) await setStage({ mode });
    } else {
      this.#mode = mode === (stageNow().mode ?? "stage") ? null : mode;
    }
    await this.render();
  }

  /** Whether the screen is stepped aside so the canvas is played on. */
  #board = !onScreen(/** @type {any} */ (globalThis).canvas?.scene) && Boolean(/** @type {any} */ (globalThis).canvas?.scene);

  /** The card on the clue board whose pin this seat picked first, and the thread it picked, or "". */
  #tie = "";
  #thread = "";

  /** Whether this seat's Map shows the scenes when the open scene has a picture. */
  #graph = false;

  /** The hero the GM picked in the cast to see what they can find, by actor id, or "". */
  #looking = "";

  /** @type {import("./cast-bar.mjs").Adding} the list the bar's plus opens, and what is typed to find someone in it */
  #adding = { open: false, find: "" };

  /** @type {number|null} a scene the GM opened to prepare: shown here, the table's scene unmoved */
  #prep = null;

  /** @type {Record<string, string>} the drawer open in each moment, where this seat picked one */
  #panes = {};

  /** @type {"stage"|"map"|"board"|null} a player's own choice of middle, over the GM's */
  #mode = null;

  /** Whether the GM is changing the beat note, shown as its box, not as read. */
  #editingNote = false;

  /** The height the GM dragged the beat note to, kept for the next draw. */
  #noteHeight = "";

  /**
   * The scene on the screen: the one being prepared, else the table's.
   * @param {any[]} scenes the adventure's scenes
   * @param {number|undefined} current the table's scene number
   * @returns {any}
   */
  #viewed(scenes, current) {
    return scenes.find((x) => x.n === this.#prep) ?? scenes.find((x) => x.n === current) ?? scenes[0];
  }

  /** @returns {any} the adventure the screen runs */
  #adventure() {
    return game.user?.isGM ? running() : null;
  }

  /**
   * Runs another adventure: the stage is cleared of the last one's pictures, speaker and trail,
   * and its own progress opens where the table left it.
   * @param {string} id the adventure journal's id
   */
  async runAdventure(id) {
    if (!game.user?.isGM || id === running()?.id || adventures().every((/** @type {any} */ j) => j.id !== id)) return;
    this.#prep = null;
    this.#looking = "";
    await setStage({ adventure: id, presented: null, speaker: null, shown: [], trail: [], picture: null, rooms: null, tries: [], hints: {}, leads: { open: [], known: [] } });
    await curateNavigation();
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const stage = stageNow();
    const combat = /** @type {any} */ (game).combat;
    // SotS has no tactical map: a running fight lays over the scene, whatever its middle shows
    const mode = modeOf(this.#mode ?? stage.mode);
    const fight = Boolean(combat?.started);
    // in a fight the carousel is the stage: only a line said during it shows there too
    const speaker = fight && stage.speaker?.fight !== combat.id ? null : stage.speaker;
    // the viewed level's painting behind the stage, as a full address: a custom property's url() resolves against the stylesheet
    const src = /** @type {any} */ (globalThis).canvas?.level?.background?.src ?? "";
    const backdrop = src ? new URL(src, document.baseURI).href : "";
    // the GM's seat builds its map on every render, since that keeps the players' trail and picture in step
    const gmMap = game.user?.isGM ? await this.#gmMap() : null;
    const mapShown = () => {
      if (mode === "map") return game.user?.isGM ? gmMap : playerMap(stage, this.#graph);
      return null;
    };
    const map = mapShown();
    const base = { mode, stage: { ...stage, presented: handoutOf(stage.presented ?? ""), shown: (stage.shown ?? []).map(handoutOf).filter(Boolean) }, speaker, backdrop, fight, map, tableNotes: boardNow().table ?? "", canNote: gmHere(), pane: this.pane, isGM: Boolean(game.user?.isGM) };
    const seat = game.user?.isGM ? await this.#gmContext(stage) : this.#playerContext(stage);
    // after the GM's seat has put what is found on it
    return Object.assign(context, base, { board: mode === "board" ? boardView({ tie: this.#tie, thread: this.#thread }) : null }, seat);
  }

  /**
   * The GM's map: every scene of the adventure by its links, the open one's beats, and the fight when one is on.
   * The open scene's picture is drawn in place of the scenes when it has one, unless the seat asked for the scenes.
   */
  async #gmMap() {
    const journal = this.#adventure();
    if (!journal) return null;
    const progress = /** @type {any} */ (progressOf(idOf(journal)));
    const scenes = scenesOf(journal);
    const at = tableOn(journal, progress);
    const scene = this.#viewed(scenes, at);
    const visited = progress.visited ?? [];
    // the players' map follows the table, never a scene the GM only looks at: written only when the trail changed
    const table = scenes.find((x) => x.n === at) ?? scenes[0];
    const trail = trailOf(scenes, [...visited, table?.n]);
    if (JSON.stringify(trail) !== JSON.stringify(stageNow().trail ?? [])) await setStage({ trail });
    const docIn = (/** @type {any} */ x) => (x?.scene ? /** @type {any} */ (game.scenes)?.get(x.scene) : null);
    const pictured = (/** @type {any} */ x, /** @type {boolean} */ gm) => {
      const doc = docIn(x);
      return doc ? pictureView(doc, progress.found ?? {}, gm) : null;
    };
    const picture = pictured(scene, true);
    // players get the table's picture with its found spots only, through the stage
    const shown = pictured(table, false);
    if (JSON.stringify(shown) !== JSON.stringify(stageNow().picture ?? null)) await setStage({ picture: shown });
    const known = roomsTold(docIn(table), progress.found ?? {});
    if (JSON.stringify(known) !== JSON.stringify(stageNow().rooms ?? null)) await setStage({ rooms: known });
    const rooms = roomsView(docIn(scene), progress.found ?? {});
    const drawn = Boolean(picture ?? rooms);
    return {
      kind: drawn && !this.#graph ? "picture" : "graph",
      drawn,
      rooms,
      addTo: rooms ? "" : scene?.scene ?? "",
      picture,
      svg: graphOf(scenes, scene?.n, visited, true),
      scene: scene?.title ?? "",
      fight: Boolean(/** @type {any} */ (game).combat?.started),
    };
  }

  /**
   * What the GM's seat shows, and the stage kept in step with it.
   * @param {Stage} stage
   */
  async #gmContext(stage) {
    const journal = this.#adventure();
    // adventures begun by hand that have no scene yet, each offered its first
    const bare = adventureJournals().filter((/** @type {any} */ j) => !scenesOf(j).length).map((/** @type {any} */ j) => ({ id: j.id, name: j.name }));
    if (!journal) return { empty: true, bare };
    const id = idOf(journal);
    const progress = progressOf(id);
    /** @type {any[]} */
    const scenes = scenesOf(journal);
    const current = scenes.find((x) => x.n === tableOn(journal, progress)) ?? scenes[0];
    // a scene opened to prepare shows in place of the table's, which stays where it is
    const scene = scenes.find((x) => x.n === this.#prep) ?? current;
    const prepping = Boolean(scene && current && scene !== current);
    // the table may be somewhere else altogether: in another adventure, or on a Scene of none
    const board = /** @type {any} */ (game.scenes?.active);
    // the GM on that very Scene prepares nothing: the bar would call the map in front of them another place
    const onBoard = board === game.scenes?.viewed && !board?.getFlag(MODULE_ID, "adventure");
    const elsewhere = current?.scene && board && board.id !== current.scene && !onBoard ? String(board.name) : "";
    const at = game.scenes?.get(scene?.scene);
    // the heroes in the scene, not those the GM took out of it
    const tableIn = (/** @type {any} */ x) => heroes(heroesHere(game.scenes?.get(x?.scene) ?? null));
    const table = tableIn(scene);
    const names = abilityNames();
    // the Allegiances the scenes' clues name, by their journal entries
    for (const c of scenes.flatMap((x) => x.sections.flatMap((/** @type {any} */ y) => y.clues))) for (const u of c.allegiances) if (!(u in names)) names[u] = allegianceName(u);
    const byId = new Map(table.map((h) => [h.id, h.name]));
    const all = new Map(cluesIn(scenes).map((c) => [c.id, c]));
    // what the table knows: what it found, and every clue that teaches the same
    const known = withFacts([...all.values()], progress.found);
    const owed = scene ? coreOwed(scene.sections, known, table, journal.getFlag(MODULE_ID, "wild") ?? [], names) : null;
    const visited = progress.visited ?? [];
    const named = (/** @type {number} */ n) => scenes.find((x) => x.n === n)?.title ?? t("SceneN", { n });
    const { shown, pick } = scene ? standing(scene, { ...progress, found: known }) : { shown: [], pick: 0 };
    const active = scene?.sections[pick];
    const looker = table.find((h) => h.id === this.#looking);
    const beatName = (/** @type {any} */ x) => (x.title === scene.title || !x.title ? t("Opening") : x.title);
    // the scene's own page and the pictures that follow it in the journal
    const sorted = journal.pages.contents.sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort);
    const own = scene ? sorted.filter((/** @type {any} */ p) => p.id === scene.page || shownWith(p, scene.page)) : [];
    // the players see what finds a clue, and that it is core, once the GM shows it: for the adventure, or for one clue
    const showSkills = journal.getFlag(MODULE_ID, "hideTries") === false;
    const showCore = Boolean(journal.getFlag(MODULE_ID, "showCore"));
    const led = Object.fromEntries(Object.entries(progress.led ?? {}).filter(([k]) => !(k in known)));
    const from = (/** @type {any} */ x) => (/** @type {any} */ _c, /** @type {string} */ title) => (title.trim() && title !== x?.title ? s("FromBeat", { beat: title }) : s("FromScene"));
    const who = (/** @type {string} */ k) => byId.get(k) ?? String(actorWith(k)?.name ?? "");
    // what the players' seats read of a scene: its leads, what would find more, and the title scene's questions and answers
    const seatsRead = (/** @type {any} */ x) => {
      const open = x ? standing(x, { ...progress, found: known }).open : [];
      const { tries: tried, hints } = tries(open.map((i) => ({ ...x.sections[i], clues: x.sections[i].clues.filter((/** @type {any} */ c) => c.showSkills ?? showSkills) })), known, tableIn(x), names);
      const leads = playersView(x?.sections ?? [], progress.found, led, { skills: showSkills, core: showCore, from: from(x), nameOf: (k) => names[k] ?? k, who });
      return { scene: told(x), n: x?.n, sceneId: x?.scene, tries: tried, hints, leads, opening: x?.titled ? { name: told(x), questions: x.questions } : null, asks: x && !x.titled ? x.questions : [] };
    };
    const { hints, opening, asks } = seatsRead(scene);
    await publish(journal.id, boardOf(scenes, progress.found, led, { from: (c, title, x) => from(x)(c, title), who }));
    // the stage follows the table's scene, also while the GM looks at another; written only when it changed, so the re-render settles
    const want = seatsRead(current);
    if (JSON.stringify(want) !== JSON.stringify({ scene: stage.scene, n: stage.n, sceneId: stage.sceneId, tries: stage.tries, hints: stage.hints, leads: stage.leads, opening: stage.opening ?? null, asks: stage.asks ?? [] })) await setStage(want);
    const finds = foundBy(all.values(), progress.found);
    const row = (/** @type {any} */ c) => this.#clueRow(c, { all, table, names, byId, looker, known, found: progress.found, led: progress.led ?? {} });
    // a clue left open in a scene the table has been to can still be found
    const earlier = scenes
      .filter((x) => x !== scene && visited.includes(x.n))
      .map((x) => ({ title: x.title, clues: x.sections.flatMap((/** @type {any} */ y) => y.clues).filter((/** @type {any} */ c) => !(c.id in known) && isOpen(c, known)) }))
      .filter((x) => x.clues.length);
    return {
      empty: false,
      prepping,
      apart: prepping || Boolean(elsewhere),
      showSkills,
      showCore,
      holdFree: Boolean(journal.getFlag(MODULE_ID, "holdFree")),
      currentTitle: elsewhere || (current?.title ?? ""),
      adventure: journal.name,
      scenes: scenes.map((x) => {
        const whichState = () => {
          if (x === scene) return "current";
          return visited.includes(x.n) ? "visited" : "unreached";
        };
        return ({ n: x.n, title: x.title, current: x === scene, state: whichState() });
      }),
      leads: waysOut(scene?.sections ?? [], scene?.outs ?? []).map((n) => ({ n, title: named(n), visited: visited.includes(n) })),
      cast: castCards(at, stage.speaker?.uuid, true),
      adding: this.#adding.open ? { groups: offered(at, this.#people(scenes.flatMap((x) => [...x.cast, ...x.foes]), journal).map((p) => p.uuid)) } : null,
      sceneId: scene?.scene ?? "",
      // the title scene: the questions the table answers before the first scene, which the GM fills in
      opening: opening && { name: scene.title, scene: scene.scene, questions: opening.questions.map((q, i) => ({ ...q, i })) },
      // any other scene's own, above its clues
      asks: scene && !opening ? { scene: scene.scene, questions: asks.map((q, i) => ({ ...q, i })) } : null,
      // the lines the book has read aloud, each presented with who says it
      lines: (scene?.readaloud ?? []).map((/** @type {any} */ l, /** @type {number} */ i) => {
        const speaker = /** @type {any} */ (foundry.utils).fromUuidSync(l.speaker);
        return { i, name: speaker?.name ?? "", on: stage.speaker?.line === l.text };
      }),
      table: table.map((h) => ({ id: h.id, uuid: `Actor.${h.id}`, name: h.name, img: h.img, initial: initial(h.name), hidden: isUnseen(at, h.id), ...cardWords(h.name, isUnseen(at, h.id)), hint: hints[h.id] ?? "", finds: finds[h.id] ?? 0, looking: h.id === this.#looking, ...tokensOf(game.actors?.get(h.id)) })),
      looking: looker && { id: looker.id, name: looker.name },
      show: own.filter((/** @type {any} */ p) => p.type === "image").map((/** @type {any} */ p) => ({ id: p.id, name: p.name.slice(scene.title.length + 1).trim(), src: p.src, on: stage.presented === p.uuid })),
      pages: own.map((/** @type {any} */ p) => ({ id: p.id, name: p.name })),
      // the scene's own data, set by hand here: number and type, links and clues
      edit: scene ? screenParts(game.scenes?.get(scene.scene)) : null,
      // what the scene reveals, over its clues for the GM
      revelation: String(scene?.revelation ?? ""),
      // the scene's beats are its navigation, over the scene: each a button, with its clues found so far
      beats: scene
        ? scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({
            i,
            place: Boolean(x.place),
            // one of two or more endings: the one that happens, the others fading beside it
            ...endingOf(scene.sections, i),
            label: shown[i].length ? t("Section", { name: beatName(x), found: shown[i].filter((/** @type {any} */ c) => progress.found[c.id]).length, total: shown[i].length }) : beatName(x),
            state: stateOf(x, i, pick, progress.places?.[scene.n]),
          }))
        : [],
      // the beat the scene is on, its note for the GM, and the steps either side
      beat: active && {
        at: pick,
        title: beatName(active),
        heading: String(active.title ?? ""),
        note: String(active.note ?? ""),
        // the note as read, each person it names a link to their sheet; the box to change it only while editing
        html: await foundry.applications.ux.TextEditor.implementation.enrichHTML(linkNames(String(active.note ?? ""), this.#people([...scene.cast, ...scene.foes], journal))),
        editing: this.#editingNote,
        step: t("BeatOf", { n: scene.sections.slice(0, pick + 1).filter((/** @type {any} */ x) => !x.out).length, count: scene.sections.filter((/** @type {any} */ x) => !x.out).length }),
        asks: asksHtml(active.asks, beatName(active), this.#editingNote),
        first: pick === 0,
        either: Boolean(active.either),
        place: Boolean(active.place),
        montage: Boolean(active.montage),
        back: stepBeat(scene.sections, pick, -1) !== pick,
        next: stepBeat(scene.sections, pick, 1) !== pick,
      },
      // a montage goes round the table, the whole scene or the beat it is on: the rounds told so far
      montage: scene && (scene.montage || active?.montage) ? montageView(game.scenes?.get(scene.scene), table) : null,
      // the GM's notes live on the GM-only journal, never in a setting every seat reads
      notes: String(journal.getFlag(MODULE_ID, "notes")?.[scene?.n] ?? ""),
      // what a sorcerer left of the place
      scar: scene ? scarView(game.scenes?.get(scene.scene)) : null,
      scene: scene && {
        id: scene.scene,
        title: scene.title,
        kind: String(scene.kind ?? ""),
        page: scene.page,
        clueless: scene.sections.every((/** @type {any} */ x) => !x.clues.length),
        sections: scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({ index: i, open: i === pick, label: beatName(x), clues: x.clues.map(row) })).filter((/** @type {any} */ x) => x.clues.length),
      },
      way: scene ? this.#wayOut(scene, all, table, known, owed, named) : null,
      earlier: { open: this.#earlier, count: earlier.reduce((sum, x) => sum + x.clues.length, 0), scenes: this.#earlier ? earlier.map((x) => ({ title: x.title, clues: x.clues.map(row) })) : [] },
    };
  }

  /** @type {Set<string>} the clues whose rows the GM has open to read, by id */
  #reading = new Set();

  /** Whether the drawer lists the clues still open in the scenes before. */
  #earlier = false;

  /**
   * One clue as a row of the GM's drawer: its name, how far the table is with it, and who can find it or what it waits for.
   * @param {any} c
   * @param {{all: Map<string, any>, table: import("./clue-state.mjs").Hero[], names: Record<string, string>, byId: Map<string, string>, looker?: {id: string}, known: import("./clue-state.mjs").Found, found: import("./clue-state.mjs").Found, led: import("./clue-flow.mjs").Led}} at
   */
  #clueRow(c, { all, table, names, byId, looker, known, found, led }) {
    const state = clueState(c, found, led);
    const who = finders(c, table, names);
    const { lead, learn } = halves(c);
    const by = found[c.id]?.by;
    const gated = !isOpen(c, known);
    const same = c.id in known && !(c.id in found) ? [...all.values()].find((x) => x.fact === c.fact && x.id in found) : null;
    const skills = [...c.abilities.map((/** @type {string} */ k) => names[k] ?? k), ...c.allegiances.map((/** @type {string} */ k) => t("Ally", { name: names[k] ?? k }))].join(t(c.together ? "And" : "Or"));
    const asks = c.rank > 1 ? t("RowRank", { skills, n: c.rank }) : skills;
    const findersWords = () => {
      if (c.general) return t("Anyone");
      if (!skills) return t("RowNoFinder");
      return who.length ? asks : t("RowWho", { skills: asks, who: t("RowNobody") });
    };
    const findersSay = findersWords();
    // each with their rank in what finds it, named where the clue names more than one: the best way, or all of those needed together
    const several = c.abilities.length + c.allegiances.length > 1;
    const able = c.general ? [] : who.map((h) => ({ id: h.id, name: h.name, tip: h.ways.map((w) => `${w.name} ${w.rank}`).join(", "), ways: (c.together ? h.ways : h.ways.slice(0, 1)).map((w) => ({ name: several ? w.name : "", rank: w.rank })) }));
    const plain = !same && !by && !gated;
    const subline = () => {
      if (same) return t("RowSame", { name: rowName(same) });
      if (by) return t("FoundBy", { name: byId.get(by) ?? String(actorWith(by)?.name ?? "") });
      return gated ? t("RowWaits", { names: openerRule(c, all) }) : findersSay;
    };
    return {
      id: c.id,
      uuid: c.uuid,
      name: rowName(c),
      core: c.core,
      state,
      states: /** @type {const} */ ([["none", "fa-regular fa-circle"], ["lead", "fa-solid fa-magnifying-glass"], ["clue", "fa-solid fa-check"]]).map(([key, icon]) => ({ key, icon, label: t(`State.${key}`), on: key === state, off: key === "clue" && !learn })),
      gated,
      dim: Boolean(looker) && who.every((h) => h.id !== looker?.id),
      sub: subline(),
      note: state === "clue" ? "" : (c.note ?? ""),
      reading: this.#reading.has(c.id),
      lead,
      learn,
      gm: c.gm ?? "",
      // who can find it stands in the row, or in what the row opens to while the row says something else
      able: plain ? able : [],
      who: plain ? "" : findersSay,
      ableRead: plain ? [] : able,
    };
  }

  /**
   * Whether the table can leave the scene, in one line: the scenes a clue it
   * found leads to. One core clue is enough to move on, even while none found says where to.
   * @param {any} scene
   * @param {Map<string, any>} all
   * @param {import("./clue-state.mjs").Hero[]} table
   * @param {import("./clue-state.mjs").Found} known
   * @param {ReturnType<typeof coreOwed>} owed
   * @param {(n: number) => string} named
   */
  #wayOut(scene, all, table, known, owed, named) {
    const wild = owed?.wild.length ? t("Wild", { heroes: owed.wild.map((w) => `${w.name} (${w.via})`).join(", ") }) : "";
    const exits = exitsOf(scene.sections, scene.outs, all, table, known);
    const open = exits.filter((x) => x.state === "open");
    if (open.length) return { open: true, text: t("WayOpen", { scenes: open.map((x) => named(x.n)).join(t("AndList")) }), wild: "" };
    const linked = exits.some((x) => x.state !== "unset");
    if (owed) return { open: false, text: t(linked ? "WayShut" : "CoreOwed"), wild };
    if (scene.sections.some((/** @type {any} */ x) => x.clues.some((/** @type {any} */ c) => c.core))) return { open: true, text: t(linked ? "CoreNoWay" : "CoreFound"), wild: "" };
    return linked ? { open: false, text: t("WayShut"), wild } : null;
  }

  /** What writes the table's finds one after another: two looks at once would each forget the other. */
  /** @type {Promise<void>} */
  #finds = Promise.resolve();

  /** @param {() => Promise<void>} work */
  #inTurn(work) {
    this.#finds = this.#finds.then(work, work);
    return this.#finds;
  }

  /** The scene the table is on, once play has come to one, with where it stands there. */
  #atTable() {
    const journal = this.#adventure();
    if (!journal) return null;
    const id = idOf(journal);
    const progress = progressOf(id);
    const n = tableOn(journal, progress);
    const scenes = scenesOf(journal);
    const scene = scenes.find((x) => x.n === n);
    if (!scene) return null;
    const known = withFacts(cluesIn(scenes), progress.found);
    const at = standing(scene, { ...progress, found: known });
    return { journal, id, progress, known, scene, ...at, clues: at.open.flatMap((i) => at.shown[i]) };
  }

  /** Gives the table the leads of the beats it is at, said in chat, unless the GM keeps them back: a clue anyone finds, or the lead written on one still to find. */
  async #giveFree() {
    const at = this.#atTable();
    if (!at || at.journal.getFlag(MODULE_ID, "holdFree")) return;
    const { id, progress, known, scene, pick } = at;
    const free = freeLeads(at.clues, known, progress.given ?? []);
    const written = writtenLeads(at.clues, known, progress.led ?? {}, progress.given ?? []);
    if (!free.length && !written.length) return;
    const found = { ...progress.found, ...Object.fromEntries(free.map((c) => [c.id, {}])) };
    // the beat stays where it is, though its free leads are found
    await saveProgress(id, { ...progress, found, led: { ...progress.led, ...Object.fromEntries(written.map((c) => [c.id, true])) }, given: [...(progress.given ?? []), ...[...free, ...written].map((c) => c.id)], beat: { ...progress.beat, [scene.n]: pick } });
    await say(s("LooksFree", { scene: told(scene) }), at.clues.flatMap((c) => {
      if (free.includes(c)) return { text: c.text };
      return written.includes(c) ? { text: String(c.lead) } : [];
    }));
  }

  /**
   * A player's hero looks with an ability or an Allegiance: what it reaches is found by them, said in chat;
   * a clue with a condition on it, or that needs another's ability too, is the GM's to give.
   * @param {string} heroId
   * @param {string} key
   */
  async lookFor(heroId, key) {
    await this.#inTurn(async () => {
      const at = this.#atTable();
      const hero = heroes(heroesHere(game.scenes?.get(at?.scene.scene) ?? null)).find((h) => h.id === heroId);
      const name = key.startsWith(ALLY) ? allegianceName(key.slice(ALLY.length)) : abilityNames()[key];
      if (!hero || !name || !(key.startsWith(ALLY) ? hero.allies.includes(key.slice(ALLY.length)) : (hero.ratings[key] ?? 0) > 0)) return;
      const { gives, asks } = at ? lookWith(hero, key, at.clues, at.known) : { gives: [], asks: [] };
      for (const c of gives) await this.#reveal(c.id, heroId);
      const known = { name: hero.name, ability: name };
      // one meant for some of the heroes is told to its finder alone
      const own = gives.filter((c) => c.meant?.length);
      const open = gives.filter((c) => !own.includes(c));
      if (own.length) await say(s("LooksFound", known), own, true, game.actors?.get(heroId));
      if (open.length || !(own.length || asks.length)) await say(s(open.length ? "LooksFound" : "LooksNothing", known), open);
      if (asks.length) await say(s("LooksAsk", known), asks.map((c) => ({ text: c.note ? `${c.text} (${c.note})` : c.text })), true);
    });
  }

  /**
   * An adventure's people, for a beat's note to name and the bar to offer: those
   * given, then every person and foe imported from the adventure's book.
   * @param {string[]} there by uuid
   * @param {any} journal the adventure's journal
   * @returns {{uuid: string, name: string}[]}
   */
  #people(there, journal) {
    const book = journal.getFlag(MODULE_ID, "import")?.book;
    const own = there.map((uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean);
    const imported = book ? (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type !== "pc" && a.getFlag(MODULE_ID, "import")?.book === book) : [];
    return [...new Set([...own, ...imported])].map((/** @type {any} */ a) => ({ uuid: String(a.uuid), name: String(a.name) }));
  }

  /**
   * What a player's seat shows: the stage, the shared leads, the heroes and
   * the tokens they can see. Nothing here reads the adventure journal.
   * @param {Stage} stage
   */
  #playerContext(stage) {
    if (!stage.scene) return { empty: true };
    const scene = game.scenes?.get(stage.sceneId ?? "") ?? null;
    const mine = game.user?.character;
    const here = heroesHere(scene);
    // a hero the GM hides is still there for whoever plays them
    const pcs = here.filter((a) => a.isOwner || !isUnseen(scene, a.id));
    const ranks = mine ? ranksNow(mine) : {};
    const rating = (/** @type {string} */ key) => ranks[key]?.n ?? Number(/** @type {any} */ (mine?.items.find((/** @type {any} */ i) => abilityKey(i, MODULE_ID) === key))?.system.rating ?? 0);
    return {
      empty: false,
      leads: { open: stage.leads?.open.map((x) => ({ ...x, skills: x.skills.join(", ") })) ?? [], known: stage.leads?.known ?? [] },
      try: (stage.tries ?? []).map((x) => ({ key: x.key, name: x.name, rating: rating(x.key), has: rating(x.key) > 0 })),
      // what this player's hero can look with, whether or not a clue is there
      looks: mine && stage.n && here.includes(mine) ? looksOf(mine) : [],
      look: (stage.tries ?? []).filter((x) => x.who).map((x) => ({ name: x.name, who: x.who })),
      cast: castCards(scene, stage.speaker?.uuid, false),
      table: pcs.map((/** @type {any} */ a) => ({ name: a === mine ? s("You", { name: a.name }) : a.name, img: art(a.img), initial: initial(a.name), hint: stage.hints?.[a.id] ?? "", id: a.id, uuid: a.uuid, hidden: isUnseen(scene, a.id), ...tokensOf(a) })),
      opening: stage.opening ? { ...stage.opening, questions: stage.opening.questions.map((q, i) => ({ ...q, i })) } : null,
      asks: stage.asks?.length ? { questions: stage.asks.map((q, i) => ({ ...q, i })) } : null,
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    this.element.classList.toggle("is-tucked", this.#board);
    const look = lookOf(game.user?.isGM ? game.actors.get(this.#looking) : game.user?.character);
    this.element.classList.toggle("is-spirit", look.seen);
    this.element.classList.toggle("is-across", look.across);
    this.element.style.setProperty("--sots-extras-backdrop", context.backdrop ? `url("${context.backdrop}")` : "none");
    this.refit();
    syncRail();
    navTools();
    if (game.users?.activeGM?.isSelf) void this.#inTurn(() => this.#giveFree());
  }

  /**
   * Each part's own fields and tiles, wired when that part is drawn.
   * @override
   */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    const edited = part.matches("[data-scene-id]") ? part : part.querySelector("[data-scene-id]");
    if (edited) wire(part, game.scenes?.get(String(edited.getAttribute("data-scene-id"))), true);
    if (id === "view") wireRooms(part, () => this.render());
    wireAsks(part, () => this.#asksNow(), (change) => this.#editBeats((list, at) => list.map((b, i) => (i === at ? { ...b, asks: change(b.asks ?? []) } : b))));
    const notes = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=notes]"));
    notes?.addEventListener("change", () => {
      void this.#saveNotes(notes.value);
    });
    const scar = /** @type {HTMLInputElement|null} */ (part.querySelector("input[name=scar]"));
    scar?.addEventListener("change", () => {
      void setScar(game.scenes?.get(String(scar.dataset.scene)), Number(scar.value));
    });
    const line = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=line]"));
    line?.addEventListener("change", () => {
      void setStage({ speaker: { ...(/** @type {any} */ (stageNow().speaker)), line: line.value } });
    });
    // a scene's questions and the table's answers, written as the GM types them
    for (const field of /** @type {NodeListOf<HTMLInputElement|HTMLTextAreaElement>} */ (part.querySelectorAll("[data-opening]"))) {
      field.addEventListener("change", () => {
        void this.#editOpening((list) => list.map((q, i) => (i === Number(field.closest("[data-question]")?.getAttribute("data-question")) ? { ...q, [String(field.dataset.opening)]: field.value } : q)));
      });
    }
    const table = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=table]"));
    table?.addEventListener("change", () => {
      void ask({ do: "table", text: table.value });
    });
    // the clue board: a card the players wrote, and the note on a thread
    for (const card of /** @type {NodeListOf<HTMLTextAreaElement>} */ (part.querySelectorAll("textarea[name=card]"))) {
      card.addEventListener("change", () => {
        void ask({ do: "edit", id: String(card.closest("[data-entry]")?.getAttribute("data-entry")), text: card.value });
      });
    }
    const thread = /** @type {HTMLInputElement|null} */ (part.querySelector("input[name=thread]"));
    thread?.addEventListener("change", () => {
      const [a, b] = threadEnds(String(thread.closest("[data-entry]")?.getAttribute("data-entry")));
      void ask({ do: "say", a, b, text: thread.value });
    });
    // the beat on show is edited where it is read
    for (const field of part.querySelectorAll("[data-beat-field]")) {
      const f = /** @type {HTMLInputElement|HTMLTextAreaElement} */ (field);
      f.addEventListener("change", () => {
        void this.#editBeats((list, at) => list.map((b, i) => (i === at ? { ...b, [String(f.dataset.beatField)]: f.value } : b)));
      });
    }
    if (id === "strip") {
      wireBar(part, this.#adding, () => {
        void this.#openAdding(false);
      });
    }
    // the split under the beat note shares the drawer: dragged, or stepped with the arrow keys, and kept through every redraw
    const note = /** @type {HTMLElement|null} */ (part.querySelector(".sots-screen-beat-note"));
    const split = /** @type {HTMLElement|null} */ (part.querySelector(".sots-screen-split"));
    if (note) {
      if (this.#noteHeight) note.style.height = this.#noteHeight;
      const size = (/** @type {number} */ px) => {
        this.#noteHeight = `${Math.max(NOTE, Math.round(px))}px`;
        note.style.height = this.#noteHeight;
      };
      split?.addEventListener("pointerdown", (event) => {
        const from = event.clientY;
        const height = note.getBoundingClientRect().height;
        split.setPointerCapture(event.pointerId);
        const move = (/** @type {PointerEvent} */ e) => {
          size(height + e.clientY - from);
        };
        split.addEventListener("pointermove", move);
        split.addEventListener("pointerup", () => {
          split.removeEventListener("pointermove", move);
        }, { once: true });
      });
      split?.addEventListener("keydown", (event) => {
        const step = { ArrowUp: -16, ArrowDown: 16 }[event.key];
        if (!step) return;
        event.preventDefault();
        size(note.getBoundingClientRect().height + step);
      });
    }
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("[data-montage]"))) {
      field.addEventListener("change", () => {
        void editTurn(game.scenes?.get(String(field.closest("[data-montage-scene]")?.getAttribute("data-montage-scene"))), Number(field.closest("[data-round]")?.getAttribute("data-round")), Number(field.dataset.turn), /** @type {"who"|"said"} */ (field.dataset.montage), field.value);
      });
    }
  }

  /**
   * The screen is never closed: it is the scene. Only the page going away ends it.
   * @override
   * @param {any} [_options]
   */
  close(_options) {
    return Promise.resolve(this);
  }

  /**
   * Steps the screen aside for the canvas, or brings it back; the scene controls follow, to the tokens' tools on the canvas.
   * @param {boolean} board
   */
  async setBoard(board) {
    if (this.#board === board) return;
    this.#board = board;
    await this.render();
    if (/** @type {any} */ (globalThis).canvas?.ready) await /** @type {any} */ (ui.controls)?.activate({ control: board ? "tokens" : RAIL });
  }

  /**
   * Records that the table is in a scene, which Foundry has made active.
   * @param {any} journal the adventure's
   * @param {number} n
   */
  async #setScene(journal, n) {
    const id = idOf(journal);
    const progress = progressOf(id);
    // the scene being left counts as visited, the first one included
    const left = progress.scene ?? scenesOf(journal)[0]?.n;
    const visited = [...new Set([...(progress.visited ?? []), left, n].filter((x) => x !== undefined))];
    // a new scene starts with an empty stage, and the players' map gains it
    await Promise.all([saveProgress(id, { ...progress, scene: n, visited }), setStage({ presented: null, speaker: null, trail: trailOf(scenesOf(journal), visited) })]);
  }

  /**
   * Keeps the GM's notes on the open scene.
   * @param {string} text
   */
  async #saveNotes(text) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = idOf(journal);
    // the notes are the scene's on the screen, the one being prepared included
    const n = this.#prep ?? tableOn(journal, progressOf(id)) ?? scenesOf(journal)[0]?.n;
    await journal.setFlag(MODULE_ID, "notes", { ...journal.getFlag(MODULE_ID, "notes"), [n]: text });
  }

  /**
   * Moves the open scene to a beat: a number, or a step from the one it is on.
   * @param {(at: number, sections: any[]) => number} to
   */
  async #setBeat(to) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = idOf(journal);
    const progress = progressOf(id);
    const scenes = scenesOf(journal);
    const scene = this.#viewed(scenes, tableOn(journal, progress));
    if (!scene?.sections.length) return;
    const at = Number(this.element.querySelector("[data-pane=clues][data-beat]")?.getAttribute("data-beat") ?? progress.beat?.[scene.n] ?? 0);
    const beat = Math.min(Math.max(0, to(at, scene.sections)), scene.sections.length - 1);
    // a place keeps that the heroes have been there
    const been = [at, beat].filter((i) => scene.sections[i]?.place).map((i) => String(scene.sections[i].id));
    const places = been.length ? { ...progress.places, [scene.n]: [...new Set([...(progress.places?.[scene.n] ?? []), ...been])] } : progress.places;
    await saveProgress(id, { ...progress, beat: { ...progress.beat, [scene.n]: beat }, ...(places ? { places } : {}) });
    await this.render();
  }

  /**
   * Changes the open scene's beats, which the Scene keeps, and stays on the beat edited.
   * @param {(list: import("../adventure/beats.mjs").Beat[], at: number) => import("../adventure/beats.mjs").Beat[]} change
   * @param {(at: number) => number} [then] the beat to be on after
   */
  async #editBeats(change, then) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = idOf(journal);
    const progress = progressOf(id);
    const scenes = scenesOf(journal);
    const open = this.#viewed(scenes, tableOn(journal, progress));
    const scene = /** @type {any} */ (game.scenes?.get(open?.scene));
    if (!scene) return;
    const at = Number(this.element.querySelector("[data-pane=clues][data-beat]")?.getAttribute("data-beat") ?? 0);
    await scene.update({ [`flags.${MODULE_ID}.adventure.sections`]: change(beatsOf(scene.getFlag(MODULE_ID, "adventure")), at) });
    if (then) await saveProgress(id, { ...progressOf(id), beat: { ...progress.beat, [open.n]: Math.max(0, then(at)) } });
    await this.render();
  }

  /**
   * Changes the open scene's questions, and writes them back to its Scene.
   * @param {(list: import("../adventure/scene-flag.mjs").Question[]) => import("../adventure/scene-flag.mjs").Question[]} change
   */
  async #editOpening(change) {
    const scene = game.scenes?.get(String(this.element.querySelector("[data-opening-scene]")?.getAttribute("data-opening-scene")));
    const flag = /** @type {any} */ (scene)?.getFlag(MODULE_ID, "adventure");
    if (!flag) return;
    await setQuestions(scene, change(questionsOf(flag.start)));
  }

  /**
   * A new question for the table, at the end of the scene's list.
   * @this {DashboardApp}
   */
  static async #onQuestionAdd() {
    await this.#editOpening((list) => [...list, { text: "", answer: "" }]);
  }

  /**
   * Takes a question off the scene's list, with its answer.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onQuestionRemove(_event, target) {
    const at = Number(target.closest("[data-question]")?.getAttribute("data-question"));
    await this.#editOpening((list) => list.filter((_q, i) => i !== at));
  }

  /**
   * Adds a beat after the one on show, and moves to it.
   * @this {DashboardApp}
   */
  static async #onBeatAdd() {
    await this.#editBeats((list, at) => list.toSpliced(list.length ? at + 1 : 0, 0, { id: foundry.utils.randomID(), title: t("NewBeat"), clues: [], note: "" }), (at) => (this.element.querySelector("[data-pane=clues][data-beat]") ? at + 1 : 0));
  }

  /**
   * Removes the beat on show; its clues join the beat before it.
   * @this {DashboardApp}
   */
  static async #onBeatRemove() {
    await this.#editBeats((list, at) => /** @type {import("../adventure/beats.mjs").Beat[]} */ (dropBeat(list, at)), (at) => at - 1);
  }

  /**
   * Makes the beat on show a place, gone to in any order, or a step of the scene again.
   * @this {DashboardApp}
   */
  static async #onBeatPlace() {
    await this.#editBeats((list, at) => list.map((b, i) => (i === at ? { ...b, place: !b.place } : b)));
  }

  /**
   * Makes the beat on show one told round the table as a montage, or not one again.
   * @this {DashboardApp}
   */
  static async #onBeatMontage() {
    await this.#editBeats((list, at) => list.map((b, i) => (i === at ? { ...b, montage: !b.montage } : b)));
  }

  /**
   * Makes the beat on show one that happens in place of the one before it, or a beat of its own again.
   * @this {DashboardApp}
   */
  static async #onBeatEither() {
    await this.#editBeats((list, at) => withEndings(list.map((b, i) => (i === at ? { ...b, either: !b.either, out: false } : b)), at));
  }

  /** What the beat on show asks of the heroes, and what it is called. */
  #asksNow() {
    const scene = this.#viewed(scenesOf(this.#adventure()), tableOn(this.#adventure(), progressOf(idOf(this.#adventure()))));
    const at = Number(this.element.querySelector("[data-pane=clues][data-beat]")?.getAttribute("data-beat") ?? 0);
    const beat = scene?.sections[at];
    return { asks: beat?.asks ?? [], title: String(beat?.title || (scene?.title ?? "")) };
  }

  /**
   * Moves the scene to the beat picked; an ending that was out is the one that happens from then on.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onBeatTo(_event, target) {
    const to = Number(target.dataset.section);
    if (target.classList.contains("is-out")) await this.#editBeats((list) => withEndings(list, to), () => to);
    await this.#setBeat(() => Number(target.dataset.section));
  }

  /**
   * The Scene the bar shows, and whoever's card a button is on.
   * @param {HTMLElement} target
   */
  #cardOf(target) {
    const at = (/** @type {string} */ name) => (target.closest(`[${name}]`)?.getAttribute(name) ?? "");
    return { scene: /** @type {any} */ (game.scenes?.get(at("data-scene"))), actor: /** @type {any} */ (game.actors?.get(at("data-id"))) };
  }

  /**
   * Takes someone out of the scene; if they were speaking, they stop.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onUnseat(_event, target) {
    const { scene, actor } = this.#cardOf(target);
    if (!scene || !actor) return;
    await leave(scene, actor);
    if (stageNow().speaker?.uuid === actor.uuid && scene.id === stageNow().sceneId) await setStage({ speaker: null });
    await this.render();
  }

  /**
   * Opens the list the bar's plus adds people from, or closes it.
   * @param {boolean} open
   */
  async #openAdding(open) {
    Object.assign(this.#adding, { open, find: "" });
    await this.render();
    const at = open ? ".sots-screen-add-list input" : ".sots-screen-add";
    /** @type {HTMLElement|null} */ (this.element.querySelector(at))?.focus();
  }

  /** @this {DashboardApp} */
  static async #onCastOpen() {
    await this.#openAdding(!this.#adding.open);
  }

  /**
   * Adds the one picked, and leaves the list open for the next.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onCastAdd(_event, target) {
    const { scene } = this.#cardOf(target);
    const input = /** @type {HTMLInputElement|null} */ (this.element.querySelector(".sots-screen-add-list input"));
    if (input) input.value = "";
    this.#adding.find = "";
    input?.focus();
    await place(scene, await foundry.utils.fromUuid(String(target.dataset.uuid)));
    await this.render();
  }

  /**
   * Ends what is in effect on a hero, from its token on their tile.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onEndEffect(_event, target) {
    const hero = game.actors?.get(String(target.dataset.hero));
    if (hero?.isOwner) await setEffect(hero, `effect.${target.dataset.effect}`, 0);
  }

  /**
   * Makes someone a spirit, or none any more, from the ghost on their card; a right click keeps it to the GM.
   * @this {DashboardApp}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onSpirit(event, target) {
    const actor = actorOn(target);
    if (actor) await haunt(actor, event.button === 2);
  }

  /**
   * Takes someone into the spirit world, or brings them back, from the mist on their card.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onCross(_event, target) {
    const actor = actorOn(target);
    if (actor) await crossOver([actor]);
  }

  /**
   * Opens the beat note as a box to change, or back to the note as read.
   * @this {DashboardApp}
   */
  static async #onBeatNoteEdit() {
    this.#editingNote = !this.#editingNote;
    await this.render();
  }

  /**
   * Steps the scene back a beat.
   * @this {DashboardApp}
   */
  static async #onBeatBack() {
    await this.#setBeat((at, sections) => stepBeat(sections, at, -1));
  }

  /**
   * Advances the scene a beat.
   * @this {DashboardApp}
   */
  static async #onBeatNext() {
    await this.#setBeat((at, sections) => stepBeat(sections, at, 1));
  }

  /**
   * A montage's buttons: another round, one taken out, or the turn's question to the table.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onMontage(_event, target) {
    const scene = game.scenes?.get(String(target.closest("[data-montage-scene]")?.getAttribute("data-montage-scene")));
    const at = Number(target.closest("[data-round]")?.getAttribute("data-round"));
    if (target.dataset.action === "montageAdd") await addRound(scene, heroesHere(scene).map((a) => String(a.id)));
    else if (target.dataset.action === "montageRemove") await dropRound(scene, at);
    else await askTurn(scene, at, Number(target.dataset.turn));
  }

  /**
   * Closes the open drawer.
   * @this {DashboardApp}
   */
  static async #onFold() {
    await this.togglePane(this.pane);
  }

  /**
   * Opens a handout full size, in Foundry's own picture window, at any time and for this seat alone.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onPicture(_event, target) {
    const { src = "", title = "" } = target.dataset;
    if (src) await new /** @type {any} */ (foundry).applications.apps.ImagePopout({ src, window: { title } }).render({ force: true });
  }

  /**
   * Switches this seat's Map between the open scene's picture and the scenes.
   * @this {DashboardApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onMapKind(_event, target) {
    this.#graph = target.dataset.kind === "graph";
    await this.render();
  }

  /**
   * Presents a picture page on the stage.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onShow(_event, target) {
    if (this.#prep != null) return;
    const page = this.#adventure()?.pages.get(target.dataset.page);
    if (!page) return;
    await setStage({ presented: page.uuid, shown: [...(stageNow().shown ?? []).filter((x) => x !== page.uuid), page.uuid], mode: "stage" });
  }

  /** @this {DashboardApp} */
  static async #onUnshow() {
    await setStage({ presented: null });
  }

  /**
   * Puts one of the cast on the stage as the one speaking, or takes them off.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSpeak(_event, target) {
    const uuid = (target.closest("[data-actor]")?.getAttribute("data-actor") ?? "");
    if (stageNow().speaker?.uuid === uuid) {
      await setStage({ speaker: null });
      return;
    }
    if (this.#prep != null) return;
    const actor = /** @type {any} */ (foundry.utils).fromUuidSync(uuid);
    if (actor) await setStage({ speaker: { uuid, name: String(actor.name), img: art(actor.img), initial: initial(actor.name), line: "", fight: fightNow() } });
  }

  /**
   * Puts a line read aloud on the stage, with who says it.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSay(_event, target) {
    if (this.#prep != null) return;
    const journal = this.#adventure();
    const id = idOf(journal);
    const scenes = scenesOf(journal);
    const scene = scenes.find((/** @type {any} */ x) => x.n === progressOf(id).scene) ?? scenes[0];
    const line = scene?.readaloud?.[Number(target.dataset.line)];
    if (!line) return;
    const who = /** @type {any} */ (foundry.utils).fromUuidSync(line.speaker);
    await setStage({ speaker: { uuid: String(line.speaker), name: String(who?.name ?? ""), img: art(who?.img), initial: initial(String(who?.name ?? "")), line: String(line.text), fight: fightNow() }, mode: "stage" });
  }

  /**
   * Shows someone in the scene to the players, or hides them.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onEye(_event, target) {
    const { scene, actor } = this.#cardOf(target);
    if (scene && actor) await turnEye(scene, actor, target.getAttribute("aria-pressed") === "true");
    await this.render();
  }

  /**
   * Opens the journal on one of the scene's pages.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static #onPage(_event, target) {
    this.#adventure()?.sheet?.render({ force: true, pageId: target.dataset.page });
  }

  /**
   * Shows the scene the GM views: the table's, or another to prepare, while the table's scene,
   * the stage and what was visited stay as they are until Foundry activates it.
   * @param {number} n
   */
  async showScene(n) {
    const journal = this.#adventure();
    const now = tableOn(journal, progressOf(idOf(journal))) ?? scenesOf(journal)[0]?.n;
    this.#prep = n === now ? null : n;
    await this.render({ force: true });
  }

  /**
   * The table moved to an adventure's scene by Foundry's own Activate: its adventure runs and the scene becomes the table's.
   * All of it is settled before the server answers a save, so that nothing the GM opens or presents meanwhile is undone late.
   * @param {any} scene
   */
  async followActive(scene) {
    const a = scene?.getFlag(MODULE_ID, "adventure");
    if (!a) return;
    this.#prep = null;
    const run = this.runAdventure(a.journal);
    const journal = this.#adventure();
    const n = Number(a.n);
    await Promise.all([run, journal?.id === a.journal && progressOf(idOf(journal)).scene !== n ? this.#setScene(journal, n) : null]);
  }

  /**
   * @param {string} clue
   * @param {{by?: string}|null} mark
   */
  async #mark(clue, mark) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = idOf(journal);
    const progress = progressOf(id);
    const found = { ...progress.found };
    if (mark) found[clue] = mark;
    else Reflect.deleteProperty(found, clue);
    await saveProgress(id, { ...progress, found });
  }

  /**
   * Puts a clue in the state picked, for the hero looking when there is one.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onState(_event, target) {
    const id = String(target.closest("[data-clue]")?.getAttribute("data-clue"));
    const state = /** @type {import("./clue-flow.mjs").State} */ (target.dataset.state);
    await this.#inTurn(() => this.#setState(id, state));
  }

  /**
   * @param {string} id
   * @param {import("./clue-flow.mjs").State} state
   */
  async #setState(id, state) {
    const journal = this.#adventure();
    const clue = journal && cluesIn(scenesOf(journal)).find((c) => c.id === id);
    if (!clue) return;
    const key = idOf(journal);
    const at = progressOf(key);
    if (clueState(clue, at.found, at.led ?? {}) === state) return;
    const { found, led } = recordFor(clue, state);
    const finderOf = () => {
      if (clue.meant?.length) return this.#looking || (clue.meant.length === 1 ? clue.meant[0] : "");
      return clue.general ? "" : this.#looking;
    };
    if (found) await this.#reveal(id, finderOf());
    else await this.#takeBack(id);
    const now = progressOf(key);
    const kept = { ...now.led };
    if (led) kept[id] = true;
    else Reflect.deleteProperty(kept, id);
    // one the GM set is not given again by itself
    await saveProgress(key, { ...now, led: kept, given: [...new Set([...(now.given ?? []), id])] });
  }

  /**
   * A clue found, by a hero when one is named.
   * @param {string} clue
   * @param {string} by
   */
  async #reveal(clue, by) {
    // a hero who finds a clue holds a copy of its world Clue, which marks it found here too
    const hero = by ? game.actors?.get(by) : null;
    const world = this.#worldClue(clue);
    const { giveClue } = await import("../adventure/found.mjs");
    if (world && hero && (await giveClue(world, [hero])).length) return;
    await this.#mark(clue, by ? { by } : {});
  }

  /**
   * The world Clue a key on the screen names, in the running adventure's book.
   * @param {string} clue
   * @returns {any}
   */
  #worldClue(clue) {
    const book = String(this.#adventure()?.getFlag(MODULE_ID, "adventure") ?? "");
    return book ? game.items?.find((/** @type {any} */ i) => i.type === CLUE && String(i.system.book) === book && String(i.system.key || i.id) === clue) : null;
  }

  /**
   * Picks the hero whose abilities the clue rail lists, or clears the pick.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static #onLook(_event, target) {
    const id = (target.dataset.hero ?? "");
    this.#looking = this.#looking === id ? "" : id;
    // what they can find is listed with the clues
    if (this.#looking) this.#panes[this.#moment] = "clues";
    void this.render();
  }

  /**
   * The GM's switch for the players' hints: whether their screens name the
   * abilities that would find a clue still unfound. Kept on the adventure.
   * @this {DashboardApp}
   */
  static async #onHints() {
    const journal = this.#adventure();
    if (!game.user?.isGM || !journal) return;
    await journal.setFlag(MODULE_ID, "hideTries", journal.getFlag(MODULE_ID, "hideTries") === false);
    await this.render();
  }

  /**
   * The GM's switch for whether players see that an open lead is core. Kept on the adventure.
   * @this {DashboardApp}
   */
  static async #onCores() {
    const journal = this.#adventure();
    if (!game.user?.isGM || !journal) return;
    await journal.setFlag(MODULE_ID, "showCore", !journal.getFlag(MODULE_ID, "showCore"));
    await this.render();
  }

  /** Opens a clue's row to read, or closes it. */
  /** @this {DashboardApp} */
  static #onClueRead(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = String(target.closest("[data-clue]")?.getAttribute("data-clue"));
    if (!this.#reading.delete(id)) this.#reading.add(id);
    void this.render();
  }

  /** @this {DashboardApp} */
  static #onEarlier() {
    this.#earlier = !this.#earlier;
    void this.render();
  }

  /**
   * Whether the leads anyone finds are given to the table by themselves. Kept on the adventure.
   * @this {DashboardApp}
   */
  static async #onFreeLeads() {
    const journal = this.#adventure();
    if (!game.user?.isGM || !journal) return;
    await journal.setFlag(MODULE_ID, "holdFree", !journal.getFlag(MODULE_ID, "holdFree"));
    await this.render();
  }

  /**
   * A player looks with the ability on the chip, or the one picked.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onLookWith(_event, target) {
    const picked = /** @type {HTMLSelectElement|null} */ (this.element.querySelector("select[name=look]"));
    const key = target.dataset.key ?? picked?.value;
    const hero = game.user?.character;
    if (key && hero) await relay("look", { hero: hero.id, key });
  }

  /** Picks a card's pin, then ties the next one picked to it; two already tied pick their thread. */
  /** @this {DashboardApp} */
  static async #onBoardPin(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = String(target.closest("[data-entry]")?.getAttribute("data-entry"));
    const first = this.#tie;
    this.#tie = first ? "" : id;
    this.#thread = "";
    if (first && first !== id) {
      const key = threadKey(first, id);
      if (Object.hasOwn(boardNow().threads ?? {}, key)) this.#thread = key;
      else await ask({ do: "tie", a: first, b: id });
    }
    await this.render();
  }

  /** @this {DashboardApp} */
  static async #onBoardThread(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const key = String(target.dataset.thread);
    this.#thread = this.#thread === key ? "" : key;
    this.#tie = "";
    await this.render();
  }

  /** @this {DashboardApp} */
  static async #onBoardCut() {
    const [a, b] = threadEnds(this.#thread);
    this.#thread = "";
    await ask({ do: "cut", a, b });
    await this.render();
  }

  /** @this {DashboardApp} */
  static #onBoardErase(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    void ask({ do: "erase", id: String(target.closest("[data-entry]")?.getAttribute("data-entry")) });
  }

  /** @this {DashboardApp} */
  static async #onManage() {
    const { openClueManager } = await import("./clue-manager.mjs");
    const journal = this.#adventure();
    const scenes = journal ? scenesOf(journal) : [];
    await openClueManager(journal ? (this.#viewed(scenes, tableOn(journal, progressOf(idOf(journal))))?.n ?? null) : null);
  }

  /** @this {DashboardApp} */
  static async #onImporter() {
    const { ImporterApp } = await import("../importer/importer.mjs");
    await (/** @type {any} */ (foundry.applications.instances.get("sots-extras-importer")) ?? new ImporterApp()).render({ force: true });
  }

  /**
   * A clue no longer found, by anyone.
   * @param {string} clue
   */
  async #takeBack(clue) {
    // the heroes' copies go back too, so the scene's list and the screen agree
    const world = this.#worldClue(clue);
    if (world) {
      const { SOURCE, findersOf, foundClues, takeClue } = await import("../adventure/found.mjs");
      for (const actor of findersOf(world)) for (const copy of foundClues(actor).filter((i) => i.getFlag(MODULE_ID, SOURCE) === world.uuid)) await takeClue(copy);
    }
    await this.#mark(clue, null);
  }
}

/**
 * Shows on the screen the adventure's Scene the GM views in Foundry, and runs that adventure.
 * @param {any} scene
 */
async function openOnScreen(scene) {
  const a = scene?.getFlag(MODULE_ID, "adventure");
  if (!a || adventures().every((/** @type {any} */ j) => j.id !== a.journal)) return;
  const app = /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard")) ?? new DashboardApp();
  await app.runAdventure(a.journal);
  await app.showScene(Number(a.n));
}

/** A scene's place on Foundry's bar by its number: one more than a step, so that a drag to the front does not land on it, and never 0, Foundry's own start. */
const placeOf = (/** @type {number} */ n) => (n + 1) * CONST.SORT_INTEGER_DENSITY + 1;

/** @type {Set<string>} the scenes this seat is deleting: the server throws at an update of one already gone */
const leaving = new Set();

/**
 * Foundry's scene navigation lists the running adventure's scenes, and no other adventure's, in the
 * story's order until the GM drags one elsewhere; other scenes keep their own setting. Only the active GM writes it.
 */
async function curateNavigation() {
  if (!game.users?.activeGM?.isSelf) return;
  const run = running()?.id;
  const updates = /** @type {any[]} */ (game.scenes.contents)
    .filter((scene) => scene.getFlag(MODULE_ID, "adventure") && !leaving.has(scene.id))
    .map((scene) => {
      const { journal, n } = scene.getFlag(MODULE_ID, "adventure");
      return { doc: scene, _id: scene.id, navigation: journal === run, navOrder: scene.navOrder || placeOf(Number(n)) };
    })
    .filter((u) => u.navigation !== u.doc.navigation || u.navOrder !== u.doc.navOrder)
    .map(({ _id, navigation, navOrder }) => ({ _id, navigation, navOrder }));
  if (updates.length) await /** @type {any} */ (foundry.documents.Scene).updateDocuments(updates);
}

/** @returns {DashboardApp|undefined} the scene screen, once it is up */
const screen = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard"));

/** The running fight's id, or "". */
const fightNow = () => (/** @type {any} */ (game).combat?.started ? String(/** @type {any} */ (game).combat.id) : "");

/**
 * Runs an adventure by viewing, in Foundry, the scene the table left it on: the screen follows the view.
 * @param {string} id the adventure's journal
 */
async function pickAdventure(id) {
  const journal = /** @type {any} */ (game.journal?.get(id));
  const scenes = scenesOf(journal);
  const { scene } = progressOf(idOf(journal));
  const doc = game.scenes?.get((scenes.find((/** @type {any} */ x) => x.n === scene) ?? scenes[0])?.scene);
  if (doc && !doc.isView) await doc.view();
  else await screen()?.runAdventure(id);
}

/** A new adventure, run at once on its title scene. */
async function beginAdventure() {
  const journal = await newAdventure();
  if (journal) await pickAdventure(journal.id);
}

/**
 * A new scene of an adventure, the running one unless named, opened to prepare.
 * @param {string} [id] the adventure's journal
 */
async function beginScene(id) {
  const journal = id ? game.journal?.get(id) : running();
  if (!journal) return;
  await (await newScene(journal)).view();
}

/** The screen's group in Foundry's scene controls. */
const RAIL = "sotsScreen";

/** What the group's first tools switch between, and their icons. */
const VIEWS = { stage: "fa-masks-theater", map: "fa-diagram-project", board: "fa-thumbtack", canvas: "fa-map" };

/** The group's other tools, each a drawer: the GM's, then a player's. */
const DRAWERS = /** @type {const} */ ({
  gm: { handouts: "fa-scroll", clues: "fa-magnifying-glass", cast: "fa-users", pages: "fa-book-open", notes: "fa-pen" },
  player: { handouts: "fa-scroll", clues: "fa-magnifying-glass", notes: "fa-pen" },
});

/** What the mist tool does next, for everyone at the table. */
const spiritTitle = () => s(allThere() ? "Spirit.AllBack" : "Spirit.AllIn");

/**
 * The scene screen's group in Foundry's scene controls: Stage, Map and Canvas, then a toggle for each drawer.
 * @param {any} controls
 */
function railGroup(controls) {
  const gm = Boolean(game.user?.isGM);
  /** @type {Record<string, any>} */
  const tools = {};
  for (const [view, icon] of Object.entries(VIEWS)) {
    // a switch the GM or a scene change made is followed by syncRail; only a click here makes one
    const onChange = (/** @type {Event|undefined} */ event, /** @type {boolean} */ active) => {
      if (active && event?.target instanceof HTMLElement && event.target.dataset.tool === view) void screen()?.setView(view);
    };
    // Foundry lets a seat select tokens under a tool that says so: a click on the carousel does
    tools[view] = { name: view, title: `SOTS-EXTRAS.Screen.Tool.${view}`, icon: `fa-solid ${icon}`, order: Object.keys(tools).length, interaction: true, control: true, onChange };
  }
  for (const [pane, icon] of Object.entries(gm ? DRAWERS.gm : DRAWERS.player)) {
    const label = !gm && pane === "clues" ? "leads" : pane;
    tools[pane] = { name: pane, title: `SOTS-EXTRAS.Screen.Tool.${label}`, icon: `fa-solid ${icon}`, order: Object.keys(tools).length, toggle: true, active: screen()?.pane === pane, onChange: () => {
      void screen()?.togglePane(pane);
    } };
  }
  // the scene's own tools, after its drawers: contests and chases are the GM's to start, and every seat's to look at while one runs
  for (const [kind, title, icon] of /** @type {const} */ ([["chase", "Chase", "fa-person-running"], ["race", "Race", "fa-flag-checkered"]])) {
    if (pursuit()?.kind === kind || (gm && contestsOffered())) {
      tools[kind] = { name: kind, title: `SOTS-EXTRAS.Pursuit.${title}`, icon: `fa-solid ${icon}`, order: Object.keys(tools).length, button: true, onChange: () => {
        void openPursuit(kind);
      } };
    }
  }
  if (contest() || (gm && contestsOffered())) {
    tools.contest = { name: "contest", title: "SOTS-EXTRAS.Contest.Title", icon: "fa-solid fa-scale-balanced", order: Object.keys(tools).length, button: true, onChange: () => {
      void openContest();
    } };
  }
  if (gm) {
    tools.grants = { name: "grants", title: "SOTS-EXTRAS.Grants.Title", icon: "fa-solid fa-gift", order: Object.keys(tools).length, button: true, onChange: () => {
      void openGrants();
    } };
  }
  if (gm && hazardsOffered()) {
    tools.hazards = { name: "hazards", title: "SOTS-EXTRAS.Hazard.Title", icon: "fa-solid fa-fire", order: Object.keys(tools).length, button: true, onChange: () => {
      void openHazards();
    } };
  }
  if (gm) {
    tools.spirit = { name: "spirit", title: spiritTitle(), icon: "fa-solid fa-smog", order: Object.keys(tools).length, toggle: true, active: allThere(), onChange: () => {
      void crossOver(partyHeroes(), !allThere()).then(syncRail);
    } };
  }
  controls[RAIL] = { name: RAIL, title: "SOTS-EXTRAS.Screen.Title", icon: "fa-solid fa-masks-theater", order: 99, visible: true, activeTool: "stage", tools, onChange: () => setTimeout(syncRail) };
}

/** Shows on the scene controls what the screen shows, however it was changed, and marks Handouts while a fight keeps one off the stage. */
function syncRail() {
  const app = screen();
  const rail = /** @type {any} */ (ui.controls);
  if (!app || rail?.control?.name !== RAIL) return;
  if (rail.tool?.name !== app.view) void rail.activate({ tool: app.view });
  for (const [name, tool] of Object.entries(/** @type {Record<string, any>} */ (rail.tools))) {
    const button = rail.element?.querySelector(`button.tool[data-tool="${name}"]`);
    if (tool.toggle) {
      tool.active = name === "spirit" ? allThere() : app.pane === name;
      button?.setAttribute("aria-pressed", String(tool.active));
    }
    if (name === "spirit") {
      tool.title = spiritTitle();
      button?.setAttribute("aria-label", tool.title);
      button?.toggleAttribute("disabled", !partyHeroes().length);
    }
    if (name === "handouts") for (const cls of [MODULE_ID, "sots-rail-waiting"]) button?.classList.toggle(cls, Boolean(stageNow().presented && fightNow()));
  }
}

/** The GM's additions to Foundry's scene navigation: the adventure picked, once the world holds more than one, and a new scene or adventure. */
function navTools() {
  const nav = document.getElementById("scene-navigation");
  if (!game.user?.isGM || !nav) return;
  const run = running()?.id;
  const list = adventures();
  const label = (/** @type {string} */ key) => `data-tooltip="${esc(t(key))}" aria-label="${esc(t(key))}"`;
  const picker = list.length > 1 ? `<select name="adventure" aria-label="${esc(t("Adventure"))}">${list.map((/** @type {any} */ j) => `<option value="${esc(j.id)}"${j.id === run ? " selected" : ""}>${esc(j.name)}</option>`).join("")}</select>` : "";
  const html = `${picker}${run ? `<button type="button" class="ui-control icon fa-solid fa-plus" data-sots-nav="scene" ${label("NewScene")}></button>` : ""}<button type="button" class="ui-control icon fa-solid fa-book-medical" data-sots-nav="adventure" ${label("NewAdventure")}></button>`;
  const had = /** @type {HTMLElement|null} */ (nav.querySelector(".sots-nav-tools"));
  if (had?.dataset.sots === html) return;
  had?.remove();
  const row = document.createElement("div");
  row.className = `${MODULE_ID} sots-nav-tools`;
  row.dataset.sots = html;
  row.innerHTML = html;
  row.querySelector("select")?.addEventListener("change", (event) => {
    void pickAdventure(/** @type {HTMLSelectElement} */ (event.target).value);
  });
  row.querySelector("[data-sots-nav=scene]")?.addEventListener("click", () => {
    void beginScene();
  });
  row.querySelector("[data-sots-nav=adventure]")?.addEventListener("click", () => {
    void beginAdventure();
  });
  nav.append(row);
  screen()?.refit();
}

/** Opens the scene screen, or brings it forward. */
export function openScreen() {
  const open = foundry.applications.instances.get("sots-extras-dashboard");
  if (open) return open.render({ force: true });
  return new DashboardApp().render({ force: true });
}

export function registerDashboard() {
  onRelay("look", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const user = game.users?.get(userId);
    const actor = /** @type {any} */ (game.actors?.get(String(data?.hero)));
    // a player looks only as their own hero, and never says which clue
    if (user && actor?.testUserPermission(user, "OWNER")) {
      void screen()?.lookFor(String(actor.id), String(data.key));
    }
  });
  const rerender = () => {
    void foundry.applications.instances.get("sots-extras-dashboard")?.render();
  };
  registerBoard(rerender);
  // Foundry's navigation lists the running adventure's scenes: one added to it joins them, and another adventure run brings its own
  const curate = foundry.utils.debounce(() => {
    void curateNavigation();
  }, SETTLES);
  Hooks.once("init", () => {
    // every GM's open screen follows the table's progress
    game.settings?.register(MODULE_ID, DASHBOARD, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
    // every seat's open screen follows the stage
    game.settings?.register(MODULE_ID, STAGE, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: () => {
      rerender();
      curate();
    } }));
  });
  // the screen is there from the start on every seat, as the canvas is
  Hooks.once("ready", () => {
    void openScreen().then(toRail).then(() => {
      // a scene activated while no GM's screen was up is the table's all the same, unless the GM has since picked another adventure
      const active = /** @type {any} */ (game.scenes?.active);
      if (game.users?.activeGM?.isSelf && active?.getFlag(MODULE_ID, "adventure")?.journal === running()?.id) {
        void screen()?.followActive(active);
      }
    });
    void curateNavigation();
  });
  // the scene controls open on the screen's own group while it is the scene
  const toRail = () => {
    if (/** @type {any} */ (globalThis).canvas?.ready && screen() && screen()?.view !== "canvas") void /** @type {any} */ (ui.controls)?.activate({ control: RAIL });
  };
  // Foundry activates the first scene made in a world with none active; an adventure's is the table's only once the GM takes it there
  Hooks.on("preCreateScene", (/** @type {any} */ scene, /** @type {any} */ data) => {
    if (onScreen(scene) && !("active" in data)) data.active = false;
  });
  Hooks.on("createScene", (/** @type {any} */ scene) => {
    if (onScreen(scene)) curate();
  });
  // scenes being deleted are left alone, and the navigation waits until the last of them is gone
  Hooks.on("preDeleteScene", (/** @type {any} */ scene) => {
    leaving.add(scene.id);
    curate();
  });
  Hooks.on("deleteScene", (/** @type {any} */ scene) => {
    leaving.delete(scene.id);
    curate();
  });
  // Foundry's own Activate moves the table to an adventure's scene; the active GM records it
  Hooks.on("updateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    if (change.active === true && onScreen(scene) && game.users?.activeGM?.isSelf) void screen()?.followActive(scene);
    // a scene given another number moves to its place in the story
    const n = change.flags?.[MODULE_ID]?.adventure?.n;
    if (n !== undefined && game.users?.activeGM?.isSelf) void scene.update({ navOrder: placeOf(Number(n)) });
  });
  Hooks.on("renderSceneNavigation", navTools);
  Hooks.on("renderSceneControls", syncRail);
  // the frame's tools moving or folding move the room the screen has
  // the navigation's list slides open: the screen makes room once it has
  Hooks.on("collapseSceneNavigation", () => setTimeout(() => screen()?.refit(), SLIDES));
  for (const hook of ["collapseSidebar", "collapseSceneNavigation", "renderSceneNavigation", "renderSceneControls", "renderHotbar", `${MODULE_ID}.carousel`, `${MODULE_ID}.mini`]) Hooks.on(/** @type {any} */ (hook), () => screen()?.refit());
  // a scene opened from Foundry's navigation brings its own view: the screen for an adventure's scene, the canvas for any other
  // the GM viewing an adventure's scene that is not the table's prepares it there
  Hooks.on("canvasReady", (/** @type {any} */ canvas) => {
    void screen()?.setBoard(Boolean(canvas.scene) && !onScreen(canvas.scene));
    // the first draw comes before the world is ready; the ready hook opens the screen then
    if (game.ready && game.user.isGM && onScreen(canvas.scene)) void openOnScreen(canvas.scene);
    // Foundry goes back to the tokens' tools on every canvas it draws
    setTimeout(toRail);
  });
  Hooks.on("getSceneControlButtons", railGroup);
  // tokens shown or hidden, and the leads journal written, change what a seat sees
  for (const hook of ["updateToken", "createToken", "deleteToken", "canvasReady", "updateJournalEntryPage", "createJournalEntryPage", "deleteJournalEntryPage", "updateCombat", "deleteCombat", "updateCombatant", "createCombatant", "targetToken", "createChatMessage", "createActor", "updateActor", "deleteActor", "sotsExtrasParty", "updateScene", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(/** @type {any} */ (hook), rerender);
}
