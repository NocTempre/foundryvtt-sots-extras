/**
 * A small sheet above the hotbar while one hero's token is selected: Health
 * and Morale to mark, and the General abilities to test, without opening the
 * full sheet. It shows for a hero the user owns, and goes when the token is
 * let go.
 */
import { MODULE_ID } from "./pack.mjs";
import { CIRCLES, GENERAL, TRACKS, keyOf } from "./layout.mjs";
import { abilitiesByKey } from "./hero-sheet.mjs";
import { rollTest } from "./rolls.mjs";

const ID = "sots-extras-mini";

/** @returns {any} the actor of the one hero token this user has selected and owns */
function selectedHero() {
  const controlled = /** @type {any} */ (globalThis).canvas?.tokens?.controlled ?? [];
  const actor = controlled.length === 1 ? controlled[0].actor : null;
  return actor?.type === "pc" && actor.isOwner ? actor : null;
}

/** Draws the mini sheet for the selected hero, or takes it away. */
async function show() {
  const actor = selectedHero();
  const was = document.getElementById(ID);
  if (!actor) {
    was?.remove();
    return;
  }
  const byKey = abilitiesByKey(actor);
  const tracks = TRACKS.map(({ name, key }) => {
    const item = byKey.get(key);
    return { name, key, id: item?.id ?? "", pool: Number(item?.system.pool ?? 0), rating: Number(item?.system.rating ?? 0) };
  }).filter((x) => x.id);
  const general = GENERAL.map((g) => byKey.get(keyOf(g.name)))
    .filter((item) => item && Number(item.system.rating ?? 0) > 0)
    .map((item) => ({ id: item.id, name: item.name, pool: Number(item.system.pool ?? 0), rating: Number(item.system.rating ?? 0) }));
  const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/mini-sheet.hbs`, { actor: { id: actor.id, name: actor.name, img: actor.img }, tracks, general });
  const el = was ?? Object.assign(document.createElement("aside"), { id: ID, className: "sots-extras sots-mini" });
  el.innerHTML = html;
  if (!was) {
    document.getElementById("interface")?.append(el);
    el.addEventListener("click", (event) => void act(event));
  }
  place(el);
}

/**
 * Sits the mini sheet just above the hotbar.
 * @param {HTMLElement} el
 */
function place(el) {
  const hotbar = document.getElementById("hotbar")?.getBoundingClientRect();
  if (!hotbar) return;
  el.style.left = `${hotbar.left}px`;
  el.style.bottom = `${window.innerHeight - hotbar.top + 6}px`;
}

/** @param {MouseEvent} event */
async function act(event) {
  const target = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest("[data-mini]"));
  const actor = selectedHero();
  if (!target || !actor) return;
  const item = actor.items.get(target.dataset.item);
  if (target.dataset.mini === "open") return actor.sheet?.render(true);
  if (!item) return;
  // a track runs from its printed floor up to its maximum
  if (target.dataset.mini === "step") return item.system.setPool(Math.min(Number(item.system.rating ?? 0), Math.max(CIRCLES.trackMin, Number(item.system.pool ?? 0) + Number(target.dataset.step))));
  if (target.dataset.mini === "test") return rollTest(item);
}

/** @param {any} doc an actor or one of its items */
const ours = (doc) => {
  const actor = selectedHero();
  return Boolean(actor) && (doc === actor || doc?.parent === actor);
};

export function registerMiniSheet() {
  Hooks.on("controlToken", () => void show());
  Hooks.on("canvasReady", () => void show());
  Hooks.on("updateActor", (/** @type {any} */ doc) => ours(doc) && void show());
  Hooks.on("updateItem", (/** @type {any} */ doc) => ours(doc) && void show());
  Hooks.on("deleteToken", () => void show());
  window.addEventListener("resize", () => {
    const el = document.getElementById(ID);
    if (el) place(el);
  });
}
