/**
 * The window one button of the quick references opens: the tables the GM's
 * rows place there, a page to each tab, to be read. A table is edited on its
 * own sheet (table-sheet.mjs), and single rules values in Rules values.
 */
import { bringIn } from "../importer/bring-in.mjs";
import { menuOf } from "../menu.mjs";
import { partsOf, RedrawsParts, showPages } from "../sheet/parts.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { pageRead, readOn, referenceName, Toggled, topicId, topics, VALUES } from "./reference-group.mjs";
import { needs, pageOf } from "./rules.mjs";
import { askRow, isWide, noneOf, tableContent } from "./table-sheet.mjs";
import { getTable, specOf } from "./table-store.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Reference");

/**
 * What a reference that is no Rollable Table shows now; empty while the world holds none of it.
 * @param {string} id
 * @returns {import("./table-sheet.mjs").Content}
 */
function contentOf(id) {
  const spec = specOf(id);
  if (spec) return tableContent(spec, getTable(id));
  const values = VALUES[id]?.parts ?? {};
  const parts = Object.entries(values).map(([part, lines]) => ({
    title: t(`${id}.${part}.Title`),
    says: Object.entries(lines).flatMap(([line, keys]) => {
      const read = needs(keys);
      return read ? [t(`${id}.${part}.${line}`, Object.fromEntries(Object.entries(read).map(([k, n]) => [k, String(n)])))] : [];
    }),
  })).filter((p) => p.says.length);
  const page = [...new Set(keysOf(id).map(pageOf))].join(", ");
  return { page, ...(parts.length ? { parts } : { none: noneOf(id, page) }) };
}

/** The rules values a reference shows, in its order; none for a table's rows. */
const keysOf = (/** @type {string} */ id) => Object.values(VALUES[id]?.parts ?? {}).flatMap((lines) => Object.values(lines).flat());

/** Opens Rules values at those a reference shows. */
export const editValues = (/** @type {string} */ id) => menuOf("rules").openOn(keysOf(id)[0] ?? "");

/** How wide a button's window opens, one width for all its pages: rows of words want the most, so that they stand whole on a small screen. */
function widthFor(/** @type {import("./table-sheet.mjs").Content[]} */ contents, /** @type {number} */ pages) {
  if (contents.some((c) => !c.bands && isWide(c))) return "wide";
  if (contents.some(isWide)) return "page";
  return pages > 1 ? "form" : "slim";
}

/** One button's quick references, a page to a tab. */
export class TopicApp extends Toggled(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-reference", "sots-loose"],
    position: opensAt("slim"),
    actions: { bringIn, askTest: askRow },
  });

  static PARTS = partsOf("reference-topic", []);

  /** @param {import("./topic-math.mjs").Topic} topic */
  constructor(topic) {
    const contents = topic.pages.flatMap((p) => p.shows).map(contentOf);
    super(/** @type {any} */ ({ id: topicId(topic.id), window: { title: topic.name, icon: `fa-solid fa-${topic.icon}` }, position: opensAt(widthFor(contents, topic.pages.length)) }));
    this.topic = topic.id;
    this.tabGroups = { primary: pageRead(topic).id };
  }

  /** The button's pages as they are placed now; none once the GM's rows no longer name it. */
  get #pages() {
    return topics().find((x) => x.id === this.topic)?.pages ?? [];
  }

  /** Where the book prints the first of them. */
  get printed() {
    return contentOf(this.#pages[0]?.shows[0] ?? "").page;
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const pages = this.#pages;
    if (!pages.some((p) => p.id === this.tabGroups.primary)) this.tabGroups.primary = pages[0]?.id ?? "";
    return Object.assign(context, {
      tabs: pages.length > 1 ? pages.map(({ id, name }) => ({ id, label: name, group: "primary" })) : null,
      pages: pages.map(({ id, shows }) => {
        const tables = shows.map((one) => ({ id: one, title: shows.length > 1 ? referenceName(one) : "", ...contentOf(one) }));
        // a table of rows has no natural end: the GM may add to it
        return { id, tables, endless: tables.some((x) => x.rows?.length) };
      }),
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    showPages(this);
  }

  /** @override */
  changeTab(/** @type {any[]} */ ...asked) {
    super.changeTab(...asked);
    readOn(this.topic, this.tabGroups.primary);
  }
}
