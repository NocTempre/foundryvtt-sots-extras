/**
 * The frame around a hero's sheet follows the viewed scene's mood. A mood is
 * three colours (an edge, a depth below it and a glow along the bottom), set
 * as CSS variables on the document for sheet.css to paint, with the mood's
 * name on the body so the frame shows only while there is one. A scene
 * without a mood leaves the frame transparent, as it is by default. The moods
 * themselves (night first) come in Phase 2. Foe sheets keep their plain frame.
 */
import { MODULE_ID } from "./pack.mjs";

/** @typedef {{edge: string, depth: string, glow: string}} Mood */

/** @type {Record<string, Mood>} */
export const MOODS = {};

const VARS = /** @type {const} */ (["edge", "depth", "glow"]);

/** @param {any} scene the viewed scene, if any */
function setMood(scene) {
  const name = String(scene?.getFlag?.(MODULE_ID, "mood") ?? "");
  const mood = MOODS[name];
  const root = document.documentElement.style;
  for (const key of VARS) {
    if (mood) root.setProperty(`--sots-extras-frame-${key}`, mood[key]);
    else root.removeProperty(`--sots-extras-frame-${key}`);
  }
  if (mood) document.body.dataset.sotsExtrasMood = name;
  else delete document.body.dataset.sotsExtrasMood;
}

export function registerMood() {
  Hooks.once("ready", () => setMood(game.scenes?.viewed));
  Hooks.on("canvasReady", (/** @type {any} */ canvas) => setMood(canvas.scene));
  Hooks.on("updateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    if (scene.isView && foundry.utils.hasProperty(change, `flags.${MODULE_ID}.mood`)) setMood(scene);
  });
}
