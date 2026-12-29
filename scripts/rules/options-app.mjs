/**
 * The one window of the optional rules: each a switch, under the book or the
 * online article that brings it. A rule whose book or article is not in this
 * world has no switch, but a button that opens the importer on it. The
 * importer's list says of each article whether its rule is on, and opens this.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { books } from "../importer/imported.mjs";
import { openImporter } from "../importer/open.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { listOf, words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { FROM, journalOf, OPTION_HOOK, optionOn } from "./option-on.mjs";
import { itemsFor, readItems } from "./option-items.mjs";

/** @typedef {import("./option-on.mjs").Option} Option */
/** @typedef {import("./option-on.mjs").From} From */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const ID = `${MODULE_ID}-options`;
const t = words("Options");
const locks = words("Lock.Why");

/** Whether what a rule comes from is in this world. */
const here = (/** @type {From} */ { book, article }) => {
  const had = books()[book];
  return Boolean(had) && (!article || (had.articles ?? []).includes(article));
};

/** What a rule comes from, by the article or the book the importer has it under. */
const fromOf = (/** @type {string} */ article) => FROM.find((f) => f.article === article);

/** A rule's name: what its import calls it, where the module does not say. */
function nameOf(/** @type {Option} */ key) {
  const names = itemsFor(key).map((i) => i.name);
  return names.length ? listOf(names) : t(`${key}.Name`);
}

/**
 * Turns off what a book or a site brought the rules of, where they are no longer in this world.
 * @param {string} book
 */
export async function turnOff(book) {
  for (const from of FROM.filter((f) => f.book === book && !here(f))) for (const key of from.options) if (optionOn(key)) await game.settings?.set(MODULE_ID, /** @type {any} */ (key), /** @type {any} */ (false));
}

/**
 * How an article's optional rules stand, for its line in the importer; null for one that brings none.
 * @param {{key: string, article: {ancestry?: unknown}}} read
 * @returns {{on: boolean, text: string, from: string}|null}
 */
export function rulesOf({ key, article }) {
  // every Ancestry is played by the one rule for them
  const from = article.ancestry ? FROM.find((f) => f.options.includes("ancestries")) : fromOf(key);
  if (!from) return null;
  const n = from.options.filter(optionOn).length;
  return { on: n > 0, text: n > 0 && from.options.length > 1 ? t("OnOf", { n, of: from.options.length }) : t(n > 0 ? "On" : "Off"), from: from.key };
}

/** The window, for the GM. */
class OptionsApp extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: ID,
    classes: ["sots-extras", "sots-frame", "sots-loose", "sots-options"],
    window: { title: "SOTS-EXTRAS.Options.Title", icon: "fa-solid fa-toggle-on" },
    position: opensAt("wide"),
    actions: { importIt: OptionsApp.#onImport, readIt: OptionsApp.#onRead },
  });

  /** The rules of one book or article are one part. */
  static PARTS = {
    ...partsOf("options", [], { frame: [""] }),
    ...Object.fromEntries(FROM.map((f) => [f.key, { template: `modules/${MODULE_ID}/templates/options-from.hbs` }])),
  };

  /** @type {string} where the rules looked for come from, marked as it opens */
  from = "";

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    await readItems();
    const groups = FROM.map((f) => {
      const imported = here(f);
      const journal = journalOf(f);
      return {
        key: f.key,
        name: t(`From.${f.key}`),
        link: journal ? t("Read") : "",
        imported,
        rows: f.options.map((key) => {
          const name = nameOf(key);
          return { key, name, hint: t(`${key}.Hint`), more: game.i18n?.has(`SOTS-EXTRAS.Options.${key}.More`) ? t(`${key}.More`) : "", on: optionOn(key), turn: t("Turn", { name }), why: imported ? "" : locks("noImport") };
        }),
      };
    });
    const long = groups.findIndex((g) => g.rows.length === Math.max(...groups.map((x) => x.rows.length)));
    // the longest list stands beside all the others
    return Object.assign(await super._prepareContext(options), { groups, columns: [groups.filter((_, i) => i !== long), [groups[long]]] });
  }

  /** @override */
  async _preparePartContext(/** @type {string} */ part, /** @type {any} */ context, /** @type {any} */ options) {
    return Object.assign(await super._preparePartContext(part, context, options), { from: context.groups.find((/** @type {any} */ g) => g.key === part) });
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ part, /** @type {HTMLElement} */ html, /** @type {any} */ options) {
    super._attachPartListeners(part, html, options);
    // the frame holds all the others: a change there would be told twice
    if (part === "frame") return;
    html.addEventListener("change", (event) => {
      const el = /** @type {HTMLInputElement} */ (event.target);
      void game.settings?.set(MODULE_ID, /** @type {any} */ (el.name), /** @type {any} */ (el.checked));
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    if (this.from) this.element.querySelector(`[data-from="${this.from}"]`)?.scrollIntoView({ block: "nearest" });
    this.from = "";
  }

  /**
   * Opens the importer on what brings the rule.
   * @this {OptionsApp}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onImport(_event, target) {
    const from = FROM.find((f) => f.key === target.dataset.from);
    if (from) await (await openImporter())?.turnTo(from.book, from.article);
  }

  /**
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onRead(_event, target) {
    const from = FROM.find((f) => f.key === target.dataset.from);
    await /** @type {any} */ (from && journalOf(from))?.sheet?.render({ force: true });
  }
}

/** The window while it is open. */
const shown = () => /** @type {OptionsApp|undefined} */ (foundry.applications.instances.get(ID));

/**
 * Opens the window, or brings it to the front, at where the rules come from.
 * @param {string} [from]
 */
export async function openOptions(from = "") {
  const app = shown() ?? new OptionsApp();
  app.from = from;
  await app.render({ force: true });
  app.bringToFront();
}

/** Puts the window behind a button in the module settings, and keeps it up to date while it is open. */
export function registerOptionsApp() {
  Hooks.once("init", () => {
    game.settings?.registerMenu(MODULE_ID, "options", {
      name: "SOTS-EXTRAS.Options.Title",
      label: "SOTS-EXTRAS.Options.Open",
      hint: "SOTS-EXTRAS.Options.Hint",
      icon: "fa-solid fa-toggle-on",
      type: /** @type {any} */ (OptionsApp),
      restricted: true,
    });
  });
  // turned anywhere, it shows here, and so does what an import brought
  Hooks.on(/** @type {any} */ (OPTION_HOOK), () => {
    void shown()?.render();
  });
  Hooks.on("updateSetting", (/** @type {any} */ setting) => {
    if (setting.key === `${MODULE_ID}.books`) void shown()?.render();
  });
}
