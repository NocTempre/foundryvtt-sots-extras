/**
 * The quick references: panels that show rules the world already holds, laid
 * out as the book lays out its own, to open, drag, resize and close beside the
 * play. They keep nothing: each reads the rules tables and values as they
 * stand and follows an edit or an import. A table joins by saying so in its
 * own file (`reference`: an icon, and whether its rows are lines or bands side
 * by side); values that are no table join through VALUES. One is read off
 * the hero sheets, for the GM. Every one is a
 * toggle in a group of its own in Foundry's scene controls, on every seat.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { againstHeroes, stepAgainst } from "./against.mjs";
import { bandColumns } from "./bands.mjs";
import { betweenOffered, openBetween } from "./between.mjs";
import { contest, contestsOffered, openContest } from "./contest.mjs";
import { hazardsOffered, openHazards } from "./hazards.mjs";
import { needs, pageOf, rulesValues } from "./rules.mjs";
import { columnsOf } from "./table-schema.mjs";
import { getTable, RULES_SETTING, TABLES } from "./table-store.mjs";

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

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Reference.${key}`, data) ?? key;

/** Every reference's icon this seat has, by id, in the order the controls list them. */
const icons = () => ({ ...Object.fromEntries(Object.values(TABLES).flatMap((x) => (x.reference && (!x.reference.gm || game.user?.isGM) ? [[x.id, x.reference.icon]] : []))), ...Object.fromEntries(Object.entries(VALUES).map(([id, v]) => [id, v.icon])), ...(game.user?.isGM ? { [AGAINST]: "fa-people-arrows" } : {}) });

const panelId = (/** @type {string} */ id) => `sots-extras-reference-${id}`;
const panel = (/** @type {string} */ id) => /** @type {any} */ (foundry.applications.instances.get(panelId(id)));

/**
 * What each band of a track does: in the table's own words, else as the rules values say it.
 * @param {"health"|"morale"} track
 * @param {Record<string, any>[]} rows
 */
function bandLines(track, rows) {
  const v = rulesValues();
  return bandColumns(rows).map(({ name, from, to }, band) => {
    const penalty = rows[band]?.penalty;
    const says = [];
    if (band === 1 || band === 2) if (v[`${track}Test`] !== undefined) says.push(t(`Band.test.${track}`, { n: String(v[`${track}Test`]) }));
    if (penalty) says.push(t("Band.penalty", { n: String(penalty) }));
    if (band === 2 && v.healDivisor !== undefined) says.push(t("Band.heal", { n: String(v.healDivisor) }));
    if (band === 2 && v[`${track}Lasting`] !== undefined) says.push(t("Band.lasting", { n: String(v[`${track}Lasting`]) }));
    if (band === 3) says.push(t("Band.out"));
    const range = from === null ? t("Range.up", { to: String(to) }) : to === null ? t("Range.below", { from: String(from) }) : t("Range.span", { from: String(from), to: String(to) });
    const does = String(rows[band]?.does ?? "");
    return { name, range, says: does ? [does] : says };
  });
}

/**
 * What a reference shows now; empty while the world holds none of it.
 * @param {string} id
 * @returns {{page: string, none?: string, heads?: string[], rows?: {text: string, prose: boolean, spend?: {actor: string, kind: string, entry: string}}[][], bands?: object[], parts?: object[]}}
 */
function contentOf(id) {
  if (id === AGAINST) {
    const heroes = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.hasPlayerOwner).map((a) => ({ id: a.id, name: a.name, allegiances: a.getFlag(MODULE_ID, "sheet")?.allegiances, lifestyle: a.getFlag(MODULE_ID, "sheet")?.lifestyleLevel, marks: a.getFlag(MODULE_ID, "sheet")?.lifestyleMarks }));
    const lines = againstHeroes(heroes, getTable("lifestyle"));
    const cell = (/** @type {string} */ text) => ({ text, prose: false });
    return { page: "", none: t(`${id}.Empty`), ...(lines.length ? { heads: ["", t(`${id}.Faction`), ...heroes.map((h) => h.name)], rows: lines.map((l, i) => [cell(l.kind === lines[i - 1]?.kind ? "" : t(`${id}.${l.kind}`)), cell(l.faction), ...l.cells.map((text, h) => ({ ...cell(text), ...(l.entries[h] ? { spend: { actor: heroes[h].id, kind: l.kind, entry: l.entries[h] } } : {}) }))]) } : {}) };
  }
  const values = VALUES[id];
  if (values) {
    const parts = Object.entries(values.parts).map(([part, lines]) => ({
      title: t(`${id}.${part}.Title`),
      says: Object.entries(lines).flatMap(([line, keys]) => {
        const read = needs(keys);
        return read ? [t(`${id}.${part}.${line}`, Object.fromEntries(Object.entries(read).map(([k, n]) => [k, String(n)])))] : [];
      }),
    })).filter((p) => p.says.length);
    const keys = new Set(Object.values(values.parts).flatMap((lines) => Object.values(lines).flat()));
    return { page: [...new Set([...keys].map(pageOf))].join(", "), ...(parts.length ? { parts } : {}) };
  }
  const table = /** @type {import("./table-store.mjs").TableSpec} */ (TABLES[id]);
  const rows = getTable(id);
  const page = pageOf(id);
  if (table.reference?.layout === "bands") {
    const bands = bandLines(id === "moraleBands" ? "morale" : "health", rows);
    return bands.length ? { page, bands } : { page };
  }
  // a column no row fills is left out: not every book prints it
  const columns = columnsOf(table).filter((c) => rows.some((r) => (r[c.key] ?? "") !== ""));
  return rows.length ? { page, heads: columns.map((c) => game.i18n?.localize(`SOTS-EXTRAS.Rules.Table.${id}.${c.key}`) ?? c.key), rows: rows.map((r) => columns.map((c) => ({ text: String(r[c.key] ?? ""), prose: c.type === "text" }))) } : { page };
}

/** Bands side by side, rows with prose in them, and a column for each of several heroes open wider; a prose column no row fills is not shown and takes no room. */
const wide = (/** @type {string} */ id) => TABLES[id]?.reference?.layout === "bands" || Boolean(contentOf(id).rows?.[0]?.some((c, _i, row) => c.prose || row.length > 4));

/** One quick reference's panel. */
class ReferenceApp extends HandlebarsApplicationMixin(ApplicationV2) {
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
      const low = Math.max(0, -Number(getTable("lifestyle")[Number(sheet.lifestyleLevel) - 1]?.repute || 0));
      const change = stepAgainst(sheet, /** @type {"Enemy"|"Grudge"|"Repute"} */ (kind), entry, event.button === 2 ? 1 : -1, low);
      return change ? actor.setFlag(MODULE_ID, "sheet", change) : undefined;
    });
  }

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/reference.hbs` } };

  /** @param {string} key */
  constructor(key) {
    super(/** @type {any} */ ({ id: panelId(key), window: { title: `SOTS-EXTRAS.Reference.${key}.Title`, icon: `fa-solid ${icons()[key]}` }, position: { width: wide(key) ? 640 : 400 } }));
    this.key = key;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    return Object.assign(await super._prepareContext(options), contentOf(this.key));
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    syncGroup();
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    // off the list of open windows only once this returns
    setTimeout(syncGroup);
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

/**
 * The quick references' group in Foundry's scene controls, a toggle for each panel.
 * @param {any} controls
 */
function group(controls) {
  const tools = Object.fromEntries(Object.entries(icons()).map(([id, icon], order) => [id, {
    name: id, title: `SOTS-EXTRAS.Reference.${id}.Title`, icon: `fa-solid ${icon}`, order, toggle: true, active: Boolean(panel(id)?.rendered),
    onChange: (/** @type {Event} */ _event, /** @type {boolean} */ active) => void (active ? new ReferenceApp(id).render({ force: true }) : panel(id)?.close()),
  }]));
  // contests and chases are the GM's to start, and every seat's to look at while one runs
  if (contest() || (game.user?.isGM && contestsOffered())) tools.contest = /** @type {any} */ ({ name: "contest", title: "SOTS-EXTRAS.Contest.Title", icon: "fa-solid fa-person-running", order: 50, button: true, onChange: () => void openContest() });
  if (game.user?.isGM && betweenOffered()) tools.between = /** @type {any} */ ({ name: "between", title: "SOTS-EXTRAS.Between.Title", icon: "fa-solid fa-bed", order: 51, button: true, onChange: () => void openBetween() });
  if (game.user?.isGM && hazardsOffered()) tools.hazards = /** @type {any} */ ({ name: "hazards", title: "SOTS-EXTRAS.Hazard.Title", icon: "fa-solid fa-fire", order: 52, button: true, onChange: () => void openHazards() });
  controls[GROUP] = { name: GROUP, title: "SOTS-EXTRAS.Reference.Title", icon: "fa-solid fa-table-list", order: 100, visible: true, tools };
}

export function registerReferences() {
  Hooks.on("getSceneControlButtons", group);
  // the one panel read off the heroes follows their sheets
  for (const hook of ["createActor", "updateActor", "deleteActor"]) Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ actor) => void (actor.type === "pc" && panel(AGAINST)?.render()));
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if (setting.key === `${MODULE_ID}.${RULES_SETTING}` && ui.controls) void /** @type {any} */ (ui.controls).render({ reset: true });
      if (setting.key === `${MODULE_ID}.${RULES_SETTING}`) for (const id of Object.keys(icons())) void panel(id)?.render();
    });
  }
}
