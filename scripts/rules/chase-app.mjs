/**
 * The chase's window and the race's: two tools built from the same parts. A
 * chase is two lists on one scale of ranks, pursuers and runners, with a band
 * that moves down it and a bar for those caught. A race is one list, each lead
 * a line that grows. Whoever is up tests from the panel under it. The GM sets
 * one up in the same window before it starts; every seat gets it then.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { SETTING, pursuit } from "./chase.mjs";
import { FOE_SEEN } from "./sees.mjs";
import { words } from "../text.mjs";
import { SOON } from "../soon.mjs";
import { gm } from "./chase-draw.mjs";
import { PursuitApp } from "./chase-window.mjs";

const t = words("Pursuit");

/**
 * One of the two tools.
 * @param {"chase"|"race"} kind
 * @param {object} options
 */
const toolOf = (kind, options) =>
  class extends PursuitApp {
    static KIND = kind;
    static DEFAULT_OPTIONS = /** @type {any} */ (options);
  };

const APPS = {
  chase: toolOf("chase", { id: "sots-extras-chase", classes: ["sots-pursuit-chase"], window: { title: "SOTS-EXTRAS.Pursuit.Chase", icon: "fa-solid fa-person-running" } }),
  race: toolOf("race", { id: "sots-extras-race", classes: ["sots-pursuit-racing"], window: { title: "SOTS-EXTRAS.Pursuit.Race", icon: "fa-solid fa-flag-checkered" } }),
};
const shown = (/** @type {"chase"|"race"} */ kind) => /** @type {PursuitApp|undefined} */ (/** @type {unknown} */ (foundry.applications.instances.get(`sots-extras-${kind}`)));

/**
 * Opens the tool: on the one under way, or for the GM to set one up.
 * @param {"chase"|"race"} kind
 * @param {{ask: import("./group-ask-math.mjs").Ask, title: string}|null} [beat] the beat's chase that fills it in; one being set up starts anew from it
 */
export async function openPursuit(kind, beat = null) {
  let app = shown(kind);
  if (beat ? !app?.draft : !app?.now && !app?.draft && pursuit()?.kind !== kind) {
    if (!gm()) return;
    if (pursuit()) {
      void ui.notifications?.info(t("OneAtATime"));
      return;
    }
    // the window of one just ended may still be closing, and would take the new one with it
    await app?.close();
    app = new APPS[kind]();
    app.setUp(beat);
  } else if (beat) app?.setUp(beat);
  app ??= new APPS[kind]();
  await app.render({ force: true });
}

/** @type {Set<string>} the kinds this seat was shown the one under way of */
const seen = new Set();

/** What is kept changed: the right window follows on every seat. */
function follow() {
  const c = pursuit();
  for (const kind of /** @type {const} */ (["chase", "race"])) {
    const app = shown(kind);
    // a seat that put it away keeps it so until the next one
    if (c?.kind === kind) {
      if (app || !seen.has(kind)) void (app ?? new APPS[kind]()).render({ force: true });
      seen.add(kind);
    } else {
      seen.delete(kind);
      if (app && !app.draft) void app.close();
    }
  }
}

export function registerPursuitApps() {
  const draw = foundry.utils.debounce(() => {
    for (const kind of /** @type {const} */ (["chase", "race"])) if (shown(kind)?.rendered) void shown(kind)?.render();
  }, SOON);
  Hooks.once("ready", () => {
    if (pursuit()) follow();
  });
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if (setting.key === `${MODULE_ID}.${SETTING}`) follow();
      else if (setting.key === `${MODULE_ID}.${FOE_SEEN}`) draw();
    });
  }
  // points spent on a sheet show here too, and who is gone
  for (const hook of ["updateActor", "deleteActor", "deleteToken", "updateItem", "createItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(/** @type {any} */ (hook), draw);
}
