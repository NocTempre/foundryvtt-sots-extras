/**
 * The window that saves a hero on the official sheet: a copy of the user's own
 * blank PDF is filled in, shown, and downloaded. The blank stays as it was.
 */
import { MODULE_ID } from "./pack.mjs";
import { heroOnSheet } from "./official-hero.mjs";
import { forgetSheet, mayForget, saveSheet, savedSheets, shareSheets, sharesSheets, sheetFile } from "../importer/sheet-keep.mjs";
import { blankIn, layouts } from "../importer/sheet-read.mjs";
import { toSheet } from "../importer/sheet-hero.mjs";
import { fill, withFields } from "../importer/sheet-pdf.mjs";
import { findLayout } from "../importer/sheet-places.mjs";
import { openPdf, pagePreview, pageRuns } from "../importer/pdf.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "./parts.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @typedef {import("../importer/sheet-keep.mjs").Saved} Saved */
/** @typedef {{bytes: Uint8Array<ArrayBuffer>, page: {src: string}}} Filled a filled-in copy, and its picture */

const t = words("Official");
const PDF = "application/pdf";
/** Pixels a point a saved sheet's small picture and the filled-in page are drawn at. */
const SMALL = 0.35;
const LARGE = 1.6;

/**
 * The hero's picture as a PNG, which is what a PDF takes; null for the stand-in a new hero has, or one that can't be had.
 * @param {any} actor
 * @returns {Promise<Uint8Array|null>}
 */
async function portrait(actor) {
  if (!hasPicture(actor)) return null;
  try {
    const img = new Image();
    img.src = String(actor.img);
    await img.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
    canvas.getContext("2d")?.drawImage(img, 0, 0);
    /** @type {Blob|null} */
    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
    return blob && new Uint8Array(await blob.arrayBuffer());
  } catch {
    // a picture from another site may not be copied
    return null;
  }
}

const hasPicture = (/** @type {any} */ actor) => Boolean(actor.img) && actor.img !== /** @type {any} */ (foundry.documents.Actor).DEFAULT_ICON;

/**
 * The words of the hero's journal, a page after the other.
 * @param {any} actor
 * @returns {Promise<string>}
 */
async function journalOf(actor) {
  const uuid = String(actor.getFlag(MODULE_ID, "journal") ?? "");
  const entry = uuid ? await /** @type {any} */ (foundry.utils.fromUuid(uuid)) : null;
  if (!entry?.isOwner) return "";
  return entry.pages.contents.map((/** @type {any} */ page) => {
    const { body } = new DOMParser().parseFromString(String(page.text?.content ?? "").replaceAll(/<\/(?:p|li|h\d|div)>|<br\s*\/?>/gu, "$&\n"), "text/html");
    const text = body.textContent.replaceAll(/\s*\n\s*/gu, "\n").trim();
    return text && `${page.name}\n${text}`;
  }).filter(Boolean).join("\n");
}

/**
 *
 */
export class OfficialSave extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-official"],
    window: { title: "SOTS-EXTRAS.Official.SaveTitle", resizable: true },
    position: opensAt("broad", "tall"),
    actions: { sheet: OfficialSave.#onSheet, forget: OfficialSave.#onForget, points: OfficialSave.#onPoints, save: OfficialSave.#onSave },
  });

  static PARTS = partsOf("official-save", ["page", "sheets", "choices", "foot"], { frame: [".sots-official-side"], page: [""] });

  /** @type {any} */
  #actor;
  /** @type {Saved[]} */
  #sheets = [];
  /** @type {Map<string, string>} each saved sheet's small picture, by its id */
  #thumbs = new Map();
  #chosen = "";
  #now = false;
  #pictured = true;
  /** @type {Set<string>} what was unticked, and the journal until it is ticked */
  #off = new Set(["journal"]);
  /** @type {{key: string, label: string, text: string}[]} */
  #more = [];
  #status = "";
  #busy = false;
  /** Counts the copies begun: one that is no longer the last is not shown. */
  #turn = 0;
  /** @type {Filled|null} */
  #made = null;

  /** @param {any} actor */
  constructor(actor) {
    super({ id: `sots-extras-official-save-${actor.id}` });
    this.#actor = actor;
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    return { who: String(this.#actor.name) };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    if (options.isFirstRender) await this.#list();
    return {
      ...context,
      name: this.#actor.name,
      sheets: this.#sheets.map((s) => ({ id: s.id, name: s.name, on: s.id === this.#chosen, thumb: this.#thumbs.get(s.id), forgets: mayForget(s) })),
      gm: Boolean(game.user?.isGM) && this.#sheets.length > 0,
      shared: sharesSheets(),
      status: this.#status || (this.#sheets.length ? "" : t("None")),
      rested: !this.#now,
      now: this.#now,
      more: this.#more.map((m) => ({ ...m, on: !this.#off.has(m.key), text: m.text.replaceAll("\n", ", ") })),
      picture: hasPicture(this.#actor),
      pictured: this.#pictured,
      page: this.#made?.page,
      drawing: this.#busy,
      busy: this.#busy,
      ready: Boolean(this.#made) && !this.#busy,
    };
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("change", (/** @type {Event} */ event) => {
      const field = /** @type {HTMLInputElement} */ (event.target);
      if (field.name === "blank" && field.files?.[0]) void this.#add(field.files[0]);
      if (field.name === "share") void shareSheets(field.checked);
      if (field.name === "picture") this.#pictured = field.checked;
      if (field.name === "more") this.#off[field.checked ? "delete" : "add"](field.value);
      if (["picture", "more"].includes(field.name)) void this.#draw();
    });
    void this.#draw();
  }

  /** The saved sheets as they stand, with one of them chosen. */
  async #list() {
    this.#sheets = await savedSheets();
    if (!this.#sheets.some((s) => s.id === this.#chosen)) this.#chosen = this.#sheets[0]?.id ?? "";
  }

  /** Lists the saved sheets anew, when the GM's changed. */
  async refresh() {
    const was = this.#chosen;
    await this.#list();
    if (was === this.#chosen) await this.render();
    else await this.#draw();
  }

  /** Fills in a copy as the window is set, and shows it. */
  async #draw() {
    const turn = ++this.#turn;
    const sheet = this.#sheets.find((s) => s.id === this.#chosen);
    this.#busy = Boolean(sheet);
    this.#status = sheet ? t("Drawing") : "";
    if (!sheet) this.#made = null;
    await this.render();
    if (!sheet) return;
    /** @type {Filled|null} */
    let made = null;
    let status = "";
    try {
      made = await this.#fill(sheet);
      if (!made) status = t("Gone");
    } catch {
      status = t("Failed");
    }
    if (turn !== this.#turn || !this.rendered) return;
    [this.#made, this.#status, this.#busy] = [made, status, false];
    await this.render();
    void this.#picture();
  }

  /**
   * @param {Saved} sheet
   * @returns {Promise<Filled|null>} null when the sheet's file is gone
   */
  async #fill(sheet) {
    const file = await sheetFile(sheet);
    if (!file) return null;
    const blank = await openPdf(file);
    const hit = findLayout(await layouts(), await pageRuns(blank.doc, 1));
    await blank.release();
    if (!hit) return null;
    const { layout, shift } = hit;
    const { values, more, kept } = toSheet(heroOnSheet(this.#actor), layout, this.#now);
    const journal = await journalOf(this.#actor);
    this.#more = Object.entries({ ...more, ...journal ? { journal } : {} }).map(([key, text]) => ({ key, text, label: t(`Field.${key}`) }));
    const after = this.#more.filter((m) => !this.#off.has(m.key));
    const picture = this.#pictured ? await portrait(this.#actor) : null;
    const laid = await openPdf(new Blob([new Uint8Array(await withFields(await file.arrayBuffer(), 1, layout, shift, { values, title: this.#actor.name, more: after, kept, picture }))]));
    const bytes = new Uint8Array(await fill(laid.doc, layout, values, after));
    await laid.release();
    const done = await openPdf(new Blob([bytes]));
    const page = await pagePreview(done.doc, 1, LARGE);
    await done.release();
    return { bytes, page };
  }

  /** Draws the small pictures of the saved sheets that have none yet. */
  async #picture() {
    for (const sheet of this.#sheets.filter((s) => !this.#thumbs.has(s.id))) {
      const file = await sheetFile(sheet);
      if (!file) continue;
      const pdf = await openPdf(file);
      this.#thumbs.set(sheet.id, (await pagePreview(pdf.doc, 1, SMALL)).src);
      await pdf.release();
      if (!this.rendered) return;
      await this.render();
    }
  }

  /** Saves the blank sheet in a PDF, and fills in a copy of it. */
  async #add(/** @type {File} */ file) {
    [this.#busy, this.#status] = [true, t("Looking")];
    this.#turn++;
    await this.render();
    let status = t("NoBlank");
    try {
      const page = await blankIn(file);
      if (page) {
        status = t("NotKept");
        const id = await saveSheet(file.name.replace(/\.pdf$/iu, ""), page);
        this.#chosen = id;
        await this.#list();
        await this.#draw();
        return;
      }
    } catch {
      // the line under the list says what went wrong
    }
    [this.#busy, this.#status] = [false, status];
    await this.render();
  }

  /**
   * @this {OfficialSave}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onSheet(_event, target) {
    this.#chosen = String(target.dataset.id);
    await this.#draw();
  }

  /**
   * @this {OfficialSave}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onForget(_event, target) {
    const sheet = this.#sheets.find((s) => s.id === target.dataset.id);
    if (!sheet) return;
    await forgetSheet(sheet);
    await this.refresh();
  }

  /**
   * @this {OfficialSave}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static async #onPoints(_event, target) {
    this.#now = Boolean(target.dataset.now);
    await this.#draw();
  }

  /** @this {OfficialSave} */
  static #onSave() {
    if (!this.#made) return;
    const name = String(this.#actor.name).replaceAll(/[\\/:*?"<>|]/gu, " ").trim();
    foundry.utils.saveDataToFile(/** @type {any} */ (this.#made.bytes), PDF, `${name}.pdf`);
  }
}
