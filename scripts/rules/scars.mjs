/**
 * Places externalized Corruption scarred: the stage a scene stands at, kept
 * on the scene, set by the GM in its settings, on the screen's notes, or from
 * the card a sorcerer's outward spend posts. The worst spend sets the stage;
 * a smaller one changes nothing. What each stage does, how it heals and what
 * cleansing costs are the GM's table.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { getTable } from "./table-store.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Scar.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.max(0, Math.trunc(Number(v) || 0));
const stages = () => getTable("corruptionStages");

/** The stage a scene stands at, 0 for none. */
export const scarOf = (/** @type {any} */ scene) => int(scene?.getFlag(MODULE_ID, "scar"));

/**
 * The table's row for a stage, its last for a stage past it.
 * @param {number} n
 */
const rowOf = (n) => stages().filter((r) => int(String(r.stage).match(/\d+/)?.[0]) <= n).at(-1);

/**
 * A scene's scar as the GM's screen shows it; null while the stages are unset and the scene has none.
 * @param {any} scene
 */
export function scarView(scene) {
  const n = scarOf(scene);
  if (!scene || (!n && !stages().length)) return null;
  const row = n ? rowOf(n) : null;
  return { n, effect: String(row?.effect ?? ""), heals: String(row?.heals ?? ""), cleanse: String(row?.cleanse ?? "") };
}

/**
 * @param {any} scene
 * @param {number} n
 */
export const setScar = (scene, n) => (int(n) ? scene.setFlag(MODULE_ID, "scar", int(n)) : scene.unsetFlag(MODULE_ID, "scar"));

/**
 * The scene's settings carry its stage, so it is set by hand there too.
 * @param {any} app
 * @param {HTMLElement} element
 */
function scarField(app, element) {
  if (element.querySelector(".sots-scene-scar") || !scarView(app.document)) return;
  const group = document.createElement("div");
  group.className = "form-group sots-scene-scar";
  group.innerHTML = `<label>${esc(t("Stage"))}</label><div class="form-fields"><input type="number" name="flags.${MODULE_ID}.scar" min="0" step="1" value="${scarOf(app.document)}"></div>`;
  (element.querySelector('[data-tab="basics"]:not(a, button)') ?? element.querySelector("form") ?? element).append(group);
}

/**
 * The button the GM scars the place with, under a card that says a sorcerer let Corruption out.
 * @param {number} n
 */
export const scarButton = (n) => (stages().length ? `<button type="button" data-sots-scar="${n}">${esc(t("Mark", { n }))}</button>` : "");

/** @param {MouseEvent} event */
async function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-scar]");
  if (!(button instanceof HTMLButtonElement) || button.disabled || !game.user?.isGM) return;
  // the table's scene is Foundry's active one
  const scene = game.scenes?.active;
  if (!scene) return void ui.notifications?.warn(t("NoScene"));
  const [was, n] = [scarOf(scene), int(button.dataset.sotsScar)];
  if (n > was) await setScar(scene, n);
  ui.notifications?.info(t(n > was ? "Marked" : "Already", { name: scene.name, n: Math.max(n, was) }), { console: false });
}

export function registerScars() {
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => scarField(app, element));
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ _message, /** @type {HTMLElement} */ html) => {
    if (!game.user?.isGM) html.querySelector("[data-sots-scar]")?.remove();
  });
  Hooks.once("ready", () => document.body.addEventListener("click", (event) => void onClick(event)));
}
