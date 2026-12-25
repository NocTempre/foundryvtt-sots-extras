/**
 * What a tool on the web gives, brought in: a hero goes through the window that
 * reads an official sheet, and lines of text, such as names or plot hooks,
 * become results of one of Foundry's own Rollable Tables or a page of a journal.
 * A foe has a window of its own (foe-window.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { OfficialRead } from "../sheet/official-read.mjs";
import { heroes, mayMake } from "../sheet/own-heroes.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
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
/** The mark of a journal made here, which can take more. */
const LINES = "lines";

/** The GM's own Rollable Tables that can take another line. */
const tables = () => /** @type {any[]} */ (game.tables?.contents ?? []).filter((x) => !tableOf(x) && x.isOwner && canGrow(String(x.formula), x.results.contents)).sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));

/** The journals made here before. */
const journals = () => /** @type {any[]} */ (game.journal?.contents ?? []).filter((x) => x.isOwner && x.getFlag(MODULE_ID, LINES)).sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));

/** A name no table and no journal has yet: this one, or with the next number after it. */
function freeName(/** @type {string} */ name) {
  const taken = new Set([...game.tables ?? [], ...game.journal ?? []].map((/** @type {any} */ x) => x.name));
  let n = 1;
  while (taken.has(n > 1 ? `${name} (${n})` : name)) n += 1;
  return n > 1 ? `${name} (${n})` : name;
}

/** A line as HTML: a card's title stands out over what is under it. */
function htmlOf(/** @type {string} */ line) {
  const [first, ...rest] = line.split("\n").map(esc);
  return rest.length ? [`<strong>${first}</strong>`, ...rest].join("<br>") : first;
}

/**
 * Keeps paragraphs at the end of a journal's last page of text, or in a new journal.
 * @param {any} journal undefined for a new one
 * @param {string} name a new one's
 * @param {string} content
 */
async function writeJournal(journal, name, content) {
  // the journal's own title is over the page already
  const page = { name, type: "text", title: { show: false }, text: { content } };
  if (!journal) return /** @type {any} */ (await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name, pages: [page], flags: { [MODULE_ID]: { [LINES]: true } } })));
  const last = journal.pages.contents.filter((/** @type {any} */ p) => p.type === "text").sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort).at(-1);
  if (last) await last.update({ "text.content": `${last.text.content ?? ""}${content}` });
  else await journal.createEmbeddedDocuments("JournalEntryPage", [{ ...page, name: journal.name }]);
  return journal;
}

/** Lines pasted, checked, and added to a table or kept in a journal. */
class LinesApp extends RedrawsParts(PasteApp) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: `${MODULE_ID}-lines`,
    classes: ["sots-extras", "sots-frame", "sots-official", "sots-lines"],
    window: { title: "SOTS-EXTRAS.WebTools.LinesTitle", icon: "fa-solid fa-table-list", resizable: true },
    position: opensAt("note"),
    actions: { another: LinesApp.#onAnother, add: LinesApp.#onAdd },
  });

  static PARTS = partsOf("lines", ["ask", "into", "list", "foot"], { list: [".sots-lines-list"] });

  /** @type {{text: string, on: boolean}[]} */
  #lines = [];
  #table = NEW;
  #name;
  #busy = false;

  /** @param {string} name what a new table is called until the GM says otherwise */
  constructor(name) {
    super({});
    this.#name = freeName(name);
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
    const picks = [...tables(), ...journals()];
    if (this.#table !== JOURNAL && !picks.some((x) => x.id === this.#table)) this.#table = NEW;
    const option = (/** @type {any} */ x) => ({ id: x.id, name: x.name, on: x.id === this.#table });
    return {
      ...await super._prepareContext(options),
      lines: this.#lines.map((l, i) => ({ ...l, i })),
      news: [option({ id: NEW, name: t("NewTable") }), option({ id: JOURNAL, name: t("NewJournal") })],
      had: [{ label: t("Tables"), picks: tables().map(option) }, { label: t("Journals"), picks: journals().map(option) }].filter((x) => x.picks.length),
      fresh: [NEW, JOURNAL].includes(this.#table),
      name: this.#name,
      count: this.#ticked().length,
      add: this.#says(),
    };
  }

  /**
   * Lists the lines of the text.
   * @override
   */
  take(/** @type {string} */ text) {
    this.#lines = linesOf(text).map((line) => ({ text: line, on: true }));
    if (this.#lines.length) void this.render();
  }

  /**
   * Takes what was ticked or typed; only a pick draws the window anew.
   * @override
   */
  changed(/** @type {HTMLInputElement} */ field) {
    const [what, id = ""] = field.name.split(".");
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
    const html = this.#ticked().map((l) => htmlOf(l.text));
    if (this.#busy || !html.length) return;
    this.#busy = true;
    const name = trimmed(this.#name);
    const kept = journals().find((x) => x.id === this.#table);
    if (kept || this.#table === JOURNAL) {
      const journal = await writeJournal(kept, name || t("NewJournal"), html.map((line) => `<p>${line}</p>`).join(""));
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
