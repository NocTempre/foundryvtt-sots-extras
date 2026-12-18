/**
 * A small sheet above the hotbar while one hero's token is selected: Health
 * and Morale to mark, and the trained General abilities to test and spend, a
 * circle a point as on the full sheet, without opening the full sheet. It shows for a hero the user owns, and goes when the token is
 * let go.
 */
import { MODULE_ID } from "./pack.mjs";
import { CIRCLES, TRACKS, circles, clickValue } from "./layout.mjs";
import { ABILITIES } from "./abilities.mjs";
import { abilitiesByKey } from "./hero-sheet.mjs";
import { rollTest } from "./rolls.mjs";
import { trackBar } from "./track-bar.mjs";
import { bandName } from "../rules/band-watch.mjs";
import { bandOf, edgesOf } from "../rules/bands.mjs";
import { rulesValues } from "../rules/rules.mjs";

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
  const rules = rulesValues();
  const pct = (/** @type {number} */ n) => `${(n * 100).toFixed(2)}%`;
  const tracks = TRACKS.map(({ name, key }) => {
    const item = byKey.get(key);
    const pool = Number(item?.system.pool ?? 0);
    const rating = Number(item?.system.rating ?? 0);
    const track = /** @type {"health"|"morale"} */ (key);
    const edges = edgesOf(rules, track);
    const bar = trackBar(pool, rating, Number(item?.system.min ?? CIRCLES.trackMin), edges);
    const band = edges ? bandOf(pool, edges) : pool < 0 ? 3 : 0;
    return {
      name, key, id: item?.id ?? "", pool, rating, band,
      // the band it sits in, named as the book names it once imported
      bandName: edges ? bandName(track, band) : "",
      segments: bar.segments.map((s) => ({ band: s.band, left: pct(s.from), width: pct(s.to - s.from) })),
      fill: pct(bar.fill),
      zero: pct(bar.zero),
    };
  }).filter((x) => x.id);
  const general = ABILITIES.filter((a) => a.kind === "general").map((a) => byKey.get(a.key))
    .filter((item) => item && Number(item.system.rating ?? 0) > 0)
    .map((item) => {
      const rating = Number(item.system.rating ?? 0);
      return { id: item.id, name: item.name, circles: circles(rating, rating, Number(item.system.pool ?? 0)) };
    });
  const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/mini-sheet.hbs`, { actor: { id: actor.id, name: actor.name, img: actor.img }, tracks, general });
  const el = was ?? Object.assign(document.createElement("aside"), { id: ID, className: "sots-extras sots-mini" });
  el.innerHTML = html;
  if (!was) {
    document.getElementById("interface")?.append(el);
    el.addEventListener("click", (event) => void act(event));
    // a right-click on an ability's circles refills it to its rating
    el.addEventListener("contextmenu", (event) => {
      if (!(/** @type {HTMLElement} */ (event.target)?.closest?.("[data-mini=pip]"))) return;
      event.preventDefault();
      void act(event);
    });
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
  if (target.dataset.mini === "pip") {
    const rating = Number(item.system.rating ?? 0);
    return item.system.setPool(event.type === "contextmenu" ? rating : Math.min(rating, clickValue(Number(target.dataset.n), Number(item.system.pool ?? 0))));
  }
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
