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
import { inTurn, KeepsTyping } from "./writes.mjs";
import { TRACKS, keyOf, routeFrom, routed } from "./layout.mjs";
import { ABILITIES, ability, defaultRole } from "./abilities.mjs";
import { getTable } from "../rules/table-store.mjs";
import { holdForRound } from "../rules/round-boost.mjs";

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
      // a weapon's: its size, what it costs, and the bands of range it is made for, the nearest 1
      size: new f.StringField({ blank: true, initial: "" }),
      price: new f.StringField({ blank: true, initial: "" }),
      ranges: new f.ArrayField(new f.NumberField({ integer: true, min: 1, nullable: false })),
      // how a hit's damage lands: the pools it drains first, its tags
      drain: new f.ArrayField(new f.StringField({ blank: false })),
      tags: new f.ArrayField(new f.StringField({ blank: false })),
      // what using a Talent does
      use: new f.StringField({ blank: true, initial: "" }),
      cost: int(0),
      // its cost depends on how it is used: asked each time
      asks: new f.BooleanField({ initial: false }),
      // what using it does for the round: the foe's Thresholds rise, or it takes half of every hit
      round: new f.SchemaField({ threshold: int(0), half: new f.BooleanField({ initial: false }) }),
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
 * An attack item as a roll takes it: what the foe sheet and the fight rail both roll.
 * @param {any} item
 * @returns {{name: string, ability: string, bonus: number, modifier: number, fixed: number, tracks: ("health"|"morale")[], dodgeable: boolean, ranges: number[], route?: import("./layout.mjs").Route}|null}
 */
export function attackOf(item) {
  if (!isAbilityItem(item, "attack")) return null;
  const s = item.system;
  return { name: item.name, ability: s.ability, bonus: s.bonus, modifier: s.damage.modifier, fixed: s.damage.fixed, tracks: [...s.tracks], dodgeable: s.dodgeable, ranges: [...s.ranges], ...routed(s) };
}

/**
 * The definition a foe's special links back to, by its uuid.
 * @param {any} item a foe's special
 * @returns {string}
 */
export const sourceOf = (item) => String(item.getFlag(MODULE_ID, "source") ?? "");

/** An ability item's sheet: its name, kind, the fields its kind uses, and the page that describes it. */
export class AbilityItemSheet extends KeepsTyping(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue", "sots-ability-sheet"],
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
      bands: Object.fromEntries(getTable("ranges").flatMap((r, i) => (r.name ? [[i + 1, String(r.name)]] : []))),
      tracks: Object.fromEntries(TRACKS.map((tr) => [tr.key, tr.name])),
      refName: ref ? /** @type {any} */ (ref).name : item.system.ref ? t("Missing") : "",
      sourceName: source ? /** @type {any} */ (source).name : sourceOf(item) ? t("Missing") : "",
      drainText: item.system.drain.join(", "),
      tagsText: item.system.tags.join(", "),
    });
  }

  /**
   * The drain order and the tags are typed as words with commas between.
   * @override
   */
  _processFormData(/** @type {any} */ event, /** @type {any} */ form, /** @type {any} */ formData) {
    const data = super._processFormData(event, form, formData);
    const route = routeFrom(data.system ?? {});
    if (data.system && "drain" in data.system) data.system.drain = route.drain;
    if (data.system && "tags" in data.system) data.system.tags = route.tags;
    return data;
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
 * The folder a kind of definition sits in: a book's own, or the world's when no book.
 * @param {string} kind
 * @param {string} book the book's id, or ""
 * @param {string} label the book's name, or ""
 */
async function folderFor(kind, book, label) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "Item" && f.getFlag(MODULE_ID, "abilities") === kind && (f.getFlag(MODULE_ID, "book") ?? "") === book);
  if (found) return found;
  const name = label ? t(`BookFolder.${kind}`, { book: label }) : t(`Folder.${kind}`);
  return foundry.documents.Folder.create(/** @type {any} */ ({ name, type: "Item", flags: { [MODULE_ID]: { abilities: kind, book } } }));
}

/**
 * The world's definition of an ability item, by the import id the importer
 * (or the conversion of an older foe) stamps on it; made from `seed` when
 * there is none, so owners that share an ability share one item.
 * @param {string} kind
 * @param {string} name
 * @param {object} seed the new definition's system data
 * @param {string} [book]
 * @param {string} [label]
 */
export async function definitionFor(kind, name, seed, book = "", label = "") {
  const id = `${book || "world"}.${kind}.${keyOf(name)}`;
  const found = game.items?.find((/** @type {any} */ i) => i.getFlag(MODULE_ID, "import")?.id === id);
  if (found) return found;
  const folder = /** @type {any} */ (await folderFor(kind, book, label));
  return foundry.documents.Item.create(/** @type {any} */ ({ name, type: ABILITY_ITEM, folder: folder?.id, system: { ...seed, kind }, flags: { [MODULE_ID]: { import: { id, book } } } }));
}

/**
 * An owner's copy of an ability item: the definition's values, with what the
 * owner holds of its own over them, linked back to the definition. The
 * importer and a GM's drop both make copies here.
 * @param {any} def the definition: a world or compendium item, or another owner's copy
 * @param {Record<string, any>} [own] this owner's values: a pool that pays, a bonus, damage
 */
export function copyOf(def, own = {}) {
  const source = def.parent ? sourceOf(def) : def.uuid;
  const system = /** @type {any} */ (def.toObject?.().system ?? def.system);
  // an owner's own name for it is not a system value
  const mine = Object.fromEntries(Object.entries(own).filter(([k]) => k !== "name"));
  return {
    name: def.name,
    type: ABILITY_ITEM,
    system: foundry.utils.mergeObject({ ...system, pool: "" }, mine, { inplace: false }),
    flags: { [MODULE_ID]: { source } },
  };
}

/**
 * The world's definition of an attack with a combat ability: the tracks it
 * hurts and whether it can be dodged start as the printed ability's, and the
 * GM edits them on the definition.
 * @param {string} key the combat ability's key
 */
function attackDefinition(key) {
  const { hurts, dodgeable } = defaultRole(key);
  return definitionFor("attack", ability(key)?.name ?? key, { ability: key, tracks: hurts, dodgeable });
}

/**
 * Gives an owner one attack: a copy of the world's attack with that combat
 * ability, and the owner's own bonus and damage.
 * @param {any} actor
 * @param {{ability: string, bonus: number, modifier: number, fixed: number, note?: string}} row
 */
export async function giveAttack(actor, row) {
  const def = /** @type {any} */ (await attackDefinition(row.ability));
  if (def) await actor.createEmbeddedDocuments("Item", [copyOf(def, { bonus: row.bonus, damage: { modifier: row.modifier, fixed: row.fixed }, note: row.note ?? "" })]);
}

/**
 * A hero's weapons, as the importer read them from the hero's sheet: each a
 * copy of the world's attack with its combat ability, under the weapon's own
 * name, with its damage modifier. The importer's earlier weapons go first, so
 * a second import does not double them; a weapon the GM gave by hand stays.
 * @param {any} actor the hero
 * @param {{ability: string, name: string, modifier: number}[]} rows
 */
export async function giveWeapons(actor, rows) {
  const old = /** @type {any[]} */ (actor.items.contents).filter((i) => isAbilityItem(i, "attack") && i.getFlag(MODULE_ID, "imported")).map((i) => i.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  const items = [];
  for (const row of rows) {
    const def = /** @type {any} */ (await attackDefinition(row.ability));
    if (!def) continue;
    const copy = copyOf(def, { damage: { modifier: row.modifier, fixed: 0 } });
    items.push({ ...copy, name: row.name || copy.name, flags: { [MODULE_ID]: { ...copy.flags[MODULE_ID], imported: true } } });
  }
  if (items.length) await actor.createEmbeddedDocuments("Item", items);
}

/**
 * The weapons a hero holds for a combat ability.
 * @param {any} actor
 * @param {string} key the combat ability's key
 * @returns {any[]}
 */
export const weaponsOf = (actor, key) => /** @type {any[]} */ (actor?.items?.contents ?? []).filter((i) => isAbilityItem(i, "attack") && key && i.system.ability === key);

/**
 * The weapon a hero fights with when rolling an ability: of the hero's attack
 * items that roll with it, the one with the best damage modifier.
 * @param {any} actor
 * @param {string} key the combat ability's key
 * @returns {any} the attack item, or null
 */
export function weaponOf(actor, key) {
  const held = weaponsOf(actor, key);
  return held.reduce((/** @type {any} */ best, i) => (!best || i.system.damage.modifier > best.system.damage.modifier ? i : best), null);
}

/**
 * Gives a foe its attacks, each a copy of the world's attack with its combat
 * ability and the foe's own bonus and damage. A foe that has attacks keeps them.
 * @param {any} actor the foe
 * @param {{ability: string, bonus: number, modifier: number, fixed: number, note?: string, tracks?: string[]}[]} rows tracks: the ones a hit hurts, when not the ability's own
 */
export async function giveAttacks(actor, rows) {
  if (!actor || actor.items.some((/** @type {any} */ i) => isAbilityItem(i, "attack")) || !rows.length) return;
  await actor.createEmbeddedDocuments("Item", await attackItems(rows));
}

/**
 * A foe's attacks as items to create: giveAttacks' rows.
 * @param {Parameters<typeof giveAttacks>[1]} rows
 * @returns {Promise<any[]>}
 */
export async function attackItems(rows) {
  const items = [];
  for (const row of rows) {
    const def = /** @type {any} */ (await attackDefinition(row.ability));
    if (def) items.push(copyOf(def, { bonus: row.bonus, damage: { modifier: row.modifier, fixed: row.fixed }, note: row.note ?? "", ...(row.tracks ? { tracks: row.tracks } : {}) }));
  }
  return items;
}

/**
 * Gives a foe its specials, each a copy of the world's definition with the
 * foe's own cost, note and paying pool. A foe that has specials keeps them:
 * a second import or the GM's load changes nothing the GM made.
 * @param {any} actor the foe
 * @param {{name: string, cost: number|null, note: string, pool: string, asks?: boolean}[]} rows cost: null where the foe's own block prints none, for the definition's
 * @param {string} [book] the book's id
 * @param {string} [label] the book's name
 */
export async function giveSpecials(actor, rows, book = "", label = "") {
  if (!actor || actor.items.some(isSpecial) || !rows.length) return;
  await actor.createEmbeddedDocuments("Item", await specialItems(rows, book, label));
}

/**
 * A foe's specials as items to create: giveSpecials' rows, in the book's order.
 * @param {Parameters<typeof giveSpecials>[1]} rows
 * @param {string} book
 * @param {string} label
 * @returns {Promise<any[]>}
 */
export async function specialItems(rows, book, label) {
  const items = [];
  for (const row of rows) {
    const { cost, ...rest } = row;
    const own = { ...rest, ...(cost === null ? {} : { cost }) };
    const def = /** @type {any} */ (await definitionFor("special", row.name, { cost: cost ?? 0, note: row.note }, book, label));
    if (def) items.push({ ...copyOf(def, own), sort: (items.length + 1) * 1000 });
  }
  return items;
}

/**
 * What a special costs this time, where its cost depends on how it is used.
 * @param {any} special
 * @returns {Promise<number|null>} null when the GM thinks better of it
 */
async function askCost(special) {
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(s);
  // a foe's own note may be about the foe; the cost as printed is on the definition
  const told = [...new Set([special.system.note, /** @type {any} */ (foundry.utils.fromUuidSync(sourceOf(special), { strict: false }))?.system?.note].filter(Boolean))];
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: special.name },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("CostNow"))}</label><input type="number" name="cost" min="0" step="1" value="${Number(special.system.cost) || 0}" autofocus></div>${told.map((s) => `<p class="hint">${esc(String(s))}</p>`).join("")}`,
    ok: { label: t("UseOk"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Math.max(0, Math.trunc(Number(button.form.elements.cost.value) || 0)) },
    rejectClose: false,
  }));
  return typeof got === "number" ? got : null;
}

/**
 * A foe uses one of its specials: the pool the special names pays its cost,
 * and a chat card says what was paid. A special that costs nothing only
 * posts the card, and one whose cost depends on its use asks for it first. The
 * foe sheet and the fight rail both call it.
 * @param {any} actor the foe
 * @param {string} id the special item's id
 * @returns {Promise<boolean>} whether it was used
 */
export async function useSpecial(actor, id) {
  const special = actor?.items?.get(id);
  if (!isSpecial(special)) return false;
  const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
  const name = special.name;
  const cost = special.system.asks ? await askCost(special) : Number(special.system.cost) || 0;
  if (cost === null) return false;
  const pool = read("pools", foe.pools).find((p) => p.id === special.system.pool);
  const warn = (/** @type {string} */ key) => {
    // table feedback, not a fault: shown, not logged
    ui.notifications?.warn(game.i18n?.format(`SOTS-EXTRAS.Foe.${key}`, { special: name, n: String(cost), pool: pool?.name ?? "" }) ?? name, { console: false });
    return false;
  };
  if (cost && !pool) return warn("PickPool");
  if (cost && pool && pool.value < cost) return warn("CannotPay");
  if (cost && pool) {
    await inTurn(actor, () => {
      const pools = actor.getFlag(MODULE_ID, FOE)?.pools;
      return actor.setFlag(MODULE_ID, FOE, { pools: update("pools", pools, pool.id, { value: (read("pools", pools).find((p) => p.id === pool.id)?.value ?? 0) - cost }) });
    });
  }
  await holdForRound(actor, special.system.round);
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

export function registerAbilityItems() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [ABILITY_ITEM]: AbilityItemData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, AbilityItemSheet, { types: /** @type {any} */ ([ABILITY_ITEM]), makeDefault: true, label: "SOTS-EXTRAS.Special.Sheet" });
  });
}
