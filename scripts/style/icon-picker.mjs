/**
 * Pick the icon of a meaning: every icon of the game-icons.net module, found
 * by its name and shown on that meaning's disc. A press marks one, the main
 * button gives it to the Style window. Foundry's own file browser stands
 * beside it for a picture of the GM's.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { picker } from "../importer/shelf.mjs";
import { ICON_FOLDER, iconHtml, iconSrc } from "../sheet/icons.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const t = words("Style");

const TILES = `modules/${MODULE_ID}/templates/icon-tiles.hbs`;
/** How many are drawn at a time: more come as the list is scrolled to its end. */
const BATCH = 120;

/** @type {Promise<string[]>|null} */
let listed = null;

/** Every icon the module has, by name; asked of the server once. */
async function allIcons() {
  listed ??= picker().browse("data", ICON_FOLDER, { extensions: [".svg"] }).then((/** @type {{files: string[]}} */ { files }) => files.map((path) => decodeURIComponent(path.split("/").at(-1) ?? "").replace(/\.svg$/u, "")).toSorted());
  try {
    return await /** @type {Promise<string[]>} */ (listed);
  } catch (error) {
    listed = null;
    throw error;
  }
}

const said = (/** @type {string} */ icon) => icon.replaceAll("-", " ");

/**
 * @typedef {object} IconSlot what the icon is for
 * @property {string} key the meaning's key
 * @property {string} name what it is called
 * @property {string} color its colour
 * @property {import("./style-math.mjs").Style} style the style it is shown in
 * @property {string} current the icon it has
 * @property {(icon: string) => string} twin the name of another meaning that has an icon, or empty
 * @property {(icon: string) => void} use takes the picked icon's name, or a picture's path
 */

/** The window. */
class IconPicker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-icons",
    classes: ["sots-extras", "sots-frame", "sots-loose", "sots-icons"],
    window: { title: "SOTS-EXTRAS.Style.Icons.Title" },
    position: opensAt("form", "tall"),
    actions: { pick: IconPicker.#onPick, use: IconPicker.#onUse, browse: IconPicker.#onBrowse },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/icon-picker.hbs`, templates: [TILES] } };

  /** @type {IconSlot} */
  #slot;
  /** @type {string[]} */
  #icons = [];
  #sought = "";
  #shown = BATCH;
  #chosen = "";

  /** @param {IconSlot} slot */
  constructor(slot) {
    super({});
    this.#slot = slot;
    this.#chosen = slot.current;
  }

  /** Those whose name has every word typed. */
  #found() {
    const parts = this.#sought.toLowerCase().split(/[\s-]+/u).filter(Boolean);
    return this.#icons.filter((icon) => parts.every((part) => icon.includes(part)));
  }

  /** The tiles, the count and the foot, as they now stand. */
  #view() {
    const { color, style, twin } = this.#slot;
    const found = this.#found();
    const other = this.#chosen === this.#slot.current ? "" : twin(this.#chosen);
    return {
      tiles: found.slice(0, this.#shown).map((icon) => ({ icon, name: said(icon), html: iconHtml(icon, color, style), on: icon === this.#chosen })),
      count: t("Icons.Count", { n: found.length.toLocaleString(), of: this.#icons.length.toLocaleString() }),
      more: found.length > this.#shown,
      twin: other ? t("Same", { name: other }) : "",
      ready: this.#icons.includes(this.#chosen) && this.#chosen !== this.#slot.current,
    };
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    return { who: this.#slot.name };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    this.#icons = await allIcons();
    const { color, current, style } = this.#slot;
    return Object.assign(context, this.#view(), { now: iconHtml(current, color, style), sought: this.#sought });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const search = /** @type {HTMLInputElement|null} */ (this.element.querySelector("input[type=search]"));
    search?.addEventListener("input", () => {
      this.#sought = search.value;
      this.#shown = BATCH;
      void this.#draw(true);
    });
    const grid = this.element.querySelector(".sots-icons-grid");
    grid?.addEventListener("scroll", () => {
      if (grid.scrollTop + grid.clientHeight * 2 < grid.scrollHeight || this.#shown >= this.#found().length) return;
      this.#shown += BATCH;
      void this.#draw();
    });
    if (options.isFirstRender) search?.focus();
  }

  /** Draws the tiles and what goes with them again, the box being typed in left alone. */
  async #draw(fromTop = false) {
    const view = this.#view();
    const html = await foundry.applications.handlebars.renderTemplate(TILES, view);
    const grid = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-icons-grid"));
    if (!grid) return;
    const { icon } = /** @type {HTMLElement|null} */ (document.activeElement?.closest(".sots-icons-tile"))?.dataset ?? {};
    grid.innerHTML = html;
    if (fromTop) grid.scrollTop = 0;
    if (icon) /** @type {HTMLElement|null} */ (grid.querySelector(`[data-icon="${CSS.escape(icon)}"]`))?.focus();
    const set = (/** @type {string} */ at, /** @type {string} */ text) => {
      const el = this.element.querySelector(at);
      if (el) el.textContent = text;
    };
    set(".sots-icons-count", view.count);
    set(".sots-icons-twin", view.twin);
    /** @type {HTMLButtonElement|null} */ (this.element.querySelector("[data-action=use]"))?.toggleAttribute("disabled", !view.ready);
  }

  #give(/** @type {string} */ icon) {
    this.#slot.use(icon);
    void this.close();
  }

  /**
   * @this {IconPicker}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onPick(_event, target) {
    this.#chosen = String(target.dataset.icon);
    void this.#draw();
  }

  /** @this {IconPicker} */
  static #onUse() {
    this.#give(this.#chosen);
  }

  /** @this {IconPicker} */
  static async #onBrowse() {
    const Picker = picker();
    await new Picker({
      type: "image",
      current: iconSrc(this.#slot.current),
      callback: (/** @type {string} */ path) => {
        this.#give(path);
      },
    }).browse();
  }
}

/**
 * Opens the browser for one meaning; without the module that brings the icons, says what to install and changes nothing.
 * @param {IconSlot} slot
 */
export async function pickIcon(slot) {
  if (!iconSrc("cog")) {
    ui.notifications?.warn(t("Icons.Missing"), { console: false });
    return;
  }
  await foundry.applications.instances.get("sots-extras-icons")?.close();
  await new IconPicker(slot).render({ force: true });
}
