/**
 * A scene's two names. The GM reads the printed one, the Scene's own name;
 * the players read its navigation name, Foundry's own field, which gives
 * nothing away: "Scene 3" until the GM types another. Every place that names
 * a scene to a seat asks here.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { isTitle } from "./scene-flag.mjs";
import { words } from "../text.mjs";

const t = words("Scene");

/** What a Scene of an adventure holds; undefined for any other. */
export const flagOf = (/** @type {any} */ scene) => scene?.getFlag(MODULE_ID, "adventure");

/** @param {unknown} n a scene's number in its adventure */
const numbered = (n) => t("NewName", { n: String(n) });

/**
 * A scene as the players may read it. The title scene is the adventure's own
 * name, and a Scene of no adventure is Foundry's to name.
 * @param {any} scene
 * @returns {string}
 */
export function playerName(scene) {
  if (!scene) return "";
  const a = flagOf(scene);
  return String(scene.navName || (a && !isTitle(a) ? numbered(a.n) : scene.name));
}

/**
 * A scene as this seat may read it.
 * @param {any} scene
 * @returns {string}
 */
export const seatName = (scene) => (game.user?.isGM ? String(scene?.name ?? "") : playerName(scene));

/**
 * The navigation name an adventure's scene is to be given: its number, when
 * the GM left it blank or it still says the number it had.
 * @param {any} scene
 * @param {any} [change]
 * @returns {string|null} null when the name it has stands
 */
function owedName(scene, change = {}) {
  const was = flagOf(scene);
  const a = { ...was, ...change.flags?.[MODULE_ID]?.adventure };
  if (a.n === undefined || isTitle(a)) return null;
  const has = String(change.navName ?? scene.navName ?? "").trim();
  const want = numbered(a.n);
  return has !== want && (!has || (was && has === numbered(was.n))) ? want : null;
}

/** The GM's scene navigation reads the printed names; the tooltip says what the players see. */
function nameForGm(/** @type {HTMLElement} */ element) {
  if (!game.user?.isGM) return;
  // a scene's levels are rows of their own, with names of their own
  for (const li of element.querySelectorAll("li.scene[data-scene-id]")) {
    const scene = game.scenes?.get(String(li.getAttribute("data-scene-id")));
    const name = li.querySelector(":scope > .ellipsis");
    if (!name || !flagOf(scene)) continue;
    name.textContent = String(scene?.name);
    li.setAttribute("data-tooltip", "");
    li.setAttribute("aria-label", t("PlayersSee", { name: playerName(scene) }));
  }
}

/** Names the scenes of a world from before they had both names. */
async function nameAll() {
  if (!game.users?.activeGM?.isSelf) return;
  const updates = (game.scenes?.contents ?? []).map((s) => ({ _id: s.id, navName: owedName(s) })).filter((u) => u.navName);
  if (updates.length) await /** @type {any} */ (foundry.documents.Scene).updateDocuments(updates);
}

export function registerSceneNames() {
  Hooks.on("preCreateScene", (/** @type {any} */ scene) => {
    const navName = owedName(scene);
    if (navName) scene.updateSource({ navName });
  });
  Hooks.on("preUpdateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    const navName = owedName(scene, change);
    if (navName) change.navName = navName;
  });
  Hooks.on("renderSceneNavigation", (/** @type {any} */ _app, /** @type {HTMLElement} */ element) => {
    nameForGm(element);
  });
  Hooks.once("ready", () => {
    void nameAll();
  });
}
