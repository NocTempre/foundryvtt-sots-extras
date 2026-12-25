/**
 * Tailors the GUMSHOE system for Swords of the Serpentine through the system's
 * own extension points, and nothing else:
 *
 * - init: installs the SotS theme (CONFIG.Investigator.installTheme), in the
 *   world's style with the backdrop art it names, and the SotS preset
 *   (CONFIG.Investigator.installPreset), so both are listed in the system's own
 *   settings window beside the built-in ones;
 * - ready, on the active GM only: applies it (CONFIG.Investigator.applyPreset)
 *   the first time the module loads in a world, and again when the preset's
 *   version rises while the world still uses it; with it, moves the system's
 *   compendia for other GUMSHOE games into one folder.
 *
 * The hand path: any preset can be chosen again in the system's settings, and
 * the module never overrides that choice. `restore()` (module api) puts the
 * compendia back where they were and deletes the folder.
 */
import { withCategories } from "./categories.mjs";
import { sotsTheme, THEME_ID } from "./theme.mjs";
import { otherGamePacks, PRESET, PRESET_ID, PRESET_VERSION, presetAction } from "./preset.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { STYLE_HOOK, styleOf } from "../style/style.mjs";
import { saidIn } from "../style/style-math.mjs";
import { words } from "../text.mjs";
import { mayHold } from "../find.mjs";

const MODULE_ID = "sots-extras";
const SYSTEM_ID = "investigator";
const APPLIED = "gumshoePresetVersion";
const ART = "themeArt";
const OFFERED = "offeredTrailOfCthulhuRules";
const CATEGORIES_SETTING = /** @type {any} */ ("equipmentCategories");
const FOLDER_FLAG = "otherGamesFolder";
const WAS_FLAG = "packsWereIn";

/** @returns {any} the system's module API, or null where the system offers none */
const investigator = () => /** @type {any} */ (CONFIG).Investigator ?? null;
const t = words("Gumshoe");

/** Hands the system the theme in the world's style. */
function dress() {
  const style = styleOf();
  investigator()?.installTheme?.(THEME_ID, sotsTheme({ art: style.pictures === "plain" ? "" : (game.settings?.get(MODULE_ID, ART) ?? ""), color: (key) => saidIn(style, key, paletteColor(key) || String(style[key] ?? style.text)) }));
}

/** The same once the style changes, with the system's open sheets drawn again in it. */
function redress() {
  dress();
  for (const app of foundry.applications.instances.values()) if (mayHold(app, "element")?.querySelector("[data-inv-theme]")) void app.render();
}

export function registerGumshoe() {
  Hooks.on(/** @type {any} */ (STYLE_HOOK), redress);
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, APPLIED, { scope: "world", config: false, type: Number, default: 0 });
    // set in the Style window
    game.settings?.register(MODULE_ID, ART, /** @type {any} */ ({ scope: "world", config: false, type: String, default: "", onChange: redress }));
    const api = investigator();
    if (!api?.installPreset) return;
    dress();
    api.installPreset(PRESET_ID, PRESET);
  });
  Hooks.once("ready", () => {
    if (!game.users?.activeGM?.isSelf) return;
    void configure().catch((/** @type {unknown} */ error) => {
      console.error(`${MODULE_ID} | ${t("Failed")}`, error);
      ui.notifications?.error(t("Failed"));
    });
  });
}

/**
 * Resolves once the system has finished a new world's first run, which writes
 * its default preset: applying ours before that would be overwritten.
 */
function systemFirstRunDone() {
  const done = () => game.settings?.get(SYSTEM_ID, "firstRun") === false;
  if (done()) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (!done()) return;
      Hooks.off("updateSetting", check);
      Hooks.off("createSetting", check);
      resolve(undefined);
    };
    Hooks.on("updateSetting", check);
    Hooks.on("createSetting", check);
  });
}

/**
 * Applies the preset where `presetAction` says so, and with it folds the other
 * games' compendia away. Both happen once per preset version, so a GM who
 * moves a compendium back keeps it where they put it.
 */
export async function configure({ force = false } = {}) {
  const api = investigator();
  if (!api?.applyPreset) {
    ui.notifications?.error(t("NoApi"));
    return;
  }
  const { settings } = game;
  if (!settings) return;
  const applied = settings.get(MODULE_ID, APPLIED);
  // a new world starts on another game's preset, and the system would ask its GM about that game's rules:
  // marked as asked before its first run ends. The rules stay in the system's settings
  if (!applied && settings.settings.has(`${SYSTEM_ID}.${OFFERED}`)) await settings.set(SYSTEM_ID, OFFERED, true);
  await systemFirstRunDone();
  const action = force ? "apply" : presetAction(applied, settings.get(SYSTEM_ID, "systemPreset"));
  if (action === "leave") return;
  if (action === "categories") {
    await ensureCategories();
    await settings.set(MODULE_ID, APPLIED, PRESET_VERSION);
    return;
  }
  const had = applied ? equipmentCategories() : null;
  await api.applyPreset(PRESET_ID);
  // a newer preset adds equipment categories; the ones the GM has made or renamed stay
  if (had) await settings.set(SYSTEM_ID, CATEGORIES_SETTING, /** @type {any} */ (withCategories(had)));
  await foldOtherGames();
  await settings.set(MODULE_ID, APPLIED, PRESET_VERSION);
  ui.notifications?.info(t("Applied", { preset: PRESET.displayName }));
}

/** @returns {Record<string, import("./categories.mjs").Category>} the world's equipment categories, by id */
const equipmentCategories = () => foundry.utils.deepClone(/** @type {any} */ (game.settings?.get(SYSTEM_ID, CATEGORIES_SETTING)) ?? {});

/** Adds the categories an import writes into where the world lacks them; the GM's own stay as they are. */
export async function ensureCategories() {
  const had = equipmentCategories();
  const want = withCategories(had);
  if (!foundry.utils.equals(had, want)) await game.settings?.set(SYSTEM_ID, CATEGORIES_SETTING, /** @type {any} */ (want));
}

/** The Compendium folder this module made for other games' packs, if it still exists. */
function ourFolder() {
  return game.folders?.find((f) => f.type === "Compendium" && f.getFlag(MODULE_ID, FOLDER_FLAG)) ?? null;
}

/**
 * Moves the system's other-game compendia into our folder, recording on the
 * folder where each one was (the system files them in folders of its own), so
 * `restore` can put them back.
 */
async function foldOtherGames() {
  const packs = game.packs;
  if (!packs) return;
  const folder = ourFolder() ?? await foundry.documents.Folder.create({ name: t("OtherGames"), type: "Compendium", sorting: "a", flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } } });
  if (!folder) return;
  /** @type {Record<string, string|null>} */
  const was = { ...folder.getFlag(MODULE_ID, WAS_FLAG) };
  const moving = otherGamePacks([...packs.keys()], SYSTEM_ID).map((id) => packs.get(id)).filter((p) => p && p.folder?.id !== folder.id);
  for (const pack of moving) {
    if (!pack) continue;
    was[pack.collection] = pack.folder?.id ?? null;
    await pack.setFolder(folder.id);
  }
  if (moving.length) await folder.setFlag(MODULE_ID, WAS_FLAG, was);
}

/** Puts the compendia back where they were and deletes our folder; the preset is changed in the system's settings. */
export async function restore() {
  const folder = ourFolder();
  if (!folder) return;
  /** @type {Record<string, string|null>} */
  const was = folder.flags[MODULE_ID]?.[WAS_FLAG] ?? {};
  for (const pack of game.packs ?? []) {
    if (pack.folder?.id !== folder.id) continue;
    const back = was[pack.collection];
    await pack.setFolder(back && game.folders?.get(back) ? back : null);
  }
  await folder.delete();
}
