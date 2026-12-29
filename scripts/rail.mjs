/**
 * The module's groups in Foundry's scene controls: tools in clusters, with a
 * gap before each cluster but the first, so that a column is read in parts.
 */
import { MODULE_ID } from "./sheet/pack.mjs";
import { closestTo } from "./find.mjs";

/** @typedef {{name: string, title: string, icon: string, [key: string]: any}} Tool */

/**
 * The tools a gap stands before, by their group.
 * @type {Map<string, Set<string>>}
 */
const gaps = new Map();

/** The tool that stands picked in a group of nothing but toggles and buttons. */
export const POINTER = "pointer";

/**
 * Foundry lets a seat select tokens only under a tool that says so, and no
 * toggle or button is ever the one picked. A tool it is told not to show is
 * dropped, so this one is hidden as the controls are drawn.
 */
export const pointer = { name: POINTER, title: "", icon: "", interaction: true, control: true };

/**
 * A group's tools for Foundry, in the order given.
 * @param {string} group
 * @param {Tool[][]} clusters
 * @returns {Record<string, Tool>}
 */
export function toolsOf(group, clusters) {
  const full = clusters.filter((c) => c.length);
  gaps.set(group, new Set(full.slice(1).map(([first]) => first.name).filter((name) => name !== POINTER)));
  return Object.fromEntries(full.flat().map((tool, order) => [tool.name, { ...tool, order }]));
}

/** The group last pressed in the scene controls. */
let pressed = "";

/** The module's group last pressed, to go back to once Foundry has drawn the canvas again; none if another was pressed since. */
export const groupPressed = () => (gaps.has(pressed) ? pressed : undefined);

export function registerRail() {
  Hooks.on("renderSceneControls", (/** @type {any} */ rail, /** @type {HTMLElement} */ element, /** @type {unknown} */ _context, /** @type {any} */ options) => {
    if (options?.isFirstRender) {
      element.addEventListener("click", (event) => {
        pressed = closestTo(event.target, "button[data-control]")?.dataset.control ?? pressed;
      });
    }
    const before = gaps.get(rail.control?.name);
    for (const button of /** @type {NodeListOf<HTMLElement>} */ (element.querySelectorAll("button[data-tool]"))) {
      const place = closestTo(button, "li") ?? button;
      const name = button.dataset.tool ?? "";
      const marks = { "sots-rail-gap": Boolean(before?.has(name)), "sots-rail-hidden": Boolean(before) && name === POINTER };
      place.classList.toggle(MODULE_ID, Object.values(marks).includes(true));
      for (const [cls, on] of Object.entries(marks)) place.classList.toggle(cls, on);
    }
  });
}
