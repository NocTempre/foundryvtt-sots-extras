/**
 * Pick art from what you imported: one window for every art slot (a hero's
 * portrait, which chat shows too; an adventure journal's header; the world's backdrop behind
 * sheets), filtered by kind and by book, that only ever shows pictures the
 * user's own imports took. For a portrait it then cuts a square from the
 * picture, so a hero can take a face from a group scene. The cut is drawn
 * here and saved as its own file; a player who may not upload files has the
 * GM's client save it for them. Anyone may give a picture of their own the
 * same way: it always goes in the world's folder.
 */
import { MODULE_ID } from "./pack.mjs";
import { browseArt, library, upload } from "./art.mjs";
import { firstCrop, fitCrop, resizeCrop } from "./crop-math.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { words } from "../text.mjs";
import { mayHold } from "../find.mjs";
import { blobOf, urlOf } from "../picture.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "./parts.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The kinds that show someone, whose face is at the top. */
const FACES = ["foe", "hero"];
/** The side, in pixels, of a saved portrait. */
const SIDE = 400;
/** The longest side of a picture of one's own that is kept whole. */
const LONGEST = 800;
/** The largest picture the GM's client accepts from a player, as text. */
const MOST = 2_000_000;
/** What a picture sent as text begins with; a browser that can't write WebP sends PNG. */
const SENT = /^data:image\/(?<type>webp|png);base64,/u;

const t = words("Picker");

/**
 * Saves a picture of someone's own for an actor or an item, in the world's folder.
 * @param {any} doc
 * @param {Blob} blob
 */
async function saveOwn(doc, blob) {
  const path = await upload(`${doc.id}.${blob.type.split("/").pop()}`, blob, blob.type, "portraits");
  // the file keeps its name: a new cut is told apart by its query
  await doc.update({ img: `${path}?v=${Date.now()}` });
}

/**
 * The same from any seat: a player's goes through the GM's client, since few players may write files.
 * @param {any} doc
 * @returns {(blob: Blob, data: string) => Promise<unknown>}
 */
const keepOwn = (doc) => (blob, data) => (game.user?.isGM || (!gmHere() && game.user?.can("FILES_UPLOAD")) ? saveOwn(doc, blob) : relay("picture", { uuid: doc.uuid, data }));

/**
 * The imported pictures this user may pick from: all of them for the GM, the
 * portraits for a player. The others could give an adventure away.
 */
const open = () => library().filter((e) => game.user?.isGM || e.use === "foe");

/**
 * @typedef {object} Slot where a picked picture goes
 * @property {string} id the window's id, one a slot
 * @property {string} title the slot's name, on the band
 * @property {string} target what it is for, on the band's right
 * @property {string} [kind] the kind of picture shown first
 * @property {boolean} [square] cut a square before saving
 * @property {string} [current] the picture the slot has now
 * @property {string} note a line on what the pick changes
 * @property {(path: string) => Promise<unknown>} use saves a picked picture's path
 * @property {(blob: Blob, data: string) => Promise<unknown>} [own] saves a cut square, or a picture of the user's own
 */

/** The picker's window. */
export class ArtPicker extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-picker"],
    window: { title: "SOTS-EXTRAS.Picker.Title", resizable: true },
    position: opensAt("page", "low"),
    actions: { kind: ArtPicker.#onKind, pick: ArtPicker.#onPick, choose: ArtPicker.#onChoose, back: ArtPicker.#onBack, use: ArtPicker.#onUse, browse: ArtPicker.#onBrowse, upload: ArtPicker.#onUpload },
  });

  static PARTS = partsOf("art-picker", ["crop", "kinds", "grid", "foot"], { grid: [""] });

  /** @type {Slot} */
  #slot;
  #kind = "all";
  #book = "";
  #chosen = "";
  /** @type {{path: string}|null} */
  #picked = null;
  /** A picture of the user's own, as long as the window has it. */
  #file = "";
  /** @type {import("./crop-math.mjs").Crop|null} */
  #crop = null;
  #natural = { width: 0, height: 0 };

  /** @param {Slot} slot */
  constructor(slot) {
    super({ id: slot.id });
    this.#slot = slot;
    this.#chosen = slot.current ?? "";
    if (slot.kind && open().some((e) => e.use === slot.kind)) this.#kind = slot.kind;
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    return { who: `${this.#slot.title}, ${this.#slot.target}` };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const all = open();
    const kinds = [...new Set(all.map((e) => e.use))];
    const books = [...new Map(all.map((e) => [e.book, e.label])).entries()].map(([id, label]) => ({ id, label, on: id === this.#book }));
    const shown = all.filter((e) => (this.#kind === "all" || e.use === this.#kind) && (!this.#book || e.book === this.#book));
    return {
      ...context,
      slot: { note: this.#slot.note },
      picked: this.#picked,
      // one kind alone leaves nothing to choose
      kinds: kinds.length < 2 ? [] : [...kinds.map((use) => ({ use, label: game.i18n?.localize(`SOTS-EXTRAS.Picker.Kind.${use}`) ?? use, on: use === this.#kind })), { use: "all", label: t("AllKinds"), on: this.#kind === "all" }],
      books,
      entries: shown.map((e) => ({ ...e, kind: game.i18n?.localize(`SOTS-EXTRAS.Import.Use.${e.use}`) ?? e.use, face: FACES.includes(e.use), on: e.path === this.#chosen })),
      chosen: Boolean(this.#chosen),
      empty: !all.length,
      mayUpload: Boolean(this.#slot.own),
      canBrowse: Boolean(game.user?.can("FILES_BROWSE")),
    };
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ id, /** @type {HTMLElement} */ part, /** @type {any} */ options) {
    super._attachPartListeners(id, part, options);
    const book = /** @type {HTMLSelectElement|null} */ (part.querySelector("select[name=book]"));
    book?.addEventListener("change", () => {
      this.#book = book.value;
      void this.render();
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    if (!options.parts.includes("crop")) return;
    const img = /** @type {HTMLImageElement|null} */ (this.element.querySelector(".sots-crop-frame img"));
    if (!img) return;
    const ready = () => {
      // a picture that loads after the window closed has nothing to draw on
      if (!mayHold(this, "element")) return;
      this.#natural = { width: img.naturalWidth, height: img.naturalHeight };
      this.#crop = this.#crop ? fitCrop(this.#crop, img.naturalWidth, img.naturalHeight) : firstCrop(img.naturalWidth, img.naturalHeight);
      const size = /** @type {HTMLInputElement|null} */ (this.element.querySelector("input[name=size]"));
      if (size) {
        size.max = String(Math.min(img.naturalWidth, img.naturalHeight));
        size.value = String(this.#crop.size);
        size.addEventListener("input", () => {
          if (!this.#crop) return;
          this.#crop = resizeCrop(this.#crop, Number(size.value), this.#natural.width, this.#natural.height);
          this.#draw();
        });
      }
      this.#draw();
    };
    if (img.complete && img.naturalWidth) ready();
    else img.addEventListener("load", ready, { once: true });
    // the square moves with the pointer
    const box = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-crop-box"));
    box?.addEventListener("pointerdown", (down) => {
      if (!this.#crop) return;
      const start = { x: down.clientX, y: down.clientY, crop: { ...this.#crop } };
      const scale = img.clientWidth / this.#natural.width;
      box.setPointerCapture(down.pointerId);
      const move = (/** @type {PointerEvent} */ e) => {
        this.#crop = fitCrop({ ...start.crop, x: start.crop.x + (e.clientX - start.x) / scale, y: start.crop.y + (e.clientY - start.y) / scale }, this.#natural.width, this.#natural.height);
        this.#draw();
      };
      box.addEventListener("pointermove", move);
      box.addEventListener("pointerup", () => {
        box.removeEventListener("pointermove", move);
      }, { once: true });
    });
  }

  /** Places the square over the picture as shown. */
  #draw() {
    const img = /** @type {HTMLImageElement|null} */ (this.element.querySelector(".sots-crop-frame img"));
    const box = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-crop-box"));
    if (!img || !box || !this.#crop || !this.#natural.width) return;
    const scale = img.clientWidth / this.#natural.width;
    box.style.left = `${img.offsetLeft + this.#crop.x * scale}px`;
    box.style.top = `${img.offsetTop + this.#crop.y * scale}px`;
    const side = `${this.#crop.size * scale}px`;
    Object.assign(box.style, { width: side, height: side });
  }

  /**
   * @this {ArtPicker}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static #onKind(_event, target) {
    this.#kind = String(target.dataset.use);
    void this.render();
  }

  /**
   * @this {ArtPicker}
   * @param {Event} _event
   * @param {HTMLElement} target
   */
  static #onPick(_event, target) {
    this.#chosen = String(target.dataset.path);
    void this.render();
  }

  /** @this {ArtPicker} */
  static #onBack() {
    this.#picked = null;
    void this.render();
  }

  /** @this {ArtPicker} */
  static async #onBrowse() {
    const slot = this.#slot;
    await browseArt(slot.current ?? "", (path) => {
      void slot.use(path);
    });
    void this.close();
  }

  /**
   * Takes a picture from the user's own computer: a portrait is cut to a square first, any other is kept whole.
   * @this {ArtPicker}
   */
  static #onUpload() {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) void this.#take(file);
    });
    input.click();
  }

  /** @param {File} file */
  async #take(file) {
    const img = new Image();
    URL.revokeObjectURL(this.#file);
    this.#file = URL.createObjectURL(file);
    img.src = this.#file;
    try {
      await img.decode();
    } catch {
      ui.notifications?.warn(t("NoPicture", { name: file.name }), { console: false });
      return;
    }
    if (this.#slot.square) {
      this.#picked = { path: this.#file };
      this.#crop = null;
      await this.render();
      return;
    }
    const part = Math.min(1, LONGEST / Math.max(img.naturalWidth, img.naturalHeight));
    await this.#keep(img, { x: 0, y: 0, width: img.naturalWidth, height: img.naturalHeight }, { width: Math.round(img.naturalWidth * part), height: Math.round(img.naturalHeight * part) });
  }

  /**
   * Draws part of a picture at a size, saves it for the slot and closes.
   * @param {HTMLImageElement} img
   * @param {{x: number, y: number, width: number, height: number}} from
   * @param {{width: number, height: number}} size
   */
  async #keep(img, from, size) {
    const canvas = Object.assign(document.createElement("canvas"), size);
    canvas.getContext("2d")?.drawImage(img, from.x, from.y, from.width, from.height, 0, 0, size.width, size.height);
    const blob = await blobOf(canvas);
    if (!blob) return;
    await this.#slot.own?.(blob, urlOf(canvas));
    void this.close();
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    URL.revokeObjectURL(this.#file);
  }

  /**
   * The chosen picture goes to its slot; a portrait is cut to a square first.
   * @this {ArtPicker}
   */
  static async #onChoose() {
    const picked = open().find((e) => e.path === this.#chosen);
    if (!picked) return;
    if (this.#slot.square) {
      this.#picked = picked;
      this.#crop = null;
      void this.render();
      return;
    }
    await this.#slot.use(picked.path);
    void this.close();
  }

  /**
   * Cuts the square out and saves it as the portrait.
   * @this {ArtPicker}
   */
  static async #onUse() {
    const img = /** @type {HTMLImageElement|null} */ (this.element.querySelector(".sots-crop-frame img"));
    const crop = this.#crop;
    if (!img || !crop) return;
    await this.#keep(img, { x: crop.x, y: crop.y, width: crop.size, height: crop.size }, { width: SIDE, height: SIDE });
  }
}

/**
 * Opens a slot's picker, or brings it forward.
 * @param {Slot} slot
 */
function openPicker(slot) {
  const window = /** @type {any} */ (foundry.applications.instances.get(slot.id));
  if (window) return window.bringToFront();
  return new ArtPicker(slot).render({ force: true });
}

/**
 * Opens the picker for an actor's portrait, which chat cards show too.
 * @param {any} actor
 */
export function pickPortrait(actor) {
  return openPicker({
    id: `sots-extras-picker-${actor.id}`,
    title: t("Slot.Portrait"),
    target: String(actor.name),
    square: true,
    current: String(actor.img ?? ""),
    note: t("Note.Portrait"),
    use: (path) => actor.update({ img: path }),
    own: keepOwn(actor),
  });
}

/**
 * The same from the portrait on an actor's sheet, for the sheet's actions.
 * @this {any}
 */
export async function onPortrait() {
  if (this.isEditable) await pickPortrait(this.document);
}

/**
 * The picker for an item's picture, kept whole, for the actions of its sheet.
 * @this {any}
 */
export async function onPicture() {
  const item = this.document;
  if (this.isEditable) await openPicker({ id: `sots-extras-picker-${item.id}`, title: t("Slot.Item"), target: String(item.name), current: String(item.img ?? ""), note: "", use: (path) => item.update({ img: path }), own: keepOwn(item) });
}

/**
 * Opens the picker for an imported journal's header.
 * @param {any} journal
 */
export function pickJournalArt(journal) {
  return openPicker({
    id: `sots-extras-picker-journal-${journal.id}`,
    title: t("Slot.Journal"),
    target: String(journal.name),
    kind: "ribbon",
    current: String(journal.getFlag(MODULE_ID, "ribbon") ?? ""),
    note: t("Note.Journal"),
    use: (path) => journal.setFlag(MODULE_ID, "ribbon", path),
  });
}

/** The flag that keeps the scene across an actor's title bar. */
export const SCENE = "scene";

/**
 * Opens the picker for the scene across an actor's title bar.
 * @param {any} actor
 * @param {(path: string) => Promise<unknown>} use
 */
export function pickScene(actor, use) {
  return openPicker({ id: `sots-extras-picker-scene-${actor.id}`, title: t("Slot.Scene"), target: String(actor.name), kind: "handout", current: String(actor.getFlag(MODULE_ID, SCENE) ?? ""), note: t("Note.Scene"), use });
}

/** The world's pictures, by where each shows, and the kind of picture shown first for it. */
const WORLD_ART = /** @type {const} */ ({ logo: ["Logo", "logo"], paper: ["Paper", "paper"], backdrop: ["Backdrop", "cover"], spirit: ["Spirit", "picture"] });

/**
 * Opens the picker for a picture the whole world wears, for the Style window.
 * @param {keyof typeof WORLD_ART} where
 * @param {string} current
 * @param {(path: string) => Promise<unknown>} use
 */
export function pickWorldArt(where, current, use) {
  const [slot, kind] = WORLD_ART[where];
  return openPicker({ id: `sots-extras-picker-${where}`, title: t(`Slot.${slot}`), target: (game.world?.title ?? ""), kind, current, note: t(`Note.${slot}`), use });
}

export function registerPicker() {
  // the GM's client saves a player's picture, for a hero or a thing of theirs
  onRelay("picture", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const doc = await /** @type {any} */ (foundry).utils.fromUuid(String(data?.uuid));
    const user = game.users?.get(userId);
    const url = String(data?.data ?? "");
    if (!["Actor", "Item"].includes(doc?.documentName) || !user || !doc.testUserPermission(user, "OWNER")) return;
    if (!SENT.test(url) || url.length > MOST) return;
    await saveOwn(doc, await (await fetch(url)).blob());
  });
}
