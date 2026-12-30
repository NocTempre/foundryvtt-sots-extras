/** The way from a scene's own settings to its beats, on the stage. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { esc, words } from "../text.mjs";
import { editOnStage } from "../dashboard/dashboard.mjs";

const t = words("Beat");

/**
 * The scene's settings lead to its beats, which are changed on the stage alone.
 * @param {any} app
 * @param {HTMLElement} element
 */
function beatLink(app, element) {
  if (!game.user?.isGM || !app.document?.getFlag(MODULE_ID, "adventure") || element.querySelector(".sots-scene-beats")) return;
  const set = document.createElement("fieldset");
  set.className = "sots-extras sots-scene-beats";
  set.innerHTML = `<legend>${esc(t("Beats"))}</legend><button type="button"><i class="fa-solid fa-pen" inert></i> ${esc(t("OnStage"))}</button><p class="hint">${esc(t("Hint"))}</p>`;
  set.querySelector("button")?.addEventListener("click", () => {
    // what is typed in the settings waits there
    void app.minimize();
    void editOnStage(app.document);
  });
  const fields = element.querySelector(".sots-scene-fields");
  if (fields) fields.after(set);
  else (element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form") ?? element).append(set);
}

export function registerBeats() {
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    beatLink(app, element);
  });
}
