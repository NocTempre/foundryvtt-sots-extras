/**
 * The scene screen: the open scene's art over the whole canvas, under
 * Foundry's own frame, the same for GM and players. On it stand what is
 * presented, who speaks and the cast, or at Map the scenes joined by their
 * links. It has no bar of its own: what it shows is picked from a group in
 * Foundry's scene controls, whose lists (clues, handouts, notes) open one at a
 * time in a drawer beside them; scenes and adventures are picked and added in
 * Foundry's scene navigation, and the GM's beat sits under it. In a fight the
 * carousel (carousel.mjs) takes the stage's place, and Foundry's combat
 * tracker starts and ends it.
 *
 * Seats read different things. The GM's seat reads the adventure journal and
 * the table's progress, and keeps the stage: a world setting holding only what
 * the GM put in front of the table. A player's seat reads that, the shared
 * Leads journal, the heroes and the tokens players can see, never the
 * adventure journal.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { betweenOffered, openBetween } from "../rules/between.mjs";
import { contest, contestsOffered, openContest } from "../rules/contest.mjs";
import { hazardsOffered, openHazards } from "../rules/hazards.mjs";
import { ABILITIES, abilityKey } from "../sheet/abilities.mjs";
import { read } from "../sheet/lists.mjs";
import { allegianceName } from "../adventure/allegiances.mjs";
import { coreOwed, finders, heroOffers, linkNames, reachable, tries, visibleClues } from "./clue-state.mjs";
import { writeLeads } from "./leads.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { partyPools } from "../sheet/pools.mjs";
import { placeCarousel } from "./carousel.mjs";
import { adventures as adventureJournals, scenesOf } from "../adventure/scenes.mjs";
import { edgesOf, mapSvg } from "../importer/adventure.mjs";
import { beatsOf } from "../adventure/beats.mjs";
import { addRound, askTurn, dropRound, editTurn, montageView } from "../adventure/montage.mjs";
import { dropBeat, isMontage, questionsOf, stepBeat } from "../adventure/scene-flag.mjs";
import { pictureView } from "../adventure/picture.mjs";
import { handoutOf, shownWith } from "../adventure/handouts.mjs";
import { opener } from "../adventure/scene-parts.mjs";
import { newAdventure, newScene, screenParts, wire } from "../adventure/scene-edit.mjs";
import { RedrawsParts } from "../sheet/parts.mjs";
import { scarView, setScar } from "../rules/scars.mjs";
import { setQuestions } from "../adventure/title.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The world setting that holds each adventure's progress, by the adventure's import id. */
export const DASHBOARD = "dashboard";
/** The world setting that holds the stage: what the GM put in front of the table. */
export const STAGE = "stage";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Dashboard.${key}`, data) ?? key;
const s = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Screen.${key}`, data) ?? key;

/**
 * @typedef {object} Progress one adventure's progress at the table
 * @property {number} [scene] the scene the GM has open, by number
 * @property {number[]} [visited] the scenes the table has been to, in order
 * @property {Record<string, number>} [beat] the beat each scene is on, by scene number
 * @property {Record<string, string[]>} [places] the places the heroes have been in each scene, by the beats' ids
 * @property {import("./clue-state.mjs").Found} found the clues found, by id
 */

/**
 * @typedef {object} Stage what the GM put in front of the table; every seat reads it
 * @property {string} [adventure] the adventure the screen runs, by its journal's id; the world's first while unset or gone
 * @property {"stage"|"map"} [mode] the middle of the screen; a fight lays over either
 * @property {string} [scene] the open scene's title
 * @property {number} [n] the open scene's number
 * @property {string|null} [presented] the journal page on the stage, by uuid
 * @property {{uuid: string, name: string, img: string, initial?: string, line: string, fight?: string}|null} [speaker] who is speaking, their line, and the fight it was said in
 * @property {string[]} [shown] the journal pages presented, in order, by uuid
 * @property {{key: string, name: string, who: string}[]} [tries] abilities that would find a clue still unfound
 * @property {Record<string, string>} [hints] each hero's first such ability, by actor id
 * @property {TrailScene[]} [trail] the scenes the table has been to, for the players' map
 * @property {{src: string, spots: import("../adventure/picture.mjs").SpotView[]}|null} [picture] the open scene's picture and its found spots, for the players' map
 * @property {{name: string, questions: import("../adventure/scene-flag.mjs").Question[]}|null} [opening] the title scene's name and its questions with the table's answers, while it is open
 */

/** @typedef {{n: number, title: string, outs: number[], ins: number[], leads: boolean, kind: string}} TrailScene */

/**
 * The scenes the table has been to, joined only by the links between them: what a player's map may show.
 * @param {any[]} scenes
 * @param {number[]} visited
 * @returns {TrailScene[]}
 */
const trailOf = (scenes, visited) => {
  const been = new Set(visited);
  return scenes.filter((x) => been.has(x.n)).map((x) => ({ n: x.n, title: x.title, outs: x.outs.filter((/** @type {number} */ n) => been.has(n)), ins: x.ins.filter((/** @type {number} */ n) => been.has(n)), leads: true, kind: "" }));
};

/**
 * The map's drawing: scenes joined by their links, each box marked current, visited or not reached.
 * @param {TrailScene[]} scenes
 * @param {number|undefined} current
 * @param {number[]} visited
 * @param {boolean} [key] whether the legend goes under it: it speaks to the GM checking the links
 */
const graphOf = (scenes, current, visited, key = false) =>
  mapSvg(scenes, edgesOf(scenes), key ? { solid: game.i18n?.localize("SOTS-EXTRAS.Scene.MapSolid") ?? "", faded: game.i18n?.localize("SOTS-EXTRAS.Scene.MapFaded") ?? "", dashed: game.i18n?.localize("SOTS-EXTRAS.Scene.MapDashed") ?? "" } : undefined).replace(
    /<g data-sots-scene="(\d+)">/g,
    (_m, n) => `<g data-sots-scene="${n}" class="is-${Number(n) === current ? "current" : visited.includes(Number(n)) ? "visited" : "unreached"}">`,
  );

/**
 * A player's map: the scenes the table has been to and the open scene's found spots, from the stage, never the adventure journal.
 * @param {Stage} stage
 * @param {boolean} graph the seat asked for the scenes over the picture
 */
function playerMap(stage, graph) {
  const trail = stage.trail?.length ? stage.trail : stage.n ? [{ n: stage.n, title: stage.scene ?? "", outs: [], ins: [], leads: true, kind: "" }] : [];
  const picture = stage.picture ?? null;
  if (!trail.length && !picture) return null;
  const kind = picture && !graph ? "picture" : "graph";
  return { kind, picture, svg: trail.length ? graphOf(trail, stage.n, trail.map((x) => x.n)) : "", scene: stage.scene ?? "", beats: [], fight: Boolean(/** @type {any} */ (game).combat?.started) };
}

/** @returns {Record<string, Progress>} */
const allProgress = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, DASHBOARD) ?? {};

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
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, DASHBOARD, { ...allProgress(), [id]: progress });
}

/**
 * How a beat stands: the one the scene is on, one done, or one ahead. A place is done once the heroes have been there.
 * @param {{id?: string, place?: boolean}} beat
 * @param {number} i its place in the scene
 * @param {number} at the beat the scene is on
 * @param {string[]} [been] the places visited, by id
 */
const stateOf = (beat, i, at, been = []) => (i === at ? "current" : (beat.place ? been.includes(String(beat.id)) : i < at) ? "done" : "ahead");

/** @returns {Stage} */
const stageNow = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, STAGE) ?? {};

/**
 * Changes the stage; only the GM's seat keeps it.
 * @param {Partial<Stage>} change
 */
async function setStage(change) {
  if (!game.user?.isGM) return;
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, STAGE, { ...stageNow(), ...change });
}

/** @returns {any[]} the imported adventures: GM journals whose scenes are Scenes */
const adventures = () => adventureJournals().filter((/** @type {any} */ j) => scenesOf(j).length);

/** @returns {any} the adventure the screen runs: the one the GM chose, else the world's first */
const running = () => {
  const list = adventures();
  return list.find((/** @type {any} */ j) => j.id === stageNow().adventure) ?? list[0] ?? null;
};

/** @param {string} name */
const initial = (name) => String(name ?? "").trim().charAt(0).toUpperCase();

/**
 * A picture of someone, or "" for the stand-in Foundry or the system gives
 * everyone, so their tile shows an initial instead.
 * @param {unknown} src
 */
const art = (src) => (/^\/?(icons\/svg\/|systems\/)/.test(String(src ?? "")) ? "" : String(src ?? ""));

/**
 * The heroes at the table: player characters with a player, or every player
 * character while none has one.
 * @returns {(import("./clue-state.mjs").Hero & {img: string})[]}
 */
function heroes() {
  const pcs = (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type === "pc");
  const played = pcs.filter((/** @type {any} */ a) => a.hasPlayerOwner);
  return (played.length ? played : pcs).map((/** @type {any} */ a) => {
    /** @type {Record<string, number>} */
    const ratings = {};
    for (const item of a.items) {
      if (item.type !== "investigativeAbility" && item.type !== "generalAbility") continue;
      const key = abilityKey(item, MODULE_ID);
      if (key) ratings[key] = Number(item.system.rating ?? 0);
    }
    const sheet = a.getFlag(MODULE_ID, "sheet") ?? {};
    const allies = read("allegiances", sheet.allegiances)
      .filter((e) => e.side === "for" && e.rating > 0 && e.uuid)
      .map((e) => e.uuid);
    return { id: String(a.id), name: String(a.name), img: art(a.img), ratings, allies };
  });
}

/** Every ability's name by its sheet key: the printed one, or what a hero's own item calls it. */
function abilityNames() {
  /** @type {Record<string, string>} */
  const names = Object.fromEntries(ABILITIES.map((a) => [a.key, a.name]));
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
    return box && box.width ? box[side] : fallback;
  };
  const gap = 8;
  // collapsed, the navigation is one row of scene buttons above the panels; expanded, its column is kept clear beside them
  const rows = [...document.querySelectorAll("#scene-navigation li, .sots-nav-tools")].map((li) => li.getBoundingClientRect()).filter((r) => r.width && r.height);
  const expanded = Boolean(document.querySelector("#scene-navigation.expanded"));
  const scenes = [...document.querySelectorAll("#scene-navigation li")].map((li) => li.getBoundingClientRect().right);
  const left = Math.max(edge("#scene-controls", "right", 88), ...(expanded ? [edge("#scene-navigation", "right", 0), ...scenes] : []));
  return {
    left: left + gap,
    top: Math.max(gap, ...rows.slice(0, 1).map((r) => r.bottom), edge(".sots-nav-tools", "bottom", 0)) + gap,
    right: edge("#sidebar", "left", window.innerWidth - 48) - gap,
    bottom: Math.min(edge("#hotbar", "top", window.innerHeight - 144), edge("#players", "top", window.innerHeight)) - gap,
  };
}

/**
 * Whether a scene is played on the screen: one of an adventure's scenes. Any
 * other scene, a battle map, is played on the canvas, with the screen stepped aside.
 * @param {any} scene
 */
const onScreen = (scene) => Boolean(scene?.getFlag?.(MODULE_ID, "adventure"));

export class DashboardApp extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-dashboard",
    classes: ["sots-extras", "sots-dashboard"],
    // no frame and no close: the screen is the scene, in the canvas's place under Foundry's own frame
    window: { title: "SOTS-EXTRAS.Screen.Title", frame: false, resizable: false, minimizable: false },
    position: { width: 928, height: 604 },
    actions: {
      found: DashboardApp.#onFound,
      look: DashboardApp.#onLook,
      unfound: DashboardApp.#onUnfound,
      go: DashboardApp.#onGo,
      ready: DashboardApp.#onReady,
      // never `tab`: Foundry keeps that action for its own tabs
      beatTo: DashboardApp.#onBeatTo,
      beatBack: DashboardApp.#onBeatBack,
      beatNext: DashboardApp.#onBeatNext,
      beatAdd: DashboardApp.#onBeatAdd,
      beatRemove: DashboardApp.#onBeatRemove,
      beatPlace: DashboardApp.#onBeatPlace,
      beatNoteEdit: DashboardApp.#onBeatNoteEdit,
      montageAdd: DashboardApp.#onMontage,
      montageRemove: DashboardApp.#onMontage,
      montageAsk: DashboardApp.#onMontage,
      show: DashboardApp.#onShow,
      unshow: DashboardApp.#onUnshow,
      page: DashboardApp.#onPage,
      mapKind: DashboardApp.#onMapKind,
      picture: DashboardApp.#onPicture,
      fold: DashboardApp.#onFold,
      speak: DashboardApp.#onSpeak,
      say: DashboardApp.#onSay,
      eye: DashboardApp.#onEye,
      makeCurrent: DashboardApp.#onMakeCurrent,
      leavePrep: DashboardApp.#onLeavePrep,
      newAdventure: () => void beginAdventure(),
      newScene: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => void beginScene(target.dataset.journal),
      importer: DashboardApp.#onImporter,
      hints: DashboardApp.#onHints,
      questionAdd: DashboardApp.#onQuestionAdd,
      questionRemove: DashboardApp.#onQuestionRemove,
    },
  });

  /** The frame, then the drawers and the stage's parts: a change redraws only the parts that show it (parts.mjs). */
  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/dashboard.hbs` },
    ...Object.fromEntries(["lead", "clues", "handouts", "cast", "pages", "notes", "tokens", "view", "speaker", "strip"].map((id) => [id, { template: `modules/${MODULE_ID}/templates/screen-${id}.hbs`, scrollable: ["clues", "handouts", "cast"].includes(id) ? [".sots-screen-scroll"] : [] }])),
  };

  /** @param {any} [options] */
  constructor(options = {}) {
    super(options);
    window.addEventListener("resize", () => this.refit());
  }

  /**
   * Lays the screen over the whole window, its panels kept inside the room
   * Foundry's frame leaves, and gives the fight's carousel the stage's place.
   */
  refit() {
    // a screen another has replaced still hears the window resize: only the one in the page lays out
    if (!this.rendered || !this.element?.isConnected) return;
    const { innerWidth: w, innerHeight: h } = window;
    const box = fit();
    this.setPosition({ left: 0, top: 0, width: w, height: h });
    // over the map or the canvas the carousel is a small row at the top; over the stage it is the stage
    const small = this.view !== "stage";
    const row = placeCarousel(small ? { large: false, left: Math.max(box.left, ...[...document.querySelectorAll(".sots-nav-tools")].map((e) => e.getBoundingClientRect().right + 8)), top: 0, right: box.right } : null);
    const top = this.view === "map" ? Math.max(box.top, row + 8) : box.top;
    this.element.style.padding = `${top}px ${Math.max(0, w - box.right)}px ${Math.max(0, h - box.bottom)}px ${box.left}px`;
    const stage = this.element.querySelector(".sots-screen-stage")?.getBoundingClientRect();
    if (!small && stage) {
      // clear of the chat's pop-ups where the fight still has room beside them
      const chat = document.querySelector("#chat-notifications")?.getBoundingClientRect().left || stage.right;
      const right = chat - stage.left >= 52 * parseFloat(getComputedStyle(document.documentElement).fontSize) ? Math.min(stage.right, chat - 8) : stage.right;
      placeCarousel({ large: true, left: stage.left, top: stage.top, right });
    }
  }

  /** What this seat looks at: the stage, the map, or the canvas with the screen stepped aside. */
  get view() {
    if (this.#board) return "canvas";
    return (this.#mode ?? stageNow().mode) === "map" ? "map" : "stage";
  }

  /** The moment the open drawer is kept for: each has its own, so a fight opens clear and the GM's clues come back after it. */
  get #moment() {
    if (this.#board) return "canvas";
    if (/** @type {any} */ (game).combat?.started) return "fight";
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
   * Switches what this seat looks at. Stage and Map are the table's when the GM picks them, a player's only their own; the canvas is each seat's own.
   * @param {string} view
   */
  async setView(view) {
    await this.setBoard(view === "canvas");
    if (view === "canvas") return;
    const mode = view === "map" ? "map" : "stage";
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

  /** Whether this seat's Map shows the scenes when the open scene has a picture. */
  #graph = false;

  /** The hero the GM picked in the cast to see what they can find, by actor id, or "". */
  #looking = "";

  /** @type {number|undefined} */
  #disarm;

  /** @type {number|null} a scene the GM opened to prepare: shown here, the table's scene unmoved */
  #prep = null;
  /** @type {Promise<void>|null} the foes being readied */
  #readying = null;

  /** @type {Record<string, string>} the drawer open in each moment, where this seat picked one */
  #panes = {};

  /** @type {"stage"|"map"|null} a player's own choice of middle, over the GM's */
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
    if (!game.user?.isGM || id === running()?.id || !adventures().some((/** @type {any} */ j) => j.id === id)) return;
    this.#prep = null;
    this.#looking = "";
    await setStage({ adventure: id, presented: null, speaker: null, shown: [], trail: [], picture: null, tries: [], hints: {} });
    await curateNavigation();
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const stage = stageNow();
    const combat = /** @type {any} */ (game).combat;
    // SotS has no tactical map: a running fight lays over the scene, whatever its middle shows
    const mode = (this.#mode ?? stage.mode) === "map" ? "map" : "stage";
    const fight = Boolean(combat?.started);
    // in a fight the carousel is the stage: only a line said during it shows there too
    const speaker = fight && stage.speaker?.fight !== combat.id ? null : stage.speaker;
    // the viewed level's painting behind the stage, as a full address: a custom property's url() resolves against the stylesheet
    const src = /** @type {any} */ (globalThis).canvas?.level?.background?.src ?? "";
    const backdrop = src ? new URL(src, document.baseURI).href : "";
    // the GM's seat builds its map on every render, since that keeps the players' trail and picture in step
    const gmMap = game.user?.isGM ? await this.#gmMap() : null;
    const map = mode === "map" ? (game.user?.isGM ? gmMap : playerMap(stage, this.#graph)) : null;
    const base = { mode, stage: { ...stage, presented: handoutOf(stage.presented ?? ""), shown: (stage.shown ?? []).map(handoutOf).filter(Boolean) }, speaker, backdrop, fight, map, pane: this.pane, isGM: Boolean(game.user?.isGM) };
    return Object.assign(context, base, game.user?.isGM ? await this.#gmContext(stage) : this.#playerContext(stage));
  }

  /**
   * The GM's map: every scene of the adventure by its links, the open one's beats, and the fight when one is on.
   * The open scene's picture is drawn in place of the scenes when it has one, unless the seat asked for the scenes.
   */
  async #gmMap() {
    const journal = this.#adventure();
    if (!journal) return null;
    const progress = /** @type {any} */ (progressOf(String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id)));
    const scenes = scenesOf(journal);
    const scene = this.#viewed(scenes, progress.scene);
    const visited = progress.visited ?? [];
    // the players' map follows the GM's: written only when the trail changed
    const trail = trailOf(scenes, [...visited, scene?.n]);
    if (JSON.stringify(trail) !== JSON.stringify(stageNow().trail ?? [])) await setStage({ trail });
    const doc = scene?.scene ? /** @type {any} */ (game.scenes)?.get(scene.scene) : null;
    const picture = doc ? pictureView(doc, progress.found ?? {}, true) : null;
    // players get the found spots only, through the stage
    const shown = doc ? pictureView(doc, progress.found ?? {}, false) : null;
    if (JSON.stringify(shown) !== JSON.stringify(stageNow().picture ?? null)) await setStage({ picture: shown });
    return {
      kind: picture && !this.#graph ? "picture" : "graph",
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
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    /** @type {any[]} */
    const scenes = scenesOf(journal);
    const current = scenes.find((x) => x.n === progress.scene) ?? scenes[0];
    // a scene opened to prepare shows in place of the table's, which stays where it is
    const scene = scenes.find((x) => x.n === this.#prep) ?? current;
    const prepping = Boolean(scene && current && scene !== current);
    const table = heroes();
    const names = abilityNames();
    // the Allegiances the scenes' clues name, by their journal entries
    for (const c of scenes.flatMap((x) => x.sections.flatMap((/** @type {any} */ y) => y.clues))) for (const u of c.allegiances) names[u] ??= allegianceName(u);
    const byId = new Map(table.map((h) => [h.id, h.name]));
    const owed = scene ? coreOwed(scene.sections, progress.found, table, journal.getFlag(MODULE_ID, "wild") ?? [], names) : null;
    const visited = progress.visited ?? [];
    const named = (/** @type {number} */ n) => scenes.find((x) => x.n === n)?.title ?? t("SceneN", { n });
    const holds = (/** @type {string} */ k) => table.some((h) => (h.ratings[k] ?? 0) > 0);
    const allied = (/** @type {string} */ k) => table.some((h) => h.allies.includes(k));
    // the beat the scene is on: the one the GM moved to, else the first with a clue still to find
    const shown = scene ? scene.sections.map((/** @type {any} */ x) => visibleClues(x, progress.found)) : [];
    const kept = progress.beat?.[scene?.n];
    const pick = kept !== undefined ? Math.min(Math.max(0, kept), Math.max(0, shown.length - 1)) : Math.max(0, shown.findIndex((/** @type {any[]} */ cs) => cs.some((c) => !progress.found[c.id])));
    const active = scene?.sections[pick];
    const looker = table.find((h) => h.id === this.#looking);
    const offerName = (/** @type {{key: string, name: string}} */ o) => (o.key === "general" ? t("Anyone") : o.key.startsWith("ally:") ? t("Ally", { name: o.name }) : o.name);
    const beatName = (/** @type {any} */ x) => (x.title === scene.title || !x.title ? t("Opening") : x.title);
    // the scene's own page and the pictures that follow it in the journal
    const sorted = journal.pages.contents.sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort);
    const own = scene ? sorted.filter((/** @type {any} */ p) => p.id === scene.page || shownWith(p, scene.page)) : [];
    const { tries: tried, hints } = scene ? tries(scene.sections, progress.found, table, names) : { tries: [], hints: {} };
    // the players see which abilities fit unless the GM turned that off for this adventure
    const hideTries = Boolean(journal.getFlag(MODULE_ID, "hideTries"));
    // the stage follows the open scene; written only when it changed, so the re-render settles
    // the title scene's questions and answers go on the stage, for every seat to read
    const opening = scene?.start ? { name: scene.title, questions: scene.start } : null;
    const want = { scene: scene?.title ?? "", n: scene?.n, tries: hideTries ? [] : tried, hints: hideTries ? {} : hints, opening };
    if (!prepping && JSON.stringify(want) !== JSON.stringify({ scene: stage.scene, n: stage.n, tries: stage.tries, hints: stage.hints, opening: stage.opening ?? null })) await setStage(want);
    // every clue of the scene by id, to name the one a follow-up waits on
    const clueById = new Map((scene?.sections ?? []).flatMap((/** @type {any} */ x) => x.clues).map((/** @type {any} */ c) => [c.id, c]));
    const start = (/** @type {string} */ text) => (text.length > 50 ? `${text.slice(0, 50).replace(/\s+\S*$/, "")}…` : text);
    return {
      empty: false,
      prepping,
      hideTries,
      currentTitle: current?.title ?? "",
      adventure: journal.name,
      scenes: scenes.map((x) => ({ n: x.n, title: x.title, current: x === scene, state: x === scene ? "current" : visited.includes(x.n) ? "visited" : "unreached" })),
      leads: (scene?.outs ?? []).map((/** @type {number} */ n) => ({ n, title: named(n), label: t("SceneN", { n }), visited: visited.includes(n) })),
      cast: this.#cast([...(scene?.cast ?? []), ...(scene?.foes ?? [])], stage),
      // the title scene: the questions the table answers before the first scene, which the GM fills in
      opening: opening && { name: opening.name, scene: scene.scene, questions: opening.questions.map((q, i) => ({ ...q, i })) },
      // the lines the book has read aloud, each presented with who says it
      lines: (scene?.readaloud ?? []).map((/** @type {any} */ l, /** @type {number} */ i) => {
        const who = /** @type {any} */ (foundry.utils).fromUuidSync(l.speaker);
        return { i, name: who?.name ?? "", on: stage.speaker?.line === l.text };
      }),
      table: table.map((h) => ({ id: h.id, name: h.name, img: h.img, initial: initial(h.name), hint: hints[h.id] ?? "", looking: h.id === this.#looking })),
      looking: looker && {
        id: looker.id,
        name: looker.name,
        offers: heroOffers(looker, shown[pick] ?? [], progress.found, names).map((o) => ({
          name: offerName(o),
          rating: o.rating,
          clues: o.clues.map(({ clue, needs }) => ({ id: clue.id, text: clue.text, core: clue.core, note: /** @type {any} */ (clue).note, gm: /** @type {any} */ (clue).gm, needs: needs.join(t("And")) })),
        })),
      },
      show: own.filter((/** @type {any} */ p) => p.type === "image").map((/** @type {any} */ p) => ({ id: p.id, name: p.name.slice(scene.title.length + 1).trim(), src: p.src, on: stage.presented === p.uuid })),
      pages: own.map((/** @type {any} */ p) => ({ id: p.id, name: p.name })),
      refresh: partyPools().map((x) => ({ name: x.name || game.i18n?.localize("SOTS-EXTRAS.Refresh.Pool"), value: x.value })),
      // the scene's own data, set by hand here: number and type, links, clues, people and foes
      edit: scene ? screenParts(game.scenes?.get(scene.scene)) : null,
      // what the scene reveals, over its clues for the GM
      revelation: String(scene?.revelation ?? ""),
      // the scene's beats are its navigation, over the scene: each a button, with its clues found so far
      beats: scene
        ? scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({
            i,
            place: Boolean(x.place),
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
        html: await foundry.applications.ux.TextEditor.implementation.enrichHTML(linkNames(String(active.note ?? ""), this.#people(scene, journal))),
        editing: this.#editingNote,
        step: t("BeatOf", { n: pick + 1, count: scene.sections.length }),
        place: Boolean(active.place),
        back: stepBeat(scene.sections, pick, -1) !== pick,
        next: stepBeat(scene.sections, pick, 1) !== pick,
      },
      // a montage goes round the table: the rounds told so far
      montage: scene && isMontage(scene.kind) ? montageView(game.scenes?.get(scene.scene), table) : null,
      // the GM's notes live on the GM-only journal, never in a setting every seat reads
      notes: String(journal.getFlag(MODULE_ID, "notes")?.[scene?.n] ?? ""),
      // what a sorcerer left of the place
      scar: scene ? scarView(game.scenes?.get(scene.scene)) : null,
      scene: scene && {
        id: scene.scene,
        title: scene.title,
        kind: String(scene.kind ?? ""),
        page: scene.page,
        clueless: !scene.sections.some((/** @type {any} */ x) => x.clues.length),
        // clues add up: the beat on show first, then each beat already played with a clue still to find, until the scene is left
        sections: scene.sections
          .map((/** @type {any} */ x, /** @type {number} */ i) => ({ x, i, state: stateOf(x, i, pick, progress.places?.[scene.n]) }))
          .filter(({ i, state }) => i === pick || (state === "done" && shown[i].some((/** @type {any} */ c) => !progress.found[c.id])))
          .sort((a, b) => Number(b.i === pick) - Number(a.i === pick) || a.i - b.i)
          .map(({ x, i, state }) => ({
          index: i,
          open: i === pick,
          state,
          label: beatName(x),
          // the GM sees a follow-up before it shows, dimmed, with the clue it waits on
          clues: x.clues.map((/** @type {any} */ c) => {
            const found = progress.found[c.id];
            const who = finders(c, table, names);
            const waits = c.after && !(c.after in progress.found) ? clueById.get(c.after) : null;
            return {
              ...c,
              gated: Boolean(c.after && !(c.after in progress.found)),
              waits: waits ? start(String(waits.text ?? "")) : "",
              found: Boolean(found),
              // a clue someone at the table can find, still to find
              lit: !found && !c.general && who.length > 0,
              by: found?.by ? byId.get(found.by) ?? "" : "",
              unreachable: !reachable(c, table),
              chips: c.general
                ? [{ name: t("Anyone"), has: true }]
                : [...c.abilities.map((/** @type {string} */ k) => ({ name: names[k] ?? k, has: holds(k) })), .../** @type {string[]} */ (c.allegiances).map((k) => ({ name: t("Ally", { name: names[k] ?? k }), has: allied(k) }))],
            };
          }),
        })),
      },
      owed: owed && { count: owed.missing.length, many: owed.missing.length > 1, wild: owed.wild.map((w) => `${w.name} (${w.via})`).join(", ") },
    };
  }

  /**
   * Everyone a beat's note may name: the scene's own people and foes, then
   * every person and foe imported from the adventure's book.
   * @param {any} scene the scene as the adventure keeps it
   * @param {any} journal the adventure's journal
   * @returns {{uuid: string, name: string}[]}
   */
  #people(scene, journal) {
    const book = journal.getFlag(MODULE_ID, "import")?.book;
    const own = [...(scene?.cast ?? []), ...(scene?.foes ?? [])].map((/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean);
    const imported = book ? (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type !== "pc" && a.getFlag(MODULE_ID, "import")?.book === book) : [];
    return [...new Set([...own, ...imported])].map((/** @type {any} */ a) => ({ uuid: String(a.uuid), name: String(a.name) }));
  }

  /**
   * The scene's cast as the GM sees it: the people and foes the book puts in
   * it and any other non-hero on the viewed map, each with whether players
   * see its token.
   * @param {string[]} foes the scene's people and foes, by uuid
   * @param {Stage} stage
   */
  #cast(foes, stage) {
    const board = /** @type {any} */ (globalThis).canvas?.scene;
    const actors = foes.map((uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean);
    const extra = (board?.tokens ?? []).map((/** @type {any} */ x) => x.actor).filter((/** @type {any} */ a) => a && a.type !== "pc" && !actors.includes(a));
    return [...actors, ...new Set(extra)].map((/** @type {any} */ a) => {
      const token = board?.tokens.find((/** @type {any} */ x) => x.actorId === a.id);
      const state = !token ? "off" : token.hidden ? "hidden" : "seen";
      return { uuid: a.uuid, name: a.name, img: art(a.img), initial: initial(a.name), state, label: t(`Eye.${state}`), eye: t(`EyeHint.${state}`, { name: a.name }), icon: { seen: "fa-eye", hidden: "fa-eye-slash", off: "fa-map-pin" }[state], speaking: stage.speaker?.uuid === a.uuid };
    });
  }

  /**
   * What a player's seat shows: the stage, the shared leads, the heroes and
   * the tokens they can see. Nothing here reads the adventure journal.
   * @param {Stage} stage
   */
  #playerContext(stage) {
    if (!stage.scene) return { empty: true };
    const board = /** @type {any} */ (globalThis).canvas?.scene;
    const cast = (board?.tokens ?? [])
      .filter((/** @type {any} */ x) => !x.hidden && x.actor?.type !== "pc")
      .map((/** @type {any} */ x) => ({ uuid: x.actor?.uuid ?? "", name: x.name, img: art(x.actor?.img ?? x.texture?.src), initial: initial(x.name), state: "seen", speaking: Boolean(stage.speaker?.uuid) && stage.speaker?.uuid === x.actor?.uuid }));
    const mine = game.user?.character;
    const pcs = (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type === "pc" && a.hasPlayerOwner);
    const rating = (/** @type {string} */ key) => {
      const item = mine?.items.find((/** @type {any} */ i) => abilityKey(i, MODULE_ID) === key);
      return Number(/** @type {any} */ (item)?.system.rating ?? 0);
    };
    // the leads of the open scene, as the GM's seat wrote them
    const notesPage = (/** @type {any} */ j) => j?.pages.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "table"));
    const journal = (game.journal?.contents ?? []).find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "leads") && j.visible);
    const page = journal?.pages.find((/** @type {any} */ p) => Number(p.getFlag(MODULE_ID, "scene")) === stage.n);
    const tableNotes = notesPage(journal);
    return {
      empty: false,
      found: /** @type {{text: string, by: string}[]} */ (/** @type {any} */ (page)?.getFlag(MODULE_ID, "leads") ?? []),
      try: (stage.tries ?? []).map((x) => ({ name: x.name, rating: rating(x.key), has: rating(x.key) > 0 })),
      look: (stage.tries ?? []).filter((x) => x.who).map((x) => ({ name: x.name, who: x.who })),
      cast,
      table: pcs.map((/** @type {any} */ a) => ({ name: a === mine ? s("You", { name: a.name }) : a.name, img: art(a.img), initial: initial(a.name), hint: stage.hints?.[a.id] ?? "" })),
      tableNotes: String(tableNotes?.text?.content ?? "").replace(/<[^>]*>/g, ""),
      opening: stage.opening ? { ...stage.opening, questions: stage.opening.questions.map((q, i) => ({ ...q, i })) } : null,
      canNote: Boolean(tableNotes?.isOwner),
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    this.element.classList.toggle("is-tucked", this.#board);
    this.element.style.setProperty("--sots-extras-backdrop", context.backdrop ? `url("${context.backdrop}")` : "none");
    this.refit();
    syncRail();
    navTools();
  }

  /**
   * Each part's own fields and tiles, wired when that part is drawn.
   * @override
   */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    const edited = part.querySelector("[data-scene-id]");
    if (edited) wire(part, game.scenes?.get(String(edited.getAttribute("data-scene-id"))), true);
    const notes = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=notes]"));
    notes?.addEventListener("change", () => void this.#saveNotes(notes.value));
    const scar = /** @type {HTMLInputElement|null} */ (part.querySelector("input[name=scar]"));
    scar?.addEventListener("change", () => void setScar(game.scenes?.get(String(scar.dataset.scene)), Number(scar.value)));
    const line = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=line]"));
    line?.addEventListener("change", () => void setStage({ speaker: { ...(/** @type {any} */ (stageNow().speaker)), line: line.value } }));
    // the title scene's questions and the table's answers, written as the GM types them
    for (const field of /** @type {NodeListOf<HTMLInputElement|HTMLTextAreaElement>} */ (part.querySelectorAll("[data-opening]"))) {
      field.addEventListener("change", () => void this.#editOpening((list) => list.map((q, i) => (i === Number(field.closest("[data-question]")?.getAttribute("data-question")) ? { ...q, [String(field.dataset.opening)]: field.value } : q))));
    }
    const table = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=table]"));
    table?.addEventListener("change", () => void this.#saveTableNotes(table.value));
    // the beat on show is edited where it is read
    for (const field of part.querySelectorAll("[data-beat-field]")) {
      const f = /** @type {HTMLInputElement|HTMLTextAreaElement} */ (field);
      f.addEventListener("change", () => void this.#editBeats((list, at) => list.map((b, i) => (i === at ? { ...b, [String(f.dataset.beatField)]: f.value } : b))));
    }
    // the split under the beat note shares the drawer: dragged, or stepped with the arrow keys, and kept through every redraw
    const note = /** @type {HTMLElement|null} */ (part.querySelector(".sots-screen-beat-note"));
    const split = /** @type {HTMLElement|null} */ (part.querySelector(".sots-screen-split"));
    if (note) {
      if (this.#noteHeight) note.style.height = this.#noteHeight;
      const size = (/** @type {number} */ px) => {
        this.#noteHeight = `${Math.max(48, Math.round(px))}px`;
        note.style.height = this.#noteHeight;
      };
      split?.addEventListener("pointerdown", (event) => {
        const from = event.clientY;
        const start = note.getBoundingClientRect().height;
        split.setPointerCapture(event.pointerId);
        const move = (/** @type {PointerEvent} */ e) => size(start + e.clientY - from);
        split.addEventListener("pointermove", move);
        split.addEventListener("pointerup", () => split.removeEventListener("pointermove", move), { once: true });
      });
      split?.addEventListener("keydown", (event) => {
        const step = { ArrowUp: -16, ArrowDown: 16 }[event.key];
        if (!step) return;
        event.preventDefault();
        size(note.getBoundingClientRect().height + step);
      });
    }
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("[data-montage]"))) {
      field.addEventListener("change", () => void editTurn(game.scenes?.get(String(field.closest("[data-montage-scene]")?.getAttribute("data-montage-scene"))), Number(field.closest("[data-round]")?.getAttribute("data-round")), Number(field.dataset.turn), /** @type {"who"|"said"} */ (field.dataset.montage), field.value));
    }
    // a cast member dragged onto the canvas is placed there, as from the actors directory
    for (const tile of part.querySelectorAll(".sots-screen-tile[data-actor]")) {
      tile.addEventListener("dragstart", (event) => /** @type {DragEvent} */ (event).dataTransfer?.setData("text/plain", JSON.stringify({ type: "Actor", uuid: tile.getAttribute("data-actor") })));
    }
    // on the GM's map a scene's box opens that scene
    if (game.user?.isGM) {
      for (const box of part.querySelectorAll(".sots-screen-map [data-sots-scene]")) {
        box.setAttribute("role", "button");
        box.setAttribute("tabindex", "0");
        box.setAttribute("aria-label", s("MapOpen", { n: box.getAttribute("data-sots-scene") ?? "" }));
        const open = () => void this.#setScene(Number(box.getAttribute("data-sots-scene")));
        box.addEventListener("click", open);
        box.addEventListener("keydown", (event) => {
          if (/** @type {KeyboardEvent} */ (event).key === "Enter") open();
        });
      }
    }
  }

  /**
   * The screen is never closed: it is the scene. Only the page going away ends it.
   * @override
   * @param {any} [_options]
   */
  async close(_options) {
    return this;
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
   * Opens a scene and records the visit.
   * @param {number} n
   */
  async #setScene(n) {
    this.#prep = null;
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    // the scene being left counts as visited, the first one included
    const left = progress.scene ?? scenesOf(journal)[0]?.n;
    const visited = [...new Set([...(progress.visited ?? []), left, n].filter((x) => x !== undefined))];
    await saveProgress(id, { ...progress, scene: n, visited });
    // a new scene starts with an empty stage, and the players' map gains it
    await setStage({ presented: null, speaker: null, trail: trailOf(scenesOf(journal), visited) });
    // the table's scene is Foundry's active one, so every seat's navigation and canvas follow
    const doc = game.scenes?.get(scenesOf(journal).find((x) => x.n === n)?.scene);
    if (doc && !doc.active) await doc.activate();
  }

  /**
   * Keeps the GM's notes on the open scene.
   * @param {string} text
   */
  async #saveNotes(text) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    // the notes are the scene's on the screen, the one being prepared included
    const n = this.#prep ?? progressOf(id).scene ?? scenesOf(journal)[0]?.n;
    await journal.setFlag(MODULE_ID, "notes", { ...journal.getFlag(MODULE_ID, "notes"), [n]: text });
  }

  /**
   * Keeps the table's own notes, on the Leads journal's page every player may write.
   * @param {string} text
   */
  async #saveTableNotes(text) {
    const journal = (game.journal?.contents ?? []).find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "leads") && j.visible);
    const page = journal?.pages.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "table"));
    if (page?.isOwner) await /** @type {any} */ (page).update({ "text.content": `<p>${foundry.utils.escapeHTML(text)}</p>` });
  }

  /**
   * Moves the open scene to a beat: a number, or a step from the one it is on.
   * @param {(at: number, sections: any[]) => number} to
   */
  async #setBeat(to) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    const scenes = scenesOf(journal);
    const scene = this.#viewed(scenes, progress.scene);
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
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    const scenes = scenesOf(journal);
    const open = this.#viewed(scenes, progress.scene);
    const scene = /** @type {any} */ (game.scenes?.get(open?.scene));
    if (!scene) return;
    const at = Number(this.element.querySelector("[data-pane=clues][data-beat]")?.getAttribute("data-beat") ?? 0);
    await scene.update({ [`flags.${MODULE_ID}.adventure.sections`]: change(beatsOf(scene.getFlag(MODULE_ID, "adventure")), at) });
    if (then) await saveProgress(id, { ...progressOf(id), beat: { ...progress.beat, [open.n]: Math.max(0, then(at)) } });
    await this.render();
  }

  /**
   * Changes the open title scene's questions, and writes them back to its Scene.
   * @param {(list: import("../adventure/scene-flag.mjs").Question[]) => import("../adventure/scene-flag.mjs").Question[]} change
   */
  async #editOpening(change) {
    const scene = game.scenes?.get(String(this.element.querySelector("[data-opening-scene]")?.getAttribute("data-opening-scene")));
    const flag = /** @type {any} */ (scene)?.getFlag(MODULE_ID, "adventure");
    if (!flag?.start) return;
    await setQuestions(scene, change(questionsOf(flag.start)));
  }

  /**
   * A new question for the table, at the end of the title scene's list.
   * @this {DashboardApp}
   */
  static async #onQuestionAdd() {
    await this.#editOpening((list) => [...list, { text: "", answer: "" }]);
  }

  /**
   * Takes a question off the title scene's list, with its answer.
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
   * Moves the scene to the beat picked.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onBeatTo(_event, target) {
    await this.#setBeat(() => Number(target.dataset.section));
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
    if (target.dataset.action === "montageAdd") await addRound(scene, heroes().map((h) => h.id));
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
    const uuid = String(target.closest("[data-actor]")?.getAttribute("data-actor") ?? "");
    if (stageNow().speaker?.uuid === uuid) return setStage({ speaker: null });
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
    const id = String(journal?.getFlag(MODULE_ID, "import")?.id ?? journal?.id);
    const scenes = scenesOf(journal) ?? [];
    const scene = scenes.find((/** @type {any} */ x) => x.n === progressOf(id).scene) ?? scenes[0];
    const line = scene?.readaloud?.[Number(target.dataset.line)];
    if (!line) return;
    const who = /** @type {any} */ (foundry.utils).fromUuidSync(line.speaker);
    await setStage({ speaker: { uuid: String(line.speaker), name: String(who?.name ?? ""), img: art(who?.img), initial: initial(who?.name), line: String(line.text), fight: fightNow() }, mode: "stage" });
  }

  /**
   * Shows or hides a cast member's token from the players.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onEye(_event, target) {
    const uuid = String(target.closest("[data-actor]")?.getAttribute("data-actor") ?? "");
    const actor = /** @type {any} */ (foundry.utils).fromUuidSync(uuid);
    const token = /** @type {any} */ (globalThis).canvas?.scene?.tokens.find((/** @type {any} */ x) => x.actorId === actor?.id);
    if (token) await token.update({ hidden: !token.hidden });
    await this.render();
  }

  /**
   * Opens the journal on one of the scene's pages.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onPage(_event, target) {
    this.#adventure()?.sheet?.render({ force: true, pageId: target.dataset.page });
  }

  /**
   * Shows a scene on the screen to prepare, its inventory open in the rail: the table's
   * scene, the stage and what was visited stay as they are until the GM makes
   * it current.
   * @param {number} n
   */
  async showScene(n) {
    const journal = this.#adventure();
    const now = progressOf(String(journal?.getFlag(MODULE_ID, "import")?.id ?? journal?.id)).scene ?? scenesOf(journal)[0]?.n;
    this.#prep = n === now ? null : n;
    await this.render({ force: true });
    // the GM views the scene opened, as Foundry's navigation does, so the navigation marks it
    const doc = game.scenes?.get(scenesOf(journal).find((x) => x.n === n)?.scene);
    if (doc && !doc.isView) await doc.view();
  }

  /**
   * The table moved to an adventure's scene by Foundry's own Activate: its adventure runs and the scene becomes the table's.
   * @param {any} scene
   */
  async followActive(scene) {
    const a = scene?.getFlag(MODULE_ID, "adventure");
    if (!a) return;
    await this.runAdventure(a.journal);
    const journal = this.#adventure();
    if (!journal) return;
    const n = Number(a.n);
    if (progressOf(String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id)).scene !== n) await this.#setScene(n);
  }

  /**
   * The scene being prepared becomes the table's.
   * @this {DashboardApp}
   */
  static async #onMakeCurrent() {
    if (this.#prep != null) await this.#setScene(this.#prep);
  }

  /**
   * Back to the table's scene, leaving the one being prepared.
   * @this {DashboardApp}
   */
  static async #onLeavePrep() {
    this.#prep = null;
    await this.render();
    // back on the table's scene, as the navigation shows it
    const active = game.scenes?.active;
    if (active && !active.isView) await active.view();
  }

  /**
   * Follows a lead out. While the scene still owes a core clue the first
   * click only warns, and a second within a few seconds goes.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onGo(_event, target) {
    const owed = this.element.querySelector(".sots-dashboard-owed");
    if (owed && target.dataset.armed !== "true") {
      target.dataset.armed = "true";
      target.dataset.label = target.textContent ?? "";
      target.textContent = t("GoAnyway");
      clearTimeout(this.#disarm);
      this.#disarm = window.setTimeout(() => {
        target.dataset.armed = "false";
        target.textContent = target.dataset.label ?? "";
      }, 4000);
      return;
    }
    clearTimeout(this.#disarm);
    await this.#setScene(Number(target.dataset.scene));
  }

  /**
   * Puts the scene's foes in the combat tracker, ready to place, once each, with the heroes at the
   * table and any tokens the GM has selected; the tracker's own Begin starts the fight.
   * @this {DashboardApp}
   */
  static async #onReady() {
    if (this.#prep != null) return;
    // a second click while the first still makes the combat waits for it, so a foe joins once
    if (this.#readying) return this.#readying;
    this.#readying = DashboardApp.#readyFoes.call(this).finally(() => {
      this.#readying = null;
    });
    return this.#readying;
  }

  /**
   * @this {DashboardApp}
   */
  static async #readyFoes() {
    const journal = this.#adventure();
    const id = String(journal?.getFlag(MODULE_ID, "import")?.id ?? journal?.id);
    const scenes = scenesOf(journal) ?? [];
    const n = progressOf(id).scene;
    const scene = scenes.find((/** @type {any} */ x) => x.n === n) ?? scenes[0];
    const actors = (scene?.foes ?? []).map((/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean);
    const g = /** @type {any} */ (game);
    // the system's own Combat class, which its tracker knows
    const combat = g.combat ?? (await /** @type {any} */ (CONFIG).Combat.documentClass.create({ active: true }));
    const have = new Set(combat.combatants.map((/** @type {any} */ c) => c.actorId));
    const fresh = actors.filter((/** @type {any} */ a) => !have.has(a.id));
    // on the scene the GM is viewing, each foe also gets a token in a row, so tracker and canvas agree
    const board = /** @type {any} */ (globalThis).canvas?.scene;
    /** @type {any[]} */
    let tokens = [];
    if (board && fresh.length) {
      const size = board.grid?.size ?? 100;
      const data = await Promise.all(fresh.map(async (/** @type {any} */ a, /** @type {number} */ i) => (await a.getTokenDocument({ x: size * (2 + i), y: size * 2 })).toObject()));
      tokens = await board.createEmbeddedDocuments("Token", data);
    }
    const add = fresh.map((/** @type {any} */ a, /** @type {number} */ i) => (tokens[i] ? { actorId: a.id, tokenId: tokens[i].id, sceneId: board.id } : { actorId: a.id }));
    const placed = new Set(combat.combatants.map((/** @type {any} */ c) => c.tokenId).filter(Boolean));
    for (const h of heroes().filter((x) => !have.has(x.id))) {
      const token = board?.tokens.find((/** @type {any} */ x) => x.actorId === h.id);
      add.push(token ? { actorId: h.id, tokenId: token.id, sceneId: board.id } : { actorId: h.id });
    }
    // and the tokens the GM has selected on the map: foes placed by hand
    for (const token of /** @type {any[]} */ (globalThis.canvas?.tokens?.controlled ?? [])) {
      const doc = token.document;
      if (doc?.actor && doc.actor.type !== "pc" && !placed.has(doc.id) && !add.some((x) => x.tokenId === doc.id)) add.push({ actorId: doc.actorId, tokenId: doc.id, sceneId: board.id });
    }
    if (add.length) await combat.createEmbeddedDocuments("Combatant", add);
    if (actors.length) ui.notifications?.info(t("Readied", { foes: actors.map((/** @type {any} */ a) => a.name).join(", ") }));
    await this.render();
  }

  /**
   * @param {string} clue
   * @param {{by?: string}|null} mark
   */
  async #mark(clue, mark) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    const found = { ...progress.found };
    if (mark) found[clue] = mark;
    else delete found[clue];
    await saveProgress(id, { ...progress, found });
    await writeLeads(journal, scenesOf(journal), found);
  }

  /**
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onFound(_event, target) {
    const by = target.dataset.by ?? "";
    const clue = String(target.closest("[data-clue]")?.getAttribute("data-clue"));
    // a hero who finds a clue holds a copy of its world Clue, which marks it found here too
    const hero = by ? game.actors?.get(by) : null;
    const world = this.#worldClue(clue);
    const { giveClue, giveDialog } = await import("../adventure/found.mjs");
    if (world && hero && (await giveClue(world, [hero])).length) return;
    // revealed with no hero picked: the GM says by whom, so the copies and the mark agree
    if (world && !hero && (game.actors?.contents ?? []).some((/** @type {any} */ a) => a.type === "pc")) return giveDialog(world);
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
    const id = String(target.dataset.hero ?? "");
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
    await journal.setFlag(MODULE_ID, "hideTries", !journal.getFlag(MODULE_ID, "hideTries"));
    await this.render();
  }

  /** @this {DashboardApp} */
  static async #onImporter() {
    const { ImporterApp } = await import("../importer/importer.mjs");
    await (/** @type {any} */ (foundry.applications.instances.get("sots-extras-importer")) ?? new ImporterApp()).render({ force: true });
  }

  /**
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onUnfound(_event, target) {
    const clue = String(target.closest("[data-clue]")?.getAttribute("data-clue"));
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
 * Opens a Scene of an adventure on the screen, which runs that adventure; a Scene of none opens its settings.
 * @param {any} scene
 */
async function openOnScreen(scene) {
  const a = scene?.getFlag(MODULE_ID, "adventure");
  if (!a || !adventures().some((/** @type {any} */ j) => j.id === a.journal)) return void scene?.sheet?.render({ force: true });
  const app = /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard")) ?? new DashboardApp();
  await app.runAdventure(a.journal);
  await app.showScene(Number(a.n));
}

/**
 * Foundry's scene navigation lists the running adventure's scenes, and no other adventure's;
 * other scenes keep their own setting. Only the active GM writes it.
 */
async function curateNavigation() {
  if (!game.users?.activeGM?.isSelf) return;
  const run = running()?.id;
  const updates = /** @type {any[]} */ (game.scenes?.contents ?? [])
    .filter((s) => s.getFlag(MODULE_ID, "adventure"))
    .map((s) => ({ _id: s.id, navigation: s.getFlag(MODULE_ID, "adventure").journal === run, was: s.navigation }))
    .filter((u) => u.navigation !== u.was)
    .map(({ _id, navigation }) => ({ _id, navigation }));
  if (updates.length) await /** @type {any} */ (foundry.documents.Scene).updateDocuments(updates);
}

/** @returns {DashboardApp|undefined} the scene screen, once it is up */
const screen = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard"));

/** The running fight's id, or "". */
const fightNow = () => (/** @type {any} */ (game).combat?.started ? String(/** @type {any} */ (game).combat.id) : "");

/** A new adventure, run at once on its first scene. */
async function beginAdventure() {
  const journal = await newAdventure();
  if (!journal) return;
  await screen()?.runAdventure(journal.id);
  await screen()?.render({ force: true });
}

/**
 * A new scene of an adventure, the running one unless named, opened to prepare.
 * @param {string} [id] the adventure's journal
 */
async function beginScene(id) {
  const journal = id ? game.journal?.get(id) : running();
  if (!journal) return;
  const n = await newScene(journal);
  await screen()?.runAdventure(journal.id);
  await screen()?.showScene(n);
}

/** The screen's group in Foundry's scene controls. */
const RAIL = "sotsScreen";

/** What the group's first tools switch between, and their icons. */
const VIEWS = { stage: "fa-masks-theater", map: "fa-diagram-project", canvas: "fa-map" };

/** The group's other tools, each a drawer: the GM's, then a player's. */
const DRAWERS = /** @type {const} */ ({
  gm: { handouts: "fa-scroll", clues: "fa-magnifying-glass", cast: "fa-users", pages: "fa-book-open", notes: "fa-pen", tokens: "fa-coins" },
  player: { handouts: "fa-scroll", clues: "fa-magnifying-glass", notes: "fa-pen" },
});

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
    const onChange = (/** @type {Event} */ event, /** @type {boolean} */ active) => {
      if (active && /** @type {HTMLElement|null} */ (event?.target)?.dataset?.tool === view) void screen()?.setView(view);
    };
    // Foundry lets a seat select tokens under a tool that says so: a click on the carousel does
    tools[view] = { name: view, title: `SOTS-EXTRAS.Screen.Tool.${view}`, icon: `fa-solid ${icon}`, order: Object.keys(tools).length, interaction: true, control: true, onChange };
  }
  for (const [pane, icon] of Object.entries(gm ? DRAWERS.gm : DRAWERS.player)) {
    const label = !gm && pane === "clues" ? "leads" : pane;
    tools[pane] = { name: pane, title: `SOTS-EXTRAS.Screen.Tool.${label}`, icon: `fa-solid ${icon}`, order: Object.keys(tools).length, toggle: true, active: screen()?.pane === pane, onChange: () => void screen()?.togglePane(pane) };
  }
  // the scene's own tools, after its drawers: contests and chases are the GM's to start, and every seat's to look at while one runs
  if (contest() || (gm && contestsOffered())) tools.contest = { name: "contest", title: "SOTS-EXTRAS.Contest.Title", icon: "fa-solid fa-person-running", order: Object.keys(tools).length, button: true, onChange: () => void openContest() };
  if (gm && betweenOffered()) tools.between = { name: "between", title: "SOTS-EXTRAS.Between.Title", icon: "fa-solid fa-bed", order: Object.keys(tools).length, button: true, onChange: () => void openBetween() };
  if (gm && hazardsOffered()) tools.hazards = { name: "hazards", title: "SOTS-EXTRAS.Hazard.Title", icon: "fa-solid fa-fire", order: Object.keys(tools).length, button: true, onChange: () => void openHazards() };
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
      tool.active = app.pane === name;
      button?.setAttribute("aria-pressed", String(tool.active));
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
  const esc = (/** @type {unknown} */ v) => foundry.utils.escapeHTML(String(v));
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
  row.querySelector("select")?.addEventListener("change", (event) => void screen()?.runAdventure(/** @type {HTMLSelectElement} */ (event.target).value));
  row.querySelector("[data-sots-nav=scene]")?.addEventListener("click", () => void beginScene());
  row.querySelector("[data-sots-nav=adventure]")?.addEventListener("click", () => void beginAdventure());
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
  opener.open = (scene) => void openOnScreen(scene);
  const rerender = () => void foundry.applications.instances.get("sots-extras-dashboard")?.render();
  Hooks.once("init", () => {
    // every GM's open screen follows the table's progress
    game.settings?.register(MODULE_ID, DASHBOARD, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
    // every seat's open screen follows the stage
    game.settings?.register(MODULE_ID, STAGE, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
  });
  // the screen is there from the start on every seat, as the canvas is
  Hooks.once("ready", () => {
    void openScreen().then(toRail);
    void curateNavigation();
  });
  // the scene controls open on the screen's own group while it is the scene
  const toRail = () => {
    if (/** @type {any} */ (globalThis).canvas?.ready && screen() && screen()?.view !== "canvas") void /** @type {any} */ (ui.controls)?.activate({ control: RAIL });
  };
  // a scene added to an adventure, by import or by hand, joins the navigation if its adventure runs
  const curate = foundry.utils.debounce(() => void curateNavigation(), 250);
  Hooks.on("createScene", (/** @type {any} */ scene) => {
    if (onScreen(scene)) curate();
  });
  // Foundry's own Activate moves the table to an adventure's scene; the active GM records it
  Hooks.on("updateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    if (change.active === true && onScreen(scene) && game.users?.activeGM?.isSelf) void screen()?.followActive(scene);
  });
  Hooks.on("renderSceneNavigation", navTools);
  Hooks.on("renderSceneControls", syncRail);
  // the frame's tools moving or folding move the room the screen has
  // the navigation's list slides open: the screen makes room once it has
  Hooks.on("collapseSceneNavigation", () => setTimeout(() => screen()?.refit(), 300));
  for (const hook of ["collapseSidebar", "collapseSceneNavigation", "renderSceneNavigation", "renderSceneControls", "renderHotbar", `${MODULE_ID}.carousel`]) Hooks.on(/** @type {any} */ (hook), () => screen()?.refit());
  // a scene opened from Foundry's navigation brings its own view: the screen for an adventure's scene, the canvas for any other
  // the GM viewing an adventure's scene that is not the table's prepares it there
  Hooks.on("canvasReady", (/** @type {any} */ canvas) => {
    void screen()?.setBoard(Boolean(canvas.scene) && !onScreen(canvas.scene));
    // the first draw comes before the world is ready; the ready hook opens the screen then
    if (game.ready && game.user?.isGM && onScreen(canvas.scene)) void openOnScreen(canvas.scene);
    // Foundry goes back to the tokens' tools on every canvas it draws
    setTimeout(toRail);
  });
  Hooks.on("getSceneControlButtons", railGroup);
  // tokens shown or hidden, and the leads journal written, change what a seat sees
  for (const hook of ["updateToken", "createToken", "deleteToken", "canvasReady", "updateJournalEntryPage", "createJournalEntryPage", "deleteJournalEntryPage", "updateCombat", "deleteCombat", "updateCombatant", "createCombatant", "targetToken", "createChatMessage", "updateActor", "updateScene"]) Hooks.on(/** @type {any} */ (hook), rerender);
}
