/**
 * The quick references: panels that show rules the world already holds, laid
 * out as the book lays out its own, to open, drag, resize and close beside the
 * play. A table joins by saying so in its own file (`reference`: an icon, and
 * whether its rows are lines or bands side by side): it is then a Rollable
 * Table of the world, and its panel is that table's own sheet
 * (table-sheet.mjs). Values that are no table join through VALUES, and keep
 * nothing. Every one is a toggle in a group of its own in Foundry's scene
 * controls, on every seat; the GM's also opens the Party sheet's Factions tab.
 */
import { HeroWalk, registerHeroWalk, WALK } from "../sheet/hero-walk.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { bringIn } from "../importer/bring-in.mjs";
import { openParty } from "../sheet/party-sheet.mjs";
import { needs, pageOf } from "./rules.mjs";
import { docOf, writeDocs } from "./table-docs.mjs";
import { isWide, panelId, tableContent, TableSheet } from "./table-sheet.mjs";
import { getTable, onRules, seedOf, TABLES } from "./table-store.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const GROUP = "sotsReferences";

/** The references made of single values: each part's lines, and the values a line reads. */
const VALUES = /** @type {Record<string, {icon: string, parts: Record<string, Record<string, string[]>>}>} */ ({
  corruption: {
    icon: "fa-wand-sparkles",
    parts: {
      spend: { damage: ["corruptionBonus"] },
      internal: { test: ["internalBase", "internalStep"] },
      external: { test: ["externalBase", "externalStep"], loss: ["externalLoss"] },
    },
  },
});

const t = words("Reference");

/** Every reference's icon this seat has, by id, in the order the controls list them. */
const icons = () => ({ ...Object.fromEntries(Object.values(TABLES).flatMap((x) => (x.reference && (!x.reference.gm || game.user?.isGM) ? [[x.id, x.reference.icon]] : []))), ...Object.fromEntries(Object.entries(VALUES).map(([id, v]) => [id, v.icon])) });

const panel = (/** @type {string} */ id) => /** @type {any} */ (foundry.applications.instances.get(panelId(id)));

/**
 * What a reference that is no Rollable Table shows now; empty while the world holds none of it.
 * @param {string} id
 * @returns {import("./table-sheet.mjs").Content}
 */
function contentOf(id) {
  if (TABLES[id]) return tableContent(TABLES[id], getTable(id));
  const values = VALUES[id]?.parts ?? {};
  const parts = Object.entries(values).map(([part, lines]) => ({
    title: t(`${id}.${part}.Title`),
    says: Object.entries(lines).flatMap(([line, keys]) => {
      const read = needs(keys);
      return read ? [t(`${id}.${part}.${line}`, Object.fromEntries(Object.entries(read).map(([k, n]) => [k, String(n)])))] : [];
    }),
  })).filter((p) => p.says.length);
  const keys = new Set(Object.values(values).flatMap((lines) => Object.values(lines).flat()));
  return { page: [...new Set([...keys].map(pageOf))].join(", "), ...(parts.length ? { parts } : {}) };
}

/**
 * A panel the scene controls keep a toggle for.
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
const Toggled = (Base) =>
  class extends Base {
    async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
      await super._onFirstRender(context, options);
      syncGroup();
    }

    _onClose(/** @type {any} */ options) {
      void super._onClose(options);
      // off the list of open windows only once this returns
      setTimeout(syncGroup);
    }
  };

/** Making a hero, a step at a time beside the sheet. */
const Walk = Toggled(HeroWalk);

/** A table's own sheet, a quick reference while it is open. Foundry keeps a sheet by its class's name (TABLE_SHEET). */
class ReferenceSheet extends Toggled(TableSheet) {}

/**
 * Opens a table's sheet. The GM's first look at one the world has none of makes it, to type in or import over; a player sees what the module starts it with.
 * @param {string} id
 */
export async function openTable(id) {
  const spec = TABLES[id];
  if (!spec) return;
  if (!docOf(id) && game.user?.isGM) await writeDocs([{ spec, rows: seedOf(id).length ? seedOf(id) : Array.from({ length: spec.fixed ?? 0 }, () => ({})) }]);
  const doc = docOf(id);
  if (doc) {
    await doc.sheet.render({ force: true });
    return;
  }
  if (seedOf(id).length) {
    await new ReferenceApp(id).render({ force: true });
    return;
  }
  ui.notifications?.info(t("NoneYet", { name: t(`${id}.Title`) }));
  syncGroup();
}

/** The panel of a quick reference that is no Rollable Table of the world. */
class ReferenceApp extends Toggled(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-reference"],
    window: { resizable: true, minimizable: true },
    position: opensAt("slim"),
    actions: { bringIn },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/reference.hbs` } };

  /** @param {string} key */
  constructor(key) {
    super(/** @type {any} */ ({ id: panelId(key), window: { title: `SOTS-EXTRAS.Reference.${key}.Title`, icon: `fa-solid ${icons()[key]}` }, position: opensAt(isWide(contentOf(key)) ? "form" : "slim") }));
    this.key = key;
  }

  /** Where the book prints it. */
  get printed() {
    return contentOf(this.key).page;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    return Object.assign(await super._prepareContext(options), contentOf(this.key));
  }
}

/** Marks in the scene controls which panels are open, however they were opened or closed. */
function syncGroup() {
  const rail = /** @type {any} */ (ui.controls);
  const tools = rail?.controls?.[GROUP]?.tools ?? {};
  for (const id of Object.keys(icons())) {
    const active = Boolean(panel(id)?.rendered);
    if (tools[id]) tools[id].active = active;
    if (rail?.control?.name === GROUP) rail.element?.querySelector(`button.tool[data-tool="${id}"]`)?.setAttribute("aria-pressed", String(active));
  }
}

/** Opens a reference: the steps of making a hero as the walk, a table as its sheet. */
const open = (/** @type {string} */ id) => (id === WALK ? new Walk().render({ force: true }) : TABLES[id] ? openTable(id) : new ReferenceApp(id).render({ force: true }));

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
    if (ui.controls) void /** @type {any} */ (ui.controls).render({ reset: true });
    for (const id of Object.keys(icons())) void panel(id)?.render();
  });
  Hooks.once("init", () => {
    void foundry.applications.handlebars.loadTemplates({ sotsReference: `modules/${MODULE_ID}/templates/reference.hbs` });
    // only the tables this module makes name it as theirs: the GM's own keep Foundry's sheet
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.RollTable, MODULE_ID, ReferenceSheet, { makeDefault: false, label: "SOTS-EXTRAS.Reference.Sheet" });
  });
}
