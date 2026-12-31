/**
 * One book or site read without writing, for the GM to check each entry
 * against its page, leave some out, and type over what was read wrong.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { articleOf, entryItems, readSite, sourceOfSite } from "./article-import.mjs";
import { recognise } from "./book-pages.mjs";
import { READINGS, readings } from "../imported.mjs";
import { asText, missedOf, printedAt, reviewBook } from "./book-review.mjs";
import { pdfOf } from "./import-run.mjs";
import { pagePreview } from "./pdf.mjs";
import { valueOf, withReading } from "./readings.mjs";
import { rulesOf } from "../rules/options-app.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./book-review.mjs").ReviewItem} ReviewItem */

/** Pixels a point in the page preview. */
const PREVIEW = 1.5;

/** A list's box: whether all of it is ticked, some of it, or none. */
function stateOf(/** @type {number} */ kept, /** @type {number} */ all) {
  if (kept === 0) return "false";
  return kept === all ? "true" : "mixed";
}

/** A length as a share of the page. */
const share = (/** @type {number} */ n, /** @type {number} */ of) => `${((n / of) * 100).toFixed(2)}%`;

/**
 * Where on its page an entry is read.
 * @param {ReviewItem["box"]} box
 * @param {{width: number, height: number}} page
 */
const placed = (box, { width, height }) => box && { left: share(box.x0, width), top: share(box.y0, height), width: share(box.x1 - box.x0, width), height: share(box.y1 - box.y0, height) };

/** What the inspection holds, and what the window's parts draw of it. */
export class Inspection {
  /** @type {import("./import-run.mjs").Job|null} what is looked at */
  job = null;
  /** @type {Set<string>} the entries left unticked */
  skip = new Set();
  /** @type {{reg: import("./book-pages.mjs").Register, pdf: any}|null} */
  #found = null;
  /** @type {import("./article-import.mjs").Read[]} */
  #articles = [];
  /** @type {import("./article.mjs").Post[]} the site's articles with nothing to import */
  #reading = [];
  /** @type {ReviewItem[]} */
  #items = [];
  #selected = "";
  /** @type {Map<number, {src: string, width: number, height: number}>} */
  #previews = new Map();

  /** The short name of the book looked at, which its pages are (page-links.mjs). */
  get short() {
    return this.#found?.reg.book.short ?? "";
  }

  get ready() {
    return this.#items.length > 0;
  }

  /**
   * Reads a book or a site; what fails is thrown, in words.
   * @param {import("./import-run.mjs").Job} job
   * @param {string} [key] the entry to look at; without it, the first that was not read in full
   */
  async open(job, key) {
    await this.close();
    this.job = job;
    if (job.site) {
      const { articles, reading } = await readSite(job.site);
      this.job = { ...job, read: articles };
      this.#reading = reading;
      this.#articles = articles.filter((a) => a.read);
      this.#items = entryItems(job.site, this.#articles);
    } else {
      const got = await recognise(await pdfOf(job.id));
      if ("problem" in got) throw new Error(got.problem);
      this.#found = got;
      this.#items = await reviewBook(got.reg, got.pdf);
    }
    // a low match is left unticked, so nothing doubtful is written silently
    this.skip = new Set(this.#items.filter((i) => i.low).map((i) => i.key));
    await this.show(this.#items.some((i) => i.key === key) ? key : (this.#items.find((i) => i.low) ?? this.#items.at(0))?.key);
  }

  async close() {
    const found = this.#found;
    for (const item of this.#items) if (item.thumb) URL.revokeObjectURL(item.thumb);
    this.job = null;
    this.#found = null;
    this.#articles = [];
    this.#reading = [];
    this.#items = [];
    this.skip = new Set();
    this.#previews = new Map();
    this.#selected = "";
    await found?.pdf.release();
  }

  async show(/** @type {string|undefined} */ key) {
    const item = this.#items.find((i) => i.key === key);
    if (!item) return;
    this.#selected = item.key;
    if (this.#found && !this.#previews.has(item.page)) this.#previews.set(item.page, await pagePreview(this.#found.pdf.doc, item.page, PREVIEW));
  }

  /** Ticks one article's entries and nothing else, and shows its first. */
  async only(/** @type {string} */ article) {
    const own = this.#items.filter((i) => i.article === article);
    if (!own.length) return;
    this.skip = new Set(this.#items.filter((i) => i.article !== article || i.low).map((i) => i.key));
    await this.show(own[0].key);
  }

  toggle(/** @type {string} */ key) {
    if (!this.skip.delete(key)) this.skip.add(key);
  }

  /** Ticks the whole list, or one group of it; with all of it ticked, clears it. */
  toggleAll(/** @type {string|undefined} */ group) {
    const items = this.#items.filter((i) => group === undefined || i.group === group);
    const { every } = this.#ticked(items);
    for (const { key } of items) {
      if (every) this.skip.add(key);
      else this.skip.delete(key);
    }
  }

  /**
   * Keeps what the GM typed over a reading; a blank field goes back to the book's.
   * @param {string} key the reading's
   * @param {string} typed
   */
  async type(key, typed) {
    const item = this.#items.find((i) => i.key === this.#selected);
    const field = item?.fields?.find((f) => f.key === key);
    if (!this.job || !item || !field) return;
    const value = valueOf(field.kind, typed);
    if (value === null && typed.trim()) ui.notifications?.warn(t("NotNumber", { field: field.key }), { console: false });
    const own = value !== null && asText(value) !== field.read ? value : null;
    await game.settings?.set(MODULE_ID, READINGS, /** @type {any} */ (withReading(readings(), this.job.site ? sourceOfSite(this.job.site).book.id : this.job.id, item.key, field.key, own)));
    field.said = own === null ? field.read : asText(own);
    if (item.judge) {
      item.misses = item.judge();
      item.low = item.misses.length > 0;
    }
    // a title typed over is what everything of its adventure is called
    for (const i of this.#items) if (i.retell) i.label = await i.retell();
  }

  /** How much of a list is ticked, for the box that ticks all of it. */
  #ticked(/** @type {ReviewItem[]} */ items) {
    const kept = items.filter((i) => !this.skip.has(i.key)).length;
    return { every: kept > 0 && kept === items.length, some: kept > 0 && kept < items.length, state: stateOf(kept, items.length) };
  }

  /** The selected entry with its page or its article, and the box it is read from. */
  #selection() {
    const item = this.#items.find((i) => i.key === this.#selected);
    if (!item) return null;
    const page = this.#previews.get(item.page);
    return {
      ...item,
      misses: missedOf(item.misses),
      article: this.job?.site ? articleOf(this.job.site, this.#articles, item) : null,
      printed: printedAt(item.page, this.#found?.reg),
      preview: page?.src ?? "",
      box: page ? placed(item.box, page) : null,
    };
  }

  /** How the optional rules of an article stand; null for one that brings none, and in a book. */
  #rulesAt(/** @type {string} */ key) {
    const from = this.#articles.find((a) => a.key === key);
    return from ? rulesOf(from) : null;
  }

  /** What the window's parts draw. */
  view() {
    const kept = this.#items.filter((i) => !this.skip.has(i.key)).length;
    return {
      groups: [...new Set(this.#items.map((i) => i.group))].map((group) => {
        const items = this.#items.filter((i) => i.group === group);
        return { group, label: items[0]?.heading ?? t(`Group.${group}`), colour: items[0]?.colour ?? "", ...this.#ticked(items), rules: this.#rulesAt(group), items: items.map((i) => ({ ...i, kept: !this.skip.has(i.key), on: i.key === this.#selected })) };
      }),
      all: this.#ticked(this.#items),
      reading: this.#reading,
      kept,
      tally: t("Ticked", { n: String(kept), of: String(this.#items.length) }),
      selected: this.#selection(),
      site: Boolean(this.job?.site),
      yesNo: { false: t("Kept.No"), true: t("Kept.Yes") },
    };
  }
}
