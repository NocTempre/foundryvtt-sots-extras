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
import { abilityKey } from "../sheet/abilities.mjs";
import { allegianceName } from "../adventure/allegiances.mjs";
import { coreOwed, freeLeads, halves, lookWith } from "./clue-state.mjs";
import { recordFor, stateOf as clueState, withFacts, withFound, withLeads, withoutFound, writtenLeads } from "./clue-flow.mjs";
import { crossOver, haunt, lookOf } from "./spirit.mjs";
import { ask, boardNow, boardView, flip, mayErase, registerBoard } from "./board.mjs";
import { CLUE, openClue } from "../adventure/clue.mjs";
import { allKept, copiesOf, findersOf, openly } from "../adventure/copies.mjs";
import { threadEnds, threadKey } from "./board-math.mjs";
import { actorWith } from "../find.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { heroesHere, isUnseen } from "../party.mjs";
import { art, castCards, heardAs, initial, leave, place, turnEye, wireBar } from "./cast-bar.mjs";
import { placeCarousel } from "./carousel.mjs";
import { DASHBOARD, STAGE, adventures, atHand, editProgress, isApart, onScreen, prepare, progressOf, running, scenesOf, setStage, stageNow, tableOn } from "./table-record.mjs";
import { abilityNames, heroes, looksOf, tokensOf } from "./table-heroes.mjs";
import { dropHint } from "../frame.mjs";
import { gmMap, playerMap, told, toldBeat, trailOf, viewedOf } from "./screen-map.mjs";
import { groupPressed } from "../rail.mjs";
import { RAIL, beginAdventure, beginScene, curateNavigation, fightNow, leaving, navTools, placeOf, railGroup, screen, syncRail } from "./screen-rail.mjs";
import { cluesIn, standingSeen } from "./standing.mjs";
import { gmView } from "./gm-view.mjs";
import { idOf } from "../adventure/scenes.mjs";
import { peopleIn } from "../adventure/who.mjs";
import { seenName } from "../rules/sides.mjs";
import { wireAsks } from "../adventure/beat-asks.mjs";
import { partsFrom } from "../adventure/montage-math.mjs";
import { onRules } from "../rules/table-store.mjs";
import { moveRow, wireRows } from "../rules/table-grid.mjs";
import { addRound, askTurn, dropRound, editParts, editTurn } from "../adventure/montage.mjs";
import { questionsOf } from "../adventure/scene-flag.mjs";
import { FociHand } from "./foci-hand.mjs";
import { placesSeen } from "./foci.mjs";
import { handoutOf } from "../adventure/handouts.mjs";
import { wire } from "../adventure/scene-edit.mjs";
import { openImporter } from "../importer/open.mjs";
import { RedrawsParts, showPages } from "../sheet/parts.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { setEffect } from "../rules/in-effect.mjs";
import { ranksNow } from "../rules/ranks.mjs";
import { cleanseScar, enterScar, setScar } from "../rules/scars.mjs";
import { setQuestions } from "../adventure/title.mjs";
import { placeStack } from "../sheet/refresh-stack.mjs";
import { placeReminders } from "../rules/reminders.mjs";
import { esc, words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { paced } from "../soon.mjs";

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

const s = words("Screen");

/** What the middle shows: the stage, unless told the map or the clue board. */
const modeOf = (/** @type {string|null|undefined} */ mode) => (mode === "map" || mode === "board" ? mode : "stage");

/** Fits the screen to its room once Foundry's sidebar and list of scenes stand still: a busy machine slides them for longer than it says. */
async function slid() {
  const slides = ["#sidebar", "#scene-navigation"].flatMap((at) => document.querySelector(at)?.getAnimations({ subtree: true }) ?? []).filter((a) => a instanceof CSSTransition);
  await Promise.allSettled(slides.map((a) => a.finished));
  screen()?.refit();
}

/** Whose card something on the bar is in. */
const actorOn = (/** @type {HTMLElement} */ target) => game.actors?.get(String(target.closest(".sots-screen-tile")?.getAttribute("data-id")));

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

/**
 * Leaves what a look reaches to the GM, with each clue's condition. A player whose look gave nothing
 * hears that the GM has it, alone where they would keep back what it gives.
 * @param {{name: string, ability: string}} known who looks, and with what
 * @param {import("../importer/clues.mjs").Clue[]} asks
 * @param {any} hero
 * @param {{waits: boolean, alone: boolean}} how
 */
async function handOver(known, asks, hero, { waits, alone }) {
  if (waits) await say(s("LooksWait", known), [], alone, hero);
  await say(s("LooksAsk", known), asks.map((c) => ({ text: c.note ? `${c.text} (${c.note})` : c.text })), true);
}

/**
 * The core clues the GM may give for a look with this ability: the scene's still to find, where it is one of the adventure's wild cards.
 * @param {{journal: any, scene: any, known: import("./clue-state.mjs").Found}} at
 * @param {string} key
 */
function owedFor({ journal, scene, known }, key) {
  const wild = /** @type {string[]} */ (journal.getFlag(MODULE_ID, "wild") ?? []);
  return wild.includes(key) ? (coreOwed(scene.sections, known, [], wild, {})?.missing ?? []) : [];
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

/** The viewed level's painting behind the stage, as a full address: a custom property's url() resolves against the stylesheet. */
function backdropNow() {
  const src = /** @type {any} */ (globalThis).canvas?.level?.background?.src ?? "";
  return src ? new URL(src, document.baseURI).href : "";
}

/** The Scene a montage's part of the notes belongs to, and the beat, empty where the whole scene is told as one. */
function montageOf(/** @type {HTMLElement} */ target) {
  const of = /** @type {HTMLElement|null} */ (target.closest("[data-montage-scene]"));
  return { scene: /** @type {any} */ (game.scenes?.get(String(of?.dataset.montageScene))), beat: of?.dataset.montageBeat ?? "" };
}

/** The screen itself, one for each seat. */
export class DashboardApp extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-dashboard",
    classes: ["sots-extras", "sots-dashboard"],
    // no frame and no close: the screen is the scene, in the canvas's place under Foundry's own frame
    window: { title: "SOTS-EXTRAS.Screen.Title", frame: false, resizable: false, minimizable: false },
    // until it is laid over the whole screen (`refit`)
    position: opensAt("broad", "tall"),
    actions: {
      state: DashboardApp.#onState,
      clueRead: DashboardApp.#onClueRead,
      earlier: DashboardApp.#onEarlier,
      cores: DashboardApp.#onCores,
      look: DashboardApp.#onLook,
      // never `tab`: Foundry keeps that action for its own tabs
      beatRead: DashboardApp.#onFocus,
      beatGo: DashboardApp.#onFocus,
      beatShow: DashboardApp.#onFocus,
      beatBack: DashboardApp.#onFocus,
      beatNext: DashboardApp.#onFocus,
      beatAdd: DashboardApp.#onFocus,
      beatRemove: DashboardApp.#onFocus,
      beatMove: DashboardApp.#onFocus,
      beatPin: DashboardApp.#onFocus,
      holdRead: DashboardApp.#onFocus,
      holdDrop: DashboardApp.#onFocus,
      pathOpen: DashboardApp.#onFocus,
      pathClose: DashboardApp.#onFocus,
      pathRemove: DashboardApp.#onFocus,
      needRemove: DashboardApp.#onFocus,
      editStage: DashboardApp.#onEditStage,
      unseat: DashboardApp.#onUnseat,
      castOpen: DashboardApp.#onCastOpen,
      castAdd: DashboardApp.#onCastAdd,
      endEffect: DashboardApp.#onEndEffect,
      spirit: { handler: DashboardApp.#onSpirit, buttons: [0, 2] },
      cross: DashboardApp.#onCross,
      montageAdd: DashboardApp.#onMontage,
      montageRemove: DashboardApp.#onMontage,
      montageAsk: DashboardApp.#onMontage,
      montagePart: DashboardApp.#onMontagePart,
      montagePartRemove: DashboardApp.#onMontagePart,
      show: DashboardApp.#onShow,
      scarEnter: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void enterScar(game.scenes?.get(String(target.dataset.scene))); },
      scarCleanse: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void cleanseScar(game.scenes?.get(String(target.dataset.scene))); },
      unshow: DashboardApp.#onUnshow,
      page: DashboardApp.#onPage,
      mapKind: DashboardApp.#onMapKind,
      picture: DashboardApp.#onPicture,
      fold: DashboardApp.#onFold,
      speak: DashboardApp.#onSpeak,
      speakAs: DashboardApp.#onSpeakAs,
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
      boardShow: DashboardApp.#onBoardShow,
      boardFlip: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void flip(/** @type {"give"|"auto"|"keep"} */ (target.dataset.field)); },
    },
  });

  /** The frame, then the drawers and the stage's parts: a change redraws only the parts that show it (parts.mjs). */
  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/dashboard.hbs` },
    ...Object.fromEntries(["lead", "clues", "handouts", "cast", "pages", "notes", "view", "speaker", "strip"].map((id) => {
      const scrollsIn = () => {
        if (id === "view") return [".sots-board-wall"];
        if (["clues", "handouts", "cast", "notes"].includes(id)) return [".sots-screen-scroll"];
        return id === "strip" ? [".sots-screen-strip", ".sots-screen-add-rows"] : [];
      };
      return [id, {
        template: `modules/${MODULE_ID}/templates/screen-${id}.hbs`,
        scrollable: scrollsIn(),
        templates: ({ view: ["screen-board", "questions"], clues: ["questions"] }[id] ?? []).map((n) => `modules/${MODULE_ID}/templates/${n}.hbs`),
      }];
    })),
  };

  /** The clue drawer's open page. */
  tabGroups = /** @type {Record<string, string>} */ ({ drawer: "clues" });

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
    const top = ["map", "board"].includes(this.view) ? Math.max(box.top, row + GAP, placeReminders() + GAP) : box.top;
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
    placeReminders();
    // what is asked beside the count stands clear of the cast
    placeStack();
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
  #looking = /** @type {string[]} */ ([]);

  /** @type {import("./cast-bar.mjs").Adding} the list the bar's plus opens, and what is typed to find someone in it */
  #adding = { open: false, find: "" };

  /** @type {number|null} a scene the GM opened to prepare: shown here, the table's scene unmoved */
  #prep = null;

  /** @type {Record<string, string>} the drawer open in each moment, where this seat picked one */
  #panes = {};

  /** What a player picked to look with, kept as the drawer redraws. */
  #lookKey = "";

  /** @type {"stage"|"map"|"board"|null} a player's own choice of middle, over the GM's */
  #mode = null;

  /** What this GM picked, as their view of the scene reads it. */
  get #seat() {
    // the pen goes off as another scene is shown, and what was read there is put away
    const shown = this.#sceneShown();
    if (this.#editing !== shown) this.#editing = "";
    return { prep: this.#prep, looking: this.#looking, graph: this.#graph, adding: this.#adding, read: this.#foci.readIn(shown), editing: this.#editing, earlier: this.#earlier, reading: this.#reading };
  }

  /** The Scene this GM has the pen on for, by id, or "": another scene opened starts with it off. */
  #editing = "";

  /** What this GM does to the parts of the scene on the screen. */
  #foci = new FociHand({
    journal: () => this.#adventure(),
    scene: () => {
      const journal = this.#adventure();
      return journal ? this.#viewed(journal) : null;
    },
    draw: () => this.render(),
    onPicture: () => modeOf(this.#mode ?? stageNow().mode) === "map" && !this.#graph,
  });

  /** The height the GM dragged the beat note to, kept for the next draw. */
  #noteHeight = "";

  /** The scene on the GM's screen. */
  #viewed(/** @type {any} */ journal) {
    return viewedOf(scenesOf(journal), tableOn(journal, progressOf(idOf(journal))), this.#prep);
  }

  /** The Scene on the GM's screen, by id, or "". */
  #sceneShown() {
    const journal = this.#adventure();
    return String((journal && this.#viewed(journal)?.scene) ?? "");
  }

  /** @returns {any} the adventure on the screen: the one that runs, or another the GM prepares */
  #adventure() {
    return game.user?.isGM ? atHand() : null;
  }

  /**
   * Runs another adventure: the stage is cleared of the last one's pictures, speaker and trail,
   * and its own progress opens where the table left it.
   * @param {string} id the adventure journal's id
   */
  async runAdventure(id) {
    if (game.user?.isGM) prepare("");
    const { adventure } = stageNow();
    if (!game.user?.isGM || id === adventure || adventures().every((/** @type {any} */ j) => j.id !== id)) return;
    // the world's first adventure runs unpicked: it is only written down, so that another that sorts before it doesn't take the table
    if (!adventure && id === running()?.id) {
      await setStage({ adventure: id });
      return;
    }
    this.#prep = null;
    this.#looking = [];
    await setStage({ adventure: id, presented: null, speaker: null, shown: [], trail: [], picture: null, places: null, tries: [], hints: {}, leads: { open: [], known: [] } });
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
    const speaker = heardAs(fight && stage.speaker?.fight !== combat.id ? null : stage.speaker, game.scenes?.get(stage.sceneId ?? "") ?? game.scenes?.active);
    // the GM's seat builds its map on every render, since that keeps the players' trail and picture in step
    const map = game.user?.isGM ? await gmMap(this.#adventure(), this.#seat) : playerMap(stage, this.#graph);
    const base = { mode, stage: { ...stage, presented: handoutOf(stage.presented ?? ""), shown: (stage.shown ?? []).map(handoutOf).filter(Boolean) }, speaker, backdrop: backdropNow(), fight, map: mode === "map" ? map : null, tableNotes: boardNow().table ?? "", canNote: gmHere(), pane: this.pane, isGM: Boolean(game.user?.isGM) };
    const seat = game.user?.isGM ? await gmView(this.#adventure(), stage, this.#seat) : this.#playerContext(stage);
    this.#foci.drawn(/** @type {any} */ (seat).beat);
    // after the GM's seat has put what is found on it
    return Object.assign(context, base, { board: mode === "board" ? boardView({ tie: this.#tie, thread: this.#thread }) : null }, seat);
  }

  /** @type {Set<string>} the clues whose rows the GM has open to read, by id */
  #reading = new Set();

  /** Whether the drawer lists the clues still open in the scenes before. */
  #earlier = false;

  /** What writes the table's finds one after another: two looks at once would each forget the other. */
  /** @type {Promise<void>} */
  #finds = Promise.resolve();

  /**
   * The leads that were there for the table, or had already, when they were last handed out, each with its adventure.
   * Only one that is new since is given: neither one the GM took back, nor one a reload finds. Undefined until the first look.
   * @type {Set<string>|undefined}
   */
  #seen;

  /** @param {() => Promise<void>} work */
  #inTurn(work) {
    this.#finds = this.#finds.then(work, work);
    return this.#finds;
  }

  /**
   * The scene the table is on, once play has come to one, with where it stands there and the clues it shows:
   * by what every player knows, or with a hero named, by what that hero knows.
   * @param {string} [heroId]
   */
  #atTable(heroId) {
    const journal = game.user?.isGM ? running() : null;
    if (!journal) return null;
    const id = idOf(journal);
    const progress = progressOf(id);
    const n = tableOn(journal, progress);
    const scenes = scenesOf(journal);
    const scene = scenes.find((x) => x.n === n);
    if (!scene) return null;
    const all = cluesIn(scenes);
    const seen = withFacts(all, openly(all, progress.found, heroId));
    const at = standingSeen(scene, progress, { known: withFacts(all, progress.found), seen });
    return { journal, id, progress, known: seen, scene, ...at, clues: at.open.flatMap((i) => at.shown[i]) };
  }

  /** Gives the table the leads of the beats it is at, said in chat, unless the GM keeps them back: a clue anyone finds, or the lead written on one still to find. */
  async #giveFree() {
    const at = this.#atTable();
    if (!at || at.journal.getFlag(MODULE_ID, "holdFree")) {
      this.#seen = new Set();
      return;
    }
    const { id, progress, known, scene, pick } = at;
    const there = [freeLeads(at.clues, known), writtenLeads(at.clues, known, progress.led ?? {})];
    const named = (/** @type {string} */ key) => `${id} ${key}`;
    // the first look after a load gives nothing the table was there for; a scene it came to while no GM was here is new to it
    const seen = this.#seen ?? new Set(progress.visited?.includes(scene.n) ? there.flat().map((c) => named(c.id)) : []);
    this.#seen = new Set([...there.flat().map((c) => c.id), ...Object.keys(progress.found), ...Object.keys(progress.led ?? {})].map(named));
    const [free, written] = there.map((list) => list.filter((c) => !seen.has(named(c.id))));
    if (!free.length && !written.length) return;
    // the beat stays where it is, though its free leads are found
    await editProgress(id, (p) => ({ ...withLeads(p, free.map((c) => c.id), written.map((c) => c.id)), focus: { ...p.focus, [scene.n]: scene.sections[pick].id } }));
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
      const at = this.#atTable(heroId);
      const hero = heroes(heroesHere(game.scenes?.get(at?.scene.scene) ?? null)).find((h) => h.id === heroId);
      const name = key.startsWith(ALLY) ? allegianceName(key.slice(ALLY.length)) : abilityNames()[key];
      if (!hero || !name || !(key.startsWith(ALLY) ? hero.allies.includes(key.slice(ALLY.length)) : (hero.ratings[key] ?? 0) > 0)) return;
      const { gives, asks } = at ? lookWith(hero, key, at.clues, at.known, owedFor(at, key)) : { gives: [], asks: [] };
      for (const c of gives) await this.#reveal(c.id, [heroId], running());
      const known = { name: hero.name, ability: name };
      // one its finder keeps back is told to them alone
      const own = gives.filter((c) => allKept(copiesOf(this.#worldClue(c.id, running())), c.meant));
      const open = gives.filter((c) => !own.includes(c));
      if (own.length) await say(s("LooksFound", known), own, true, game.actors?.get(heroId));
      if (open.length || !(own.length || asks.length)) await say(s(open.length ? "LooksFound" : "LooksNothing", known), open);
      if (!asks.length) return;
      const { keepsBack } = await import("../adventure/found.mjs");
      await handOver(known, asks, game.actors?.get(heroId), { waits: !gives.length, alone: asks.every((c) => keepsBack(this.#worldClue(c.id, running()))) });
    });
  }

  /**
   * What a player's seat shows: the stage, the shared leads, the heroes and
   * the tokens they can see. Nothing here reads the adventure journal.
   * @param {import("./table-record.mjs").Stage} stage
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
      looks: mine && stage.n && here.includes(mine) ? looksOf(mine).map((x) => ({ ...x, on: x.key === this.#lookKey })) : [],
      look: (stage.tries ?? []).filter((x) => x.who).map((x) => ({ name: x.name, who: x.who })),
      cast: castCards(scene, stage.speaker?.uuid, false),
      table: pcs.map((/** @type {any} */ a) => ({ name: a === mine ? s("You", { name: a.name }) : a.name, img: art(a.img), initial: initial(a.name), hint: stage.hints?.[a.id] ?? "", id: a.id, uuid: a.uuid, hidden: isUnseen(scene, a.id), ...tokensOf(a) })),
      // the places of the scene shown to them stand in the row the GM's beats do
      ...placesSeen(stage.places),
      opening: stage.opening ? { ...stage.opening, questions: stage.opening.questions.map((q, i) => ({ ...q, i })) } : null,
      asks: stage.asks?.length ? { questions: stage.asks.map((q, i) => ({ ...q, i })) } : null,
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    dropHint();
    showPages(this);
    this.element.classList.toggle("is-tucked", this.#board);
    const look = lookOf(game.user?.isGM ? game.actors.get(this.#looking[0]) : game.user?.character);
    this.element.classList.toggle("is-spirit", look.seen);
    this.element.classList.toggle("is-across", look.across);
    if (context.backdrop) this.element.style.setProperty("--sots-extras-backdrop", `url("${context.backdrop}")`);
    else this.element.style.removeProperty("--sots-extras-backdrop");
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
    if (this.#editing) this.#foci.wire(id, part);
    wireAsks(part, () => this.#asksNow(), (change) => this.#foci.editOne((b) => ({ ...b, asks: change(b.asks ?? []) })));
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
      const now = /** @type {any} */ (stageNow().speaker);
      // a hidden speaker was named for the one line: the next is said as Hidden again
      void setStage({ speaker: { ...now, line: line.value, named: Boolean(now.named && !now.line) } });
    });
    // a scene's questions and the table's answers, written as the GM types them
    for (const field of /** @type {NodeListOf<HTMLInputElement|HTMLTextAreaElement>} */ (part.querySelectorAll("[data-opening]"))) {
      field.addEventListener("change", () => {
        void this.#editOpening((list) => list.map((q, i) => (i === Number(field.closest("[data-question]")?.getAttribute("data-question")) ? { ...q, [String(field.dataset.opening)]: field.value } : q)));
      });
    }
    const pick = /** @type {HTMLSelectElement|null} */ (part.querySelector("select[name=look]"));
    pick?.addEventListener("change", () => {
      this.#lookKey = pick.value;
    });
    const table = /** @type {HTMLTextAreaElement|null} */ (part.querySelector("textarea[name=table]"));
    table?.addEventListener("change", () => {
      void ask({ do: "table", text: table.value });
    });
    // the clue board made smaller, by the window or what stands under it, keeps in sight what the keyboard is on
    const wall = part.querySelector(".sots-board-wall");
    if (wall) new ResizeObserver(() => wall.querySelector(":focus")?.scrollIntoView({ block: "nearest", inline: "nearest" })).observe(wall);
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
    const montage = /** @type {HTMLElement|null} */ (part.querySelector("[data-montage-scene]"));
    if (montage) this.#wireMontage(montage);
  }

  /** A montage's fields: whose turn it is and what they said, and the parts it has of its own. */
  #wireMontage(/** @type {HTMLElement} */ part) {
    const { scene, beat } = montageOf(part);
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("[data-montage]"))) {
      field.addEventListener("change", () => {
        void editTurn(scene, Number(field.closest("[data-round]")?.getAttribute("data-round")), Number(field.dataset.turn), /** @type {"who"|"said"} */ (field.dataset.montage), field.value);
      });
    }
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("[data-montage-part]"))) {
      const at = Number(field.closest("[data-table-row]")?.getAttribute("data-table-row"));
      field.addEventListener("change", () => {
        void editParts(scene, beat, (parts) => parts.map((p, i) => (i === at ? { ...p, [String(field.dataset.montagePart)]: field.value } : p)));
      });
    }
    wireRows(part, `montage-${scene?.id}`, (_of, from, to) => {
      void editParts(scene, beat, (parts) => {
        moveRow(parts, "montage", from, to);
        return parts;
      });
    });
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
    await Promise.all([editProgress(id, (p) => ({ ...p, scene: n, visited })), setStage({ presented: null, speaker: null, trail: trailOf(scenesOf(journal), visited) })]);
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
    // what the press that left the field drew while this was being saved still has the note before it
    const field = /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("textarea[name=notes]"));
    if (field && field.value !== text && !field.matches(":focus")) await this.render({ parts: ["notes"] });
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

  /** What the beat on the card asks of the heroes, what the players may see it called, and its own name for the GM. */
  #asksNow() {
    const scene = this.#viewed(this.#adventure());
    const beat = scene?.sections.find((/** @type {any} */ x) => x.id === this.#foci.at.id);
    return { asks: beat?.asks ?? [], title: scene ? toldBeat(scene, beat) : "", name: beat?.title || scene?.title || "" };
  }

  /**
   * A button on a part of the scene; one opened to read is read in the notes' drawer.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onFocus(_event, target) {
    if (target.dataset.action === "beatRead") this.#panes[this.#moment] = "notes";
    await this.#foci.act(target);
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
   * The pen: on, everything of the scene is changed where it stands; off, the scene is run.
   * @this {DashboardApp}
   */
  static async #onEditStage() {
    this.#editing = this.#editing ? "" : this.#sceneShown();
    await this.render();
  }

  /** Opens the notes of the scene on show, its beats among them, with the pen on. */
  async editBeats() {
    this.#editing = this.#sceneShown();
    this.#panes[this.#moment] = "notes";
    await this.render({ force: true });
  }

  /**
   * A montage's buttons: another round, one taken out, or the turn's question to the table.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onMontage(_event, target) {
    const { scene, beat } = montageOf(target);
    const at = Number(target.closest("[data-round]")?.getAttribute("data-round"));
    if (target.dataset.action === "montageAdd") await addRound(scene, beat, heroesHere(scene).map((a) => String(a.id)));
    else if (target.dataset.action === "montageRemove") await dropRound(scene, at);
    else await askTurn(scene, at, Number(target.dataset.turn));
  }

  /**
   * Adds a part to a montage told in parts of its own, or takes one out.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onMontagePart(_event, target) {
    const { scene, beat } = montageOf(target);
    const at = Number(target.closest("[data-table-row]")?.getAttribute("data-table-row"));
    await editParts(scene, beat, (parts) => (target.dataset.action === "montagePart" ? [...parts, ...partsFrom([{}])] : parts.toSpliced(at, 1)));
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

  /**
   * Takes the picture off the stage, or the line read aloud with whoever says it.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onUnshow(_event, target) {
    await setStage(target.dataset.line === undefined ? { presented: null } : { speaker: null });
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
    // by the name its token goes by, as its place in the bar does
    const name = peopleIn(game.scenes?.viewed).find((p) => p.uuid === uuid)?.name ?? seenName(actor);
    if (actor) await setStage({ speaker: { uuid, name, img: art(actor.img), initial: initial(name), line: "", fight: fightNow() } });
  }

  /**
   * Has the players read a hidden speaker's name for this line, or "Hidden" again. The eye stays shut.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSpeakAs(_event, target) {
    const { speaker } = stageNow();
    if (speaker) await setStage({ speaker: { ...speaker, named: target.dataset.as === "name" } });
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
    this.#prep = n === now && !isApart(journal) ? null : n;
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

  /** After a reset the leads of the scene the table is in are there to be given again. */
  async lookAgain() {
    this.#seen = new Set();
    await this.render();
  }

  /**
   * Puts a clue in the state picked, for the heroes looking when there are any: a found one goes to those of them who lack it, too.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onState(_event, target) {
    const id = String(target.closest("[data-clue]")?.getAttribute("data-clue"));
    const state = /** @type {import("./clue-flow.mjs").State} */ (target.dataset.state);
    if (!(await this.#askedWho(id, state))) await this.#inTurn(() => this.#setState(id, state));
  }

  /**
   * A clue to keep needs someone to keep it: marked found with nobody looking, the GM is asked who finds it.
   * Asked out of turn, so that nobody's finds wait for the answer.
   * @param {string} id
   * @param {import("./clue-flow.mjs").State} state
   * @returns {Promise<boolean>} whether the GM was asked
   */
  async #askedWho(id, state) {
    await this.#finds.catch(() => undefined);
    const journal = this.#adventure();
    const clue = journal && cluesIn(scenesOf(journal)).find((c) => c.id === id);
    if (!clue || !recordFor(clue, state).found || id in progressOf(idOf(journal)).found || this.#findersFor(clue).length) return false;
    const world = this.#worldClue(id, journal);
    const { giveDialog, keepsBack } = await import("../adventure/found.mjs");
    if (!world || !keepsBack(world)) return false;
    await giveDialog(world);
    return true;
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
    const finders = this.#findersFor(clue);
    const had = findersOf(this.#worldClue(id)).map((a) => a.id);
    const more = clue.id in at.found && finders.some((x) => !had.includes(x));
    if (clueState(clue, at.found, at.led ?? {}) === state && !more) return;
    const { found, led } = recordFor(clue, state);
    if (found) await this.#reveal(id, finders);
    else await this.#takeBack(id);
    if (!led) return;
    await editProgress(key, (p) => withLeads(p, [], [id]));
    // one meant for some of the heroes is on no shared list: its lead is told to their players
    for (const hero of (clue.meant ?? []).map(actorWith).filter(Boolean)) await say(s("LeadFor", { name: hero.name }), [{ text: halves(clue).lead || s("FromScene") }], true, hero);
  }

  /**
   * The heroes a clue marked found goes to: those looking, else the one hero it is for. One anyone finds is the whole table's, unless its finder keeps it.
   * @param {import("../importer/clues.mjs").Clue} clue
   * @returns {string[]}
   */
  #findersFor({ general, showFound, meant = [] }) {
    if (general && showFound !== false && !meant.length) return [];
    return this.#looking.length || meant.length !== 1 ? this.#looking : meant;
  }

  /**
   * A clue found, by the heroes named, if any.
   * @param {string} clue
   * @param {string[]} by
   * @param {any} [journal] the adventure it is found in: the one on the screen unless named
   */
  async #reveal(clue, by, journal = this.#adventure()) {
    // a hero who finds a clue holds a copy of its world Clue, which marks it found here too
    const finders = by.map(actorWith).filter(Boolean);
    const world = this.#worldClue(clue, journal);
    const { giveClue } = await import("../adventure/found.mjs");
    if (world && finders.length && (await giveClue(world, finders)).length) return;
    if (journal) await editProgress(idOf(journal), (p) => withFound(p, clue, by.length ? { by: by[0] } : {}));
  }

  /**
   * The world Clue a key on the screen names, in its adventure's book.
   * @param {string} clue
   * @param {any} [journal] the adventure: the one on the screen unless named
   * @returns {any}
   */
  #worldClue(clue, journal = this.#adventure()) {
    const book = String(journal?.getFlag(MODULE_ID, "adventure") ?? "");
    return book ? game.items?.find((/** @type {any} */ i) => i.type === CLUE && String(i.system.book) === book && String(i.system.key || i.id) === clue) : null;
  }

  /**
   * Picks the hero who looks, or clears the pick; with Shift, as Foundry picks tokens, one more or one less of several.
   * @this {DashboardApp}
   * @param {Event} event
   * @param {HTMLElement} target
   */
  static #onLook(event, target) {
    const id = (target.dataset.hero ?? "");
    const others = this.#looking.filter((x) => x !== id);
    const more = /** @type {MouseEvent} */ (event).shiftKey;
    const picked = this.#looking.includes(id) && (more || !others.length);
    this.#looking = [...(more ? others : []), ...(picked ? [] : [id])];
    // what they can find is listed with the clues
    if (this.#looking.length) this.#panes[this.#moment] = "clues";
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

  /** Asks for a clue kept back to be shown to the whole table. */
  /** @this {DashboardApp} */
  static async #onBoardShow(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await ask({ do: "show", id: String(target.closest("[data-entry]")?.getAttribute("data-entry")) });
  }

  /** @this {DashboardApp} */
  static async #onBoardErase(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = String(target.closest("[data-entry]")?.getAttribute("data-entry"));
    if (await mayErase(id)) void ask({ do: "erase", id });
  }

  /** @this {DashboardApp} */
  static async #onManage() {
    const { openClueManager } = await import("./clue-manager.mjs");
    const journal = this.#adventure();
    await openClueManager(journal ? (this.#viewed(journal)?.n ?? null) : null);
  }

  /** @this {DashboardApp} */
  static async #onImporter() {
    await openImporter();
  }

  /**
   * A clue no longer found, by anyone.
   * @param {string} clue
   */
  async #takeBack(clue) {
    // the heroes' copies go back too, so the scene's list and the screen agree
    const world = this.#worldClue(clue);
    if (world) {
      const { takeClue } = await import("../adventure/found.mjs");
      for (const copy of copiesOf(world)) await takeClue(copy);
    }
    const journal = this.#adventure();
    if (journal) await editProgress(idOf(journal), (p) => withoutFound(p, clue));
  }
}

/**
 * Shows on the screen the adventure's Scene the GM views in Foundry, and runs that adventure unless this GM is only preparing it.
 * @param {any} scene
 */
async function openOnScreen(scene) {
  const a = scene?.getFlag(MODULE_ID, "adventure");
  if (!a || adventures().every((/** @type {any} */ j) => j.id !== a.journal)) return;
  const app = /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard")) ?? new DashboardApp();
  if (a.journal !== atHand()?.id) await app.runAdventure(a.journal);
  await app.showScene(Number(a.n));
}

/**
 * Opens a Scene of an adventure on the stage with the pen on, to change its beats. Where the table is elsewhere, in another adventure too,
 * the scene is only prepared: nothing the players see moves.
 * @param {any} scene
 */
export async function editOnStage(scene) {
  const id = String(scene.getFlag(MODULE_ID, "adventure")?.journal ?? "");
  prepare(isApart(game.journal?.get(id)) ? id : "");
  await scene.view();
  await openOnScreen(scene);
  await screen()?.setBoard(false);
  await screen()?.editBeats();
}

/** Opens the scene screen, or brings it forward. */
export function openScreen() {
  const open = foundry.applications.instances.get("sots-extras-dashboard");
  if (open) return open.render({ force: true });
  return new DashboardApp().render({ force: true });
}

export function registerDashboard() {
  // a player looks only as their own hero, and never says which clue
  onRelay("look", (data) => actorWith(data?.hero), (data, _user, actor) => {
    void screen()?.lookFor(String(actor.id), String(data.key));
  });
  const drawAgain = paced(() => foundry.applications.instances.get("sots-extras-dashboard")?.render());
  const rerender = () => {
    void drawAgain();
  };
  registerBoard(rerender);
  Hooks.on(/** @type {any} */ (`${MODULE_ID}.forgotten`), () => {
    void screen()?.lookAgain();
  });
  // the kinds of montage are among the rules
  onRules(rerender);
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
  // the scene controls open on the screen's own group while it is the scene, and go back to another of the module's that was open before a redraw
  const toRail = () => {
    if (/** @type {any} */ (globalThis).canvas?.ready && screen() && screen()?.view !== "canvas") void /** @type {any} */ (ui.controls)?.activate({ control: groupPressed() ?? RAIL });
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
  // the navigation's list and the sidebar slide: the screen makes room once they have
  for (const hook of /** @type {const} */ (["collapseSceneNavigation", "collapseSidebar"])) {
    Hooks.on(hook, () => setTimeout(() => {
      void slid();
    }, SLIDES));
  }
  for (const hook of ["collapseSidebar", "collapseSceneNavigation", "renderSceneNavigation", "renderSceneControls", "renderHotbar", `${MODULE_ID}.carousel`, `${MODULE_ID}.mini`, `${MODULE_ID}.reminders`]) Hooks.on(/** @type {any} */ (hook), () => screen()?.refit());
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
