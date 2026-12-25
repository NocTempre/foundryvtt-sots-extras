/**
 * Draggable divider bars between a window's panes. A bar names what it sizes:
 *
 *   <div class="sots-divider" data-divider="import-list" data-target=".sots-importer-list"
 *        data-grow="end" data-min="120" data-max="480"></div>
 *
 * A template places one where two panes meet, or MOUNTS below places it in a
 * region a window marks with `data-sots-region`. Dragging the bar writes
 * `--sots-extras-<name>` in px on the window's root, and the stylesheet reads
 * that variable, with its own fallback, as the pane's width (or height, with
 * `data-axis="y"`). `data-grow="end"` grows the pane as the bar moves right or
 * down, `start` as it moves left or up. Arrow keys move a focused bar, and a
 * double click puts the pane back to the stylesheet's size. Sizes are kept per
 * user on their own machine, by the bar's name.
 */
import { MODULE_ID } from "./sheet/pack.mjs";
import { DRAWER, scaled } from "./window-size.mjs";

/** The least and the most a divider gives, in pixels, where it does not say. */
const LEAST = 80;
const MOST = 2000;

/** The client setting that holds each divider's size, in px, by name. */
export const PANES = "panes";

/** How far one press of an arrow key moves a bar, in px. */
const STEP = 16;

/**
 * Bars placed by code inside each element matching `within`: the scene screen's drawer.
 * @type {{within: string, cls: string, divider: string, target: string, grow: "end"|"start", min: number, max: number}[]}
 */
const MOUNTS = [
  { within: ".sots-screen-body", cls: "sots-divider-rail", divider: "screen-rail", target: '[data-sots-region="drawer"]', grow: "end", min: DRAWER.least, max: DRAWER.most },
];

/** @returns {any} */
const settings = () => game.settings;

/** @returns {Record<string, number>} */
const saved = () => settings()?.get(MODULE_ID, PANES) ?? {};

/**
 * Keeps a size inside a bar's bounds.
 * @param {number} size
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export const clampSize = (size, min, max) => Math.round(Math.min(Math.max(size, min), Math.max(min, max)));

/**
 * Writes a size on the window root, or clears it back to the stylesheet's.
 * @param {HTMLElement} root
 * @param {string} prop
 * @param {number|null} px
 */
function apply(root, prop, px) {
  if (px === null) root.style.removeProperty(prop);
  else root.style.setProperty(prop, `${px}px`);
}

/**
 * @param {string} name
 * @param {number|null} px
 */
async function keep(name, px) {
  const all = { ...saved() };
  if (px === null) Reflect.deleteProperty(all, name);
  else all[name] = px;
  await settings()?.set(MODULE_ID, PANES, all);
}

/**
 * Places the code-mounted bars a freshly rendered window lacks.
 * @param {HTMLElement} root
 */
function mount(root) {
  for (const m of MOUNTS) {
    for (const host of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(m.within))) {
      if (host.querySelector(`:scope > [data-divider="${m.divider}"]`)) continue;
      const bar = document.createElement("div");
      bar.className = `sots-divider ${m.cls}`;
      Object.assign(bar.dataset, { divider: m.divider, target: m.target, grow: m.grow, min: String(m.min), max: String(m.max) });
      host.prepend(bar);
    }
  }
}

/**
 * Wires every bar in a freshly rendered window and restores the kept sizes.
 * @param {HTMLElement} root the window's element
 */
export function bindDividers(root) {
  mount(root);
  root.style.setProperty(`--${MODULE_ID}-drawer`, `${scaled(DRAWER.opens)}px`);
  const sizes = saved();
  const tip = game.i18n?.localize("SOTS-EXTRAS.Divider.Tip") ?? "";
  for (const bar of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll("[data-divider]"))) {
    const name = String(bar.dataset.divider);
    const prop = `--${MODULE_ID}-${name}`;
    const y = bar.dataset.axis === "y";
    const sign = bar.dataset.grow === "start" ? -1 : 1;
    const min = Number(bar.dataset.min ?? LEAST);
    const max = Number(bar.dataset.max ?? MOST);
    if (sizes[name]) apply(root, prop, sizes[name]);
    if (bar.dataset.bound) continue;
    bar.dataset.bound = "1";
    bar.setAttribute("role", "separator");
    bar.setAttribute("tabindex", "0");
    bar.setAttribute("aria-orientation", y ? "horizontal" : "vertical");
    bar.setAttribute("aria-label", tip);
    bar.dataset.tooltip = tip;

    /** @returns {HTMLElement|null} the pane the bar sizes, the first one showing */
    const target = () => [.../** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(String(bar.dataset.target)))].find((el) => el.offsetWidth || el.offsetHeight) ?? null;
    /** @returns {number} the pane's size now, in layout px */
    const sizeNow = () => {
      const el = target();
      if (el) return y ? el.offsetHeight : el.offsetWidth;
      return 0;
    };

    bar.addEventListener("pointerdown", (event) => {
      const el = target();
      if (event.button !== 0 || !el) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = el.getBoundingClientRect();
      // a window may be drawn scaled: the pointer moves in screen px, the size is written in layout px
      const scale = (y ? rect.height / (el.offsetHeight || 1) : rect.width / (el.offsetWidth || 1)) || 1;
      const from = y ? event.clientY : event.clientX;
      const start = sizeNow();
      let px = start;
      bar.setPointerCapture(event.pointerId);
      bar.classList.add("is-dragging");
      const move = (/** @type {PointerEvent} */ e) => {
        px = clampSize(start + (sign * ((y ? e.clientY : e.clientX) - from)) / scale, min, max);
        apply(root, prop, px);
      };
      const end = () => {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", end);
        bar.removeEventListener("pointercancel", end);
        bar.classList.remove("is-dragging");
        if (px !== start) void keep(name, px);
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", end);
      bar.addEventListener("pointercancel", end);
    });

    bar.addEventListener("keydown", (event) => {
      const back = y ? "ArrowUp" : "ArrowLeft";
      const on = y ? "ArrowDown" : "ArrowRight";
      if (event.key !== back && event.key !== on) return;
      event.preventDefault();
      const px = clampSize(sizeNow() + sign * (event.key === on ? STEP : -STEP), min, max);
      apply(root, prop, px);
      void keep(name, px);
    });

    bar.addEventListener("dblclick", (event) => {
      event.preventDefault();
      apply(root, prop, null);
      void keep(name, null);
    });
  }
}

/** Registers the kept sizes and wires the bars in every window of this module. */
export function registerDividers() {
  Hooks.once("init", () => {
    settings()?.register(MODULE_ID, PANES, { scope: "client", config: false, type: Object, default: {} });
  });
  Hooks.on("renderApplicationV2", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    if (app.options?.classes?.includes(MODULE_ID)) bindDividers(element);
  });
}
