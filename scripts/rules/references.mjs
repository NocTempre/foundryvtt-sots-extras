/**
 * The quick references: panels that show rules the world already holds, laid
 * out as the book lays out its own, to open, drag, resize and close beside the
 * play. A table joins by saying so in its own file (`reference`: an icon, and
 * whether its rows are lines or bands side by side): it is then a Rollable
 * Table of the world, and its panel is that table's own sheet
 * (table-sheet.mjs). Values that are no table join through VALUES, and one is
 * read off the hero sheets, for the GM: those keep nothing. Every one is a
 * toggle in a group of its own in Foundry's scene controls, on every seat.
 */
import { partyHeroes } from "../party.mjs";
import { HeroWalk, registerHeroWalk, WALK } from "../sheet/hero-walk.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { againstHeroes, stepAgainst } from "./against.mjs";
import { heroRepute, keepRepute } from "../sheet/lifestyle.mjs";
import { needs, pageOf } from "./rules.mjs";
import { docOf, writeDocs } from "./table-docs.mjs";
import { isWide, panelId, TableSheet } from "./table-sheet.mjs";
import { onRules, TABLES } from "./table-store.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const GROUP = "sotsReferences";

/** The references made of single values: each part's lines, and the values a line reads. */
const VALUES = /** @type {Record<string, {icon: string, parts: Record<string, Record<string, string[]>>}>} */ ({
  corruption: {
    icon: "fa-wand-sparkles",
    parts: {
      spend: { damage: ["corruptionBonus"] },
      internal: { test: ["internalBase", "internalStep"] },
      external: { test: ["externalBase"], loss: ["externalLoss"] },
    },
  },
});

/** The GM's reference read off the hero sheets: who stands against whom. */
const AGAINST = "enemies";

const t = words("Reference");

/** Every reference's icon this seat has, by id, in the order the controls list them. */
const icons = () => ({ ...Object.fromEntries(Object.values(TABLES).flatMap((x) => (x.reference && (!x.reference.gm || game.user?.isGM) ? [[x.id, x.reference.icon]] : []))), ...Object.fromEntries(Object.entries(VALUES).map(([id, v]) => [id, v.icon])), ...(game.user?.isGM ? { [AGAINST]: "fa-people-arrows" } : {}) });

const panel = (/** @type {string} */ id) => /** @type {any} */ (foundry.applications.instances.get(panelId(id)));

/**
 * What a reference that is no table shows now; empty while the world holds none of it.
 * @param {string} id
 * @returns {import("./table-sheet.mjs").Content}
 */
function contentOf(id) {
  if (id === AGAINST) {
    const heroes = partyHeroes().map((a) => ({ id: a.id, name: a.name, allegiances: a.getFlag(MODULE_ID, "sheet")?.allegiances, repute: heroRepute(a) }));
    const lines = againstHeroes(heroes);
    const cell = (/** @type {string} */ text) => ({ text, prose: false });
    return { page: "", none: t(`${id}.Empty`), ...(lines.length ? { heads: ["", t(`${id}.Faction`), ...heroes.map((h) => h.name), t(`${id}.All`)], rows: lines.map((l, i) => ({ cells: [cell(l.kind === lines[i - 1]?.kind ? "" : t(`${id}.${l.kind}`)), cell(l.faction), ...l.cells.map((text, h) => ({ ...cell(text), ...(l.entries[h] ? { spend: { actor: heroes[h].id, kind: l.kind, entry: l.entries[h] } } : {}) })), { ...cell(l.all), sum: true }] })) } : {}) };
  }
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
 * Opens a table's sheet. The GM's first look at one the world has none of makes it, to type in or import over.
 * @param {string} id
 */
export async function openTable(id) {
  const spec = TABLES[id];
  if (!spec) return;
  if (!docOf(id) && game.user?.isGM) await writeDocs([{ spec, rows: Array.from({ length: spec.fixed ?? 0 }, () => ({})) }]);
  const doc = docOf(id);
  if (doc) return void (await doc.sheet.render({ force: true }));
  ui.notifications?.info(t("NoneYet", { name: t(`${id}.Title`) }));
  syncGroup();
}

/** The panel of a quick reference that is no table. */
class ReferenceApp extends Toggled(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-reference"],
    window: { resizable: true, minimizable: true },
    position: { height: "auto" },
    actions: { spend: { handler: ReferenceApp.#onSpend, buttons: [0, 2] } },
  });

  /**
   * The GM spends a point against a hero; a right-click gives it back.
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onSpend(event, target) {
    event.preventDefault();
    const { actor: id = "", kind, entry = "" } = target.dataset;
    const actor = /** @type {any} */ (game.actors?.get(id));
    if (!actor || !game.user?.isGM) return;
    await inTurn(actor, () => {
      const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
      const change = stepAgainst(sheet, /** @type {import("./against.mjs").Line["kind"]} */ (kind), entry, event.button === 2 ? 1 : -1, heroRepute(actor));
      if (change && "repute" in change) return keepRepute(actor, int(/** @type {any} */ (change.repute).now));
      return change ? actor.setFlag(MODULE_ID, "sheet", change) : undefined;
    });
  }

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/reference.hbs` } };

  /** @param {string} key */
  constructor(key) {
    super(/** @type {any} */ ({ id: panelId(key), window: { title: `SOTS-EXTRAS.Reference.${key}.Title`, icon: `fa-solid ${icons()[key]}` }, position: { width: isWide(contentOf(key)) ? 640 : 400 } }));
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
  const tools = Object.fromEntries(Object.entries(icons()).map(([id, icon], order) => [id, {
    name: id, title: `SOTS-EXTRAS.Reference.${id}.Title`, icon: `fa-solid ${icon}`, order, toggle: true, active: Boolean(panel(id)?.rendered),
    onChange: (/** @type {Event} */ _event, /** @type {boolean} */ active) => void (active ? open(id) : panel(id)?.close()),
  }]));
  controls[GROUP] = { name: GROUP, title: "SOTS-EXTRAS.Reference.Title", icon: "fa-solid fa-table-list", order: 100, visible: true, tools };
}

export function registerReferences() {
  registerHeroWalk();
  Hooks.on("getSceneControlButtons", group);
  // the one panel read off the heroes follows their sheets
  for (const hook of ["createActor", "updateActor", "deleteActor"]) Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ actor) => void (["pc", "party"].includes(actor.type) && panel(AGAINST)?.render()));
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
