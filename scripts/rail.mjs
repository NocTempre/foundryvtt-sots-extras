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

/**
 * A group's tools for Foundry, in the order given.
 * @param {string} group
 * @param {Tool[][]} clusters
 * @returns {Record<string, Tool>}
 */
export function toolsOf(group, clusters) {
  const full = clusters.filter((c) => c.length);
  gaps.set(group, new Set(full.slice(1).map(([first]) => first.name)));
  return Object.fromEntries(full.flat().map((tool, order) => [tool.name, { ...tool, order }]));
}

export function registerRail() {
  Hooks.on("renderSceneControls", (/** @type {any} */ rail, /** @type {HTMLElement} */ element) => {
    const before = gaps.get(rail.control?.name);
    for (const button of /** @type {NodeListOf<HTMLElement>} */ (element.querySelectorAll("button[data-tool]"))) {
      const place = closestTo(button, "li") ?? button;
      for (const cls of [MODULE_ID, "sots-rail-gap"]) place.classList.toggle(cls, Boolean(before?.has(button.dataset.tool ?? "")));
    }
  });
}
