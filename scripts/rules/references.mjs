/**
 * The quick references: panels that show rules the world already holds, laid
 * out as the book lays out its own, to open, drag, resize and close beside the
 * play. A table joins by saying so in its own file (`reference`: an icon, and
 * whether its rows are lines or bands side by side): it is then a Rollable
 * Table of the world, and its panel is that table's own sheet
 * (table-sheet.mjs). Values that are no table join through VALUES (reference-group.mjs), and keep
 * nothing. Every one is a toggle in a group of its own in Foundry's scene
 * controls, on every seat; the GM's also opens the Party sheet's Factions tab.
 */
import { HeroWalk, registerHeroWalk, WALK } from "../sheet/hero-walk.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { openParty } from "../sheet/party-sheet.mjs";
import { ReferenceApp } from "./reference-app.mjs";
import { GROUP, icons, panel, syncGroup, Toggled } from "./reference-group.mjs";
import { docOf, writeDocs } from "./table-docs.mjs";
import { TableSheet } from "./table-sheet.mjs";
import { onRules, seedOf, specOf } from "./table-store.mjs";
import { words } from "../text.mjs";

const t = words("Reference");

/** Making a hero, a step at a time beside the sheet. */
const Walk = Toggled(HeroWalk);

/** A table's own sheet, a quick reference while it is open. Foundry keeps a sheet by its class's name (TABLE_SHEET). */
class ReferenceSheet extends Toggled(TableSheet) {}

/** How often the tables have changed: a sheet still being drawn does not hear of it. */
let changes = 0;

/**
 * Opens a table's sheet. The GM's first look at one the world has none of makes it, to type in or import over; a player sees what the module starts it with.
 * @param {string} id
 */
export async function openTable(id) {
  const spec = specOf(id);
  if (!spec) return;
  if (!docOf(id) && game.user?.isGM) await writeDocs([{ spec, rows: seedOf(id).length ? seedOf(id) : Array.from({ length: spec.fixed ?? 0 }, () => ({})) }]);
  const doc = docOf(id);
  if (doc) {
    const was = changes;
    await doc.sheet.render({ force: true });
    if (changes !== was) await doc.sheet.render();
    return;
  }
  if (seedOf(id).length) {
    await new ReferenceApp(id).render({ force: true });
    return;
  }
  ui.notifications?.info(t("NoneYet", { name: t(`${id}.Title`) }));
  syncGroup();
}

/** Opens a reference: the steps of making a hero as the walk, a table as its sheet. */
const open = (/** @type {string} */ id) => {
  if (id === WALK) return new Walk().render({ force: true });
  return specOf(id) ? openTable(id) : new ReferenceApp(id).render({ force: true });
};

/**
 * The quick references' group in Foundry's scene controls, a toggle for each panel; the scene's tools are on the screen's group.
 * @param {any} controls
 */
function group(controls) {
  const tools = /** @type {Record<string, any>} */ (Object.fromEntries(Object.entries(icons()).map(([id, icon], order) => [id, {
    name: id, title: `SOTS-EXTRAS.Reference.${id}.Title`, icon: `fa-solid ${icon}`, order, toggle: true, active: Boolean(panel(id)?.rendered),
    onChange: (/** @type {Event} */ _event, /** @type {boolean} */ active) => {
      if (active) void open(id);
      else void panel(id)?.close();
    },
  }])));
  if (game.user?.isGM) {
    tools.factions = { name: "factions", title: "SOTS-EXTRAS.Party.Factions.Tool", icon: "fa-solid fa-people-arrows", order: Object.keys(tools).length, button: true, onChange: () => {
      void openParty("factions");
    } };
  }
  controls[GROUP] = { name: GROUP, title: "SOTS-EXTRAS.Reference.Title", icon: "fa-solid fa-table-list", order: 100, visible: true, tools };
}

export function registerReferences() {
  registerHeroWalk();
  Hooks.on("getSceneControlButtons", group);
  onRules(() => {
    changes += 1;
    if (ui.controls) void /** @type {any} */ (ui.controls).render({ reset: true });
    for (const id of Object.keys(icons())) void panel(id)?.render();
  });
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsReference: `modules/${MODULE_ID}/templates/reference.hbs` });
    // only the tables this module makes name it as theirs: the GM's own keep Foundry's sheet
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RollTable, MODULE_ID, ReferenceSheet, { makeDefault: false, label: "SOTS-EXTRAS.Reference.Sheet" });
  });
}
