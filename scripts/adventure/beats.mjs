/**
 * A scene's beats: the parts it is played in, a step of its story or a room on
 * its map alike. Each may have a heading, clues, a note for the GM, tests, a
 * montage, things in it and a spot on the map, and paths may join them. The
 * import fills them, and the GM changes them on the scene screen, which goes
 * through them; the scene's own settings lead there.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { montagePick, partsFrom } from "./montage-math.mjs";
import { isMarked, withEndings } from "./scene-flag.mjs";
import { spot, waysFrom } from "./ways.mjs";
import { asksFrom } from "../rules/group-ask-math.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {{id: string, title: string, clues: string[], note?: string, n?: string, holds?: string[], spot?: {x: number, y: number}, place?: boolean, montage?: string, montageParts?: import("./montage-math.mjs").Part[], asks?: import("../rules/group-ask-math.mjs").Ask[], either?: boolean, out?: boolean}} Beat a beat as a Scene stores it: its stable id, its clues by key, whether it is a place gone to in any order or a montage; n: its key on the map; holds: what is in it, by uuid; spot: where on the picture it stands, in percent; asks: what it asks of the heroes; either: it happens in place of the beat before it, or that one does; out: of those, it is not the one that happens */

const t = words("Beat");

/**
 * A list as stored: an array, or the object a form's numbered names make of one.
 * @template T
 * @param {T[]|Record<string, T>|undefined|null} v
 * @returns {T[]}
 */
export const listOf = (v) => (Array.isArray(v) ? v : Object.entries(v ?? {}).sort(([a], [b]) => Number(a) - Number(b)).map(([, x]) => x));

/**
 * Those of a beat's marks that are set, as a form or an import stored them.
 * @template {string} K
 * @param {Record<K, unknown>} marks
 * @returns {Partial<Record<K, true>>}
 */
const marksOf = (marks) => /** @type {any} */ (Object.fromEntries(Object.entries(marks).filter(([, v]) => isMarked(v)).map(([k]) => [k, true])));

/** The kind of montage a beat is told as, and the parts of its own, where it has them. */
function montageOf(/** @type {any} */ x) {
  const [montage, montageParts] = [montagePick(x?.montage), partsFrom(x?.montageParts)];
  return { ...(montage ? { montage } : {}), ...(montageParts.length ? { montageParts } : {}) };
}

/** Where a beat stands on the map, and what is in it, where it has them. */
function whereOf(/** @type {any} */ x) {
  const [n, holds] = [String(x?.n ?? "").trim(), [...new Set(listOf(x?.holds).map(String).filter(Boolean))]];
  return { ...(n ? { n } : {}), ...(holds.length ? { holds } : {}), ...(x?.spot ? { spot: { x: spot(x.spot.x), y: spot(x.spot.y) } } : {}) };
}

/**
 * The beats a Scene's flag holds, typed.
 * @param {any} flag the scene's adventure flag
 * @returns {Beat[]}
 */
export const beatsOf = (flag) =>
  withEndings(listOf(/** @type {any} */ (flag?.sections)).map((/** @type {any} */ x, /** @type {number} */ i) => ({
    id: String(x?.id ?? ""),
    title: String(x?.title ?? ""),
    clues: (Array.isArray(x?.clues) ? x.clues : String(x?.clues ?? "").split(",")).map(String).filter(Boolean),
    note: String(x?.note ?? ""),
    ...marksOf({ place: x?.place, either: i > 0 && x?.either, out: x?.out }),
    ...montageOf(x),
    ...whereOf(x),
    ...(asksFrom(x?.asks).length ? { asks: asksFrom(x.asks) } : {}),
  })));

/** The paths between a scene's beats. */
export const waysIn = (/** @type {any} */ flag) => waysFrom(flag?.ways, beatsOf(flag));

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
    void import("../dashboard/dashboard.mjs").then(({ editOnStage }) => editOnStage(app.document));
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

/**
 * Numbers the names of a list's fields by their place, so the form saves them in order.
 * @param {HTMLElement} list
 * @param {string} key the list's name in them
 */
export function inPlace(list, key) {
  [...list.children].forEach((li, i) => {
    for (const f of li.querySelectorAll("[name]")) f.setAttribute("name", String(f.getAttribute("name")).replace(new RegExp(`\\.${key}\\.\\d+\\.`, "u"), `.${key}.${i}.`));
  });
}
