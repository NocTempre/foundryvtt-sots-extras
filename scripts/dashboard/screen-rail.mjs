/**
 * What the scene screen adds to Foundry's own frame: its group in the scene
 * controls, and, beside the scene navigation, the adventure picked with the
 * buttons for a new scene or adventure. The navigation lists the running adventure's scenes.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { idOf } from "../adventure/scenes.mjs";
import { newAdventure, newScene } from "../adventure/scene-edit.mjs";
import { partyHeroes } from "../party.mjs";
import { contestsOffered, pursuit } from "../rules/chase.mjs";
import { openPursuit } from "../rules/chase-app.mjs";
import { openGrants } from "../rules/grants.mjs";
import { hazardsOffered, openHazards } from "../rules/hazards.mjs";
import { esc, words } from "../text.mjs";
import { allThere, crossOver } from "./spirit.mjs";
import { adventures, progressOf, running, scenesOf, stageNow } from "./table-record.mjs";

const t = words("Dashboard");
const s = words("Screen");
const resetWords = words("Reset");

/** A scene's place on Foundry's bar by its number: one more than a step, so that a drag to the front does not land on it, and never 0, Foundry's own start. */
export const placeOf = (/** @type {number} */ n) => (n + 1) * CONST.SORT_INTEGER_DENSITY + 1;

/** @type {Set<string>} the scenes this seat is deleting: the server throws at an update of one already gone */
export const leaving = new Set();

/**
 * Foundry's scene navigation lists the running adventure's scenes, and no other adventure's, in the
 * story's order until the GM drags one elsewhere; other scenes keep their own setting. Only the active GM writes it.
 */
export async function curateNavigation() {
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

/** @returns {import("./dashboard.mjs").DashboardApp|undefined} the scene screen, once it is up */
export const screen = () => /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard"));

/** The running fight's id, or "". */
export const fightNow = () => (/** @type {any} */ (game).combat?.started ? String(/** @type {any} */ (game).combat.id) : "");

/**
 * Runs an adventure by viewing, in Foundry, the scene the table left it on: the screen follows the view.
 * @param {string} id the adventure's journal
 */
async function pickAdventure(id) {
  const journal = /** @type {any} */ (game.journal?.get(id));
  const scenes = scenesOf(journal);
  const { scene } = progressOf(idOf(journal));
  const doc = game.scenes?.get((scenes.find((/** @type {any} */ x) => x.n === scene) ?? scenes[0])?.scene);
  // run first: the adventure may be on this screen already, only to be prepared
  await screen()?.runAdventure(id);
  if (doc && !doc.isView) await doc.view();
}

/** A new adventure, run at once on its title scene. */
export async function beginAdventure() {
  const journal = await newAdventure();
  if (journal) await pickAdventure(journal.id);
}

/**
 * A new scene of an adventure, the running one unless named, opened to prepare.
 * @param {string} [id] the adventure's journal
 */
export async function beginScene(id) {
  const journal = id ? game.journal?.get(id) : running();
  if (!journal) return;
  await (await newScene(journal)).view();
}

/** Asks what of the running adventure goes back to before play. Its window loads when it is asked for. */
async function askReset() {
  const { resetAdventure } = await import("./reset.mjs");
  await resetAdventure(running());
}

/** The screen's group in Foundry's scene controls. */
export const RAIL = "sotsScreen";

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
export function railGroup(controls) {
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
  const on = pursuit()?.kind;
  if (on === "chase" || (gm && contestsOffered())) {
    tools.chase = { name: "chase", title: "SOTS-EXTRAS.Pursuit.Chase", icon: "fa-solid fa-person-running", order: Object.keys(tools).length, button: true, onChange: () => {
      void openPursuit();
    } };
  }
  if (on === "contest" || (gm && contestsOffered())) {
    tools.contest = { name: "contest", title: "SOTS-EXTRAS.Pursuit.InContest.Tool", icon: "fa-solid fa-scale-balanced", order: Object.keys(tools).length, button: true, onChange: () => {
      void openPursuit(null, "contest");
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
export function syncRail() {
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
export function navTools() {
  const nav = document.getElementById("scene-navigation");
  if (!game.user?.isGM || !nav) return;
  const run = running()?.id;
  const list = adventures();
  const label = (/** @type {string} */ key) => `data-tooltip="${esc(t(key))}" aria-label="${esc(t(key))}"`;
  const picker = list.length > 1 ? `<select name="adventure" aria-label="${esc(t("Adventure"))}">${list.map((/** @type {any} */ j) => `<option value="${esc(j.id)}"${j.id === run ? " selected" : ""}>${esc(j.name)}</option>`).join("")}</select>` : "";
  const html = `${picker}${run ? `<button type="button" class="ui-control icon fa-solid fa-plus" data-sots-nav="scene" ${label("NewScene")}></button>` : ""}<button type="button" class="ui-control icon fa-solid fa-book-medical" data-sots-nav="adventure" ${label("NewAdventure")}></button>${run ? `<button type="button" class="ui-control icon fa-solid fa-rotate-left" data-sots-nav="reset" aria-label="${esc(resetWords("Tool"))}" data-tooltip></button>` : ""}`;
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
  row.querySelector("[data-sots-nav=reset]")?.addEventListener("click", () => {
    void askReset();
  });
  nav.append(row);
  screen()?.refit();
}
