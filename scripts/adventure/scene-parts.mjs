/**
 * The controls an adventure scene is edited with, as HTML: the same ones in
 * the Scene's own settings and in the scene window, so every value the
 * import sets has a control the GM can set by hand. Each control names the
 * flag path it writes; a list control writes a list of scene numbers.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { montageSelect } from "./montage-pick.mjs";
import { esc, words } from "../text.mjs";

/** Where a control writes in the Scene's flags. */
export const FLAG = `flags.${MODULE_ID}.adventure`;

const t = words("Scene");

/**
 * The scene's number: the key its clues, the dashboard and other scenes'
 * links use. Shown, never edited here: changing it would orphan all of them.
 * @param {number} n
 */
export const numberHtml = (n) => `<div class="form-group sots-scene-number">
  <label>${esc(t("Number"))}</label>
  <div class="form-fields"><input type="text" value="${esc(n)}" readonly aria-label="${esc(t("Number"))}"><button type="button" data-sots-copy="${esc(n)}" data-tooltip="${esc(t("Copy"))}" aria-label="${esc(t("Copy"))}"><i class="fa-solid fa-copy"></i></button></div>
  <p class="hint">${esc(t("NumberHint"))}</p>
</div>`;

/**
 * The scene's type: any name, with the adventure's types offered.
 * @param {string} kind
 * @param {string[]} kinds the types the adventure's scenes use
 * @param {string} id a page-unique id for the offered list
 */
export const kindHtml = (kind, kinds, id) => `<div class="form-group">
  <label>${esc(t("Kind"))}</label>
  <div class="form-fields"><input type="text" name="${FLAG}.kind" value="${esc(kind)}" list="${esc(id)}" placeholder="${esc(t("KindNone"))}"></div>
  <datalist id="${esc(id)}">${kinds.map((k) => `<option value="${esc(k)}"></option>`).join("")}</datalist>
</div>`;

/**
 * What starts a scene no lead goes to: a time, a thing the heroes did, a lull.
 * @param {string} starts
 */
export const startsHtml = (starts) => `<div class="form-group"><label>${esc(t("Starts"))}</label><div class="form-fields"><input type="text" name="${FLAG}.starts" value="${esc(starts)}"></div><p class="hint">${esc(t("StartsHint"))}</p></div>`;

/**
 * The kind of montage the whole scene is told as, or none.
 * @param {string} now
 */
export const montageHtml = (now) => `<div class="form-group"><label>${esc(t("Montage"))}</label><div class="form-fields">${montageSelect(`${FLAG}.montage`, now)}</div></div>`;

/**
 * The scenes this one leads to and comes from, each a box to tick.
 * @param {{outs: number[], ins: number[]}} a
 * @param {{n: number, title: string}[]} others the adventure's other scenes
 */
export function linksHtml(a, others) {
  const list = (/** @type {"outs"|"ins"} */ k) => {
    const on = new Set(a[k]);
    const boxes = others.map((s) => `<option value="${s.n}" ${on.has(s.n) ? "selected" : ""}>${esc(s.n)}. ${esc(s.title)}</option>`).join("");
    return `<div class="form-group stacked sots-scene-links"><label>${esc(t(k === "outs" ? "Outs" : "Ins"))}</label><multi-checkbox name="${FLAG}.${k}">${boxes}</multi-checkbox></div>`;
  };
  return `${list("outs")}${list("ins")}<p class="hint">${esc(t(others.length ? "LinksHint" : "LinksNone"))}</p>`;
}

/**
 * The clues found in the scene; with the pen on, a drop target for more of them.
 * @param {{uuid: string, name: string, tag?: string}[]} rows
 * @param {boolean} pen
 */
export const listHtml = (rows, pen) => `<div class="sots-scene-list" ${pen ? 'data-sots-drop="clues"' : ""}>
  <h4>${esc(t("List.clues"))}</h4>
  <ul>${rows.map((r) => `<li data-uuid="${esc(r.uuid)}"><a data-sots-open="${esc(r.uuid)}">${esc(r.name)}</a>${r.tag ? `<small>${esc(r.tag)}</small>` : ""}${pen ? `<button type="button" data-sots-remove data-uuid="${esc(r.uuid)}" data-tooltip="${esc(t("Remove"))}" aria-label="${esc(t("Remove"))}"><i class="fa-solid fa-xmark"></i></button>` : ""}</li>`).join("")}</ul>
  ${pen ? `<p class="hint">${esc(t("Drop.clues"))}</p>` : ""}
</div>`;

/**
 * A scene not yet in an adventure: pick one to add it to.
 * @param {{id: string, name: string}[]} journals the adventures
 */
export const adoptHtml = (journals) => `<fieldset class="sots-extras sots-scene-adopt">
  <legend>${esc(t("Adventure"))}</legend>
  <div class="form-group"><label>${esc(t("Adopt"))}</label><div class="form-fields"><select data-sots-adopt><option value=""></option>${journals.map((j) => `<option value="${esc(j.id)}">${esc(j.name)}</option>`).join("")}</select></div>
  <p class="hint">${esc(t("AdoptHint"))}</p></div>
</fieldset>`;
