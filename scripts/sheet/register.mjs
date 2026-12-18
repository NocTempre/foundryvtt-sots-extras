/**
 * Registers the module's sheets and what they share: the hero sheet as the
 * default for the system's `pc` actors, the foe sheet for its `npc` actors (the system's own sheet stays one
 * choice away in the sheet menu), the party's pools (a world list only a GM
 * changes), and the key flag on
 * each sheet ability an actor gains.
 */
import { registerCards } from "./cards.mjs";
import { FoeSheet } from "./foe-sheet.mjs";
import { registerMood } from "./mood.mjs";
import { registerArt } from "./art.mjs";
import { registerPicker } from "./art-picker.mjs";
import { registerJournalArt } from "./journal-art.mjs";
import { registerMiniSheet } from "./mini-sheet.mjs";
import { FOLDED, HeroSheet } from "./hero-sheet.mjs";
import { sheetAbilities } from "./layout.mjs";
import { MODULE_ID } from "./pack.mjs";
import { PARTY_POOLS } from "./pools.mjs";
import { PRESET_ID } from "../gumshoe/preset.mjs";

const KEYS = new Map(sheetAbilities(MODULE_ID).map((a) => [a.name, a.flags[MODULE_ID].key]));
/** The blank sheet's reading order, as the compendium sorts it. */
const PRINT_ORDER = new Map(sheetAbilities(MODULE_ID).map((a, i) => [a.flags[MODULE_ID].key, (i + 1) * 100]));

/** @returns {string} the GUMSHOE preset the world uses, or "" before the system registers it */
function worldPreset() {
  try {
    return String(game.settings?.get("investigator", "systemPreset") ?? "");
  } catch {
    return "";
  }
}

export function registerSheets() {
  registerArt();
  registerPicker();
  registerJournalArt();
  registerMiniSheet();
  registerCards();
  registerMood();
  Hooks.once("init", () => {
    // a user's folded ability groups, kept on their own machine; every open hero sheet follows
    game.settings?.register(MODULE_ID, FOLDED, /** @type {any} */ ({
      scope: "client",
      config: false,
      type: Array,
      default: [],
      onChange: () => {
        for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet) void app.render();
      },
    }));
    game.settings?.register(MODULE_ID, PARTY_POOLS, {
      scope: "world",
      config: false,
      type: Array,
      default: [{ id: "party", name: "", value: 0, max: 0 }],
      onChange: () => HeroSheet.showPartyPools(),
    });
    const { DocumentSheetConfig } = foundry.applications.apps;
    // the system's actor types are not in fvtt-types
    DocumentSheetConfig.registerSheet(foundry.documents.Actor, MODULE_ID, HeroSheet, { types: /** @type {any} */ (["pc"]), makeDefault: true, label: "SOTS-EXTRAS.Sheet.HeroLabel" });
    DocumentSheetConfig.registerSheet(foundry.documents.Actor, MODULE_ID, FoeSheet, { types: /** @type {any} */ (["npc"]), makeDefault: true, label: "SOTS-EXTRAS.Sheet.FoeLabel" });
    void foundry.applications.handlebars.loadTemplates({
      sotsGroup: `modules/${MODULE_ID}/templates/hero-group.hbs`,
      sotsSwords: `modules/${MODULE_ID}/templates/swords.hbs`,
    });
  });

  // The system's schema starts every character with a Health Threshold of 3;
  // the module's preset starts them at 0, since the printed values arrive by
  // import (docs/IP.md). Only while the world uses the module's preset.
  Hooks.on("preCreateActor", (/** @type {any} */ actor, /** @type {any} */ data) => {
    if (actor.type !== "pc" && actor.type !== "npc") return;
    if (data.system?.stats?.hitThreshold !== undefined) return;
    if (worldPreset() === PRESET_ID) actor.updateSource({ "system.stats.hitThreshold": 0 });
  });

  // The system's new-character hook copies name, image, system data and type
  // only, and adds them in no fixed order: the key flag and the print order
  // are stamped here, on any sheet ability an actor gains unsorted.
  Hooks.on("preCreateItem", (/** @type {any} */ item) => {
    if (!item.parent) return;
    if (item.type !== "investigativeAbility" && item.type !== "generalAbility") return;
    const key = item.getFlag(MODULE_ID, "key") ?? KEYS.get(item.name);
    if (!key) return;
    item.updateSource({ [`flags.${MODULE_ID}.key`]: key, ...(item.sort ? {} : { sort: PRINT_ORDER.get(key) ?? 0 }) });
  });
}
