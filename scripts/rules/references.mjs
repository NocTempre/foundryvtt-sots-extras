/**
 * The quick references: windows that show rules the world already holds, laid
 * out as the book lays out its own, to open, drag and close beside the
 * play. A table joins by saying so in its own file (`reference`: an icon, and
 * whether its rows are lines or bands side by side): it is then a Rollable
 * Table of the world, with a sheet of its own to edit it on
 * (table-sheet.mjs). Values that are no table join through VALUES (reference-group.mjs), and keep
 * nothing. Each button in their group in Foundry's scene controls, on every
 * seat, opens one window of them (topic-app.mjs); which stand where is a table
 * of the GM's (tables/referenceTopics.mjs).
 */
import { HeroWalk, registerHeroWalk } from "../sheet/hero-walk.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { GROUP, isWalk, panel, referenceName, Toggled, topics } from "./reference-group.mjs";
import { docOf, writeDocs } from "./table-docs.mjs";
import { TableSheet } from "./table-sheet.mjs";
import { onRules, seedOf, specOf } from "./table-store.mjs";
import { editValues, pageRead, TopicApp } from "./topic-app.mjs";
import { closestTo } from "../find.mjs";
import { POINTER, pointer, toolsOf } from "../rail.mjs";
import { words } from "../text.mjs";

/** @typedef {import("./topic-math.mjs").Topic} Topic */

const t = words("Reference");

/** Making a hero, a step at a time beside the sheet. */
const Walk = Toggled(HeroWalk);

/** A table's own sheet, a quick reference while it is open. Foundry keeps a sheet by its class's name (TABLE_SHEET). */
class ReferenceSheet extends Toggled(TableSheet) {}

/** How often the tables have changed: a sheet still being drawn does not hear of it. */
let changes = 0;

/**
 * Opens a table's sheet. The GM's first look at one the world has none of makes it, to type in or import over.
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
  ui.notifications?.info(t("NoneYet", { name: referenceName(id) }));
}

/** Opens a button's window: the steps of making a hero as the walk, tables on their pages. */
const open = (/** @type {Topic} */ topic) => (isWalk(topic) ? new Walk() : new TopicApp(topic)).render({ force: true });

/** Puts out what stands on the page last read under a button, each table on its own sheet; tables that are out are put away. */
async function edit(/** @type {Topic} */ topic) {
  const { shows } = pageRead(topic);
  const sheets = shows.map((id) => docOf(id)?.sheet);
  if (sheets.every((sheet) => sheet?.rendered && sheet.editing)) {
    for (const sheet of sheets) await sheet.close();
    return;
  }
  for (const id of shows) await (specOf(id) ? openTable(id, true) : editValues(id));
}

/** The GM's right click on a button, which its tooltip tells of. */
function listenTools(/** @type {any} */ rail, /** @type {HTMLElement} */ element, /** @type {boolean} */ first) {
  if (!game.user?.isGM) return;
  const topicAt = (/** @type {EventTarget|null} */ at) => (rail.control?.name === GROUP ? topics().find((x) => x.id === closestTo(at, "button[data-tool]")?.dataset.tool && !isWalk(x)) : undefined);
  if (first) {
    element.addEventListener("contextmenu", (event) => {
      const topic = topicAt(event.target);
      if (!topic) return;
      event.preventDefault();
      event.stopPropagation();
      void edit(topic);
    });
  }
  for (const button of /** @type {NodeListOf<HTMLElement>} */ (element.querySelectorAll("button[data-tool]"))) {
    const name = topicAt(button)?.name;
    if (name) button.dataset.tooltip = t("ToolEdits", { name });
  }
}

/** The quick references' group in Foundry's scene controls, a toggle for each window, the walk's apart. */
function group(/** @type {any} */ controls) {
  const toolFor = (/** @type {Topic} */ topic) => ({
    name: topic.id, title: topic.name, icon: `fa-solid fa-${topic.icon}`, toggle: true, active: Boolean(panel(topic)?.rendered),
    onChange: (/** @type {Event} */ _event, /** @type {boolean} */ active) => {
      if (active) void open(topic);
      else void panel(topic)?.close();
    },
  });
  const all = topics();
  const tools = toolsOf(GROUP, [...[all.filter((x) => !isWalk(x)), all.filter(isWalk)].map((some) => some.map(toolFor)), [pointer]]);
  controls[GROUP] = { name: GROUP, title: "SOTS-EXTRAS.Reference.Title", icon: "fa-solid fa-table-list", order: 101, visible: true, activeTool: POINTER, tools };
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
    const now = new Set(topics().map((x) => x.id));
    for (const app of foundry.applications.instances.values()) {
      // one whose button is gone goes with it
      if (app instanceof TopicApp) void (now.has(app.topic) ? app.render() : app.close());
      else if (app instanceof HeroWalk || app instanceof TableSheet) void app.render();
    }
  });
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsReference: `modules/${MODULE_ID}/templates/reference.hbs` });
    // only the tables this module makes name it as theirs: the GM's own keep Foundry's sheet
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RollTable, MODULE_ID, ReferenceSheet, { makeDefault: false, label: "SOTS-EXTRAS.Reference.Sheet" });
  });
}
