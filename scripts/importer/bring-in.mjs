/**
 * What a tool on the web gives, brought in: a hero goes through the window that
 * reads an official sheet, and lines of text, such as names or plot hooks,
 * become results of one of Foundry's own Rollable Tables or a page of a journal.
 * A foe has a window of its own (foe-window.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { OfficialRead } from "../sheet/official-read.mjs";
import { heroes, mayMake } from "../sheet/own-heroes.mjs";
import { tableOf } from "../rules/table-docs.mjs";
import { esc, trimmed, words } from "../text.mjs";
import { FoeTextApp } from "./foe-window.mjs";
import { canGrow, grown, linesOf } from "./lines.mjs";
import { PasteApp } from "./paste-app.mjs";
import { opensAt } from "../window-size.mjs";

const t = words("WebTools");
/** The table not made yet, among those to pick. */
const NEW = "new";
/** A journal not made yet, for what is read and not rolled. */
const JOURNAL = "journal";

/** The GM's own Rollable Tables that can take another line. */
const tables = () => /** @type {any[]} */ (game.tables?.contents ?? []).filter((x) => !tableOf(x) && x.isOwner && canGrow(String(x.formula), x.results.contents)).sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));

/** Lines pasted, checked, and added to a table or kept in a journal. */
class LinesApp extends PasteApp {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: `${MODULE_ID}-lines`,
    classes: ["sots-extras", "sots-frame", "sots-official", "sots-lines"],
    window: { title: "SOTS-EXTRAS.WebTools.LinesTitle", icon: "fa-solid fa-table-list", resizable: true },
    position: opensAt("note"),
    actions: { another: LinesApp.#onAnother, add: LinesApp.#onAdd },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/lines.hbs`, scrollable: [".sots-lines-list"] } };

  /** @type {{text: string, on: boolean}[]} */
  #lines = [];
  #table = NEW;
  #name;
  #busy = false;

  /** @param {string} name what a new table is called until the GM says otherwise */
  constructor(name) {
    super({});
    this.#name = name;
  }

  #ticked() {
    return this.#lines.filter((l) => l.on && l.text);
  }

  /** What the main button says. */
  #says() {
    const n = this.#ticked().length;
    return t(n > 1 ? "Add" : ["AddNone", "AddOne"][n], { n });
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const picks = tables();
    if (this.#table !== JOURNAL && !picks.some((x) => x.id === this.#table)) this.#table = NEW;
    return {
      ...await super._prepareContext(options),
      lines: this.#lines.map((l, i) => ({ ...l, i })),
      tables: [{ id: NEW, name: t("NewTable"), on: this.#table === NEW }, { id: JOURNAL, name: t("NewJournal"), on: this.#table === JOURNAL }, ...picks.map((x) => ({ id: x.id, name: x.name, on: x.id === this.#table }))],
      fresh: [NEW, JOURNAL].includes(this.#table),
      name: this.#name,
      count: this.#ticked().length,
      add: this.#says(),
    };
  }

  /**
   * Takes what was pasted, ticked or typed; only a paste and a pick draw the window anew.
   * @override
   */
  changed(/** @type {HTMLInputElement} */ field) {
    const [what, id = ""] = field.name.split(".");
    if (what === "pasted") {
      this.#lines = linesOf(field.value).map((text) => ({ text, on: true }));
      if (this.#lines.length) void this.render();
      return;
    }
    if (what === "table") {
      this.#table = field.value;
      void this.render();
    }
    if (what === "name") this.#name = field.value;
    const line = this.#lines[Number(id)];
    if (what === "on") line.on = field.checked;
    if (what === "line") line.text = field.value.trim();
    const main = /** @type {HTMLButtonElement|null} */ (this.element.querySelector("[data-action=add]"));
    if (main) [main.textContent, main.disabled] = [this.#says(), !this.#ticked().length];
  }

  /** @this {LinesApp} */
  static async #onAnother() {
    this.#lines = [];
    await this.render();
  }

  /** @this {LinesApp} */
  static async #onAdd() {
    const html = this.#ticked().map((l) => esc(l.text));
    if (this.#busy || !html.length) return;
    this.#busy = true;
    const name = trimmed(this.#name);
    if (this.#table === JOURNAL) {
      const called = name || t("NewJournal");
      const content = html.map((line) => `<p>${line}</p>`).join("");
      const journal = /** @type {any} */ (await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name: called, pages: [{ name: called, type: "text", text: { content } }] })));
      await this.close();
      await journal?.sheet.render({ force: true });
      return;
    }
    let table = /** @type {any} */ (game.tables?.get(this.#table));
    const { formula, results } = grown(html, table?.results.contents ?? []);
    if (table) {
      await table.createEmbeddedDocuments("TableResult", results);
      await table.update({ formula });
    } else table = await foundry.documents.RollTable.create(/** @type {any} */ ({ name: name || t("NewTable"), formula, results }));
    await this.close();
    await table?.sheet.render({ force: true });
  }
}

/** Whether this seat can bring in what a tool gives. */
export const mayBring = (/** @type {unknown} */ gives) => (gives === "hero" ? mayMake() || heroes().length > 0 : Boolean(gives) && Boolean(game.user?.isGM));

/**
 * The button on a tool's row.
 * @param {PointerEvent} _event
 * @param {HTMLElement} target
 */
export function bringIn(_event, target) {
  const { brings, name = "" } = target.dataset;
  const app = { hero: () => new OfficialRead(null), foe: () => new FoeTextApp() }[brings ?? ""]?.() ?? new LinesApp(name);
  void app.render({ force: true });
}
