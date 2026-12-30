/**
 * Which page imports now, and who wants to know. It loads with the module, so
 * that every GM's page hears of an import before its importer was ever opened.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

/** @type {Set<() => void>} */
const watchers = new Set();

/** Calls a window back whenever the import has moved on. */
export const watch = (/** @type {() => void} */ on) => watchers.add(on);
export const unwatch = (/** @type {() => void} */ on) => watchers.delete(on);
/** Tells them so. */
export const tell = () => {
  for (const on of watchers) on();
};

/** The world setting that says which GM's page imports now, for the others. */
const UNDER_WAY = "importUnderWay";
/** This page's own name there, the same after a reload: the import it broke off then holds nobody up. */
const PAGE = (() => {
  const kept = `${MODULE_ID}.page`;
  const [visit] = /** @type {PerformanceNavigationTiming[]} */ (performance.getEntriesByType("navigation"));
  // a second tab may start with the first one's notes, but it was not reloaded
  const name = (visit.type === "reload" && sessionStorage.getItem(kept)) || foundry.utils.randomID();
  sessionStorage.setItem(kept, name);
  return name;
})();
/** How often it says it still runs, and how long its word holds: a page behind another may speak once a minute. */
export const BEAT = 15_000;
const HOLDS = 90_000;
const clock = () => game.time?.serverTime ?? Date.now();
const wait = { timer: 0 };

const said = () => /** @type {{page?: string, at?: number}} */ (game.settings?.get(MODULE_ID, UNDER_WAY) ?? {});
/** How long the word of the page that imports still holds. */
const holds = () => (said().at ?? 0) + HOLDS - clock();

/** Whether another page imports into this world now. */
export function elsewhere() {
  const { page = "" } = said();
  return page !== "" && page !== PAGE && holds() > 0;
}

/** Tells the windows how another page's import stands, and once more when its word has run out. */
function heard() {
  clearTimeout(wait.timer);
  if (elsewhere()) wait.timer = window.setTimeout(heard, holds() + 1);
  tell();
}

const say = (/** @type {{page?: string, at?: number}} */ value) => game.settings?.set(MODULE_ID, UNDER_WAY, value);
/** Says that this page imports. */
export const speak = () => say({ page: PAGE, at: clock() });
/** Says that no page does. */
export const hush = () => say({});

export function registerRun() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, UNDER_WAY, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: heard }));
  });
  Hooks.once("ready", () => {
    if (said().page === PAGE) void hush();
    else heard();
  });
}
