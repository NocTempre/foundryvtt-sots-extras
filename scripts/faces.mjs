/**
 * Where the face is in a picture the module cuts to a card. It is Foundry's
 * own anchor, the point of the picture a token stands on, set in the actor's
 * prototype token under Appearance; an anchor left as it comes cuts from the top.
 * One stylesheet names the pictures, so every screen that cuts one cuts it alike.
 */

const MIDDLE = 0.5;
/** An import updates actors by the dozen: they are read once, this many milliseconds after the last. */
const SETTLED = 50;
/**
 * CSS lays the picture's 60% line on the box's 60% line, not on its middle. A
 * portrait stands out of a card by about a third of itself, so three times as
 * far from the middle brings the point there, whatever the card's exact shape.
 */
const REACH = 3;
const percent = (/** @type {number} */ n) => `${Math.round(Math.min(Math.max(MIDDLE + (n - MIDDLE) * REACH, 0), 1) * 100)}%`;

/** @param {any} actor */
function ruleOf(actor) {
  const { src, anchorX, anchorY } = actor.prototypeToken?.texture ?? {};
  // a token with a picture of its own says nothing of the portrait
  if (!actor.img || src !== actor.img || (anchorX === MIDDLE && anchorY === MIDDLE)) return "";
  return `.sots-extras img[src="${CSS.escape(actor.img)}"] { --sots-extras-shape-face: ${percent(anchorX)} ${percent(anchorY)}; }`;
}

const sheet = new CSSStyleSheet();
function apply() {
  sheet.replaceSync(/** @type {any[]} */ (game.actors?.contents ?? []).map(ruleOf).join("\n"));
}

/** Keeps the pictures cut where their actors say. */
export function registerFaces() {
  Hooks.once("ready", () => {
    document.adoptedStyleSheets.push(sheet);
    apply();
  });
  const later = foundry.utils.debounce(apply, SETTLED);
  for (const hook of ["createActor", "updateActor", "deleteActor"]) Hooks.on(/** @type {any} */ (hook), later);
}
