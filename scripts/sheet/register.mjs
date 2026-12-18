/**
 * Registers the module's sheets and what they share: the hero sheet as the
 * default for the system's `pc` actors, the foe sheet for its `npc` actors (the system's own sheet stays one
 * choice away in the sheet menu), the party's pools (a world list only a GM
 * changes), and the key flag on
 * each sheet ability an actor gains.
 */
import { registerCards } from "./cards.mjs";
import { FoeSheet } from "./foe-sheet.mjs";
import { registerAccent } from "./accent.mjs";
import { registerArt } from "./art.mjs";
import { registerPicker } from "./art-picker.mjs";
import { registerJournalArt } from "./journal-art.mjs";
import { registerMiniSheet } from "./mini-sheet.mjs";
import { FOLDED, HeroSheet, LAYOUT, MINI } from "./hero-sheet.mjs";
import { registerFound } from "../adventure/found.mjs";
import { sheetAbilities } from "./layout.mjs";
import { MODULE_ID } from "./pack.mjs";
import { birthFlags, defaultRole } from "./abilities.mjs";
import { linkNotes, notePages } from "./notes.mjs";
import { placeOf } from "./ability-groups.mjs";
import { PARTY_POOLS } from "./pools.mjs";
import { PRESET_ID } from "../gumshoe/preset.mjs";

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
  registerAccent();
  registerFound();
  Hooks.once("init", () => {
    // each user's choice of hero sheet: page tabs under a fixed top, or the full printed page
    // the heroes each user keeps shrunk to the mini view, by actor id
    game.settings?.register(MODULE_ID, MINI, /** @type {any} */ ({
      scope: "client",
      config: false,
      type: Object,
      default: {},
      onChange: () => {
        for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet) void app.render();
      },
    }));
    game.settings?.register(MODULE_ID, LAYOUT, /** @type {any} */ ({
      name: "SOTS-EXTRAS.Sheet.Layout.Setting",
      hint: "SOTS-EXTRAS.Sheet.Layout.Hint",
      scope: "client",
      config: true,
      type: String,
      choices: { tabbed: "SOTS-EXTRAS.Sheet.Layout.Tabbed", full: "SOTS-EXTRAS.Sheet.Layout.Full" },
      default: "tabbed",
      onChange: () => {
        for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet) void app.render();
      },
    }));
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
      sotsBuckets: `modules/${MODULE_ID}/templates/hero-buckets.hbs`,
      sotsAdvance: `modules/${MODULE_ID}/templates/hero-advance.hbs`,
      sotsChanges: `modules/${MODULE_ID}/templates/hero-changes.hbs`,
      sotsClues: `modules/${MODULE_ID}/templates/hero-clues.hbs`,
      sotsJournal: `modules/${MODULE_ID}/templates/hero-journal.hbs`,
      sotsHeroMini: `modules/${MODULE_ID}/templates/hero-mini.hbs`,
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
    const had = item.getFlag(MODULE_ID, "key");
    const born = had === undefined ? birthFlags(item) : null;
    const key = had ?? born?.key;
    if (!key) return;
    // a keyed copy from before roles were kept takes its printed role
    const role = !born && item.getFlag(MODULE_ID, "role") === undefined && !item.getFlag(MODULE_ID, "track") ? { [`flags.${MODULE_ID}.role`]: defaultRole(key) } : {};
    // what it does: the imported page of its key, once; the GM relinks it on the sheet
    const page = item.getFlag(MODULE_ID, "ref") ? undefined : notePages().get(key);
    // an unsorted arrival goes where the ability groups table puts it (the blank sheet's, until the GM changes it)
    const place = item.sort ? null : placeOf(key);
    const where = item.sort ? {} : place ? { sort: place.sort, "system.categoryId": place.group } : { sort: PRINT_ORDER.get(key) ?? 0 };
    item.updateSource({ ...(born ? { [`flags.${MODULE_ID}`]: born } : {}), ...role, ...(page ? { [`flags.${MODULE_ID}.ref`]: page } : {}), ...where });
  });

  // Abilities made before the registry kept every key may still lack one,
  // or a role: the GM's load gives each the key and role it would have been
  // born with, once. A key the GM cleared on the sheet is an empty string and
  // stays so.
  Hooks.once("ready", () => void stampKeys().then(linkNotes));
}

/**
 * The flags a hero's sheet ability lacks: the key and role it was printed
 * with when it has no key, the role its key prints when it has no role.
 * @param {any} i
 * @returns {Record<string, unknown>|null}
 */
function missingFlags(i) {
  if (i.type !== "investigativeAbility" && i.type !== "generalAbility") return null;
  const key = i.getFlag(MODULE_ID, "key");
  if (key === undefined) return birthFlags(i);
  // the Talent's name once sat in the talent flag; the flag is now a Talent item's uuid
  const talent = i.getFlag(MODULE_ID, "talent");
  const oldTalent = typeof talent === "string" && !/^(Item|Compendium|Actor)\./.test(talent) ? { talent: new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)() } : {};
  if (!key || i.getFlag(MODULE_ID, "track") || i.getFlag(MODULE_ID, "role") !== undefined) return Object.keys(oldTalent).length ? oldTalent : null;
  return { role: defaultRole(key), ...oldTalent };
}

/** Gives every hero's sheet ability the key and role it was printed with, where it has none. */
async function stampKeys() {
  if (!game.user?.isGM) return;
  for (const actor of game.actors?.contents ?? []) {
    const changes = /** @type {any[]} */ (actor.items.contents)
      .map((i) => ({ item: i, flags: missingFlags(i) }))
      .filter((c) => c.flags)
      .map((c) => ({ _id: c.item.id, ...Object.fromEntries(Object.entries(/** @type {object} */ (c.flags)).map(([k, v]) => [`flags.${MODULE_ID}.${k}`, v])) }));
    if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  }
}
