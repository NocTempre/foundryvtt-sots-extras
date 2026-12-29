/**
 * The way in to the importer. Its window and what reads the books are loaded
 * the first time someone opens it, so a seat that never imports never loads
 * them; what the world keeps of an import, and which page imports now, stand
 * ready from the start (imported.mjs, report.mjs, under-way.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { OPTION_HOOK } from "../rules/option-on.mjs";
import { words } from "../text.mjs";
import { registerImported } from "./imported.mjs";
import { registerReport } from "./report.mjs";
import { registerRun } from "./under-way.mjs";

const t = words("Import");

/** The window's id, by which Foundry finds it while it is open. */
export const IMPORTER = "sots-extras-importer";
const shown = () => /** @type {import("./importer.mjs").ImporterApp|undefined} */ (foundry.applications.instances.get(IMPORTER));

/** @type {{now: Promise<import("./importer.mjs").ImporterApp|null>|null}} the window on its way: a second click while it loads waits for the same one */
const coming = { now: null };

/** Loads the window; null where the server did not give it. */
async function load() {
  try {
    return await import("./importer.mjs");
  } catch (error) {
    ui.notifications?.error("SOTS-EXTRAS.Import.NotLoaded", { localize: true });
    Hooks.onError(`${MODULE_ID}.openImporter`, /** @type {Error} */ (error), { log: "error" });
    return null;
  }
}

async function show() {
  const module = await load();
  const app = module && (shown() ?? new module.ImporterApp());
  await app?.render({ force: true });
  return app;
}

/** Opens the one importer window, or brings it forward. */
export function openImporter() {
  coming.now ??= show().finally(() => {
    coming.now = null;
  });
  return coming.now;
}

/** What the module settings' button makes: it opens the importer in its own place. */
class ImporterMenu extends foundry.applications.api.ApplicationV2 {
  /** @override */
  async render() {
    await openImporter();
    return this;
  }
}

export function registerImporter() {
  registerImported();
  registerReport();
  registerRun();
  // a rule turned on or off shows on its article's line
  Hooks.on(/** @type {any} */ (OPTION_HOOK), () => {
    void shown()?.render();
  });
  Hooks.once("init", () => {
    game.settings?.registerMenu(MODULE_ID, "importer", {
      name: "SOTS-EXTRAS.Import.Title",
      label: "SOTS-EXTRAS.Import.Open",
      hint: "SOTS-EXTRAS.Import.Hint",
      icon: "fa-solid fa-book-open",
      type: /** @type {any} */ (ImporterMenu),
      restricted: true,
    });
  });
  // a way in at the foot of the Compendium sidebar, for the GM
  Hooks.on("renderCompendiumDirectory", (/** @type {any} */ _app, /** @type {HTMLElement} */ html) => {
    if (!game.user?.isGM || html.querySelector(".sots-importer-open")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sots-importer-open";
    button.innerHTML = `<i class="fa-solid fa-book-open"></i> ${t("Open")}`;
    button.addEventListener("click", () => {
      void openImporter();
    });
    const footer = html.querySelector(".directory-footer") ?? html.appendChild(Object.assign(document.createElement("footer"), { className: "directory-footer action-buttons" }));
    footer.append(button);
  });
}
