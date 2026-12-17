/**
 * The GM dashboard: one window to run an imported adventure from. It moves
 * between scenes along their leads, keeping which were visited, readies a
 * scene's foes for combat, shows its clues and who at the table can find each,
 * marks them found (which shows their follow-ups) and warns while a core clue
 * is still owed, also before the GM leaves the scene.
 * Found clues live in a world setting of their own, so a re-import, which
 * rewrites the adventure's scenes, keeps them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { read } from "../sheet/lists.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";
import { coreOwed, finders, reachable, visibleClues } from "./clue-state.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The world setting that holds each adventure's progress, by the adventure's import id. */
export const DASHBOARD = "dashboard";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Dashboard.${key}`, data) ?? key;

/**
 * @typedef {object} Progress one adventure's progress at the table
 * @property {number} [scene] the scene the GM has open, by number
 * @property {number[]} [visited] the scenes the table has been to, in order
 * @property {import("./clue-state.mjs").Found} found the clues found, by id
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

/** @returns {any[]} the imported adventures: GM journals with typed scenes */
const adventures = () => (game.journal?.contents ?? []).filter((/** @type {any} */ j) => Array.isArray(j.getFlag(MODULE_ID, "scenes")));

/**
 * The heroes at the table: player characters with a player, or every player
 * character while none has one.
 * @returns {import("./clue-state.mjs").Hero[]}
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
    return { id: String(a.id), name: String(a.name), ratings, allies };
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

export class DashboardApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-dashboard",
    classes: ["sots-extras", "sots-dashboard"],
    window: { title: "SOTS-EXTRAS.Dashboard.Title", resizable: true, icon: "fa-solid fa-masks-theater" },
    position: { width: 640, height: 720 },
    actions: { found: DashboardApp.#onFound, unfound: DashboardApp.#onUnfound, journal: DashboardApp.#onJournal, go: DashboardApp.#onGo, ready: DashboardApp.#onReady },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/dashboard.hbs`, scrollable: [".sots-dashboard-body"] } };

  /** @returns {any} the adventure the dashboard runs */
  #adventure() {
    return adventures()[0] ?? null;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const journal = this.#adventure();
    if (!journal) return Object.assign(context, { empty: true });
    const id = String(journal.getFlag(MODULE_ID, "import")?.id ?? journal.id);
    const progress = progressOf(id);
    /** @type {any[]} */
    const scenes = journal.getFlag(MODULE_ID, "scenes");
    const scene = scenes.find((s) => s.n === progress.scene) ?? scenes[0];
    const table = heroes();
    const names = abilityNames();
    const byId = new Map(table.map((h) => [h.id, h.name]));
    const owed = scene ? coreOwed(scene.sections, progress.found, table, journal.getFlag(MODULE_ID, "wild") ?? [], names) : null;
    const visited = progress.visited ?? [];
    const named = (/** @type {number} */ n) => scenes.find((s) => s.n === n)?.title ?? t("SceneN", { n });
    return Object.assign(context, {
      empty: false,
      adventure: journal.name,
      scenes: scenes.map((s) => ({ n: s.n, title: s.kind ? `${s.title} (${s.kind})` : s.title, current: s === scene, state: s === scene ? "current" : visited.includes(s.n) ? "visited" : "unreached" })),
      leads: (scene?.outs ?? []).map((/** @type {number} */ n) => ({ n, title: named(n), visited: visited.includes(n) })),
      foes: (scene?.foes ?? []).map((/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils).fromUuidSync(uuid)).filter(Boolean).map((/** @type {any} */ a) => a.name).join(", "),
      scene: scene && {
        title: scene.title,
        kind: String(scene.kind ?? ""),
        page: scene.page,
        sections: scene.sections.map((/** @type {any} */ x) => ({
          title: x.title === scene.title ? "" : x.title,
          clues: visibleClues(x, progress.found).map((c) => {
            const found = progress.found[c.id];
            const who = finders(c, table, names);
            return {
              ...c,
              found: Boolean(found),
              by: found?.by ? byId.get(found.by) ?? "" : "",
              finders: who.map((f) => ({ ...f, via: f.via.join(", ") })),
              unreachable: !reachable(c, table),
              head: c.general ? t("Anyone") : [...c.abilities.map((k) => names[k] ?? k), ...(/** @type {any} */ (c).allies ?? c.allegiances).map((/** @type {string} */ k) => t("Ally", { name: k }))].join(c.together ? t("And") : t("Or")),
            };
          }),
        })),
      },
      owed: owed && { count: owed.missing.length, many: owed.missing.length > 1, wild: owed.wild.map((w) => `${w.name} (${w.via})`).join(", ") },
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const pick = /** @type {HTMLSelectElement|null} */ (this.element.querySelector("select[name=scene]"));
    pick?.addEventListener("change", () => void this.#setScene(Number(pick.value)));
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
  }

  /** @type {number|undefined} */
  #disarm;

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
    const context = /** @type {any} */ (await this._prepareContext({}));
    const journal = this.#adventure();
    const scenes = journal?.getFlag(MODULE_ID, "scenes") ?? [];
    const scene = scenes.find((/** @type {any} */ s) => s.title === context.scene?.title);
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

  /** @this {DashboardApp} */
  static async #onJournal() {
    const journal = this.#adventure();
    const scene = /** @type {any} */ (await this._prepareContext({})).scene;
    journal?.sheet?.render({ force: true, pageId: scene?.page || undefined });
  }
}

export function registerDashboard() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, DASHBOARD, /** @type {any} */ ({
      scope: "world",
      config: false,
      type: Object,
      default: {},
      // every GM's open dashboard follows the table's progress
      onChange: () => void foundry.applications.instances.get("sots-extras-dashboard")?.render(),
    }));
    game.settings?.registerMenu(MODULE_ID, "dashboard", {
      name: "SOTS-EXTRAS.Dashboard.Title",
      label: "SOTS-EXTRAS.Dashboard.Open",
      hint: "SOTS-EXTRAS.Dashboard.Hint",
      icon: "fa-solid fa-masks-theater",
      type: /** @type {any} */ (DashboardApp),
      restricted: true,
    });
  });
}
