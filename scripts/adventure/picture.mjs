/**
 * A scene's picture: an image the GM picks for a story Scene, with clue spots
 * boxed on it. The scene's own settings edit it (a box is drawn by dragging on
 * the picture, then tied to one of the scene's clues), and the scene screen's
 * Map shows it: every spot to the GM, a spot to the players once its clue is found.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE, abilityName, clueName, clueOf } from "./clue.mjs";
import { beatsOf, listOf } from "./beats.mjs";
import { boxIn, spot } from "./room-math.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {{clue: string, x: number, y: number, w: number, h: number}} Spot a box on the picture, in percent of its width and height */
/** @typedef {{src: string, spots: Spot[]}} Picture */
/** @typedef {Spot & {label: string, found: boolean}} SpotView */

const t = words("Picture");

/**
 * A Scene's picture as stored, its spots a list.
 * @param {any} scene
 * @returns {Picture|null}
 */
export function pictureOf(scene) {
  const p = scene?.getFlag?.(MODULE_ID, "picture");
  if (!p?.src) return null;
  return { src: String(p.src), spots: listOf(/** @type {any} */ (p.spots)).filter((s) => s?.clue).map((s) => ({ clue: String(s.clue), ...boxIn(s) })) };
}

/**
 * The scene's clues by key, each named as its item is.
 * @param {any} scene
 * @returns {Map<string, string>}
 */
function cluesOf(scene) {
  const keys = new Set(beatsOf(scene?.getFlag(MODULE_ID, "adventure") ?? {}).flatMap((b) => b.clues));
  /** @type {Map<string, string>} */
  const named = new Map();
  for (const item of /** @type {any[]} */ (game.items?.contents ?? [])) {
    const key = String(item.system?.key || item.id);
    if (item.type === CLUE && keys.has(key)) named.set(key, clueName(clueOf(item), abilityName));
  }
  return named;
}

/**
 * What the Map draws of a Scene's picture: every spot for the GM, only the found ones for a player.
 * @param {any} scene
 * @param {Record<string, unknown>} found the table's found clues, by key
 * @param {boolean} gm
 * @returns {{src: string, spots: SpotView[]}|null}
 */
export function pictureView(scene, found, gm) {
  const p = pictureOf(scene);
  if (!p) return null;
  const named = cluesOf(scene);
  const spots = p.spots.map((s) => ({ ...s, label: named.get(s.clue) ?? s.clue, found: Boolean(found[s.clue]) }));
  return { src: p.src, spots: gm ? spots : spots.filter((s) => s.found) };
}

/** A spot's numbers, in the order its row has them. */
const SIDES = /** @type {const} */ (["x", "y", "w", "h"]);

/**
 * One spot's row in the settings: its clue and its box.
 * @param {Spot} s
 * @param {number} i
 * @param {Map<string, string>} clues
 */
const row = (s, i, clues) => {
  const name = (/** @type {string} */ k) => `flags.${MODULE_ID}.picture.spots.${i}.${k}`;
  const box = SIDES.map((k) => `<input type="number" step="0.1" min="0" max="100" name="${name(k)}" value="${s[k]}" aria-label="${esc(t(`Box.${k}`))}">`).join("");
  return `<li class="sots-scene-spot"><select name="${name("clue")}" aria-label="${esc(t("Clue"))}">${[...clues].map(([k, label]) => `<option value="${esc(k)}" ${k === s.clue ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>${box}<button type="button" data-sots-spot="remove" aria-label="${esc(t("Remove"))}"><i class="fa-solid fa-trash"></i></button></li>`;
};

/**
 * The scene's settings carry its picture: the image, a preview where a drag draws a new spot, and the spots' rows.
 * Nothing is written until the settings are saved.
 * @param {any} app
 * @param {HTMLElement} element
 */
function pictureFields(app, element) {
  const scene = app.document;
  if (!scene?.getFlag(MODULE_ID, "adventure") || element.querySelector(".sots-scene-picture")) return;
  const clues = cluesOf(scene);
  const p = pictureOf(scene) ?? { src: String(scene.getFlag(MODULE_ID, "picture")?.src ?? ""), spots: [] };
  const set = document.createElement("fieldset");
  set.className = "sots-extras sots-scene-picture";
  set.innerHTML = `<legend>${esc(t("Legend"))}</legend><p class="hint">${esc(t("Hint"))}</p>
    <div class="form-group"><label>${esc(t("Image"))}</label><div class="form-fields"><input type="text" name="flags.${MODULE_ID}.picture.src" value="${esc(p.src)}"><button type="button" data-sots-spot="browse" aria-label="${esc(t("Browse"))}"><i class="fa-solid fa-file-import"></i></button></div></div>
    <div class="sots-scene-picture-preview" ${p.src ? "" : "hidden"}><img src="${esc(p.src)}" alt=""><div class="sots-scene-picture-boxes"></div></div>
    <div class="sots-scene-spot sots-scene-spot-heads" aria-hidden="true"><span>${esc(t("Clue"))}</span>${SIDES.map((k) => `<span>${esc(t(`Heads.${k}`))}</span>`).join("")}</div>
    <ol class="sots-scene-spot-list">${p.spots.map((s, i) => row(s, i, clues)).join("")}</ol>
    <input type="hidden" name="flags.${MODULE_ID}.picture.spotsShown" value="1">`;
  const list = /** @type {HTMLElement} */ (set.querySelector("ol"));
  const heads = /** @type {HTMLElement} */ (set.querySelector(".sots-scene-spot-heads"));
  const src = /** @type {HTMLInputElement} */ (set.querySelector(`input[name="flags.${MODULE_ID}.picture.src"]`));
  const preview = /** @type {HTMLElement} */ (set.querySelector(".sots-scene-picture-preview"));
  const img = /** @type {HTMLImageElement} */ (preview.querySelector("img"));
  const boxes = /** @type {HTMLElement} */ (preview.querySelector(".sots-scene-picture-boxes"));
  // the boxes on the preview follow the rows' numbers; rows are renumbered so the form sends a plain list
  const redraw = () => {
    [...list.children].forEach((li, i) => {
      for (const field of li.querySelectorAll("[name]")) field.setAttribute("name", String(field.getAttribute("name")).replace(/spots\.\d+\./u, `spots.${i}.`));
    });
    heads.hidden = !list.children.length;
    boxes.innerHTML = [...list.children]
      .map((li, i) => {
        const { x, y, w, h } = boxIn(Object.fromEntries(SIDES.map((k) => [k, /** @type {HTMLInputElement} */ (li.querySelector(`[name$=".${k}"]`)).value])));
        return `<span style="left:${x}%;top:${y}%;width:${w}%;height:${h}%">${i + 1}</span>`;
      })
      .join("");
  };
  const show = () => {
    img.src = src.value;
    preview.hidden = !src.value;
    app.setPosition?.({ height: "auto" });
  };
  src.addEventListener("change", show);
  list.addEventListener("input", redraw);
  set.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-sots-spot]"));
    if (!button) return;
    if (button.dataset.sotsSpot === "browse") {
      const FilePicker = /** @type {any} */ (foundry.applications.apps.FilePicker).implementation;
      void new FilePicker({ type: "image", current: src.value, callback: (/** @type {string} */ path) => {
        src.value = path;
        show();
      } }).render(true);
      return;
    }
    button.closest("li")?.remove();
    redraw();
    app.setPosition?.({ height: "auto" });
  });
  // a drag across the preview draws a new spot, tied to the scene's first clue until another is picked
  preview.addEventListener("pointerdown", (event) => {
    if (!clues.size) return ui.notifications?.warn(t("NoClues"), { console: false });
    const r = preview.getBoundingClientRect();
    const at = (/** @type {PointerEvent} */ e) => ({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    const from = at(event);
    preview.setPointerCapture(event.pointerId);
    const up = (/** @type {PointerEvent} */ e) => {
      preview.removeEventListener("pointerup", up);
      const to = at(e);
      const s = { clue: [...clues.keys()][0], x: spot(Math.min(from.x, to.x)), y: spot(Math.min(from.y, to.y)), w: spot(Math.abs(to.x - from.x)), h: spot(Math.abs(to.y - from.y)) };
      if (s.w < 1 || s.h < 1) return;
      list.insertAdjacentHTML("beforeend", row(s, list.children.length, clues));
      redraw();
      app.setPosition?.({ height: "auto" });
    };
    preview.addEventListener("pointerup", up);

    return undefined;
  });
  redraw();
  const after = element.querySelector(".sots-scene-beats") ?? element.querySelector(".sots-scene-fields");
  if (after) after.after(set);
  else (element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form") ?? element).append(set);
}

/**
 * Keeps a Scene's spots a list at rest, so a removed spot is gone rather than merged back in.
 * @param {any} scene
 * @param {any} change
 */
function keepSpots(scene, change) {
  const p = change?.flags?.[MODULE_ID]?.picture;
  if (!p || !("spotsShown" in p)) return;
  delete p.spotsShown;
  p.spots = listOf(p.spots).filter((/** @type {any} */ s) => s?.clue).map((/** @type {any} */ s) => ({ ...s, ...boxIn(s) }));
  // a Scene saved without ever having a picture keeps no empty one
  if (!p.src && !p.spots.length && !scene.getFlag(MODULE_ID, "picture")) delete change.flags[MODULE_ID].picture;
}

/** Hooks the picture into each adventure Scene's settings. */
export function registerPicture() {
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    pictureFields(app, element);
  });
  Hooks.on("preUpdateScene", keepSpots);
}
