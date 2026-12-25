/**
 * The importer's window: one button brings in every book the GM has the PDF
 * of and every online article. Its report says what came in, what stayed as
 * the table has it and what was left out; the inspection sets each entry of
 * one source against its page, for when something looks wrong.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { BOOKS_SOLD } from "./books.mjs";
import { sites, sourceOfSite } from "./article-import.mjs";
import { BOOKS, books } from "./book-import.mjs";
import { recognise, registers } from "./book-pages.mjs";
import { READINGS } from "./book-read.mjs";
import { elsewhere, everything, goOn, importEverything, picked, registerRun, runImport, running, stopRun, unwatch, watch } from "./import-run.mjs";
import { Inspection } from "./inspection.mjs";
import { SCHEMA } from "./register.mjs";
import { dropSource, registerReport, report, swapKept } from "./report.mjs";
import { held, keepPdf } from "./shelf.mjs";
import { takeOut } from "./take-out.mjs";
import { library } from "../sheet/art.mjs";
import { OPTION_HOOK } from "../rules/options.mjs";
import { openOptions, turnOff } from "../rules/options-app.mjs";
import { hasBookRules } from "../rules/rules.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { opensAt } from "../window-size.mjs";
import { words } from "../text.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Import");

/** @typedef {Awaited<ReturnType<typeof readShelf>>} Shelf */

/** How long a swap keeps its buttons off, in milliseconds: the second click of a double one must not undo the first. */
const DOUBLE = 500;
/** How long the window waits before it draws an import's next steps, in milliseconds. */
const PACE = 100;

/** A count of things, in words. */
const counted = (/** @type {string} */ what, /** @type {number} */ n) => t(n === 1 ? `Run.${what}One` : `Run.${what}`, { n: String(n) });

/** What can be imported, and which PDFs there are. */
async function readShelf() {
  const [regs, webs, there, all] = await Promise.all([registers(), sites(), held(), everything()]);
  return { registers: regs.filter((r) => r.schema === SCHEMA), sites: webs, held: there, jobs: all.jobs };
}

/** The picture a book shows once it is imported. */
function coverOf(/** @type {string} */ id) {
  const art = library().filter((e) => e.book === id);
  return ["cover", "ribbon", "map"].map((use) => art.find((e) => e.use === use)?.path).find(Boolean) ?? "";
}

/** Where a book's PDF is, in words. */
function placeOf(/** @type {Shelf} */ shelf, /** @type {string} */ id) {
  if (shelf.held.has(id)) return t("Held");
  return t(picked.has(id) ? "Added" : "NeedsPdf");
}

/** What a book's last import brought, or how much a take-out has left of it. */
const broughtSays = (/** @type {ReturnType<typeof books>[string]} */ last) => (last.left ? t("Part", { n: String(last.left) }) : t("Summary", { art: String(last.art), foes: String(last.foes), heroes: String(last.heroes) }));

/** Every book the game has, each with where to get it until its PDF is there. */
function booksOn(/** @type {Shelf} */ shelf) {
  const done = /** @type {Partial<ReturnType<typeof books>>} */ (books());
  return BOOKS_SOLD.map(({ id, label, buy, free }) => {
    const last = done[id];
    const pdf = shelf.held.has(id) || picked.has(id);
    return {
      id,
      label,
      pdf,
      state: placeOf(shelf, id),
      cover: last ? coverOf(id) : "",
      summary: last ? broughtSays(last) : "",
      when: last ? t("When", { date: new Date(last.at).toLocaleDateString() }) : "",
      out: Boolean(last) || hasBookRules(id),
      buy: pdf ? "" : buy,
      buyTip: t(free ? "BuyFree" : "BuyTip"),
    };
  });
}

/** How many of a site's articles came in, or how much a take-out has left of them. */
function countOf(/** @type {number} */ n, /** @type {number} */ of, /** @type {number|undefined} */ left) {
  if (n && left) return t("Part", { n: String(left) });
  return n ? t("Web.Imported", { n, of }) : t("Web.Count", { n: of });
}

/** Each site's articles, and how many of them came in. */
function sitesOn(/** @type {Shelf} */ shelf) {
  const done = /** @type {Partial<ReturnType<typeof books>>} */ (books());
  return shelf.sites.map((s) => {
    const { site: { id, label, host }, articles, reading = [] } = s;
    const book = sourceOfSite(s).book.id;
    const n = done[book]?.articles?.length ?? 0;
    const left = done[book]?.left;
    const of = Object.keys(articles).length;
    return { id: book, label, url: `https://${host}/`, about: t(`Web.About.${id}`), out: n > 0, count: countOf(n, of, left), read: reading.length ? t("Web.ToRead", { n: reading.length }) : "" };
  });
}

/** Whether what a row is about still stands; what lies in a compendium cannot be told at once. */
const stands = (/** @type {string} */ uuid) => !uuid || uuid.startsWith("Compendium.") || Boolean(foundry.utils.fromUuidSync(uuid, { strict: false }));

/** What the report says of one source. */
function saysOf(/** @type {import("./report.mjs").SourceRow} */ row, /** @type {ReturnType<typeof running>} */ run) {
  switch (row.state) {
    case "done": return counted("Brought", row.n);
    case "failed": return row.why;
    case "skipped": return t("Run.NoPdf");
    case "now": return run?.doing ?? t("Run.Halfway");
    default:
      if (run) return t("Run.Waiting");
      return row.n ? t("Run.Part", { n: String(row.n) }) : t("Run.NotStarted");
  }
}

/** Where a kept value's picture is, for a value that is one: its path says little of it. */
const pictureAt = (/** @type {string} */ value) => (foundry.helpers.media.ImageHelper.hasImageExtension(value) ? foundry.utils.getRoute(value) : "");

/** The report as its tab draws it: how far the import is, or what it did. */
function reportView() {
  const run = running();
  const said = report();
  const sources = run?.sources ?? said.sources;
  const names = new Map(sources.map((s) => [s.id, s.label]));
  const named = (/** @type {{source: string}} */ row) => names.get(row.source) ?? "";
  const kept = said.kept.filter((k) => stands(k.uuid)).map((k) => ({ ...k, from: named(k), used: Boolean(k.back), yoursSrc: pictureAt(k.yours), bookSrc: pictureAt(k.book) }));
  const mine = kept.filter((k) => !k.used).length;
  const other = !run && elsewhere();
  const stopped = !run && !other && sources.some((s) => s.state === "wait" || s.state === "now");
  const failed = sources.filter((s) => s.state === "failed").length;
  const brought = sources.reduce((sum, s) => sum + s.n, 0);
  const headline = () => {
    if (run) return t("Run.Now", { name: sources[run.at]?.label ?? "", n: String(run.at + 1), of: String(sources.filter((s) => s.state !== "skipped").length) });
    if (other) return t("Run.Elsewhere");
    if (stopped) return t("Run.Stopped");
    return `${t("Run.Finished", { n: String(brought), kept: String(mine), left: String(said.left.filter((l) => !l.uuid).length) })}${failed ? t("Run.AndFailed", { n: String(failed) }) : ""}`;
  };
  return {
    running: Boolean(run),
    stopping: run?.stopping ?? false,
    percent: run?.percent ?? 0,
    stopped,
    headline: headline(),
    sources: sources.map((s) => ({ ...s, says: saysOf(s, run), again: !run && !other && s.state === "failed" })),
    kept: run ? [] : kept,
    swapAll: mine ? t("Kept.TakeAll", { n: String(mine) }) : t("Kept.BackAll", { n: String(kept.length) }),
    swapTo: mine > 0,
    left: run ? [] : said.left.map((l) => ({ ...l, from: named(l) })),
  };
}

/** The window, for the GM. */
export class ImporterApp extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-importer",
    classes: ["sots-extras", "sots-frame", "sots-importer"],
    window: { title: "SOTS-EXTRAS.Import.Title", resizable: true },
    position: opensAt("wide", "tall"),
    actions: {
      addPdfs: ImporterApp.#onAddPdfs,
      importAll: ImporterApp.#onImportAll,
      importOne: ImporterApp.#onImportOne,
      takeOut: ImporterApp.#onTakeOut,
      stop: ImporterApp.#onStop,
      goOn: ImporterApp.#onGoOn,
      swap: ImporterApp.#onSwap,
      swapAll: ImporterApp.#onSwapAll,
      inspect: ImporterApp.#onInspect,
      select: ImporterApp.#onSelect,
      toggle: ImporterApp.#onToggle,
      toggleAll: ImporterApp.#onToggleAll,
      importTicked: ImporterApp.#onImportTicked,
      seeRules: ImporterApp.#onSeeRules,
    },
  });

  static PARTS = partsOf("importer", ["tabs", "shelf", "sites", "progress", "kept", "left", "look", "list", "page", "lands", "foot"], { frame: [".sots-importer-body"], list: [""] });

  static TABS = { primary: { initial: "books", tabs: ["books", "articles", "report", "inspect"].map((id) => ({ id, label: `SOTS-EXTRAS.Import.Tab.${id}` })) } };

  /** @type {Shelf|null} read again whenever it may have changed */
  #shelf = null;
  /** What the shelf says of the PDFs last added. */
  #status = "";
  /** Whether a PDF added goes on the server. */
  #keeps = true;
  #busy = false;
  #inspection = new Inspection();
  /** What the inspection is doing, or why it could not. */
  #looks = "";
  #address = "";
  #addressOf = "";
  #timer = 0;
  /** Whether the report opens as soon as the import just asked for stands. */
  #follows = false;

  /** An import moved on: drawn at a steady pace, however fast its steps are. */
  #moved = () => {
    if (this.#timer) return;
    this.#timer = window.setTimeout(() => {
      this.#timer = 0;
      if (!running()) this.#shelf = null;
      if (!this.rendered) return;
      if (this.#follows && running()) {
        this.#follows = false;
        this.changeTab("report", "primary");
      } else void this.render();
    }, PACE);
  };

  /** The short name of the book looked at, which its pages are (page-links.mjs). */
  get printed() {
    return this.tabGroups.primary === "inspect" ? this.#inspection.short : "";
  }

  /** The address of the PDF picked on this computer for the book looked at; empty for one the server holds. */
  get picked() {
    const id = this.#inspection.job?.id ?? "";
    const file = picked.get(id);
    if (!file) return "";
    if (this.#addressOf !== id) {
      URL.revokeObjectURL(this.#address);
      this.#address = URL.createObjectURL(file);
      this.#addressOf = id;
    }
    return this.#address;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    if (options.isFirstRender && running()) this.tabGroups.primary = "report";
    this.#shelf ??= await readShelf();
    const shelf = this.#shelf;
    const run = running();
    const nothing = !run && !report().sources.length;
    const tabs = Object.values(this._prepareTabs("primary")).map((tab) => ({ ...tab, off: tab.id === "report" && nothing }));
    const open = String(this.tabGroups.primary);
    const { job } = this.#inspection;
    Object.assign(context, { tabs, on: { [open]: true }, busy: this.#busy, running: Boolean(run) || elsewhere() });
    if (open === "report") return Object.assign(context, { report: reportView() });
    if (open === "inspect") return Object.assign(context, { looks: this.#looks, ready: this.#inspection.ready, ...this.#inspection.view(), jobs: shelf.jobs.map((j) => ({ ...j, on: j.id === job?.id })) });
    const webs = shelf.jobs.filter((j) => j.site);
    return Object.assign(context, {
      books: booksOn(shelf),
      sites: sitesOn(shelf),
      status: this.#status,
      keeps: this.#keeps,
      all: `${counted("Books", shelf.jobs.length - webs.length)}, ${counted("Articles", webs.reduce((n, j) => n + j.size, 0))}`,
    });
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    watch(this.#moved);
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    const files = /** @type {HTMLInputElement|null} */ (part.querySelector("input[type=file]"));
    files?.addEventListener("change", () => {
      void this.#add([...(files.files ?? [])]);
    });
    const keep = /** @type {HTMLInputElement|null} */ (part.querySelector("[name=keep]"));
    keep?.addEventListener("change", () => {
      this.#keeps = keep.checked;
    });
    const source = /** @type {HTMLSelectElement|null} */ (part.querySelector("[name=source]"));
    source?.addEventListener("change", () => {
      void this.inspect(source.value);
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

  /** @override */
  changeTab(/** @type {any} */ tab, /** @type {any} */ group, /** @type {any} */ options = {}) {
    if (tab === "report" && !running() && !report().sources.length) return;
    super.changeTab(tab, group, options);
    if (this.rendered) void this.render();
  }

  /**
   * Opens one book or site beside its pages.
   * @param {string} id
   * @param {string} [key] the entry to look at
   */
  async inspect(id, key) {
    if (this.#busy) return;
    this.#shelf ??= await readShelf();
    const job = this.#shelf.jobs.find((j) => j.id === id);
    if (this.tabGroups.primary !== "inspect") this.changeTab("inspect", "primary");
    if (job && this.#inspection.job?.id === id && this.#inspection.ready) {
      await this.#inspection.show(key);
      await this.render();
      return;
    }
    this.#looks = job ? t("Looking", { name: job.label }) : "";
    this.#busy = true;
    await this.render();
    try {
      if (job) await this.#inspection.open(job, key);
      else await this.#inspection.close();
      this.#looks = "";
    } catch (error) {
      this.#looks = job?.site ? t("Web.Failed", { site: job.label }) : /** @type {Error} */ (error).message;
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * Opens the importer where a rule can be had: at its book, or on its article with nothing else ticked.
   * @param {string} source the id its import is noted under
   * @param {string} [article]
   */
  static async openOn(source, article = "") {
    const app = /** @type {ImporterApp} */ (foundry.applications.instances.get("sots-extras-importer") ?? new ImporterApp());
    await app.render({ force: true });
    app.bringToFront();
    // an import under way is not left for it
    if (app.#busy || running() || elsewhere()) return;
    if (article) {
      await app.inspect(source);
      await app.#inspection.only(article);
      await app.render();
      app.element.querySelector(".sots-importer-item.is-on")?.scrollIntoView({ block: "center" });
      return;
    }
    if (app.tabGroups.primary !== "books") app.changeTab("books", "primary");
    app.element.querySelector(`[data-book="${source}"]`)?.scrollIntoView({ block: "center" });
  }

  async #type(/** @type {HTMLInputElement} */ el) {
    await this.#inspection.type(String(el.dataset.reading), el.value);
    await this.render();
  }

  /**
   * Names each PDF picked, and keeps it on the server if asked to.
   * @param {File[]} files
   */
  async #add(files) {
    if (!files.length || this.#busy) return;
    this.#busy = true;
    /** @type {string[]} */
    const says = [];
    try {
      for (const file of files) {
        this.#status = t("Checking", { name: file.name });
        await this.render();
        says.push(await this.#addOne(file));
      }
    } finally {
      this.#busy = false;
      this.#shelf = null;
      this.#status = says.join(" ");
      await this.render();
    }
  }

  /**
   * @param {File} file
   * @returns {Promise<string>} what became of it
   */
  async #addOne(file) {
    const got = await recognise(file).catch(() => ({ problem: t("Unknown") }));
    if ("problem" in got) return `${file.name}: ${got.problem}`;
    const { id, label } = got.reg.book;
    await got.pdf.release();
    picked.set(id, file);
    if (!this.#keeps) return t("AddedHere", { book: label });
    return t((await keepPdf(id, file)) ? "Saved" : "SaveFailed", { book: label });
  }

  /**
   * Shows the report while an import runs; another click meanwhile changes nothing.
   * @param {() => Promise<void>} start
   */
  async #run(start) {
    if (this.#busy || running() || elsewhere()) return;
    this.#follows = true;
    await start();
    // one over before the window drew it still ends on its report
    this.#follow();
  }

  /** Turns to the report of the import just asked for, once. */
  #follow() {
    if (this.#follows && this.rendered) this.changeTab("report", "primary");
    this.#follows = false;
  }

  /** @this {ImporterApp} */
  static #onAddPdfs() {
    /** @type {HTMLInputElement|null} */ (this.element.querySelector("input[type=file]"))?.click();
  }

  /** @this {ImporterApp} */
  static async #onImportAll() {
    await this.#run(importEverything);
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onImportOne(_event, target) {
    const job = this.#shelf?.jobs.find((j) => j.id === target.dataset.source);
    if (job) await this.#run(() => runImport([job]));
  }

  /** @this {ImporterApp} */
  static async #onImportTicked() {
    const { job, skip } = this.#inspection;
    if (job) await this.#run(() => runImport([{ ...job, skip: new Set(skip) }]));
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSeeRules(_event, target) {
    await openOptions(target.dataset.from);
  }

  static #onStop() {
    stopRun();
  }

  /**
   * Goes on with a stopped import, or tries again what failed.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onGoOn(_event, target) {
    await this.#run(() => goOn(target.dataset.source));
  }

  /**
   * Takes out what a book or a site's articles brought; another book's word, and
   * what the GM changed by hand, stay.
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onTakeOut(_event, target) {
    if (this.#busy || running() || elsewhere()) return;
    const id = String(target.dataset.source);
    const label = this.#shelf?.jobs.find((j) => j.id === id)?.label ?? BOOKS_SOLD.find((b) => b.id === id)?.label ?? id;
    // nothing else begins until it is done
    this.#busy = true;
    await this.render();
    try {
      const left = await takeOut(id, label);
      if (left === null) return;
      await dropSource(id);
      // with nothing of it left, the shelf offers it as new
      await game.settings?.set(MODULE_ID, BOOKS, Object.fromEntries(Object.entries(books()).filter(([k]) => left || k !== id).map(([k, had]) => [k, k === id ? { ...had, left } : had])));
      // a rule with nothing left to say it is no longer played by
      await turnOff(id);
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * Puts the book's word over what the table changed, or the table's own back.
   * @param {boolean} book
   * @param {string} [id] one row; without it, all of them
   */
  async #swap(book, id) {
    if (this.#busy || running() || elsewhere()) return;
    this.#busy = true;
    await this.render();
    try {
      await Promise.all([swapKept(book, id), new Promise((go) => {
        setTimeout(go, DOUBLE);
      })]);
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSwap(_event, target) {
    await this.#swap(target.dataset.to === "book", target.closest("[data-kept]")?.getAttribute("data-kept") ?? "");
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSwapAll(_event, target) {
    await this.#swap(target.dataset.to === "book");
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onInspect(_event, target) {
    await this.inspect(String(target.dataset.source), target.dataset.key);
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSelect(_event, target) {
    await this.#inspection.show(target.closest("[data-key]")?.getAttribute("data-key") ?? "");
    await this.render();
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onToggle(_event, target) {
    this.#inspection.toggle(String(target.closest("[data-key]")?.getAttribute("data-key")));
    await this.render();
  }

  /**
   * @this {ImporterApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onToggleAll(_event, target) {
    this.#inspection.toggleAll(target.dataset.group);
    await this.render();
  }

  /** @override */
  async _onClose(/** @type {any} */ options) {
    unwatch(this.#moved);
    URL.revokeObjectURL(this.#address);
    this.#addressOf = "";
    await this.#inspection.close();
    return super._onClose(options);
  }
}

export function registerImporter() {
  registerReport();
  registerRun();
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
