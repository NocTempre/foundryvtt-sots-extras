/**
 * Registers the module's sheets and what they share: the hero sheet as the
 * default for the system's `pc` actors, the foe sheet for its `npc` actors (the system's own sheet stays one
 * choice away in the sheet menu), the party's pools (a world list only a GM
 * changes), and the key flag on
 * each sheet ability an actor gains.
 */
import { PartySheet, registerPartySheet } from "./party-sheet.mjs";
import { registerPartyFactions } from "./party-factions.mjs";
import { registerAdvance } from "./advance.mjs";
import { registerCards } from "./cards.mjs";
import { registerHow } from "./how.mjs";
import { FoeSheet } from "./foe-sheet.mjs";
import { registerArt } from "./art.mjs";
import { followArt } from "./art-follow.mjs";
import { registerPicker } from "./art-picker.mjs";
import { registerJournalArt } from "./journal-art.mjs";
import { registerMiniSheet, showMini } from "./mini-sheet.mjs";
import { registerRefreshStack, showStack } from "./refresh-stack.mjs";
import { HeroSheet, LAYOUT } from "./hero-sheet.mjs";
import { FOLDED, MINI } from "./hero-view.mjs";
import { registerFound } from "../adventure/found.mjs";
import { sheetAbilities } from "./layout.mjs";
import { calledNow } from "../rules/option-play.mjs";
import { MODULE_ID } from "./pack.mjs";
import { birthFlags } from "./abilities.mjs";
import { linkNotes, notePages } from "./notes.mjs";
import { placeOf } from "./ability-groups.mjs";
import { POOLS } from "./pools.mjs";
import { TEMPORARY } from "./temporary.mjs";
import { registerThresholds } from "./threshold.mjs";
import { PRESET_ID } from "../gumshoe/preset.mjs";

/** The blank sheet's reading order, as the compendium sorts it. */
const PRINT_ORDER = new Map(sheetAbilities(MODULE_ID).map((a, i) => [a.flags[MODULE_ID].key, (i + 1) * 100]));

/** @returns {string} the GUMSHOE preset the world uses, or "" before the system registers it */
function worldPreset() {
  try {
    return (game.settings?.get("investigator", "systemPreset") ?? "");
  } catch {
    return "";
  }
}

/** Draws every open hero sheet again. */
const redrawHeroes = () => {
  for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet) void app.render();
};

function registerSettings() {
  // the heroes each user keeps shrunk to the mini view, by actor id
  game.settings?.register(MODULE_ID, MINI, /** @type {any} */ ({
    scope: "client",
    config: false,
    type: Object,
    default: {},
    onChange: redrawHeroes,
  }));
  // each user's choice of hero sheet: page tabs under a fixed top, or the full printed page
  game.settings?.register(MODULE_ID, LAYOUT, /** @type {any} */ ({
    name: "SOTS-EXTRAS.Sheet.Layout.Setting",
    hint: "SOTS-EXTRAS.Sheet.Layout.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { tabbed: "SOTS-EXTRAS.Sheet.Layout.Tabbed", full: "SOTS-EXTRAS.Sheet.Layout.Full" },
    default: "tabbed",
    onChange: redrawHeroes,
  }));
  // a user's folded ability groups, kept on their own machine; every open hero sheet follows
  game.settings?.register(MODULE_ID, FOLDED, /** @type {any} */ ({
    scope: "client",
    config: false,
    type: Array,
    default: [],
    onChange: redrawHeroes,
  }));
}

/** The sheets, and the templates they share. */
function registerDrawn() {
  const { DocumentSheetConfig } = foundry.applications.apps;
  // the system's actor types are not in fvtt-types
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, MODULE_ID, HeroSheet, { types: /** @type {any} */ (["pc"]), makeDefault: true, label: "SOTS-EXTRAS.Sheet.HeroLabel" });
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, MODULE_ID, FoeSheet, { types: /** @type {any} */ (["npc"]), makeDefault: true, label: "SOTS-EXTRAS.Sheet.FoeLabel" });
  DocumentSheetConfig.registerSheet(foundry.documents.Actor, MODULE_ID, PartySheet, { types: /** @type {any} */ (["party"]), makeDefault: true, label: "SOTS-EXTRAS.Party.SheetLabel" });
  void foundry.applications.handlebars.loadTemplates({
    sotsTabs: `modules/${MODULE_ID}/templates/tabs.hbs`,
    sotsUnseen: `modules/${MODULE_ID}/templates/unseen.hbs`,
    sotsGroup: `modules/${MODULE_ID}/templates/hero-group.hbs`,
    sotsSwords: `modules/${MODULE_ID}/templates/swords.hbs`,
    sotsPlan: `modules/${MODULE_ID}/templates/plan.hbs`,
    sotsTower: `modules/${MODULE_ID}/templates/tower.hbs`,
    sotsTemporary: `modules/${MODULE_ID}/templates/temporary.hbs`,
    sotsTake: `modules/${MODULE_ID}/templates/take.hbs`,
    sotsSame: `modules/${MODULE_ID}/templates/same.hbs`,
    sotsTip: `modules/${MODULE_ID}/templates/tip.hbs`,
    sotsWalkRuns: `modules/${MODULE_ID}/templates/hero-walk-runs.hbs`,
    sotsWalkGives: `modules/${MODULE_ID}/templates/hero-walk-gives.hbs`,
    sotsWalkPick: `modules/${MODULE_ID}/templates/hero-walk-pick.hbs`,
    sotsEntry: `modules/${MODULE_ID}/templates/hero-entry.hbs`,
    sotsCount: `modules/${MODULE_ID}/templates/hero-count.hbs`,
    sotsChanges: `modules/${MODULE_ID}/templates/hero-changes.hbs`,
    sotsEffects: `modules/${MODULE_ID}/templates/effects.hbs`,
    sotsFoeTop: `modules/${MODULE_ID}/templates/foe-top.hbs`,
    sotsFoeLive: `modules/${MODULE_ID}/templates/foe-live.hbs`,
    sotsFoeActs: `modules/${MODULE_ID}/templates/foe-acts.hbs`,
    sotsFoeFoot: `modules/${MODULE_ID}/templates/foe-foot.hbs`,
    sotsHeroMini: `modules/${MODULE_ID}/templates/hero-mini.hbs`,
  });
}

export function registerSheets() {
  registerThresholds();
  registerArt();
  Hooks.once("ready", () => {
    void followArt();
  });
  registerPicker();
  registerJournalArt();
  registerMiniSheet();
  registerRefreshStack();
  registerCards();
  registerHow();
  registerFound();
  registerPartySheet();
  registerPartyFactions();
  registerAdvance();
  Hooks.once("init", () => {
    registerSettings();
    registerDrawn();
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
    const had = item.getFlag(MODULE_ID, "key");
    const born = had === undefined ? birthFlags(item) : null;
    const key = had ?? born?.key;
    if (!key) return;
    // what it does: the imported page of its key, once; the GM relinks it on the sheet
    const page = item.getFlag(MODULE_ID, "ref") ? undefined : notePages().get(key);
    // an unsorted arrival goes where the ability groups table puts it (the blank sheet's, until the GM changes it)
    const place = item.sort ? null : placeOf(key);
    const whichWhere = () => {
      if (item.sort) return {};
      return place ? { "sort": place.sort, "system.categoryId": place.group } : { sort: PRINT_ORDER.get(key) ?? 0 };
    };
    const where = whichWhere();
    item.updateSource({ ...calledNow(key), ...(born ? { [`flags.${MODULE_ID}`]: born } : {}), ...(page ? { [`flags.${MODULE_ID}.ref`]: page } : {}), ...where });
  });

  // the hero sheet shows its hero's journal and the pages its abilities link to: a change to either made anywhere is drawn on the sheets open on it
  for (const hook of ["createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ page) => {
      HeroSheet.showJournal(page.parent);
    });
  }
  // what shows the party's tokens, or offers them, follows the Party that keeps them
  const pooled = () => {
    HeroSheet.showPartyPools();
    void showMini();
    void showStack();
  };
  Hooks.on("updateActor", (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (actor.type === "party" && changes.flags?.[MODULE_ID]?.[POOLS]) pooled();
  });
  for (const hook of ["createActor", "deleteActor"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ actor) => {
      if (actor.type === "party") pooled();
    });
  }
  Hooks.on(/** @type {any} */ ("sotsExtrasParty"), pooled);
  // what a temporary ability's points are good for stands on the party's list
  Hooks.on("updateActor", (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (actor.type === "party" && changes.flags?.[MODULE_ID]?.[TEMPORARY]) redrawHeroes();
  });
  for (const hook of ["updateJournalEntry", "deleteJournalEntry"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ entry) => {
      HeroSheet.showJournal(entry);
    });
  }

  // each sheet ability without a description link gets its imported page, on the GM's load
  Hooks.once("ready", () => {
    void linkNotes();
  });
}
