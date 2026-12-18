/**
 * A foe's special as an item, a type this module adds to Foundry's Items.
 *
 * A special is defined once, as a world item (or one in a compendium): its
 * name, its cost and a note. A foe holds a copy that links back to that
 * definition by its uuid (`flags.sots-extras.source`) and adds the one thing
 * only the foe knows: the id of its own pool that pays. The importer writes
 * the definitions and the foes' copies; the GM makes, drops or edits either
 * by hand.
 */
import { MODULE_ID } from "./pack.mjs";
import { read, update } from "./lists.mjs";
import { specialRows } from "../rules/specials.mjs";

/** The item type, as Foundry names a module's own types. */
export const SPECIAL = `${MODULE_ID}.special`;
const FOE = "foe";

const { HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @param {string} key
 * @param {Record<string, string|number>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Special.${key}`, /** @type {any} */ (data)) : game.i18n?.localize(`SOTS-EXTRAS.Special.${key}`)) ?? key;

/** What a special item holds. */
export class SpecialData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    return {
      cost: new f.NumberField({ integer: true, min: 0, initial: 0, nullable: false }),
      note: new f.StringField({ blank: true, initial: "" }),
      // on a foe's copy: the id of the foe's pool that pays; "" while none is picked
      pool: new f.StringField({ blank: true, initial: "" }),
      // the journal page that tells what the special does, by its uuid
      ref: new f.StringField({ blank: true, initial: "" }),
    };
  }
}

/** @param {any} item */
export const isSpecial = (item) => item?.type === SPECIAL;

/**
 * The definition a foe's special links back to, by its uuid.
 * @param {any} item a foe's special
 * @returns {string}
 */
export const sourceOf = (item) => String(item.getFlag(MODULE_ID, "source") ?? "");

/** A special's sheet: its name, cost, note and the page that describes it. */
export class SpecialSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-clue", "sots-special-sheet"],
    position: { width: 420, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { openRef: SpecialSheet.#onOpenRef, clearRef: SpecialSheet.#onClearRef, openSource: SpecialSheet.#onOpenSource },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/special-sheet.hbs` } };

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const item = /** @type {any} */ (this.document);
    const ref = item.system.ref ? foundry.utils.fromUuidSync(item.system.ref) : null;
    const source = sourceOf(item) ? foundry.utils.fromUuidSync(sourceOf(item)) : null;
    return Object.assign(context, {
      item,
      system: item.system,
      editable: this.isEditable,
      refName: ref ? /** @type {any} */ (ref).name : item.system.ref ? t("Missing") : "",
      sourceName: source ? /** @type {any} */ (source).name : sourceOf(item) ? t("Missing") : "",
    });
  }

  /**
   * A journal page or entry dropped on the sheet becomes the special's description.
   * @override
   */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const zone = this.element.querySelector(".sots-special-ref");
    zone?.addEventListener("dragover", (event) => event.preventDefault());
    zone?.addEventListener("drop", (event) => void this.#onDropRef(/** @type {DragEvent} */ (event)));
  }

  /** @param {DragEvent} event */
  async #onDropRef(event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (!["JournalEntryPage", "JournalEntry"].includes(data?.type) || !data.uuid || !this.isEditable) return;
    await this.document.update(/** @type {any} */ ({ "system.ref": data.uuid }));
  }

  /** @this {SpecialSheet} */
  static async #onOpenRef() {
    const doc = /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (this.document).system.ref));
    doc?.parent?.sheet?.render(true, { pageId: doc.id }) ?? doc?.sheet?.render(true);
  }

  /** @this {SpecialSheet} */
  static async #onClearRef() {
    if (this.isEditable) await this.document.update(/** @type {any} */ ({ "system.ref": "" }));
  }

  /** @this {SpecialSheet} */
  static async #onOpenSource() {
    const doc = /** @type {any} */ (await foundry.utils.fromUuid(sourceOf(this.document)));
    doc?.sheet?.render(true);
  }
}

/**
 * The folder a book's special definitions sit in, or the GM's own when no book.
 * @param {string} book the book's id, or ""
 * @param {string} label the book's name, or ""
 */
async function folderFor(book, label) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "Item" && f.getFlag(MODULE_ID, "specials") && (f.getFlag(MODULE_ID, "book") ?? "") === book);
  if (found) return found;
  const name = label ? t("BookFolder", { book: label }) : t("Folder");
  return foundry.documents.Folder.create(/** @type {any} */ ({ name, type: "Item", flags: { [MODULE_ID]: { specials: true, book } } }));
}

/**
 * The world's definition of a special by its name, in the book's folder;
 * made when there is none, so foes that share a special share one item.
 * @param {{name: string, cost: number, note: string}} row
 * @param {string} book
 * @param {string} label
 */
async function definitionFor(row, book, label) {
  const folder = /** @type {any} */ (await folderFor(book, label));
  const found = game.items?.find((/** @type {any} */ i) => isSpecial(i) && i.folder?.id === folder?.id && i.name === row.name);
  if (found) return found;
  return foundry.documents.Item.create(/** @type {any} */ ({ name: row.name, type: SPECIAL, folder: folder?.id, system: { cost: row.cost, note: row.note } }));
}

/**
 * A foe's copy of a special: the definition's name, cost, note and page,
 * linked back to it. The importer and a GM's drop both make copies here.
 * @param {any} def the definition: a world or compendium special, or another foe's copy
 * @param {{cost?: number, note?: string, pool?: string}} [own] what this foe's copy holds of its own
 */
export function copyOf(def, own = {}) {
  const source = def.parent ? sourceOf(def) : def.uuid;
  return {
    name: def.name,
    type: SPECIAL,
    system: { cost: own.cost ?? def.system.cost, note: own.note ?? def.system.note, pool: own.pool ?? "", ref: def.system.ref },
    flags: { [MODULE_ID]: { source } },
  };
}

/**
 * Gives a foe its specials, each a copy of the world's definition with the
 * foe's own cost, note and paying pool. A foe that has specials keeps them:
 * a second import or the GM's load changes nothing the GM made.
 * @param {any} actor the foe
 * @param {{name: string, cost: number, note: string, pool: string}[]} rows
 * @param {string} [book] the book's id
 * @param {string} [label] the book's name
 */
export async function giveSpecials(actor, rows, book = "", label = "") {
  if (!actor || actor.items.some(isSpecial) || !rows.length) return;
  const items = [];
  for (const row of rows) {
    const def = /** @type {any} */ (await definitionFor(row, book, label));
    if (def) items.push(copyOf(def, row));
  }
  await actor.createEmbeddedDocuments("Item", items);
}

/**
 * A foe uses one of its specials: the pool the special names pays its cost,
 * and a chat card says what was paid. A special that costs nothing only
 * posts the card. The foe sheet and the fight rail both call it.
 * @param {any} actor the foe
 * @param {string} id the special item's id
 * @returns {Promise<boolean>} whether it was used
 */
export async function useSpecial(actor, id) {
  const special = actor?.items?.get(id);
  if (!isSpecial(special)) return false;
  const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
  const name = special.name;
  const cost = Number(special.system.cost) || 0;
  const pool = read("pools", foe.pools).find((p) => p.id === special.system.pool);
  const warn = (/** @type {string} */ key) => {
    // table feedback, not a fault: shown, not logged
    ui.notifications?.warn(game.i18n?.format(`SOTS-EXTRAS.Foe.${key}`, { special: name, n: String(cost), pool: pool?.name ?? "" }) ?? name, { console: false });
    return false;
  };
  if (cost && !pool) return warn("PickPool");
  if (cost && pool && pool.value < cost) return warn("CannotPay");
  if (cost && pool) await actor.setFlag(MODULE_ID, FOE, { pools: update("pools", foe.pools, pool.id, { value: pool.value - cost }) });
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(s);
  const said = cost
    ? game.i18n?.format("SOTS-EXTRAS.Foe.Used", { name: actor.name, special: name, n: String(cost), pool: pool?.name ?? "" })
    : game.i18n?.format("SOTS-EXTRAS.Foe.UsedFree", { name: actor.name, special: name });
  const note = special.system.note ? `<p class="sots-special-note">${esc(special.system.note)}</p>` : "";
  const ref = special.system.ref ? `<p>@UUID[${special.system.ref}]{${esc(name)}}</p>` : "";
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-special-card"><p>${esc(said ?? name)}</p>${note}${ref}</div>`,
  }));
  return true;
}

/**
 * Foes typed before specials were items kept them as one line of text: the
 * GM's load gives each such foe its specials as items, paid from its first
 * pool, then drops the line. A foe that already has specials only loses the
 * line, so a load cut short never doubles them.
 */
async function migrateSpecials() {
  if (!game.user?.isGM) return;
  for (const actor of /** @type {any[]} */ (game.actors?.contents ?? [])) {
    const foe = actor.getFlag(MODULE_ID, FOE);
    if (typeof foe?.abilities !== "string") continue;
    await giveSpecials(actor, specialRows(foe.abilities, read("pools", foe.pools)[0]?.id ?? ""));
    await actor.unsetFlag(MODULE_ID, `${FOE}.abilities`);
  }
}

export function registerSpecials() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [SPECIAL]: SpecialData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, SpecialSheet, { types: /** @type {any} */ ([SPECIAL]), makeDefault: true, label: "SOTS-EXTRAS.Special.Sheet" });
  });
  Hooks.once("ready", () => void migrateSpecials());
}
