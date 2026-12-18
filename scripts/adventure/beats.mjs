/**
 * A scene's beats: the numbered parts the book splits a scene into, each with
 * its heading, its clues and a note for the GM. The import fills them; the
 * scene's own settings list them for the GM to retitle, rewrite, add or
 * remove by hand, and the scene screen steps through them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { mergeBeats, withIds } from "./scene-flag.mjs";

/** @typedef {{id: string, title: string, clues: string[], note?: string}} Beat a beat as a Scene stores it: its stable id, its clues by key */

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Beat.${key}`, data) : game.i18n?.localize(`SOTS-EXTRAS.Beat.${key}`)) ?? key;

/**
 * A list as stored: an array, or the object a form's numbered names make of one.
 * @template T
 * @param {T[]|Record<string, T>|undefined|null} v
 * @returns {T[]}
 */
export const listOf = (v) => (Array.isArray(v) ? v : Object.entries(v ?? {}).sort(([a], [b]) => Number(a) - Number(b)).map(([, x]) => x));

/**
 * The beats a Scene's flag holds, typed.
 * @param {any} flag the scene's adventure flag
 * @returns {Beat[]}
 */
export const beatsOf = (flag) =>
  listOf(/** @type {any} */ (flag?.sections)).map((/** @type {any} */ x) => ({
    id: String(x?.id ?? ""),
    title: String(x?.title ?? ""),
    clues: (Array.isArray(x?.clues) ? x.clues : String(x?.clues ?? "").split(",")).map(String).filter(Boolean),
    note: String(x?.note ?? ""),
  }));

/**
 * One beat's row in the scene's settings.
 * @param {Beat} b
 * @param {number} i
 * @returns {string}
 */
function row(b, i) {
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s ?? ""));
  const at = `flags.${MODULE_ID}.adventure.sections.${i}`;
  return `<li class="sots-scene-beat">
    <div class="form-group"><label>${esc(t("Title", { n: String(i + 1) }))}</label><input type="text" name="${at}.title" value="${esc(b.title)}"><button type="button" class="icon fa-solid fa-trash" data-sots-beat="remove" aria-label="${esc(t("Remove"))}"></button></div>
    <div class="form-group stacked"><label>${esc(t("Note"))}</label><textarea name="${at}.note" rows="3">${esc(b.note ?? "")}</textarea></div>
    <input type="hidden" name="${at}.id" value="${esc(b.id)}">
  </li>`;
}

/**
 * Renumbers the rows' field names after one is added or removed, so the form saves the list in order.
 * @param {HTMLElement} list
 */
function renumber(list) {
  [...list.children].forEach((li, i) => {
    for (const f of li.querySelectorAll("[name]")) f.setAttribute("name", String(f.getAttribute("name")).replace(/\.sections\.\d+\./, `.sections.${i}.`));
    const label = li.querySelector(".form-group > label");
    if (label) label.textContent = t("Title", { n: String(i + 1) });
  });
}

/**
 * The scene's settings list its beats: each one's heading and note, with
 * buttons to add and remove one. Nothing is written until the settings are saved.
 * @param {any} app
 * @param {HTMLElement} element
 */
function beatFields(app, element) {
  const a = app.document?.getFlag(MODULE_ID, "adventure");
  if (!a || element.querySelector(".sots-scene-beats")) return;
  const set = document.createElement("fieldset");
  set.className = "sots-extras sots-scene-beats";
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s ?? ""));
  set.innerHTML = `<legend>${esc(t("Beats"))}</legend><p class="hint">${esc(t("Hint"))}</p>
    <ol class="sots-scene-beat-list">${beatsOf(a).map(row).join("")}</ol>
    <button type="button" data-sots-beat="add"><i class="fa-solid fa-plus"></i> ${esc(t("Add"))}</button>
    <input type="hidden" name="flags.${MODULE_ID}.adventure.beatsShown" value="1">`;
  const list = /** @type {HTMLElement} */ (set.querySelector("ol"));
  set.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-sots-beat]"));
    if (!button) return;
    if (button.dataset.sotsBeat === "add") list.insertAdjacentHTML("beforeend", row({ id: foundry.utils.randomID(), title: "", clues: [], note: "" }, list.children.length));
    else button.closest("li")?.remove();
    renumber(list);
    app.setPosition?.({ height: "auto" });
  });
  const fields = element.querySelector(".sots-scene-fields");
  if (fields) fields.after(set);
  else (element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form") ?? element).append(set);
}

/**
 * Keeps a Scene's beats a list at rest. The settings form sends them as
 * numbered fields with no clues; this turns them back into the whole list,
 * each beat's clues kept by its id, so a removed beat is gone rather than
 * merged back in and its clues join the beat before it.
 * @param {any} scene
 * @param {any} change
 */
function keepList(scene, change) {
  const a = change?.flags?.[MODULE_ID]?.adventure;
  if (!a || !("beatsShown" in a)) return;
  delete a.beatsShown;
  a.sections = mergeBeats(beatsOf(a), beatsOf(scene.getFlag(MODULE_ID, "adventure")));
}

/** Gives each beat of every adventure scene an id, once, on the GM's load. */
async function giveIds() {
  if (!game.user?.isGM) return;
  for (const scene of /** @type {any[]} */ (game.scenes?.contents ?? [])) {
    const a = scene.getFlag(MODULE_ID, "adventure");
    const beats = a ? beatsOf(a) : [];
    if (beats.some((b) => !b.id)) await scene.setFlag(MODULE_ID, "adventure.sections", withIds(beats, () => foundry.utils.randomID()));
  }
}

export function registerBeats() {
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => beatFields(app, element));
  Hooks.on("preUpdateScene", keepList);
  Hooks.once("ready", () => void giveIds());
}
