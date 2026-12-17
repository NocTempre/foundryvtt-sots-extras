/**
 * Registers the module's sheets and what they share: the hero sheet as the
 * default for the system's `pc` actors, the foe sheet for its `npc` actors (the system's own sheet stays one
 * choice away in the sheet menu), the party pool (a world counter only a GM
 * moves), the faction names behind the Allegiance slots, and the key flag on
 * each sheet ability an actor gains.
 */
import { FACTION_SLOTS } from "./allegiance.mjs";
import { FoeSheet } from "./foe-sheet.mjs";
import { HeroSheet } from "./hero-sheet.mjs";
import { sheetAbilities } from "./layout.mjs";
import { MODULE_ID } from "./pack.mjs";
import { PRESET_ID } from "../gumshoe/preset.mjs";

const KEYS = new Map(sheetAbilities(MODULE_ID).map((a) => [a.name, a.flags[MODULE_ID].key]));

/** @returns {string} the GUMSHOE preset the world uses, or "" before the system registers it */
function worldPreset() {
  try {
    return String(game.settings?.get("investigator", "systemPreset") ?? "");
  } catch {
    return "";
  }
}

export function registerSheets() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, "partyPool", { scope: "world", config: false, type: Number, default: 0, onChange: (value) => HeroSheet.showPartyPool(Number(value)) });
    game.settings?.register(MODULE_ID, "factions", {
      scope: "world",
      config: false,
      type: Object,
      default: Object.fromEntries(FACTION_SLOTS.map((s) => [s, ""])),
      onChange: () => HeroSheet.rerenderAll(),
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
  // only, so the key flag is stamped here, on any sheet ability an actor gains.
  Hooks.on("preCreateItem", (/** @type {any} */ item) => {
    if (!item.parent || item.getFlag(MODULE_ID, "key")) return;
    if (item.type !== "investigativeAbility" && item.type !== "generalAbility") return;
    const key = KEYS.get(item.name);
    if (key) item.updateSource({ [`flags.${MODULE_ID}.key`]: key });
  });
}
