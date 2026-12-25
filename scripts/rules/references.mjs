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
import { editsValues, editValues, ReferenceApp } from "./reference-app.mjs";
import { GROUP, icons, panel, syncGroup, Toggled } from "./reference-group.mjs";
import { docOf, writeDocs } from "./table-docs.mjs";
import { TableSheet } from "./table-sheet.mjs";
import { onRules, seedOf, specOf } from "./table-store.mjs";
import { closestTo } from "../find.mjs";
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
 * @param {boolean} [editing] whether to put its grid out, for the GM
 */
export async function openTable(id, editing = false) {
  const spec = specOf(id);
  if (!spec) return;
  if (!docOf(id) && game.user?.isGM) await writeDocs([{ spec, rows: seedOf(id).length ? seedOf(id) : Array.from({ length: spec.fixed ?? 0 }, () => ({})) }]);
  const doc = docOf(id);
  if (doc) {
    const was = changes;
    await doc.sheet.show(editing);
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

/** Whether a right click on a reference's button has something to open for the GM. */
const isEdited = (/** @type {string} */ id) => id !== WALK && id in icons() && (Boolean(specOf(id)) || editsValues(id));

/** Opens a reference to be edited; one that is, is read again. */
function edit(/** @type {string} */ id) {
  if (specOf(id)) void openTable(id, !panel(id)?.editing);
  else void editValues(id);
}

/** The GM's right click on a reference's button, which its tooltip tells of. */
function listenTools(/** @type {any} */ rail, /** @type {HTMLElement} */ element, /** @type {boolean} */ first) {
  if (!game.user?.isGM) return;
  const toolAt = (/** @type {EventTarget|null} */ at) => (rail.control?.name === GROUP ? /** @type {HTMLElement|null} */ (closestTo(at, "button[data-tool]")) : null);
  if (first) {
    element.addEventListener("contextmenu", (event) => {
      const id = toolAt(event.target)?.dataset.tool ?? "";
      if (!isEdited(id)) return;
      event.preventDefault();
      event.stopPropagation();
      edit(id);
    });
  }
  for (const button of /** @type {NodeListOf<HTMLElement>} */ (element.querySelectorAll("button[data-tool]"))) {
    if (toolAt(button) && isEdited(button.dataset.tool ?? "")) button.dataset.tooltip = t("ToolEdits", { name: t(`${button.dataset.tool}.Title`) });
  }
}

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
  Hooks.on("renderSceneControls", (/** @type {any} */ rail, /** @type {any} */ element, /** @type {unknown} */ _context, /** @type {any} */ options) => {
    listenTools(rail, element, Boolean(options?.isFirstRender));
  });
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
