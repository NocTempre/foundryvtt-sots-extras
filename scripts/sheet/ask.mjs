/**
 * Asks for the numbers a roll goes by: from its window, or as they are filled in.
 */
import { followBuy } from "./buy.mjs";
import { showFor } from "./board-parts.mjs";
import { followSaves } from "./board-save.mjs";
import { esc } from "../text.mjs";
import { pairTrack, refresh, standsFor } from "./board-follow.mjs";

const { DialogV2 } = foundry.applications.api;

/**
 * @param {string} label
 * @param {string} name
 * @param {string|number} value
 * @param {Record<string, string|number>} [attrs]
 */
export const field = (label, name, value, attrs = {}) =>
  `<div class="form-group"><label>${esc(label)}</label><input name="${name}" value="${esc(String(value))}" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(String(v))}"`).join(" ")}></div>`;

/**
 * The numbers a roll goes by: as filled in, or as the roller leaves them in the window; null when that is closed.
 * @param {string} title
 * @param {string} content
 * @param {string} ok
 * @param {Record<string, string|undefined>} [others] other ways out of the dialog, each answered as `{<its key>: "true"}`
 * @param {{board?: boolean, typed?: Record<string, string>, menu?: any[], savers?: (got: Record<string, any>) => import("./board-save.mjs").Saver[], cls?: string, follow?: (form: HTMLFormElement) => void, many?: string[], width?: number}} [how] cls: a class of its own; follow: keeps its fields in step; many: fields with several answers, each given as a list; board: whether to open the window; typed: fields filled in as if by hand, so what follows from them follows; menu: what else the window's own menu offers; savers: what "Save changes" would save as the window stands, and whether it has that button
 * @returns {Promise<Partial<Record<string, string>>|null>}
 */
export async function ask(title, content, ok, others = {}, { board: asBoard = true, typed = {}, menu = [], savers, cls = "", follow, many = [], width } = {}) {
  const answers = (/** @type {HTMLFormElement} */ form) => {
    const data = new FormData(form);
    return { ...Object.fromEntries(data.entries()), ...Object.fromEntries(many.map((k) => [k, data.getAll(k).map(String)])) };
  };
  if (!asBoard) {
    // the same form, read as it would open
    const form = document.createElement("form");
    form.innerHTML = content;
    const track = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=track]"));
    for (const [name, value] of Object.entries(typed)) {
      const el = /** @type {HTMLInputElement|HTMLSelectElement|null} */ (form.querySelector(`[name="${name}"]`));
      if (el) el.value = value;
    }
    if (track) pairTrack(track);
    return /** @type {any} */ (answers(form));
  }
  const found = (/** @type {Event} */ _event, /** @type {any} */ button) => answers(button.form);
  const buttons = [{ action: "ok", label: ok, default: true, callback: found }];
  for (const [action, label] of Object.entries(others)) if (label) buttons.push({ action, label, default: false, callback: (event, button) => ({ ...found(event, button), [action]: "true" }) });
  // saves what has a home of its own, and rolls nothing
  if (savers) buttons.push({ action: "save", label: game.i18n?.localize("SOTS-EXTRAS.Save.Button") ?? "", default: false, callback: (event, button) => ({ ...found(event, button), save: "true" }) });
  /** @type {any} */
  let open = null;
  const result = await DialogV2.wait(/** @type {any} */ ({
    // what its menu changes is what the window was filled in from: it closes, to be opened anew
    window: { title, controls: menu.map((m) => ({ ...m, onClick: () => {
      void open?.close();
      m.onClick();
    } })) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", ...(cls ? [cls] : [])],
    ...(width ? { position: { width } } : {}),
    content,
    buttons,
    rejectClose: false,
    render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => {
      open = dialog;
      const track = dialog.element.querySelector("select[name=track]");
      if (track) pairTrack(track);
      const form = dialog.element.querySelector("form");
      if (form) refresh(form);
      if (form) follow?.(form);
      if (form) followBuy(form);
      form?.querySelector(".sots-sum:has([name=difficulty]) .sots-sum-pieces")?.setAttribute("data-from", standsFor(form)?.html ?? "");
      if (form && savers) followSaves(form, savers);
      for (const [name, value] of Object.entries(typed)) {
        const el = /** @type {HTMLInputElement|HTMLSelectElement|null} */ (dialog.element.querySelector(`[name="${name}"]`));
        if (!el) continue;
        el.value = value;
        showFor(el);
        for (const kind of ["input", "change"]) el.dispatchEvent(new Event(kind, { bubbles: true }));
      }
    },
  }));
  return /** @type {any} */ (result) ?? null;
}
