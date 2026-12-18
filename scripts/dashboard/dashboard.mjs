/**
 * The scene screen: one window docked inside Foundry's own controls, the same
 * for GM and players. The middle is the stage (what is presented, who speaks,
 * the cast strip) or, at the Map switch, the canvas itself. Rails dock either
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
import { keyOf } from "../sheet/layout.mjs";
import { read } from "../sheet/lists.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { coreOwed, finders, reachable, tries, visibleClues } from "./clue-state.mjs";
import { writeLeads } from "./leads.mjs";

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
 * @property {import("./clue-state.mjs").Found} found the clues found, by id
 */

/**
 * @typedef {object} Stage what the GM put in front of the table; every seat reads it
 * @property {"stage"|"map"} [mode] the middle of the screen
 * @property {string} [scene] the open scene's title
 * @property {number} [n] the open scene's number
 * @property {{page: string, title: string, img: string, text: string}|null} [presented] the picture on the stage
 * @property {{uuid: string, name: string, img: string, line: string}|null} [speaker] who is speaking, and their line
 * @property {{title: string, img: string}[]} [shown] what has been presented, in order
 * @property {{key: string, name: string, who: string}[]} [tries] abilities that would find a clue still unfound
 * @property {Record<string, string>} [hints] each hero's first such ability, by actor id
 */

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

/** @returns {any[]} the imported adventures: GM journals with typed scenes */
const adventures = () => (game.journal?.contents ?? []).filter((/** @type {any} */ j) => Array.isArray(j.getFlag(MODULE_ID, "scenes")));

/** @param {string} name */
const initial = (name) => String(name ?? "").trim().charAt(0).toUpperCase();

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
      ratings[String(item.getFlag(MODULE_ID, "key") ?? keyOf(item.name))] = Number(item.system.rating ?? 0);
    }
    const sheet = a.getFlag(MODULE_ID, "sheet") ?? {};
    const allies = read("allegiances", sheet.allegiances)
      .filter((e) => e.side === "for" && e.rating > 0)
      .map((e) => allegianceKey(e.name));
    return { id: String(a.id), name: String(a.name), img: String(a.img ?? ""), ratings, allies };
  });
}

/** Every ability's name by its sheet key, from the heroes' own items. */
function abilityNames() {
  /** @type {Record<string, string>} */
  const names = {};
  for (const a of game.actors?.contents ?? []) {
    for (const item of /** @type {any} */ (a).items) {
      if (item.type === "investigativeAbility" || item.type === "generalAbility") names[String(item.getFlag(MODULE_ID, "key") ?? keyOf(item.name))] = String(item.name);
    }
  }
  return names;
}

/**
 * The room inside Foundry's own controls: right of the tool bar, left of the
 * sidebar, above the hotbar.
 * @returns {{left: number, top: number, width: number, height: number}}
 */
function fit() {
  const edge = (/** @type {string} */ sel, /** @type {"right"|"left"|"top"} */ side, /** @type {number} */ fallback) => {
    const box = document.querySelector(sel)?.getBoundingClientRect();
    return box && box.width ? box[side] : fallback;
  };
  const gap = 8;
  const left = edge("#scene-controls", "right", 88) + gap;
  const right = edge("#sidebar", "left", window.innerWidth - 48) - gap;
  const bottom = edge("#hotbar", "top", window.innerHeight - 144) - gap;
  const top = 16;
  return { left, top, width: Math.max(640, right - left), height: Math.max(420, bottom - top) };
}

export class DashboardApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-dashboard",
    classes: ["sots-extras", "sots-dashboard"],
    window: { title: "SOTS-EXTRAS.Screen.Title", resizable: false, minimizable: false, icon: "fa-solid fa-masks-theater" },
    position: { width: 928, height: 604 },
    actions: {
      found: DashboardApp.#onFound,
      unfound: DashboardApp.#onUnfound,
      go: DashboardApp.#onGo,
      ready: DashboardApp.#onReady,
      tab: DashboardApp.#onTab,
      show: DashboardApp.#onShow,
      unshow: DashboardApp.#onUnshow,
      page: DashboardApp.#onPage,
      mode: DashboardApp.#onMode,
      fold: DashboardApp.#onFold,
      speak: DashboardApp.#onSpeak,
      eye: DashboardApp.#onEye,
    },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/dashboard.hbs`, scrollable: [".sots-screen-scroll"] } };

  /** @param {any} [options] */
  constructor(options = {}) {
    super(foundry.utils.mergeObject({ position: fit() }, options));
    this.#refit = () => this.setPosition(fit());
    window.addEventListener("resize", this.#refit);
  }

  /** @type {() => void} */
  #refit;

  /** @type {number|undefined} */
  #disarm;

  /** @type {Map<number, number>} the section open in each scene */
  #section = new Map();

  /** @type {string} the right-hand pane open, "" while the left rail is */
  #pane = "";

  /** @type {"stage"|"map"|null} a player's own choice of middle, over the GM's */
  #mode = null;

  /** @returns {any} the adventure the screen runs */
  #adventure() {
    return game.user?.isGM ? adventures()[0] ?? null : null;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const stage = stageNow();
    const mode = this.#mode ?? stage.mode ?? "stage";
    // the viewed level's painting behind the stage, as a full address: a custom property's url() resolves against the stylesheet
    const src = /** @type {any} */ (globalThis).canvas?.level?.background?.src ?? "";
    const backdrop = src ? new URL(src, document.baseURI).href : "";
    const base = { mode, stage, backdrop, pane: this.#pane, isGM: Boolean(game.user?.isGM) };
    return Object.assign(context, base, game.user?.isGM ? await this.#gmContext(stage) : this.#playerContext(stage));
  }

  /**
   * What the GM's seat shows, and the stage kept in step with it.
   * @param {Stage} stage
   */
  async #gmContext(stage) {
    const journal = this.#adventure();
    if (!journal) return { empty: true };
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    /** @type {any[]} */
    const scenes = journal.getFlag(MODULE_ID, "scenes");
    const scene = scenes.find((x) => x.n === progress.scene) ?? scenes[0];
    const table = heroes();
    const names = abilityNames();
    const byId = new Map(table.map((h) => [h.id, h.name]));
    const owed = scene ? coreOwed(scene.sections, progress.found, table, journal.getFlag(MODULE_ID, "wild") ?? [], names) : null;
    const visited = progress.visited ?? [];
    const named = (/** @type {number} */ n) => scenes.find((x) => x.n === n)?.title ?? t("SceneN", { n });
    const holds = (/** @type {string} */ k) => table.some((h) => (h.ratings[k] ?? 0) > 0);
    const allied = (/** @type {string} */ k) => table.some((h) => h.allies.includes(k));
    // the section open: the one picked, else the first with a clue still to find
    const shown = scene ? scene.sections.map((/** @type {any} */ x) => visibleClues(x, progress.found)) : [];
    const pick = this.#section.get(scene?.n) ?? Math.max(0, shown.findIndex((/** @type {any[]} */ cs) => cs.some((c) => !progress.found[c.id])));
    // the scene's own page and the pictures that follow it in the journal
    const sorted = journal.pages.contents.sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort);
    const own = scene ? sorted.filter((/** @type {any} */ p) => p.id === scene.page || (p.type === "image" && p.name.startsWith(`${scene.title}:`))) : [];
    const { tries: tried, hints } = scene ? tries(scene.sections, progress.found, table, names) : { tries: [], hints: {} };
    // the stage follows the open scene; written only when it changed, so the re-render settles
    const want = { scene: scene?.title ?? "", n: scene?.n, tries: tried, hints };
    if (JSON.stringify(want) !== JSON.stringify({ scene: stage.scene, n: stage.n, tries: stage.tries, hints: stage.hints })) await setStage(want);
    return {
      empty: false,
      adventure: journal.name,
      scenes: scenes.map((x) => ({ n: x.n, title: x.title, current: x === scene, state: x === scene ? "current" : visited.includes(x.n) ? "visited" : "unreached" })),
      leads: (scene?.outs ?? []).map((/** @type {number} */ n) => ({ n, title: named(n), label: t("SceneN", { n }), visited: visited.includes(n) })),
      cast: this.#cast(scene?.foes ?? [], stage),
      table: table.map((h) => ({ name: h.name, img: h.img, initial: initial(h.name), hint: hints[h.id] ?? "" })),
      show: own.filter((/** @type {any} */ p) => p.type === "image").map((/** @type {any} */ p) => ({ id: p.id, name: p.name.slice(scene.title.length + 1).trim(), src: p.src, on: stage.presented?.page === p.id })),
      pages: own.map((/** @type {any} */ p) => ({ id: p.id, name: p.name })),
      panes: ["next", "pages", "notes"].map((p) => ({ id: p, label: s(`Pane.${p}`), open: this.#pane === p })),
      // the GM's notes live on the GM-only journal, never in a setting every seat reads
      notes: String(journal.getFlag(MODULE_ID, "notes")?.[scene?.n] ?? ""),
      scene: scene && {
        title: scene.title,
        kind: String(scene.kind ?? ""),
        page: scene.page,
        sections: scene.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({
          title: x.title === scene.title ? "" : x.title,
          open: i === pick,
          label: t("Section", { name: x.title === scene.title ? t("Opening") : x.title, found: shown[i].filter((/** @type {any} */ c) => progress.found[c.id]).length, total: shown[i].length }),
          clues: shown[i].map((/** @type {any} */ c) => {
            const found = progress.found[c.id];
            const who = finders(c, table, names);
            return {
              ...c,
              found: Boolean(found),
              // a clue someone at the table can find, still to find
              lit: !found && !c.general && who.length > 0,
              by: found?.by ? byId.get(found.by) ?? "" : "",
              finders: who.map((f) => ({ ...f, via: f.via.join(", ") })),
              unreachable: !reachable(c, table),
              chips: c.general
                ? [{ name: t("Anyone"), has: true }]
                : [...c.abilities.map((/** @type {string} */ k) => ({ name: names[k] ?? k, has: holds(k) })), .../** @type {string[]} */ ((/** @type {any} */ (c).allies ?? c.allegiances)).map((k, j) => ({ name: t("Ally", { name: k }), has: allied(c.allegiances[j]) }))],
            };
          }),
        })),
      },
      owed: owed && { count: owed.missing.length, many: owed.missing.length > 1, wild: owed.wild.map((w) => `${w.name} (${w.via})`).join(", ") },
    };
  }

  /**
   * The scene's cast as the GM sees it: its printed foes and any other
   * non-hero on the viewed map, each with whether players see its token.
   * @param {string[]} foes the scene's foes, by uuid
   * @param {Stage} stage
   */
  #cast(foes, stage) {
    const board = /** @type {any} */ (globalThis).canvas?.scene;
    const actors = foes.map((uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean);
    const extra = (board?.tokens ?? []).map((/** @type {any} */ x) => x.actor).filter((/** @type {any} */ a) => a && a.type !== "pc" && !actors.includes(a));
    return [...actors, ...new Set(extra)].map((/** @type {any} */ a) => {
      const token = board?.tokens.find((/** @type {any} */ x) => x.actorId === a.id);
      const state = !token ? "off" : token.hidden ? "hidden" : "seen";
      return { uuid: a.uuid, name: a.name, img: a.img, initial: initial(a.name), state, label: t(`Eye.${state}`), speaking: stage.speaker?.uuid === a.uuid };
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
      .map((/** @type {any} */ x) => ({ uuid: x.actor?.uuid ?? "", name: x.name, img: x.actor?.img ?? x.texture?.src ?? "", initial: initial(x.name), state: "seen", speaking: Boolean(stage.speaker?.uuid) && stage.speaker?.uuid === x.actor?.uuid }));
    const mine = game.user?.character;
    const pcs = (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type === "pc" && a.hasPlayerOwner);
    const rating = (/** @type {string} */ key) => {
      const item = mine?.items.find((/** @type {any} */ i) => String(i.getFlag(MODULE_ID, "key") ?? keyOf(i.name)) === key);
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
      table: pcs.map((/** @type {any} */ a) => ({ name: a === mine ? s("You", { name: a.name }) : a.name, img: a.img, initial: initial(a.name), hint: stage.hints?.[a.id] ?? "" })),
      panes: ["handouts", "look", "table"].map((p) => ({ id: p, label: s(`Pane.${p}`), open: this.#pane === p })),
      tableNotes: String(tableNotes?.text?.content ?? "").replace(/<[^>]*>/g, ""),
      canNote: Boolean(tableNotes?.isOwner),
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const pick = /** @type {HTMLSelectElement|null} */ (this.element.querySelector("select[name=scene]"));
    pick?.addEventListener("change", () => void this.#setScene(Number(pick.value)));
    const notes = /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("textarea[name=notes]"));
    notes?.addEventListener("change", () => void this.#saveNotes(notes.value));
    const line = /** @type {HTMLInputElement|null} */ (this.element.querySelector("input[name=line]"));
    line?.addEventListener("change", () => void setStage({ speaker: { ...(/** @type {any} */ (stageNow().speaker)), line: line.value } }));
    const table = /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("textarea[name=table]"));
    table?.addEventListener("change", () => void this.#saveTableNotes(table.value));
    // the window is docked, so its middle passes clicks to the map underneath
    this.element.classList.toggle("is-map", context.mode === "map");
  }

  /** @override */
  async _onClose(/** @type {any} */ options) {
    window.removeEventListener("resize", this.#refit);
    await super._onClose(options);
  }

  /**
   * Opens a scene and records the visit.
   * @param {number} n
   */
  async #setScene(n) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    // the scene being left counts as visited, the first one included
    const left = progress.scene ?? journal.getFlag(MODULE_ID, "scenes")[0]?.n;
    const visited = [...new Set([...(progress.visited ?? []), left, n].filter((x) => x !== undefined))];
    await saveProgress(id, { ...progress, scene: n, visited });
    // a new scene starts with an empty stage
    await setStage({ presented: null, speaker: null });
  }

  /**
   * Keeps the GM's notes on the open scene.
   * @param {string} text
   */
  async #saveNotes(text) {
    const journal = this.#adventure();
    if (!journal) return;
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const n = progressOf(id).scene ?? journal.getFlag(MODULE_ID, "scenes")[0]?.n;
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
   * Opens one section's clues.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTab(_event, target) {
    const scene = Number(/** @type {HTMLSelectElement|null} */ (this.element.querySelector("select[name=scene]"))?.value);
    this.#section.set(scene, Number(target.dataset.section));
    await this.render();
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
   * Switches the middle between stage and map: the GM's choice is the table's,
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
   * Presents a picture page on the stage.
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onShow(_event, target) {
    const page = this.#adventure()?.pages.get(target.dataset.page);
    if (!page) return;
    const scene = stageNow().scene ?? "";
    const title = page.name.startsWith(`${scene}:`) ? page.name.slice(scene.length + 1).trim() : page.name;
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
    if (actor) await setStage({ speaker: { uuid, name: String(actor.name), img: String(actor.img ?? ""), line: "" } });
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
    const journal = this.#adventure();
    const id = String(journal?.getFlag(MODULE_ID, "import")?.id ?? journal?.id);
    const scenes = journal?.getFlag(MODULE_ID, "scenes") ?? [];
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
    await writeLeads(journal, found);
  }

  /**
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onFound(_event, target) {
    const row = target.closest("[data-clue]");
    const by = /** @type {HTMLSelectElement|null} */ (row?.querySelector("select[name=by]"))?.value ?? "";
    await this.#mark(String(row?.getAttribute("data-clue")), by ? { by } : {});
  }

  /**
   * @this {DashboardApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onUnfound(_event, target) {
    await this.#mark(String(target.closest("[data-clue]")?.getAttribute("data-clue")), null);
  }
}

/** Opens the scene screen, or brings it forward. */
export function openScreen() {
  const open = foundry.applications.instances.get("sots-extras-dashboard");
  if (open) return open.render({ force: true });
  return new DashboardApp().render({ force: true });
}

export function registerDashboard() {
  const rerender = () => void foundry.applications.instances.get("sots-extras-dashboard")?.render();
  Hooks.once("init", () => {
    // every GM's open screen follows the table's progress
    game.settings?.register(MODULE_ID, DASHBOARD, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
    // every seat's open screen follows the stage
    game.settings?.register(MODULE_ID, STAGE, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: rerender }));
    game.settings?.registerMenu(MODULE_ID, "dashboard", {
      name: "SOTS-EXTRAS.Screen.Title",
      label: "SOTS-EXTRAS.Dashboard.Open",
      hint: "SOTS-EXTRAS.Dashboard.Hint",
      icon: "fa-solid fa-masks-theater",
      type: /** @type {any} */ (DashboardApp),
      restricted: true,
    });
  });
  // a button among the token tools opens it for every seat
  Hooks.on("getSceneControlButtons", (/** @type {any} */ controls) => {
    const tools = controls?.tokens?.tools;
    if (!tools) return;
    tools.sotsScreen = { name: "sotsScreen", title: "SOTS-EXTRAS.Screen.Open", icon: "fa-solid fa-masks-theater", order: 99, button: true, visible: true, onChange: () => void openScreen() };
  });
  // tokens shown or hidden, and the leads journal written, change what a seat sees
  for (const hook of ["updateToken", "createToken", "deleteToken", "canvasReady", "updateJournalEntryPage", "createJournalEntryPage"]) Hooks.on(/** @type {any} */ (hook), rerender);
}
