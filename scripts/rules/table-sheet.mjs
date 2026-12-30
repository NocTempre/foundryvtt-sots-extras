/**
 * The sheet of a rules table kept as a Rollable Table: the quick reference's
 * own page to read, on every seat, and for the GM the same rows as a grid to
 * type in, put in order, add to and take from. It opens from a right click on
 * the quick references' tools, from Foundry's own list of tables or by a link.
 */
import { KeepsTyping } from "../sheet/writes.mjs";
import { menuOf } from "../menu.mjs";
import { WithPen } from "../frame.mjs";
import { listOf, minutesSaid, words } from "../text.mjs";
import { signed } from "../sheet/how-math.mjs";
import { openAskTest } from "./ask-test.mjs";
import { bandColumns } from "./bands.mjs";
import { bookWord, pageOf, rulesValues, sameRows, setTable } from "./rules.mjs";
import { changeRows, docOf, rowsIn, tableOf } from "./table-docs.mjs";
import { EDITS, gridOf, moveRow, placeOf, putCell, webAddress, wholeNumbers, wireRows } from "./table-grid.mjs";
import { columnsOf } from "./table-schema.mjs";
import { rowsOf, seedOf, TABLES } from "./table-store.mjs";
import { opensAt, WIDTHS } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { mayMake, heroes } from "../sheet/own-heroes.mjs";

/** @typedef {import("./table-schema.mjs").TableSpec} TableSpec */
/** @typedef {Record<string, any>} Row */
/** @typedef {{page: string, none?: string, heads?: string[], brings?: boolean, rows?: {cells: {text: string, prose?: boolean, asks?: boolean, href?: string}[], asks?: number, brings?: string}[], bands?: object[], parts?: object[]}} Content what a panel shows; asks: the Difficulty a click on the row asks a test of; brings: what a tool on the web gives that this seat can bring in */

const { DocumentSheetV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Reference");
/** The band past a track's last: out of the fight. */
const OUT = 3;
/** More columns than this want a wide panel. */
const COLUMNS = 4;
/** How wide a panel opens: to read, with bands or prose in it, and to edit. */
const WIDTH = { plain: WIDTHS.slim, wide: WIDTHS.form, edit: WIDTHS.wide };

/** The window a quick reference stands in. */
export const panelId = (/** @type {string} */ id) => `sots-extras-reference-${id}`;

/**
 * What each band of a track does: in the table's own words, else as the rules values say it.
 * @param {"health"|"morale"} track
 * @param {Row[]} rows
 */
function bandLines(track, rows) {
  const v = /** @type {Partial<Record<string, number>>} */ (rulesValues());
  const rangeOf = (/** @type {number|null} */ from, /** @type {number|null} */ to) => {
    if (from === null) return t("Range.up", { to: String(to) });
    return to === null ? t("Range.below", { from: String(from) }) : t("Range.span", { from: String(from), to: String(to) });
  };
  return bandColumns(rows).map(({ name, from, to }, band) => {
    const penalty = rows[band]?.penalty;
    const says = [];
    if ((band === 1 || band === 2) && v[`${track}Test`] !== undefined) says.push(t(`Band.test.${track}`, { n: String(v[`${track}Test`]) }));
    if (penalty) says.push(t("Band.penalty", { n: String(penalty) }));
    if (band === 2 && v.healDivisor !== undefined) says.push(t("Band.heal", { n: String(v.healDivisor) }));
    if (band === 2 && v[`${track}Lasting`] !== undefined) says.push(t("Band.lasting", { n: String(v[`${track}Lasting`]) }));
    if (band === 2 && track === "health" && v.bleedLoss) says.push(v.bleedEvery ? t("Band.bleedEvery", { n: String(v.bleedLoss), time: minutesSaid(v.bleedEvery) }) : t("Band.bleed", { n: String(v.bleedLoss) }));
    if (band === OUT) says.push(t("Band.out"));
    const does = String(rows[band]?.does ?? "");
    return { name, range: rangeOf(from, to), says: does ? [does] : says };
  });
}

/** What a quick reference that holds nothing says: to the GM, how to fill it. */
export const noneOf = (/** @type {string} */ id, /** @type {string} */ page) => {
  const empty = page ? "EmptyTable" : "EmptyOwn";
  return t(game.user?.isGM ? empty : "NoneYet", { page, name: t(`${id}.Title`) });
};

/**
 * A table as its quick reference shows it. A row with an address is a link to it, and one with a picture has it over its name.
 * @param {TableSpec} spec
 * @param {Row[]} rows
 * @returns {Content} no rows and no bands while it holds none
 */
export function tableContent(spec, rows) {
  const page = pageOf(spec.id);
  const none = noneOf(spec.id, page);
  if (spec.reference?.layout === "bands") {
    const bands = bandLines(spec.id === "moraleBands" ? "morale" : "health", rows);
    return bands.length ? { page, bands } : { page, none };
  }
  if (!rows.length) return { page, none };
  /** @type {(c: import("./table-schema.mjs").Column, value: any) => string} yes is a word, no an empty cell, and a change to a number has its sign */
  const said = (c, value) => {
    if (c.type === "boolean") return value ? (game.i18n?.localize("COMMON.Yes") ?? "") : "";
    return typeof value === "number" && spec.reference?.signed?.includes(c.key) ? signed(value) : String(value ?? "");
  };
  // a column no row fills is left out: not every book prints it
  const columns = columnsOf(spec).filter((c) => c.type !== "image" && (spec.reference?.shows?.includes(c.key) ?? true) && rows.some((r) => said(c, r[c.key])));
  // a level of Difficulty asks the heroes for a test of it
  const asks = (/** @type {Row} */ r) => (spec.id === "difficulty" && game.user?.isGM && typeof r.n === "number" ? { asks: r.n } : {});
  const address = columnsOf(spec).find((c) => c.type === "url")?.key ?? "";
  const picture = columnsOf(spec).find((c) => c.type === "image")?.key ?? "";
  const brings = rows.some((r) => mayBring(r.gives));
  return {
    page,
    brings,
    heads: columns.map((c) => game.i18n?.localize(`SOTS-EXTRAS.Rules.Table.${spec.id}.${c.key}`) ?? c.key),
    rows: rows.map((r) => ({ ...asks(r), ...(mayBring(r.gives) ? { brings: r.gives } : {}), cells: columns.map((c, i) => ({ ...(i === 0 && r[address] ? { href: r[address] } : {}), ...(i === 0 && r[picture] ? { img: r[picture] } : {}), text: said(c, r[c.key]), prose: c.type === "text", asks: c.key === "n" && "asks" in asks(r) })) })),
  };
}

/** Whether a panel wants the room: bands side by side, rows with prose in them, or many columns. */
export const isWide = (/** @type {Content} */ content) => Boolean(content.bands) || Boolean(content.rows?.[0]?.cells.some((c, _i, row) => Boolean(c.prose) || row.length > COLUMNS));

/**
 * Asks heroes for a test of the Difficulty in the row pressed.
 * @param {Event} _event
 * @param {HTMLElement} target
 */
export function askRow(_event, target) {
  // the row's own hint would stand over the board
  game.tooltip?.deactivate();
  void openAskTest(Number(target.closest("tr")?.dataset.asks));
}

/** A rules table's sheet: its quick reference to read, its grid to edit. */
export class TableSheet extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(DocumentSheetV2))), "editTable") {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    tag: "form",
    classes: ["sots-extras", "sots-frame", "sots-reference", "sots-table-sheet"],
    window: { resizable: true, minimizable: true },
    position: opensAt("slim"),
    form: { handler: TableSheet.#onSave, submitOnChange: true, closeOnSubmit: false },
    actions: {
      askTest: askRow,
      bringIn,
      editTable: TableSheet.#onEdit,
      useBook: TableSheet.#onUseBook,
      bringBack: TableSheet.#onBringBack,
      addRow: TableSheet.#onChange,
      removeRow: TableSheet.#onChange,
      addEntry: TableSheet.#onChange,
      removeEntry: TableSheet.#onChange,
    },
  });

  static PARTS = partsOf("table-sheet", ["grid", "read"], { grid: [""] });

  /** Whether the GM has the grid out. */
  #editing = false;

  /** The table it shows. */
  get spec() {
    return /** @type {TableSpec} */ (TABLES[tableOf(this.document)]);
  }

  /** @returns {string} */
  get title() {
    return String(/** @type {any} */ (this.document).name);
  }

  /** Where the book prints it. */
  get printed() {
    return pageOf(this.spec.id);
  }

  /** @override */
  _initializeApplicationOptions(/** @type {any} */ options) {
    const all = super._initializeApplicationOptions(options);
    const id = tableOf(options.document);
    // the world's own table of a reference stands in that reference's window; a copy, or the steps the walk shows, in one of its own
    if (docOf(id) === options.document) all.id = id === "heroSteps" ? `sots-extras-table-${id}` : panelId(id);
    // that one is edited by a right click on its button in the scene controls; any other is a sheet with a pen
    if (all.id === panelId(id)) all.classes = [...all.classes, "sots-loose"];
    const spec = /** @type {TableSpec|undefined} */ (TABLES[id]);
    all.window = { ...all.window, icon: `fa-solid ${spec?.reference?.icon ?? "fa-table-list"}` };
    return all;
  }

  /** @override */
  _configureRenderOptions(/** @type {any} */ options) {
    super._configureRenderOptions(options);
    if (options.isFirstRender) {
      this.#editing = Boolean(options.editing && this.mayEdit);
      // Foundry has filled in where the window stands by now, with the width every table starts from
      options.position = { ...options.position, width: this.#width(), height: "auto" };
    }
  }

  /** Whether the grid is out, for the title bar's switch. */
  get editing() {
    return this.#editing;
  }

  get mayEdit() {
    return Boolean(game.user?.isGM && this.isEditable);
  }

  /** @override */
  get hasPen() {
    return this.mayEdit && !this.options.classes.includes("sots-loose");
  }

  /** Shows it to be read, or with its grid out, whether it is open already or not. */
  async show(editing = false) {
    if (!this.rendered) {
      await this.render(/** @type {any} */ ({ force: true, editing }));
      return;
    }
    this.bringToFront();
    if (editing !== this.#editing) await this.#turn();
  }

  /** Puts the grid out, or away. */
  async #turn() {
    if (!this.mayEdit) return;
    this.#editing = !this.#editing;
    await this.render();
    this.setPosition({ width: this.#width(), height: "auto" });
  }

  /** How wide it stands, for what it shows now. */
  #width() {
    if (this.#editing) return columnsOf(this.spec).length < COLUMNS ? WIDTH.wide : WIDTH.edit;
    return isWide(this.#content()) ? WIDTH.wide : WIDTH.plain;
  }

  #content() {
    return tableContent(this.spec, rowsOf(this.spec.id, rowsIn(this.document, this.spec)));
  }

  /** The rows the module starts the table with that are no longer in it, for one whose rows lead to an address: those are not to be typed from memory. */
  #gone() {
    const [address, name] = [columnsOf(this.spec).find((c) => c.type === "url")?.key, columnsOf(this.spec)[0].key];
    if (!address) return [];
    const rows = rowsIn(this.document, this.spec);
    return seedOf(this.spec.id).filter((s) => !rows.some((r) => r[address] === s[address] || r[name] === s[name]));
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    if (!this.#editing) return Object.assign(context, this.#content());
    const { spec } = this;
    const rows = rowsIn(this.document, spec);
    const book = bookWord().tables[spec.id];
    return Object.assign(context, { editing: true, gone: this.#gone().length ? game.i18n?.format("SOTS-EXTRAS.WebTools.BringBack", { list: listOf(this.#gone().map((r) => String(r[columnsOf(spec)[0].key]))) }) : "", changed: Boolean(book) && docOf(spec.id) === this.document && !sameRows(spec.id, rows, book), grid: gridOf(spec, rows, pageOf(spec.id)) });
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    // a row changes places by its grip
    wireRows(this.element, this.document.uuid, (of, from, to) => {
      void changeRows(this.document, this.spec, (rows) => {
        moveRow(rows, of, from, to);
        return rows;
      });
    });
  }

  /**
   * Words half typed go with their row where another GM moved it meanwhile.
   * @override
   */
  _preSyncPartState(/** @type {string} */ partId, /** @type {HTMLElement} */ next, /** @type {HTMLElement} */ prior, /** @type {any} */ state) {
    super._preSyncPartState(partId, next, prior, state);
    const field = document.activeElement;
    const row = field?.closest("[data-table-row]");
    if (!state.typed || !row || !prior.contains(row)) return;
    const cells = [...row.querySelectorAll("[name]")];
    const at = cells.indexOf(/** @type {Element} */ (field));
    const rows = [...next.querySelectorAll("[data-table-row]")];
    const drawn = (/** @type {Element} */ el) => el.getAttribute("value") ?? el.querySelector("[selected]")?.getAttribute("value") ?? el.textContent;
    // a row is known by its other cells: as they were drawn, or as typed since and only now saved
    const says = cells.map((el) => [drawn(el), /** @type {HTMLInputElement} */ (el).value]);
    const isIt = (/** @type {Element|undefined} */ tr) => {
      const now = [...(tr?.querySelectorAll("[name]") ?? [])];
      return now.length === cells.length && now.every((el, i) => i === at || says[i].includes(drawn(el)));
    };
    if (isIt(rows[Number(row.getAttribute("data-table-row"))])) return;
    const like = rows.filter(isIt);
    // of rows alike none is known to be it
    const name = like.length === 1 ? like[0].querySelectorAll("[name]")[at].getAttribute("name") : null;
    if (name) state.typed = { ...state.typed, at: `[name="${name}"]`, nth: 0 };
  }

  /**
   * What was typed goes into the table as each field is left: that field
   * alone, for the grid may have been drawn anew before the last one was saved.
   * @this {TableSheet}
   * @param {Event} event a field's change, or Enter pressed in one
   * @param {HTMLFormElement} form
   * @param {any} formData
   */
  static async #onSave(event, form, formData) {
    const field = event.type === "submit" ? document.activeElement : /** @type {Element|null} */ (event.target);
    const name = field?.closest("[name]")?.getAttribute("name") ?? "";
    if (!this.#editing || !this.mayEdit || !(name in formData.object) || !wholeNumbers(form, name) || !webAddress(form, name)) return;
    await changeRows(this.document, this.spec, (rows) => {
      putCell(rows, name, formData.object[name]);
      return rows;
    });
  }

  /**
   * A button of the grid adds or takes away.
   * @this {TableSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onChange(_event, target) {
    if (!this.mayEdit) return;
    const edit = EDITS[/** @type {keyof typeof EDITS} */ (target.dataset.action)];
    const at = placeOf(target);
    await changeRows(this.document, this.spec, (rows) => {
      edit(rows, at);
      return rows;
    });
  }

  /** @this {TableSheet} */
  static async #onUseBook() {
    if (!this.mayEdit) return;
    const title = String(game.i18n?.localize("SOTS-EXTRAS.Rules.UseBook"));
    // it is saved at once, and the GM's own rows are nowhere else
    const sure = await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title }, content: `<p>${game.i18n?.localize("SOTS-EXTRAS.Rules.UseBookSure")}</p>`, rejectClose: false }));
    if (sure) await setTable(this.spec.id, bookWord().tables[this.spec.id] ?? null);
  }

  /** @this {TableSheet} */
  static async #onBringBack() {
    const gone = this.#gone();
    if (this.mayEdit && gone.length) await changeRows(this.document, this.spec, (rows) => [...rows, ...gone]);
  }

  /** @this {TableSheet} */
  static async #onEdit() {
    await this.#turn();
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
  menuOf("importer").bringIn(target.dataset.brings ?? "", target.dataset.name ?? "");
}
