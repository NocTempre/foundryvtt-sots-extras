/**
 * The importer's window: the GM picks their own PDF, checks what is read of it, and has it written into the world.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { BOOKS_SOLD } from "./books.mjs";
import { articleItems, articleOf, entryItems, readArticles, readingOf, sites, sourceOfSite, writeArticles } from "./article-import.mjs";
import { valueOf, withReading } from "./readings.mjs";
import { Keeper } from "./keep.mjs";
import { pagePreview } from "./pdf.mjs";
import { library } from "../sheet/art.mjs";
import { hasBookRules } from "../rules/rules.mjs";
import { SCHEMA } from "./register.mjs";
import { SHELF, picker } from "./shelf.mjs";
import { takeOut } from "./take-out.mjs";
import { mayHold } from "../find.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { registers, recognise } from "./book-pages.mjs";
import { READINGS, readings } from "./book-read.mjs";
import { printedAt, asText, nameOf, reviewBook } from "./book-review.mjs";
import { importBook, BOOKS, books } from "./book-import.mjs";
import { OPTION_HOOK } from "../rules/options.mjs";
import { openOptions, rulesOf, turnOff } from "../rules/options-app.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Import");

/** @typedef {import("./book-review.mjs").ReviewItem} ReviewItem */
/** @typedef {import("./book-pages.mjs").Register} Register */

/** What a book's file ends in. */
const PDF = ".pdf";
/** How many steps an import has. */
const STEPS = 4;

/** Pixels a point in the review's page preview. */
const PREVIEW = 1.5;

/** @returns {Promise<Map<string, string>>} the server's path of each book PDF it holds, by book id */
export async function held() {
  try {
    const { files } = await picker().browse("data", SHELF);
    return new Map(/** @type {string[]} */ (files).map((p) => [decodeURIComponent(p.split("/").pop() ?? "").toLowerCase(), p]).filter(([n]) => n.endsWith(PDF)).map(([n, p]) => [n.slice(0, -PDF.length), p]));
  } catch {
    return new Map(); // no folder yet
  }
}

/**
 * The GM's window. A shelf of the books the importer knows, each with what
 * its last import brought; then, for one book, four steps in order: choose
 * the PDF, check it is the edition the importer measured, review every entry
 * against its page, and write what was kept to the world.
 */
export class ImporterApp extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-importer",
    classes: ["sots-extras", "sots-frame", "sots-importer"],
    window: { title: "SOTS-EXTRAS.Import.Title", resizable: true },
    position: opensAt("wide"),
    actions: { begin: ImporterApp.#onBegin, fetch: ImporterApp.#onFetch, save: ImporterApp.#onSave, shelf: ImporterApp.#onShelf, review: ImporterApp.#onReview, select: ImporterApp.#onSelect, toggle: ImporterApp.#onToggle, toggleAll: ImporterApp.#onToggleAll, choose: ImporterApp.#onChoose, read: ImporterApp.#onRead, import: ImporterApp.#onImport, take: ImporterApp.#onTake, openPack: ImporterApp.#onOpenPack, takeOut: ImporterApp.#onTakeOut, seeRules: ImporterApp.#onSeeRules },
  });

  static PARTS = partsOf("importer", ["shelf", "sites", "head", "steps", "pick", "status", "save", "list", "page", "lands", "own", "results", "foot"], { list: [""] });

  /** @type {Register[]} */
  #registers = [];
  /** @type {string} the book being imported, or "" on the shelf */
  #book = "";
  /** @type {import("./article-import.mjs").Site[]} */
  #sites = [];
  /** @type {import("./article-import.mjs").Site|null} the site whose articles are being imported, in place of a book */
  #site = null;
  /** @type {import("./article-import.mjs").Read[]} its articles, and once they are read only the picked ones */
  #articles = [];
  /** @type {import("./article.mjs").Post[]} the site's articles with nothing to import */
  #reading = [];
  #step = 1;
  /** @type {{reg: Register, pdf: Awaited<ReturnType<typeof import("./pdf.mjs").openPdf>>}|null} */
  #found = null;
  #status = "";
  /** @type {ReviewItem[]} */
  #items = [];
  /** @type {Set<string>} */
  #skip = new Set();
  #selected = "";
  /** @type {Map<number, {src: string, width: number, height: number}>} */
  #previews = new Map();
  /** @type {{name: string, misses: string[]}[]} */
  #results = [];
  /** @type {import("./keep.mjs").Kept[]} what the import left as the table has it */
  #kept = [];
  #busy = false;
  /** @type {Map<string, string>} the book PDFs the server holds, read on the shelf */
  #held = new Map();
  /** @type {File|null} the PDF picked from this computer, kept to save to the server */
  #file = null;
  #address = "";

  /** The short name of the book being imported, which its pages are (page-links.mjs). */
  get printed() {
    return this.#registers.find((r) => r.book.id === this.#book)?.book.short ?? "";
  }

  /** The picked PDF's own address, for as long as it is picked; empty for one the server holds. */
  get picked() {
    if (!this.#file) return "";
    this.#address ||= URL.createObjectURL(this.#file);
    return this.#address;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if (!this.#registers.length) this.#registers = (await registers()).filter((r) => r.schema === SCHEMA);
    if (!this.#sites.length) this.#sites = await sites();
    if (!this.#book) this.#held = await held();
    const done = books();
    const art = library();
    const ready = new Map(this.#registers.map((r) => {
      const last = mayHold(done, r.book.id);
      const cover = art.find((e) => e.book === r.book.id && e.use === "ribbon") ?? art.find((e) => e.book === r.book.id && e.use === "cover");
      return [r.book.id, { id: r.book.id, ready: true, label: r.book.label, cover: last ? (cover?.path ?? "") : "", imported: Boolean(last), held: this.#held.has(r.book.id), summary: last ? t("Summary", { art: String(last.art), foes: String(last.foes), heroes: String(last.heroes) }) : "", date: last ? new Date(last.at).toLocaleDateString() : "" }];
    }));
    // every book the game has, the ones the importer does not read yet too; each says where to get it until its PDF is on the server
    const sold = new Map(BOOKS_SOLD.map((b) => [b.id, b]));
    const shelf = [...new Set([...sold.keys(), ...ready.keys()])].map((id) => {
      const b = sold.get(id);
      return { id, label: b?.label ?? "", held: this.#held.has(id), rules: hasBookRules(id), ...ready.get(id), buy: this.#held.has(id) ? "" : (b?.buy ?? ""), buyTip: t(b?.free ? "BuyFree" : "BuyTip") };
    });
    const reg = this.#registers.find((r) => r.book.id === this.#book);
    const site = this.#site;
    const choosing = Boolean(site) && this.#step === 1;
    const selected = this.#items.find((i) => i.key === this.#selected) ?? null;
    const groups = [...new Set(this.#items.map((i) => i.group))].map((group) => {
      const items = this.#items.filter((i) => i.group === group);
      return { group, label: items[0]?.heading ?? t(`Group.${group}`), colour: items[0]?.colour ?? "", ...this.#ticked(items), items: items.map((i) => ({ ...i, kept: !this.#skip.has(i.key), on: i.key === this.#selected, rules: choosing ? this.#rulesAt(i.key) : null })) };
    });
    const kept = this.#items.filter((i) => !this.#skip.has(i.key)).length;
    return Object.assign(context, {
      shelf: !reg && !site,
      sites: this.#sites.map((s) => {
        const { site: { id, label, host }, articles, reading = [] } = s;
        const book = sourceOfSite(s).book.id;
        const n = mayHold(done, book)?.articles?.length ?? 0;
        const of = Object.keys(articles).length;
        return { id, book, label, url: `https://${host}/`, about: t(`Web.About.${id}`), imported: n > 0, count: n ? t("Web.Imported", { n, of }) : t("Web.Count", { n: of }), read: reading.length ? t("Web.ToRead", { n: reading.length }) : "" };
      }),
      site: Boolean(site),
      choosing,
      readLabel: t(kept === 1 ? "Web.ReadOne" : "Web.Read", { n: kept }),
      reading: choosing ? this.#reading : [],
      books: shelf,
      book: reg?.book.label ?? site?.site.label ?? "",
      steps: Array.from({ length: STEPS }, (_, i) => i + 1).map((n) => ({ n, label: t(`${site ? "Web.Step" : "Step"}.${n}`), on: n === this.#step, done: n < this.#step })),
      step: { [this.#step]: true },
      status: this.#status,
      busy: this.#busy,
      found: Boolean(this.#found),
      held: this.#held.has(this.#book),
      canSave: Boolean(this.#file) && !this.#held.has(this.#book),
      groups,
      all: this.#ticked(this.#items),
      tally: t(choosing ? "Web.Picked" : "Checked", { n: String(kept), of: String(this.#items.length) }),
      kept,
      selected: selected && this.#selection(selected),
      own: this.#kept,
      yesNo: { false: t("Kept.No"), true: t("Kept.Yes") },
      results: this.#results.map((r) => ({ ...r, misses: r.misses.join(", ") })),
    });
  }

  /** How the optional rules of an article in the list stand; null for one that brings none. */
  #rulesAt(/** @type {string} */ key) {
    const from = this.#articles.find((a) => a.key === key);
    return from ? rulesOf(from) : null;
  }

  /**
   * Opens the importer on a book, or on the list of a site's articles with one of them ticked.
   * @param {string} book the id its import is noted under
   * @param {string} [article]
   */
  static async openOn(book, article = "") {
    const app = /** @type {ImporterApp} */ (foundry.applications.instances.get("sots-extras-importer") ?? new ImporterApp());
    await app.render({ force: true });
    app.bringToFront();
    // an import under way is not dropped for it
    if (app.#busy) return;
    const site = app.#sites.find((s) => sourceOfSite(s).book.id === book);
    if (!site) {
      await app.#begin(book);
      return;
    }
    await app.#choose(site);
    if (app.#items.some((i) => i.key === article && !i.off) && app.#skip.delete(article)) await app.render();
    app.element.querySelector(`[data-key="${article}"]`)?.scrollIntoView({ block: "center" });
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSeeRules(_event, target) {
    await openOptions(target.dataset.from);
  }

  /**
   * How much of a list is ticked, for the box that ticks all of it.
   * @param {ReviewItem[]} items
   */
  #ticked(items) {
    const open = items.filter((i) => !i.off);
    const kept = open.filter((i) => !this.#skip.has(i.key)).length;
    const every = kept > 0 && kept === open.length;
    const some = kept > 0 && !every;
    return { every, some, state: some ? "mixed" : String(every) };
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    const input = /** @type {HTMLInputElement|null} */ (part.querySelector("input[type=file]"));
    input?.addEventListener("change", () => {
      void this.#pick(input.files?.[0]);
    });
    for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("[data-reading]"))) {
      el.addEventListener("change", () => {
        void this.#type(el);
      });
    }
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    if (!options.parts.includes("page")) return;
    // the box the entry reads, in view on its page
    this.element.querySelector(".sots-importer-box")?.scrollIntoView({ block: "center" });
    this.element.querySelector(".sots-importer-read")?.scrollIntoView({ block: "start" });
  }

  /**
   * The selected entry with its page, and the box it reads as shares of the page.
   * @param {ReviewItem} item
   */
  #selection(item) {
    const reg = this.#registers.find((r) => r.book.id === this.#book);
    const page = this.#previews.get(item.page);
    const pct = (/** @type {number} */ n, /** @type {number} */ of) => `${((n / of) * 100).toFixed(2)}%`;
    return {
      ...item,
      misses: item.misses.map((m) => (m.includes(" ") ? m : nameOf(m))),
      article: this.#site && articleOf(this.#site, this.#articles, item),
      printed: printedAt(item.page, reg),
      preview: page?.src ?? "",
      box: page && item.box && { left: pct(item.box.x0, page.width), top: pct(item.box.y0, page.height), width: pct(item.box.x1 - item.box.x0, page.width), height: pct(item.box.y1 - item.box.y0, page.height) },
    };
  }

  /**
   * Keeps what the GM typed over a reading; a blank field goes back to the book's.
   * @param {HTMLInputElement} el
   */
  async #type(el) {
    const item = this.#items.find((i) => i.key === this.#selected);
    const field = item?.fields?.find((f) => f.key === el.dataset.reading);
    if (!item || !field) return;
    const value = valueOf(field.kind, el.value);
    if (value === null && el.value.trim()) ui.notifications?.warn(t("NotNumber", { field: field.key }), { console: false });
    const own = value !== null && asText(value) !== field.read ? value : null;
    await game.settings?.set(MODULE_ID, READINGS, /** @type {any} */ (withReading(readings(), this.#site ? sourceOfSite(this.#site).book.id : this.#book, item.key, field.key, own)));
    field.said = own === null ? field.read : asText(own);
    if (item.judge) {
      item.misses = item.judge();
      item.low = item.misses.length > 0;
    }
    await this.render();
  }

  /** @param {Blob|undefined} file a File picked here keeps, to save to the server */
  async #pick(file) {
    if (!file) return;
    await this.#release();
    this.#status = t("Reading");
    await this.render();
    const got = await recognise(file);
    if ("problem" in got) this.#status = got.problem;
    else if (got.reg.book.id !== this.#book) {
      await got.pdf.release();
      this.#status = t("Other", { book: got.reg.book.label, want: this.#registers.find((r) => r.book.id === this.#book)?.book.label ?? "" });
    } else {
      this.#found = got;
      this.#file = file instanceof File ? file : null;
      this.#step = 2;
      this.#status = t("Found", { book: got.reg.book.label });
    }
    await this.render();
  }

  async #release() {
    await this.#found?.pdf.release();
    this.#found = null;
    this.#file = null;
    URL.revokeObjectURL(this.#address);
    this.#address = "";
    for (const item of this.#items) if (item.thumb) URL.revokeObjectURL(item.thumb);
    this.#items = [];
    this.#site = null;
    this.#articles = [];
    this.#reading = [];
    this.#skip = new Set();
    this.#previews = new Map();
    this.#selected = "";
    this.#results = [];
    this.#kept = [];
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onBegin(_event, target) {
    await this.#begin(String(target.dataset.book));
  }

  async #begin(/** @type {string} */ book) {
    await this.#release();
    this.#book = book;
    this.#step = 1;
    this.#status = "";
    await this.render();
  }

  /**
   * Takes out what a book or a site's articles brought; another book's word, and
   * what the GM changed by hand, stay.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTakeOut(_event, target) {
    const id = String(target.dataset.book);
    const book = [...this.#registers, ...this.#sites.map(sourceOfSite)].find((r) => r.book.id === id)?.book.label ?? id;
    const left = await takeOut(id, book);
    if (left === null) return;
    // with nothing of it left, the shelf offers it as new
    if (!left) await game.settings?.set(MODULE_ID, BOOKS, Object.fromEntries(Object.entries(books()).filter(([k]) => k !== id)));
    // a rule with nothing left to say it is no longer played by
    await turnOff(id);
    await this.render();
  }

  /** @this {ImporterApp} */
  static async #onShelf() {
    await this.#release();
    this.#book = "";
    this.#status = "";
    await this.render();
  }

  /**
   * Reads the book's PDF from the server, then as if picked.
   * @this {ImporterApp}
   */
  static async #onFetch() {
    const path = this.#held.get(this.#book);
    if (!path || this.#busy) return;
    this.#status = t("Reading");
    await this.render();
    const blob = await fetch(foundry.utils.getRoute(path)).then((r) => (r.ok ? r.blob() : null), () => null);
    if (blob) {
      await this.#pick(blob);
      return;
    }
    this.#status = t("FetchFailed");
    await this.render();
  }

  /**
   * Puts the picked PDF in the server's book folder, as the GM could by hand.
   * @this {ImporterApp}
   */
  static async #onSave() {
    if (!this.#file || this.#busy) return;
    this.#busy = true;
    this.#status = t("Saving");
    await this.render();
    try {
      try {
        await picker().createDirectory("data", SHELF);
      } catch {
        // it is there already
      }
      const res = await picker().upload("data", SHELF, new File([this.#file], `${this.#book}.pdf`, { type: "application/pdf" }), {}, { notify: false });
      if (!res?.path) throw new Error("not saved");
      this.#held.set(this.#book, res.path);
      this.#status = t("Saved");
    } catch {
      this.#status = t("SaveFailed");
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * Reads the book without writing, for the review.
   * @this {ImporterApp}
   */
  static async #onReview() {
    if (!this.#found || this.#busy) return;
    this.#busy = true;
    this.#status = t("Reading");
    await this.render();
    try {
      this.#items = await reviewBook(this.#found.reg, this.#found.pdf);
      // a low match is left unchecked, so nothing doubtful is written silently
      this.#skip = new Set(this.#items.filter((i) => i.low).map((i) => i.key));
      this.#step = 3;
      this.#status = "";
      await this.#show(this.#items.find((i) => i.low) ?? this.#items[0]);
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /** @param {ReviewItem|undefined} item */
  async #show(item) {
    if (item) this.#selected = item.key;
    if (!item || !this.#found) return;
    if (!this.#previews.has(item.page)) this.#previews.set(item.page, await pagePreview(this.#found.pdf.doc, item.page, PREVIEW));
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSelect(_event, target) {
    await this.#show(this.#items.find((i) => i.key === target.closest("[data-key]")?.getAttribute("data-key")));
    await this.render();
  }

  /**
   * @this {ImporterApp}
   * @param {Event} event
   * @param {HTMLElement} target
   */
  static async #onToggle(event, target) {
    event.stopPropagation();
    const key = String(target.closest("[data-key]")?.getAttribute("data-key"));
    if (this.#skip.has(key)) this.#skip.delete(key);
    else this.#skip.add(key);
    await this.render();
  }

  /**
   * Ticks a whole list, or one group of it; with all of it ticked, clears it.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onToggleAll(_event, target) {
    const { group } = target.dataset;
    const items = this.#items.filter((i) => !i.off && (group === undefined || i.group === group));
    const { every } = this.#ticked(items);
    for (const { key } of items) {
      if (every) this.#skip.add(key);
      else this.#skip.delete(key);
    }
    await this.render();
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onChoose(_event, target) {
    const site = this.#sites.find((s) => s.site.id === target.dataset.site);
    if (site && !this.#busy) await this.#choose(site);
  }

  /**
   * Lists a site's articles: those imported before are ticked, or the first
   * time all but the ones marked playtest or optional.
   * @param {import("./article-import.mjs").Site} site
   */
  async #choose(site) {
    await this.#release();
    this.#book = "";
    this.#site = site;
    this.#step = 1;
    this.#busy = true;
    this.#status = t("Web.Listing", { site: site.site.label });
    await this.render();
    try {
      [this.#articles, this.#reading] = [await readArticles(site), await readingOf(site)];
      this.#items = articleItems(this.#articles);
      const had = mayHold(books(), sourceOfSite(site).book.id)?.articles ?? [];
      this.#skip = new Set(this.#articles.filter((a) => !a.read || (had.length ? !had.includes(a.key) : a.article.tag)).map((a) => a.key));
      this.#status = "";
    } catch {
      this.#status = t("Web.Failed", { site: site.site.label });
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * Reads the ticked articles for the review.
   * @this {ImporterApp}
   */
  static async #onRead() {
    if (!this.#site || this.#busy) return;
    this.#articles = this.#articles.filter((a) => !this.#skip.has(a.key));
    this.#items = entryItems(this.#site, this.#articles);
    this.#skip = new Set(this.#items.filter((i) => i.low).map((i) => i.key));
    this.#step = 3;
    await this.#show(this.#items.find((i) => i.low) ?? this.#items[0]);
    await this.render();
  }

  /** @this {ImporterApp} */
  static async #onImport() {
    const found = this.#found;
    const site = this.#site;
    if (!(found || site) || this.#busy) return;
    this.#busy = true;
    this.#step = 4;
    this.#status = t("Importing", { book: found?.reg.book.label ?? site?.site.label });
    await this.render();
    try {
      const keeper = new Keeper();
      if (found) this.#results = await importBook(found.reg, found.pdf, this.#skip, keeper);
      else if (site) this.#results = await writeArticles(site, this.#articles, this.#skip, keeper);
      this.#kept = keeper.kept;
      this.#status = t("Done", { n: this.#results.length });
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onOpenPack(_event, target) {
    await /** @type {any} */ (game.packs?.get(String(target.dataset.pack)))?.render(true);
  }

  /**
   * Puts the book's word over a value the table changed.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTake(_event, target) {
    const row = this.#kept.find((k) => k.id === target.closest("[data-kept]")?.getAttribute("data-kept"));
    if (!row || row.taken) return;
    await row.take();
    await this.render();
  }

  /** @override */
  async _onClose(/** @type {any} */ options) {
    await this.#release();
    return super._onClose(options);
  }
}

export function registerImporter() {
  // a rule turned on or off shows on its article's line
  Hooks.on(/** @type {any} */ (OPTION_HOOK), () => {
    void foundry.applications.instances.get("sots-extras-importer")?.render();
  });
  Hooks.once("init", () => {
    game.settings?.registerMenu(MODULE_ID, "importer", {
      name: "SOTS-EXTRAS.Import.Title",
      label: "SOTS-EXTRAS.Import.Open",
      hint: "SOTS-EXTRAS.Import.Hint",
      icon: "fa-solid fa-book-open",
      type: /** @type {any} */ (ImporterApp),
      restricted: true,
    });
    game.settings?.register(MODULE_ID, READINGS, /** @type {any} */ ({ scope: "world", config: false, type: Array, default: [] }));
    game.settings?.register(MODULE_ID, BOOKS, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
  });
  // a way in at the foot of the Compendium sidebar, for the GM
  Hooks.on("renderCompendiumDirectory", (/** @type {any} */ _app, /** @type {HTMLElement} */ html) => {
    if (!game.user?.isGM || html.querySelector(".sots-importer-open")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sots-importer-open";
    button.innerHTML = `<i class="fa-solid fa-book-open"></i> ${t("Open")}`;
    // one importer window: a second click brings it forward
    button.addEventListener("click", () => {
      void (/** @type {any} */ (foundry).applications.instances.get("sots-extras-importer") ?? new ImporterApp()).render({ force: true });
    });
    const footer = html.querySelector(".directory-footer") ?? html.appendChild(Object.assign(document.createElement("footer"), { className: "directory-footer action-buttons" }));
    footer.append(button);
  });
}
