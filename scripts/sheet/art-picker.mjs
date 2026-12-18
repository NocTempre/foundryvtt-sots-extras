/**
 * Pick art from what you imported: one window for every art slot, filtered by
 * kind and by book, that only ever shows pictures the user's own imports took.
 * For a portrait it then cuts a square from the picture, so a hero can take a
 * face from a group scene. The cut is drawn here and saved as its own file;
 * a player who may not upload files has the GM's client save it for them.
 */
import { MODULE_ID } from "./pack.mjs";
import { library, upload } from "./art.mjs";
import { firstCrop, fitCrop, resizeCrop } from "./crop-math.mjs";
import { onRelay, relay } from "../relay.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The side, in pixels, of a saved portrait. */
const SIDE = 400;
/** The largest saved portrait the GM's client accepts from a player, in bytes. */
const MOST_BYTES = 400_000;

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Picker.${key}`, data) : game.i18n?.localize(`SOTS-EXTRAS.Picker.${key}`)) ?? key;

/**
 * Saves a cut portrait as the actor's picture.
 * @param {any} actor
 * @param {Blob} blob
 */
async function savePortrait(actor, blob) {
  const path = await upload(`${actor.id}.webp`, blob, "image/webp", "portraits");
  // the file keeps its name: a new cut is told apart by its query
  await actor.update({ img: `${path}?v=${Date.now()}` });
}

/** Pictures that give nothing away, which any user may pick from. */
const OPEN_USES = new Set(["cover", "logo", "paper", "ribbon"]);

/**
 * The imported pictures this user may pick from: all of them for the GM; for
 * a player only those that give nothing away and those the GM has put in
 * front of the table.
 * @returns {import("./art.mjs").Imported[]}
 */
function open() {
  const all = library();
  if (game.user?.isGM) return all;
  let shown = /** @type {string[]} */ ([]);
  try {
    shown = (/** @type {any} */ (game.settings?.get(MODULE_ID, "stage"))?.shown ?? []).map((/** @type {any} */ s) => String(s.img));
  } catch {
    // no stage yet
  }
  return all.filter((e) => OPEN_USES.has(e.use) || shown.includes(e.path));
}

export class ArtPicker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-picker"],
    window: { title: "SOTS-EXTRAS.Picker.Title", resizable: true },
    position: { width: 620, height: 560 },
    actions: { kind: ArtPicker.#onKind, pick: ArtPicker.#onPick, back: ArtPicker.#onBack, use: ArtPicker.#onUse, browse: ArtPicker.#onBrowse },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/art-picker.hbs`, scrollable: [".sots-picker-grid"] } };

  /** @type {any} */
  #actor;
  #kind = "all";
  #book = "";
  /** @type {import("./art.mjs").Imported|null} */
  #picked = null;
  /** @type {import("./crop-math.mjs").Crop|null} */
  #crop = null;
  #natural = { width: 0, height: 0 };

  /** @param {any} actor the actor whose portrait this picks */
  constructor(actor) {
    super({ id: `sots-extras-picker-${actor.id}` });
    this.#actor = actor;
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
      picked: this.#picked,
      kinds: [{ use: "all", label: t("All"), on: this.#kind === "all" }, ...kinds.map((use) => ({ use, label: game.i18n?.localize(`SOTS-EXTRAS.Import.Use.${use}`) ?? use, on: use === this.#kind }))],
      books,
      entries: shown.map((e) => ({ ...e, kind: game.i18n?.localize(`SOTS-EXTRAS.Import.Use.${e.use}`) ?? e.use })),
      empty: !all.length,
      canBrowse: Boolean(game.user?.can("FILES_BROWSE")),
    };
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const book = /** @type {HTMLSelectElement|null} */ (this.element.querySelector("select[name=book]"));
    book?.addEventListener("change", () => {
      this.#book = book.value;
      void this.render();
    });
    const img = /** @type {HTMLImageElement|null} */ (this.element.querySelector(".sots-crop-frame img"));
    if (!img) return;
    const ready = () => {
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
      box.addEventListener("pointerup", () => box.removeEventListener("pointermove", move), { once: true });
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
    box.style.width = box.style.height = `${this.#crop.size * scale}px`;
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
    this.#picked = open().find((e) => e.path === target.dataset.path) ?? null;
    this.#crop = null;
    void this.render();
  }

  /** @this {ArtPicker} */
  static #onBack() {
    this.#picked = null;
    void this.render();
  }

  /** @this {ArtPicker} */
  static async #onBrowse() {
    const actor = this.#actor;
    const FP = foundry.applications.apps.FilePicker.implementation;
    await new FP({ type: "image", current: actor.img, callback: (/** @type {string} */ path) => actor.update({ img: path }) }).browse();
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
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    canvas.getContext("2d")?.drawImage(img, crop.x, crop.y, crop.size, crop.size, 0, 0, SIDE, SIDE);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/webp", 0.9));
    if (!blob) return;
    if (game.user?.can("FILES_UPLOAD")) await savePortrait(this.#actor, /** @type {Blob} */ (blob));
    else await relay("portrait", { actorId: this.#actor.id, data: canvas.toDataURL("image/webp", 0.9) });
    void this.close();
  }
}

/**
 * Opens the picker for an actor's portrait.
 * @param {any} actor
 */
export function pickPortrait(actor) {
  const open = /** @type {any} */ (foundry.applications.instances.get(`sots-extras-picker-${actor.id}`));
  if (open) return open.bringToFront();
  return new ArtPicker(actor).render({ force: true });
}

export function registerPicker() {
  // the GM's client saves a player's cut, for a hero that player owns
  onRelay("portrait", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = game.actors?.get(String(data?.actorId));
    const user = game.users?.get(userId);
    const url = String(data?.data ?? "");
    if (!actor || !user || !actor.testUserPermission(user, "OWNER")) return;
    if (!url.startsWith("data:image/webp;base64,") || url.length > MOST_BYTES * 1.4) return;
    await savePortrait(actor, await (await fetch(url)).blob());
  });
}
