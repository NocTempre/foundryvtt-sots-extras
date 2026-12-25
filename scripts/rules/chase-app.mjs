/**
 * Opens the Chase window: for the GM to set one up, from the scene or from
 * what a beat keeps of its chase, and on every seat once it runs.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { SETTING, pursuit } from "./chase.mjs";
import { gm } from "./chase-draw.mjs";
import { PursuitApp } from "./chase-window.mjs";
import { FOE_SEEN } from "./sees.mjs";
import { SOON } from "../soon.mjs";
import { words } from "../text.mjs";

const t = words("Pursuit");

const shown = () => /** @type {PursuitApp|undefined} */ (/** @type {unknown} */ (foundry.applications.instances.get(`${MODULE_ID}-chase`)));

/**
 * Opens it: on the one under way, or for the GM to set one up.
 * @param {import("./chase-window.mjs").Beat|null} [beat] the beat whose chase it is; one being set up starts anew from it
 */
export async function openPursuit(beat = null) {
  let app = shown();
  if (beat ? !app?.draft : !app?.draft && !pursuit()) {
    if (!gm()) return;
    if (pursuit() || busy()) {
      void ui.notifications?.info(t("OneAtATime"));
      return;
    }
    // the window of one just ended may still be closing, and would take the new one with it
    await app?.close();
    app = new PursuitApp();
    app.setUp(beat);
  } else if (beat) app?.setUp(beat);
  app ??= new PursuitApp();
  await app.render({ force: true });
}

/** Whether a contest is under way, which is kept in the same place. */
const busy = () => Boolean(/** @type {any} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (SETTING)))?.rows);

/** Whether this seat was shown the one under way. */
let seen = false;

/** What is kept changed: the window follows on every seat. */
function follow() {
  const app = shown();
  if (pursuit()) {
    // a seat that put it away keeps it so until the next one
    if (app || !seen) void (app ?? new PursuitApp()).render({ force: true });
    seen = true;
    return;
  }
  seen = false;
  if (app && !app.draft) void app.close();
}

export function registerPursuitApps() {
  const draw = foundry.utils.debounce(() => {
    if (shown()?.rendered) void shown()?.render();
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
