/**
 * The scene screen: one window docked inside Foundry's own controls, the same
 * for GM and players. The middle is the stage (what is presented, who speaks,
 * the cast strip) or, at the Map switch, the scenes joined by their links. Rails dock either
 * side: the GM's clues on the left and Up next, Pages and Notes folded on the
 * right; a player's leads on the left and handouts, who can look and the
 * table's notes on the right.
 *
 * Seats read different things. The GM's seat reads the adventure journal and
 * the table's progress, and keeps the stage: a world setting holding only what
 * the GM put in front of the table. A player's seat reads that, the shared
 * Leads journal, the heroes and the tokens players can see, never the
 * adventure journal.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey, roleOf } from "../sheet/abilities.mjs";
import { read } from "../sheet/lists.mjs";
import { allegianceName } from "../adventure/allegiances.mjs";
import { coreOwed, finders, heroOffers, reachable, tries, visibleClues } from "./clue-state.mjs";
import { writeLeads } from "./leads.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { relay } from "../relay.mjs";
import { partyPools } from "../sheet/pools.mjs";
import { giveTurn } from "../rules/initiative.mjs";
import { THRESHOLD } from "../sheet/damage-math.mjs";
import { rollFoeAttack, rollTest } from "../sheet/rolls.mjs";
import { attackOf, isAbilityItem, useSpecial } from "../sheet/ability-item.mjs";
import { adventures as adventureJournals, scenesOf } from "../adventure/scenes.mjs";
import { edgesOf, mapSvg } from "../importer/adventure.mjs";
import { beatsOf } from "../adventure/beats.mjs";
import { dropBeat } from "../adventure/scene-flag.mjs";
import { pictureView } from "../adventure/picture.mjs";
import { sceneOfPicture, shownWith } from "../adventure/handouts.mjs";
import { opener } from "../adventure/scene-parts.mjs";
import { newAdventure, newScene, screenParts, wire } from "../adventure/scene-edit.mjs";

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
 * @property {import("./clue-state.mjs").Found} found the clues found, by id
 */

/**
 * @typedef {object} Stage what the GM put in front of the table; every seat reads it
 * @property {string} [adventure] the adventure the screen runs, by its journal's id; the world's first while unset or gone
 * @property {"stage"|"map"} [mode] the middle of the screen; a fight lays over either
 * @property {string} [scene] the open scene's title
 * @property {number} [n] the open scene's number
 * @property {{page: string, title: string, img: string, text: string}|null} [presented] the picture on the stage
 * @property {{uuid: string, name: string, img: string, initial?: string, line: string}|null} [speaker] who is speaking, and their line
 * @property {{title: string, img: string}[]} [shown] what has been presented, in order
 * @property {{key: string, name: string, who: string}[]} [tries] abilities that would find a clue still unfound
 * @property {Record<string, string>} [hints] each hero's first such ability, by actor id
 * @property {TrailScene[]} [trail] the scenes the table has been to, for the players' map
 * @property {{src: string, spots: import("../adventure/picture.mjs").SpotView[]}|null} [picture] the open scene's picture and its found spots, for the players' map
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

const num = (/** @type {unknown} */ v) => Math.max(0, Math.trunc(Number(v) || 0));

/**
 * A track as pips: filled up to its value, at most a dozen.
 * @param {{value?: unknown, max?: unknown}|undefined} track
 */
const pips = (track) => Array.from({ length: Math.min(12, num(track?.max)) }, (_, i) => i < num(track?.value));

/** @param {any} combat the combatants who can still act this round, as the tracker counts it */
const canAct = (combat) => combat.turns.filter((/** @type {any} */ c) => !c.hidden && !c.isDefeated && Number(c.system?.passingTurnsRemaining ?? 0) > 0);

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

/** Every ability's name by its sheet key, from the heroes' own items. */
function abilityNames() {
  /** @type {Record<string, string>} */
  const names = {};
  for (const a of game.actors?.contents ?? []) {
    for (const item of /** @type {any} */ (a).items) {
      const key = item.type === "investigativeAbility" || item.type === "generalAbility" ? abilityKey(item, MODULE_ID) : "";
      if (key) names[key] = String(item.name);
    }
  }
  return names;
}

/**
 * The room the screen fills: the canvas's own, inside Foundry's frame. The
 * scene controls on the left, the scene navigation's buttons and the fight's
 * carousel above, the sidebar on the right and the hotbar below stay clear of it.
 * Stepped aside for the board, it is its header bar alone, just above the hotbar.
 * @param {boolean} [tucked]
 * @returns {{left: number, top: number, width: number, height: number}}
 */
function fit(tucked = false) {
  const edge = (/** @type {string} */ sel, /** @type {"right"|"left"|"top"|"bottom"} */ side, /** @type {number} */ fallback) => {
    const box = document.querySelector(sel)?.getBoundingClientRect();
    return box && box.width ? box[side] : fallback;
  };
  const gap = 8;
  const right = edge("#sidebar", "left", window.innerWidth - 48) - gap;
  const bottom = edge("#hotbar", "top", window.innerHeight - 144) - gap;
  // the navigation's column is empty under its top row of scene buttons: that row sits above the screen;
  // expanded, the rest of its list drops over the screen as a menu does
  const first = [...document.querySelectorAll("#scene-navigation li")].map((li) => li.getBoundingClientRect()).find((r) => r.width && r.height);
  const buttons = first ? [first] : [];
  const left = edge("#scene-controls", "right", 88) + gap;
  if (tucked) {
    // the bar is 2.5rem tall (dashboard.css), so it grows with the core Font Size setting
    const bar = Math.round(2.5 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
    return { left, top: bottom - bar, width: Math.max(480, right - left), height: bar };
  }
  // the screen starts under the navigation's buttons, and under the fight's carousel while a combat is on
  const top = Math.max(edge("#sots-extras-carousel:not([hidden]) .sots-carousel-row", "bottom", 0), ...buttons.map((r) => r.bottom)) + gap;
  return { left, top, width: Math.max(640, right - left), height: Math.max(420, bottom - top) };
}

/**
 * Whether a scene is played on the screen: one of an adventure's scenes. Any
 * other scene, a battle map, is played on the canvas, with the screen stepped aside.
 * @param {any} scene
 */
const onScreen = (scene) => Boolean(scene?.getFlag?.(MODULE_ID, "adventure"));

export class DashboardApp extends HandlebarsApplicationMixin(ApplicationV2) {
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
      tab: DashboardApp.#onTab,
      beatBack: DashboardApp.#onBeatBack,
      beatNext: DashboardApp.#onBeatNext,
      beatAdd: DashboardApp.#onBeatAdd,
      beatRemove: DashboardApp.#onBeatRemove,
      show: DashboardApp.#onShow,
      unshow: DashboardApp.#onUnshow,
      page: DashboardApp.#onPage,
      mode: DashboardApp.#onMode,
      board: DashboardApp.#onBoard,
      mapKind: DashboardApp.#onMapKind,
      startFight: DashboardApp.#onStartFight,
      endFight: DashboardApp.#onEndFight,
      bringIn: DashboardApp.#onBringIn,
      pass: DashboardApp.#onPass,
      attackWith: DashboardApp.#onAttackWith,
      fold: DashboardApp.#onFold,
      speak: DashboardApp.#onSpeak,
      say: DashboardApp.#onSay,
      eye: DashboardApp.#onEye,
      makeCurrent: DashboardApp.#onMakeCurrent,
      leavePrep: DashboardApp.#onLeavePrep,
      newAdventure: DashboardApp.#onNewAdventure,
      newScene: DashboardApp.#onNewScene,
      importer: DashboardApp.#onImporter,
      hints: DashboardApp.#onHints,
      foeAct: DashboardApp.#onFoeAct,
      foePip: DashboardApp.#onFoePip,
    },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/dashboard.hbs`, scrollable: [".sots-screen-scroll"] } };

  /** @param {any} [options] */
  constructor(options = {}) {
    super(options);
    window.addEventListener("resize", () => this.refit());
  }

  /**
   * Lays the screen out in the room Foundry's frame leaves: the whole window
   * under the frame, its content kept clear of the frame's tools; stepped aside,
   * the bar alone.
   */
  refit() {
    // a screen another has replaced still hears the window resize: only the one in the page lays out
    if (!this.rendered || !this.element?.isConnected) return;
    const box = fit(this.#board);
    if (this.#board) {
      this.element.style.padding = "";
      this.setPosition(box);
      return;
    }
    const { innerWidth: w, innerHeight: h } = window;
    this.element.style.padding = `${box.top}px ${w - box.left - box.width}px ${h - box.top - box.height}px ${box.left}px`;
    this.setPosition({ left: 0, top: 0, width: w, height: h });
  }

  /** Whether the screen is stepped aside to its header so the canvas is played on. */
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

  /** @type {string} the right-hand pane open, "" while the left rail is */
  #pane = "";

  /** @type {"stage"|"map"|null} a player's own choice of middle, over the GM's */
  #mode = null;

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
    const fight = combat?.started ? this.#fightContext(combat) : null;
    // the viewed level's painting behind the stage, as a full address: a custom property's url() resolves against the stylesheet
    const src = /** @type {any} */ (globalThis).canvas?.level?.background?.src ?? "";
    const backdrop = src ? new URL(src, document.baseURI).href : "";
    // the GM's seat builds its map on every render, since that keeps the players' trail and picture in step
    const gmMap = game.user?.isGM ? await this.#gmMap() : null;
    const map = mode === "map" ? (game.user?.isGM ? gmMap : playerMap(stage, this.#graph)) : null;
    const base = { mode, stage, backdrop, fight, map, board: this.#board, pane: this.#pane, isGM: Boolean(game.user?.isGM) };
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
    const beats = scene?.sections ?? [];
    const firstOpen = beats.findIndex((/** @type {any} */ x) => visibleClues(x, progress.found).some((c) => !progress.found[c.id]));
    const at = Number(progress.beat?.[scene?.n] ?? Math.max(0, firstOpen));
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
      beats: beats.map((/** @type {any} */ x, /** @type {number} */ i) => ({ i, title: x.title === scene.title ? t("Opening") : x.title, state: i === at ? "current" : i < at ? "done" : "ahead" })),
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
    const want = { scene: scene?.title ?? "", n: scene?.n, tries: hideTries ? [] : tried, hints: hideTries ? {} : hints };
    if (!prepping && JSON.stringify(want) !== JSON.stringify({ scene: stage.scene, n: stage.n, tries: stage.tries, hints: stage.hints })) await setStage(want);
    // every clue of the scene by id, to name the one a follow-up waits on
    const clueById = new Map((scene?.sections ?? []).flatMap((/** @type {any} */ x) => x.clues).map((/** @type {any} */ c) => [c.id, c]));
    const start = (/** @type {string} */ text) => (text.length > 50 ? `${text.slice(0, 50).replace(/\s+\S*$/, "")}…` : text);
    return {
      empty: false,
      prepping,
      hideTries,
      currentTitle: current?.title ?? "",
      adventure: journal.name,
      // the picker shows once the world holds more than one
      adventures: ((list) => (list.length > 1 ? list.map((/** @type {any} */ j) => ({ id: j.id, name: j.name, current: j === journal })) : []))(adventures()),
      scenes: scenes.map((x) => ({ n: x.n, title: x.title, current: x === scene, state: x === scene ? "current" : visited.includes(x.n) ? "visited" : "unreached" })),
      leads: (scene?.outs ?? []).map((/** @type {number} */ n) => ({ n, title: named(n), label: t("SceneN", { n }), visited: visited.includes(n) })),
      cast: this.#cast([...(scene?.cast ?? []), ...(scene?.foes ?? [])], stage),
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
      show: own.filter((/** @type {any} */ p) => p.type === "image").map((/** @type {any} */ p) => ({ id: p.id, name: p.name.slice(scene.title.length + 1).trim(), src: p.src, on: stage.presented?.page === p.id })),
      pages: own.map((/** @type {any} */ p) => ({ id: p.id, name: p.name })),
      panes: ["next", "pages", "notes"].map((p) => ({ id: p, label: s(`Pane.${p}`), open: this.#pane === p })),
      // the scene's own data, set by hand here: number and type, links, clues, people and foes
      edit: scene ? screenParts(game.scenes?.get(scene.scene)) : null,
      // what the scene reveals, pinned under the stage for the GM
      revelation: String(scene?.revelation ?? ""),
      // the beat the scene is on, its note for the GM, and the steps either side
      beat: active && {
        title: beatName(active),
        heading: String(active.title ?? ""),
        note: String(active.note ?? ""),
        step: t("BeatOf", { n: pick + 1, count: scene.sections.length }),
        back: pick > 0,
        next: pick < scene.sections.length - 1,
      },
      // the GM's notes live on the GM-only journal, never in a setting every seat reads
      notes: String(journal.getFlag(MODULE_ID, "notes")?.[scene?.n] ?? ""),
      scene: scene && {
        id: scene.scene,
        title: scene.title,
        kind: String(scene.kind ?? ""),
        page: scene.page,
        sections: scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({
          title: x.title === scene.title ? "" : x.title,
          open: i === pick,
          state: i < pick ? "done" : i === pick ? "current" : "ahead",
          label: shown[i].length ? t("Section", { name: beatName(x), found: shown[i].filter((/** @type {any} */ c) => progress.found[c.id]).length, total: shown[i].length }) : beatName(x),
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
      return { uuid: a.uuid, name: a.name, img: art(a.img), initial: initial(a.name), state, label: t(`Eye.${state}`), speaking: stage.speaker?.uuid === a.uuid };
    });
  }

  /**
   * The fight in the middle: who has acted this round, a card for each
   * combatant, and either rail. Players get neither hidden combatants nor
   * foes' numbers.
   * @param {any} combat
   */
  #fightContext(combat) {
    if (!combat) return null;
    const gm = Boolean(game.user?.isGM);
    const turns = combat.turns.filter((/** @type {any} */ c) => gm || !c.hidden);
    const now = combat.combatant;
    const foe = (/** @type {any} */ c) => c.actor?.type !== "pc";
    const targets = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
    const res = (/** @type {any} */ c, /** @type {string} */ k) => c.actor?.system?.resources?.[k];
    const stat = (/** @type {any} */ c, /** @type {string} */ k) => num(c.actor?.system?.stats?.[k]);
    const open = canAct(combat).filter((/** @type {any} */ c) => c.id !== now?.id);
    const last = Boolean(now) && !open.length;
    const mayPass = Boolean(now) && (gm || Boolean(now.actor?.isOwner));
    const mine = /** @type {any} */ (game.user?.character);
    return {
      foes: turns.filter(foe).map((/** @type {any} */ c) => ({
        id: c.id, name: c.name, hidden: c.hidden, defeated: c.isDefeated,
        // each circle numbered, so a click sets the track to it; a track too long for circles steps by one
        pips: pips(res(c, "health")).map((on, i) => ({ on, n: i + 1 })), morale: pips(res(c, "morale")).map((on, i) => ({ on, n: i + 1 })),
        steps: ["health", "morale"].filter((k) => num(res(c, k)?.max) > 12).map((k) => ({ track: k, value: num(res(c, k)?.value), label: s(k === "health" ? "Health" : "Morale") })),
        circles: { health: num(res(c, "health")?.max) <= 12, morale: num(res(c, "morale")?.max) <= 12 },
        // what the foe can do, from the rail: its attacks and its specials, as its sheet rolls them
        actions: /** @type {any[]} */ (c.actor?.items?.contents ?? []).filter((i) => isAbilityItem(i, "attack") || isAbilityItem(i, "special")).sort((a, b) => a.sort - b.sort).map((i) => ({ id: i.id, name: i.name, kind: i.system.kind, cost: num(i.system.cost) })),
        line: s("FoeLine", { hv: num(res(c, "health")?.value), hm: num(res(c, "health")?.max), ht: stat(c, "hitThreshold"), mv: num(res(c, "morale")?.value), mm: num(res(c, "morale")?.max), mt: stat(c, "moraleThreshold") }),
      })),
      refresh: partyPools().map((x) => ({ name: x.name || game.i18n?.localize("SOTS-EXTRAS.Refresh.Pool"), value: x.value })),
      gmPools: turns.filter(foe).flatMap((/** @type {any} */ c) => (c.actor?.getFlag(MODULE_ID, "foe")?.pools ?? []).map((/** @type {any} */ x) => ({ name: `${c.name}: ${x.name}`, pips: pips(x) }))),
      mine: mine && {
        name: mine.name,
        turn: now?.actor === mine,
        tracks: ["health", "morale"].map((k) => ({ label: s(k === "health" ? "Health" : "Morale"), value: num(mine.system?.resources?.[k]?.value), max: num(mine.system?.resources?.[k]?.max) })),
        line: s("MineLine", { h: num(mine.system?.stats?.hitThreshold), a: num(mine.system?.stats?.armor), g: num(mine.system?.stats?.grit) }),
        // on their turn: attack with any combat ability, at whoever they targeted
        attacks: /** @type {any[]} */ (mine.items.contents)
          .filter((i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).hurts.length)
          .map((i) => ({ id: i.id, name: i.name, rating: num(i.system.rating), pool: num(i.system.pool) })),
        targets: turns
          .filter((/** @type {any} */ c) => targets.has(c.tokenId))
          .map((/** @type {any} */ c) => ({ name: c.name, line: s("TargetLine", { h: stat(c, THRESHOLD.health), m: stat(c, THRESHOLD.morale) }) })),
      },
      note: now ? s(last ? "Last" : "Acting", { name: now.name }) : s("NoTurn"),
      // who the one acting may pass to; the last of a round picks who opens the next
      pass: (mayPass ? (last ? combat.turns.filter((/** @type {any} */ c) => !c.hidden && !c.isDefeated) : open) : !now && gm ? canAct(combat) : []).map((/** @type {any} */ c) => ({ id: c.id, name: c.name })),
      first: !now && gm,
      last,
    };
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
      panes: ["handouts", "look", "table"].map((p) => ({ id: p, label: s(`Pane.${p}`), open: this.#pane === p })),
      tableNotes: String(tableNotes?.text?.content ?? "").replace(/<[^>]*>/g, ""),
      canNote: Boolean(tableNotes?.isOwner),
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    this.element.classList.toggle("is-tucked", this.#board);
    this.refit();
    if (context.edit) wire(this.element, game.scenes?.get(context.scene?.id), true);
    const book = /** @type {HTMLSelectElement|null} */ (this.element.querySelector("select[name=adventure]"));
    book?.addEventListener("change", () => void this.runAdventure(book.value));
    const notes = /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("textarea[name=notes]"));
    notes?.addEventListener("change", () => void this.#saveNotes(notes.value));
    const line = /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("textarea[name=line]"));
    line?.addEventListener("change", () => void setStage({ speaker: { ...(/** @type {any} */ (stageNow().speaker)), line: line.value } }));
    const table = /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("textarea[name=table]"));
    table?.addEventListener("change", () => void this.#saveTableNotes(table.value));
    // the beat on show is edited where it is read
    for (const field of this.element.querySelectorAll("[data-beat-field]")) {
      const f = /** @type {HTMLInputElement|HTMLTextAreaElement} */ (field);
      f.addEventListener("change", () => void this.#editBeats((list, at) => list.map((b, i) => (i === at ? { ...b, [String(f.dataset.beatField)]: f.value } : b))));
    }
    // a cast member dragged onto the canvas is placed there, as from the actors directory
    for (const tile of this.element.querySelectorAll(".sots-screen-tile[data-actor]")) {
      tile.addEventListener("dragstart", (event) => /** @type {DragEvent} */ (event).dataTransfer?.setData("text/plain", JSON.stringify({ type: "Actor", uuid: tile.getAttribute("data-actor") })));
    }
    // on the GM's map a scene's box opens that scene
    if (game.user?.isGM) {
      for (const box of this.element.querySelectorAll(".sots-screen-map [data-sots-scene]")) {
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
   * Steps the screen aside for the canvas, or brings it back; the scene controls' Scene screen tool shows which.
   * @param {boolean} board
   */
  async setBoard(board) {
    if (this.#board === board) return;
    this.#board = board;
    await this.render();
    // the toggle shows the screen's state, however it was changed
    const tool = /** @type {any} */ (ui.controls)?.controls?.tokens?.tools?.sotsScreen;
    if (tool) tool.active = !board;
    void ui.controls?.render();
  }

  /** Whether the screen is stepped aside for the canvas. */
  get board() {
    return this.#board;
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
   * @param {(at: number) => number} to
   */
  async #setBeat(to) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    const scenes = scenesOf(journal);
    const scene = this.#viewed(scenes, progress.scene);
    if (!scene?.sections.length) return;
    const at = Number(this.element.querySelector(".sots-dashboard-tabs .is-open")?.getAttribute("data-section") ?? progress.beat?.[scene.n] ?? 0);
    const beat = Math.min(Math.max(0, to(at)), scene.sections.length - 1);
    await saveProgress(id, { ...progress, beat: { ...progress.beat, [scene.n]: beat } });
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
    const at = Number(this.element.querySelector(".sots-dashboard-tabs .is-open")?.getAttribute("data-section") ?? 0);
    await scene.update({ [`flags.${MODULE_ID}.adventure.sections`]: change(beatsOf(scene.getFlag(MODULE_ID, "adventure")), at) });
    if (then) await saveProgress(id, { ...progressOf(id), beat: { ...progress.beat, [open.n]: Math.max(0, then(at)) } });
    await this.render();
  }

  /**
   * Adds a beat after the one on show, and moves to it.
   * @this {DashboardApp}
   */
  static async #onBeatAdd() {
    await this.#editBeats((list, at) => list.toSpliced(list.length ? at + 1 : 0, 0, { id: foundry.utils.randomID(), title: t("NewBeat"), clues: [], note: "" }), (at) => (this.element.querySelector(".sots-dashboard-tabs .is-open") ? at + 1 : 0));
  }

  /**
   * Removes the beat on show; its clues join the beat before it.
   * @this {DashboardApp}
   */
  static async #onBeatRemove() {
    await this.#editBeats((list, at) => /** @type {import("../adventure/beats.mjs").Beat[]} */ (dropBeat(list, at)), (at) => at - 1);
  }

  /**
   * Moves the scene to the beat picked.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTab(_event, target) {
    await this.#setBeat(() => Number(target.dataset.section));
  }

  /**
   * Steps the scene back a beat.
   * @this {DashboardApp}
   */
  static async #onBeatBack() {
    await this.#setBeat((at) => at - 1);
  }

  /**
   * Advances the scene a beat.
   * @this {DashboardApp}
   */
  static async #onBeatNext() {
    await this.#setBeat((at) => at + 1);
  }

  /**
   * Opens a right-hand pane, or folds it back for the left rail.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onFold(_event, target) {
    const pane = String(target.dataset.pane ?? "");
    this.#pane = this.#pane === pane ? "" : pane;
    await this.render();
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
   * Tucks the screen to its header so the fight's battle map is played on the canvas, or brings it back.
   * @this {DashboardApp}
   */
  static async #onBoard() {
    await this.setBoard(!this.#board);
  }

  /**
   * Switches the middle between stage, map and fight: the GM's choice is the table's,
   * a player's only their own.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onMode(_event, target) {
    const mode = target.dataset.mode === "map" ? "map" : "stage";
    if (game.user?.isGM) {
      this.#mode = null;
      await setStage({ mode });
    } else {
      this.#mode = mode === (stageNow().mode ?? "stage") ? null : mode;
      await this.render();
    }
  }

  /**
   * Starts a fight over the scene: its foes readied as Add to combat does, the heroes at the table joining.
   * @this {DashboardApp}
   */
  static async #onStartFight() {
    if (!(/** @type {any} */ (game).combat)) await DashboardApp.#onReady.call(this);
    // a scene with no foes listed still fights: whoever is on the map, with the heroes
    const combat = /** @type {any} */ (game).combat ?? (await /** @type {any} */ (CONFIG).Combat.documentClass.create({ active: true }));
    if (!combat) return void ui.notifications?.info(s("NoFight"));
    // the heroes at the table join, by their token on the viewed map where they have one
    const have = new Set(combat.combatants.map((/** @type {any} */ c) => c.actorId));
    const tokens = new Set(combat.combatants.map((/** @type {any} */ c) => c.tokenId).filter(Boolean));
    const board = /** @type {any} */ (globalThis).canvas?.scene;
    const join = heroes().filter((h) => !have.has(h.id)).map((h) => {
      const token = board?.tokens.find((/** @type {any} */ x) => x.actorId === h.id);
      return token ? { actorId: h.id, tokenId: token.id, sceneId: board.id } : { actorId: h.id };
    });
    // and the tokens the GM has selected on the map: foes placed by hand
    for (const token of /** @type {any[]} */ (globalThis.canvas?.tokens?.controlled ?? [])) {
      const doc = token.document;
      if (doc && !tokens.has(doc.id) && !join.some((j) => j.tokenId === doc.id) && doc.actor?.type !== "pc") join.push({ actorId: doc.actorId, tokenId: doc.id, sceneId: board.id });
    }
    if (join.length) await combat.createEmbeddedDocuments("Combatant", join);
    if (!combat.started) await combat.startCombat();
  }

  /**
   * Ends the fight, as the tracker's own End does; the scene under it stays.
   * @this {DashboardApp}
   */
  static async #onEndFight() {
    await /** @type {any} */ (game).combat?.endCombat();
  }

  /**
   * Brings a hidden combatant in: its tracker row and its token show.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onBringIn(_event, target) {
    const c = /** @type {any} */ (game).combat?.combatants.get(target.dataset.combatant);
    if (!c) return;
    await c.update({ hidden: false });
    if (c.token?.hidden) await c.token.update({ hidden: false });
  }

  /**
   * Passes the turn, through the turn's own card, as its buttons do.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onAttackWith(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (game.user?.character)?.items.get(String(target.dataset.item));
    if (item?.isOwner) await rollTest(item);
  }

  /**
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onPass(_event, target) {
    const combat = /** @type {any} */ (game).combat;
    const from = combat?.combatant?.id;
    const card = /** @type {any[]} */ (game.messages?.contents ?? []).findLast((m) => {
      const pass = m.getFlag(MODULE_ID, "pass");
      return pass?.combat === combat?.id && pass?.round === combat?.round && pass?.from === from;
    });
    if (card) await relay("pass", { message: card.id, to: String(target.dataset.to), round: target.hasAttribute("data-round") });
    // before anyone has the turn, the GM gives the first
    else if (game.user?.isGM && !from) await giveTurn(combat, String(target.dataset.to));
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
    // a scene's picture is titled after its scene's page: "Scene 2: Handout" shows as "Handout"
    const of = sceneOfPicture(page)?.name ?? "";
    const title = of && page.name.startsWith(`${of}:`) ? page.name.slice(of.length + 1).trim() : page.name;
    const presented = { page: page.id, title, img: String(page.src ?? ""), text: String(page.image?.caption ?? "") };
    const shown = [...(stageNow().shown ?? []).filter((x) => x.img !== presented.img), { title, img: presented.img }];
    await setStage({ presented, shown, mode: "stage" });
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
    if (actor) await setStage({ speaker: { uuid, name: String(actor.name), img: art(actor.img), initial: initial(actor.name), line: "" } });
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
    await setStage({ speaker: { uuid: String(line.speaker), name: String(who?.name ?? ""), img: art(who?.img), initial: initial(who?.name), line: String(line.text) }, mode: "stage" });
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
   * Puts the scene's foes in the combat tracker, ready to place, once each.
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
    if (!actors.length) return;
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
    if (add.length) await combat.createEmbeddedDocuments("Combatant", add);
    ui.notifications?.info(t("Readied", { foes: actors.map((/** @type {any} */ a) => a.name).join(", ") }));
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
    void this.render();
  }

  /**
   * A foe acts from the fight rail: an attack rolls as its sheet rolls it, a
   * special pays its cost and posts its card.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onFoeAct(_event, target) {
    const actor = /** @type {any} */ (game).combat?.combatants.get(String(target.dataset.combatant))?.actor;
    const item = actor?.items.get(String(target.dataset.item));
    if (!game.user?.isGM || !item) return;
    const attack = attackOf(item);
    if (attack) return void (await rollFoeAttack({ actor, ...attack }));
    await useSpecial(actor, item.id);
  }

  /**
   * A click on a foe's circle on the rail sets the track to it; a click on the
   * last filled one takes it down by one, as the sheet's circles do.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onFoePip(_event, target) {
    const actor = /** @type {any} */ (game).combat?.combatants.get(String(target.dataset.combatant))?.actor;
    const track = target.dataset.track === "morale" ? "morale" : "health";
    const now = num(actor?.system?.resources?.[track]?.value);
    const step = Number(target.dataset.step);
    const n = Number.isFinite(step) && target.dataset.step ? now + step : Number(target.dataset.n);
    if (!game.user?.isGM || !actor || !Number.isFinite(n)) return;
    await actor.update({ [`system.resources.${track}.value`]: target.dataset.step || n !== now ? n : n - 1 });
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

  /**
   * A new adventure, run at once on its first scene.
   * @this {DashboardApp}
   */
  static async #onNewAdventure() {
    const journal = await newAdventure();
    if (!journal) return;
    await this.runAdventure(journal.id);
    await this.render({ force: true });
  }

  /**
   * A new scene of the running adventure, or of the one the button names, opened to prepare.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onNewScene(_event, target) {
    const journal = target.dataset.journal ? game.journal?.get(target.dataset.journal) : this.#adventure();
    if (!journal) return;
    const n = await newScene(journal);
    await this.runAdventure(journal.id);
    await this.showScene(n);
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
    // the rail's scene section, its own partial
    void foundry.applications.handlebars.loadTemplates({ sotsSceneRail: `modules/${MODULE_ID}/templates/scene-rail.hbs` });
    // every GM's open screen follows the table's progress
    game.settings?.register(MODULE_ID, DASHBOARD, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
    // every seat's open screen follows the stage
    game.settings?.register(MODULE_ID, STAGE, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
  });
  // the screen is there from the start on every seat, as the canvas is
  Hooks.once("ready", () => {
    void openScreen();
    void curateNavigation();
  });
  // a scene added to an adventure, by import or by hand, joins the navigation if its adventure runs
  const curate = foundry.utils.debounce(() => void curateNavigation(), 250);
  Hooks.on("createScene", (/** @type {any} */ scene) => {
    if (onScreen(scene)) curate();
  });
  // Foundry's own Activate moves the table to an adventure's scene; the active GM records it
  Hooks.on("updateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    if (change.active === true && onScreen(scene) && game.users?.activeGM?.isSelf) void screen()?.followActive(scene);
  });
  // the frame's tools moving or folding move the room the screen has
  for (const hook of ["collapseSidebar", "renderSceneNavigation", "renderSceneControls", "renderHotbar", `${MODULE_ID}.carousel`]) Hooks.on(/** @type {any} */ (hook), () => screen()?.refit());
  // a scene opened from Foundry's navigation brings its own view: the screen for an adventure's scene, the canvas for any other
  // the GM viewing an adventure's scene that is not the table's prepares it there
  Hooks.on("canvasReady", (/** @type {any} */ canvas) => {
    void screen()?.setBoard(Boolean(canvas.scene) && !onScreen(canvas.scene));
    // the first draw comes before the world is ready; the ready hook opens the screen then
    if (game.ready && game.user?.isGM && onScreen(canvas.scene)) void openOnScreen(canvas.scene);
  });
  // the token tools' Scene screen toggle steps the screen aside for the canvas, or brings it back
  Hooks.on("getSceneControlButtons", (/** @type {any} */ controls) => {
    const tools = controls?.tokens?.tools;
    if (!tools) return;
    tools.sotsScreen = { name: "sotsScreen", title: "SOTS-EXTRAS.Screen.Toggle", icon: "fa-solid fa-masks-theater", order: 99, toggle: true, visible: true, active: !screen()?.board, onChange: () => void screen()?.setBoard(!screen()?.board) };
  });
  // tokens shown or hidden, and the leads journal written, change what a seat sees
  for (const hook of ["updateToken", "createToken", "deleteToken", "canvasReady", "updateJournalEntryPage", "createJournalEntryPage", "updateCombat", "deleteCombat", "updateCombatant", "createCombatant", "targetToken", "createChatMessage", "updateActor", "updateScene"]) Hooks.on(/** @type {any} */ (hook), rerender);
}
