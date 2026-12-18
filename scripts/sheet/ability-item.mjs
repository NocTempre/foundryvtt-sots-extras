/**
 * The module's ability item: everything a hero or foe can do that the
 * GUMSHOE system has no rated item for. Its `kind` says which:
 *
 * - `special`: a foe's special, with its cost and the pool that pays it;
 * - `attack`: an attack, rolled with a combat ability, with its bonus, its
 *   damage and the tracks a hit hurts;
 * - `talent`: what a General ability's Talent does.
 *
 * An ability is defined once, as a world item (or one in a compendium),
 * stamped with an import id when the importer wrote it. An owner holds a copy
 * that links back to the definition by its uuid (`flags.sots-extras.source`)
 * and keeps its own values, such as the pool that pays. The importer and the
 * GM's drop make copies the same way (copyOf).
 */
import { MODULE_ID } from "./pack.mjs";
import { read, update } from "./lists.mjs";
import { specialRows } from "../rules/specials.mjs";
import { TRACKS, keyOf } from "./layout.mjs";
import { ABILITIES } from "./abilities.mjs";

/** The item type, as Foundry names a module's own types. */
export const ABILITY_ITEM = `${MODULE_ID}.ability`;
/** What an ability item can be. */
export const KINDS = /** @type {const} */ (["special", "attack", "talent"]);
const FOE = "foe";

const { HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @param {string} key
 * @param {Record<string, string|number>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Special.${key}`, /** @type {any} */ (data)) : game.i18n?.localize(`SOTS-EXTRAS.Special.${key}`)) ?? key;

/** What an ability item holds. */
export class AbilityItemData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const int = (min = -99) => new f.NumberField({ integer: true, min, initial: 0, nullable: false });
    return {
      kind: new f.StringField({ choices: [...KINDS], initial: "special", blank: false }),
      // the combat or General ability it rolls with, by its registry key
      ability: new f.StringField({ blank: true, initial: "" }),
      bonus: int(),
      // a hit's damage: a d6 plus the modifier, or a fixed number when it is set
      damage: new f.SchemaField({ modifier: int(), fixed: int(0) }),
      // the tracks a hit hurts
      tracks: new f.ArrayField(new f.StringField({ choices: ["health", "morale"] })),
      dodgeable: new f.BooleanField({ initial: false }),
      // what using a Talent does
      use: new f.StringField({ blank: true, initial: "" }),
      cost: int(0),
      // on an owner's copy: the id of the owner's pool that pays; "" while none is picked
      pool: new f.StringField({ blank: true, initial: "" }),
      note: new f.StringField({ blank: true, initial: "" }),
      // the journal page that tells what it does, by its uuid
      ref: new f.StringField({ blank: true, initial: "" }),
      // the Talent it comes with, by the Talent item's uuid
      talent: new f.StringField({ blank: true, initial: "" }),
    };
  }
}

/**
 * @param {any} item
 * @param {string} [kind] one kind only
 */
export const isAbilityItem = (item, kind) => item?.type === ABILITY_ITEM && (!kind || item.system.kind === kind);

/** @param {any} item */
export const isSpecial = (item) => isAbilityItem(item, "special");

/**
 * The definition a foe's special links back to, by its uuid.
 * @param {any} item a foe's special
 * @returns {string}
 */
export const sourceOf = (item) => String(item.getFlag(MODULE_ID, "source") ?? "");

/** An ability item's sheet: its name, kind, the fields its kind uses, and the page that describes it. */
export class AbilityItemSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-clue", "sots-ability-sheet"],
    position: { width: 420, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { openRef: AbilityItemSheet.#onOpenRef, clearRef: AbilityItemSheet.#onClearRef, openSource: AbilityItemSheet.#onOpenSource },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/ability-item-sheet.hbs` } };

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
      isSpecial: item.system.kind === "special",
      isAttack: item.system.kind === "attack",
      kinds: Object.fromEntries(KINDS.map((k) => [k, t(`Kind.${k}`)])),
      combat: Object.fromEntries(ABILITIES.filter((a) => a.kind === "general").map((a) => [a.key, a.name])),
      tracks: Object.fromEntries(TRACKS.map((tr) => [tr.key, tr.name])),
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

  /** @this {AbilityItemSheet} */
  static async #onOpenRef() {
    const doc = /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (this.document).system.ref));
    doc?.parent?.sheet?.render(true, { pageId: doc.id }) ?? doc?.sheet?.render(true);
  }

  /** @this {AbilityItemSheet} */
  static async #onClearRef() {
    if (this.isEditable) await this.document.update(/** @type {any} */ ({ "system.ref": "" }));
  }

  /** @this {AbilityItemSheet} */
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
 * The world's definition of a special, by the import id the importer (or the
 * conversion of an older foe) stamps on it; made when there is none, so foes
 * that share a special share one item.
 * @param {{name: string, cost: number, note: string}} row
 * @param {string} book
 * @param {string} label
 */
async function definitionFor(row, book, label) {
  const id = `${book || "world"}.special.${keyOf(row.name)}`;
  const found = game.items?.find((/** @type {any} */ i) => i.getFlag(MODULE_ID, "import")?.id === id);
  if (found) return found;
  const folder = /** @type {any} */ (await folderFor(book, label));
  return foundry.documents.Item.create(/** @type {any} */ ({ name: row.name, type: ABILITY_ITEM, folder: folder?.id, system: { kind: "special", cost: row.cost, note: row.note }, flags: { [MODULE_ID]: { import: { id, book } } } }));
}

/**
 * A foe's copy of a special: the definition's name, cost, note and page,
 * linked back to it. The importer and a GM's drop both make copies here.
 * @param {any} def the definition: a world or compendium special, or another foe's copy
 * @param {{cost?: number, note?: string, pool?: string}} [own] what this foe's copy holds of its own
 */
export function copyOf(def, own = {}) {
  const source = def.parent ? sourceOf(def) : def.uuid;
  const system = /** @type {any} */ (def.toObject?.().system ?? def.system);
  return {
    name: def.name,
    type: ABILITY_ITEM,
    system: { ...system, cost: own.cost ?? system.cost, note: own.note ?? system.note, pool: own.pool ?? "" },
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

export function registerAbilityItems() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [ABILITY_ITEM]: AbilityItemData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, AbilityItemSheet, { types: /** @type {any} */ ([ABILITY_ITEM]), makeDefault: true, label: "SOTS-EXTRAS.Special.Sheet" });
  });
  Hooks.once("ready", () => void migrateSpecials());
}
