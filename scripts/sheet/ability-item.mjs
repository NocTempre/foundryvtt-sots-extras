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
import { KeepsTyping, clearRef, inTurn } from "./writes.mjs";
import { namePickLists } from "./pick-names.mjs";
import { TRACKS, clickValue, keyOf, routeFrom, routed, useCircles } from "./layout.mjs";
import { ABILITIES, ability, defaultRole } from "./abilities.mjs";
import { getTable } from "../rules/table-store.mjs";
import { allowedOf, doesOf } from "../rules/does.mjs";
import { BACK, byTheOne, DOES, doesBefore, forAbility, LASTS, lastsOf, numbered, paidFor, wholeRow } from "../rules/does-math.mjs";
import { WEAPON_TAGS } from "../rules/weapon-tags.mjs";
import { int } from "../numbers.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts, showPages } from "./parts.mjs";

/** The item type, as Foundry names a module's own types. */
export const ABILITY_ITEM = `${MODULE_ID}.ability`;
/** What an ability item can be. */
export const KINDS = /** @type {const} */ (["special", "attack", "talent"]);

/**
 * A special's cost as it was typed: left blank, it is asked for each time.
 * @param {string} typed
 */
export const costFrom = (typed) => (String(typed).trim() === "" ? { "system.cost": 0, "system.asks": true } : { "system.cost": Math.max(0, int(typed)), "system.asks": false });

const { HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Special");

/** What an ability item holds. */
export class AbilityItemData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const wholeField = (min = -99) => new f.NumberField({ integer: true, min, initial: 0, nullable: false });
    return {
      kind: new f.StringField({ choices: [...KINDS], initial: "special", blank: false }),
      // the combat or General ability it rolls with, by its registry key
      ability: new f.StringField({ blank: true, initial: "" }),
      bonus: wholeField(),
      // a hit's damage: a d6 plus the modifier, or a fixed number when it is set; a special takes the fixed number alone
      damage: new f.SchemaField({ modifier: wholeField(), fixed: wholeField(0) }),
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
      cost: wholeField(0),
      // another price it may be used at: which, is asked each time
      orCost: new f.NumberField({ integer: true, min: 0, initial: null, nullable: true }),
      // how many foes with it pay the cost, each of them, to use it as one
      together: new f.NumberField({ integer: true, min: 1, initial: 1, nullable: false }),
      // its cost depends on how it is used: asked each time
      asks: new f.BooleanField({ initial: false }),
      // what a special does, row by row (rules/does-math.mjs); null until a list was filled in, which is not an empty one
      does: new f.ArrayField(new f.SchemaField({
        stat: new f.StringField({ choices: DOES, initial: DOES[0], blank: false }),
        // none is asked for when it is used
        n: new f.NumberField({ integer: true, initial: null, nullable: true }),
        lasts: new f.StringField({ choices: LASTS, initial: "", blank: true }),
        of: new f.StringField({ blank: true, initial: "" }),
      }), { nullable: true, initial: null }),
      // how often it can be used, 0 for no limit and null while nobody has said, and when its uses come back; those gone are the flag `used`
      uses: new f.SchemaField({ most: new f.NumberField({ integer: true, min: 0, initial: null, nullable: true }), back: new f.StringField({ choices: BACK, initial: "", blank: true }) }),
      // what an older version kept of what a special does, read where it has no list
      round: new f.SchemaField({ threshold: wholeField(0), half: new f.BooleanField({ initial: false }) }),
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
 * @returns {{item: any, name: string, ability: string, bonus: number, modifier: number, fixed: number, tracks: ("health"|"morale")[], dodgeable: boolean, ranges: number[], route?: import("./layout.mjs").Route}|null}
 */
export function attackOf(item) {
  if (!isAbilityItem(item, "attack")) return null;
  const s = item.system;
  return { item, name: item.name, ability: s.ability, bonus: s.bonus, modifier: s.damage.modifier, fixed: s.damage.fixed, tracks: [...s.tracks], dodgeable: s.dodgeable, ranges: [...s.ranges], ...routed(s) };
}

/**
 * The definition a foe's special links back to, by its uuid.
 * @param {any} item a foe's special
 * @returns {string}
 */
export const sourceOf = (item) => String(item.getFlag(MODULE_ID, "source") ?? "");

/** What a row of a special's list is dragged as. */
const ROW_DRAG = "SotsExtrasDoes";

/**
 * A special's uses as dots: those left filled, those gone spent.
 * @param {any} item
 */
export function useDots(item) {
  const { most } = allowedOf(item);
  return useCircles(most, most - int(item.getFlag(MODULE_ID, "used")));
}

/**
 * A click on one of a special's dots: that many are left, and one less from the last there.
 * @param {any} item
 * @param {number} n
 */
export function clickUses(item, n) {
  const { most } = allowedOf(item);
  const left = clickValue(n, Math.max(0, most - int(item.getFlag(MODULE_ID, "used"))));
  return item.setFlag(MODULE_ID, "used", most - left);
}

/** An ability item's sheet: its name, kind, the fields its kind uses, and the page that describes it. */
export class AbilityItemSheet extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue", "sots-ability-sheet"],
    position: opensAt("note"),
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { addDoes: AbilityItemSheet.#onAddDoes, removeDoes: AbilityItemSheet.#onRemoveDoes, uses: AbilityItemSheet.#onUses, openRef: AbilityItemSheet.#onOpenRef, clearRef, openSource: AbilityItemSheet.#onOpenSource },
  });

  static PARTS = partsOf("ability-item-sheet", ["top", "does", "attack", "note", "ref"]);

  /** An attack's two pages: any other kind has only the first, and no tabs. */
  static TABS = { primary: { initial: "does", tabs: ["does", "attack"].map((id) => ({ id, label: `SOTS-EXTRAS.Special.Page.${id}` })) } };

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
      special: item.system.kind === "special" ? this.#special(item) : null,
      isAttack: item.system.kind === "attack",
      kinds: Object.fromEntries(KINDS.map((k) => [k, t(`Kind.${k}`)])),
      combat: Object.fromEntries(ABILITIES.filter((a) => a.kind === "general").map((a) => [a.key, a.name])),
      bands: Object.fromEntries(getTable("ranges").flatMap((r, i) => (r.name ? [[i + 1, String(r.name)]] : []))),
      tracks: Object.fromEntries(TRACKS.map((tr) => [tr.key, tr.name])),
      refName: ref ? /** @type {any} */ (ref).name : item.system.ref ? t("Missing") : "",
      sourceName: source ? /** @type {any} */ (source).name : sourceOf(item) ? t("Missing") : "",
      drainText: item.system.drain.join(", "),
      tagsText: item.system.tags.join(", "),
      tagChoices: Object.fromEntries(WEAPON_TAGS.map(({ word, number }) => [number ? `${word} 1` : word, `${word}${number ? " #" : ""}: ${t(`Tag.${keyOf(word)}`)}`])),
    });
  }

  /**
   * A special's rows, its cost and its uses, as its fields show them.
   * @param {any} item
   */
  #special(item) {
    const { most, back } = allowedOf(item);
    const pick = (/** @type {string[]} */ list, /** @type {string} */ key) => Object.fromEntries(list.map((x) => [x, t(`${key}.${x}`)]));
    const general = Object.fromEntries(ABILITIES.filter((a) => a.kind === "general").map((a) => [a.key, a.name]));
    return {
      // a price that is asked for each time is still where the asking starts
      cost: item.system.asks && !item.system.cost ? "" : item.system.cost, asks: item.system.asks,
      most: most || "", back, backs: pick(BACK, "Back"),
      dots: useDots(item),
      kinds: pick(DOES, "Does"), general,
      rows: doesOf(item).map((r, i) => ({ ...r, i, n: r.n ?? "", numbered: numbered(r.stat), forAbility: forAbility(r.stat), any: t(r.stat === "possess" ? "PossessAny" : "ChaseAny"), lengths: lastsOf(r.stat).length ? pick(lastsOf(r.stat), "Lasts") : null })),
    };
  }

  /**
   * Writes a special's list, whole: the first change to one filled in elsewhere makes it this item's own.
   * @param {(rows: import("../rules/does-math.mjs").Does[]) => Partial<import("../rules/does-math.mjs").Does>[]} change
   */
  async #changeDoes(change) {
    if (this.isEditable) await inTurn(this.document, () => this.document.update(/** @type {any} */ ({ "system.does": change(doesOf(this.document)).map(wholeRow) })));
  }

  /** @this {AbilityItemSheet} */
  static async #onAddDoes() {
    await this.#changeDoes((rows) => [...rows, { stat: DOES[0], lasts: "round" }]);
  }

  /** @this {AbilityItemSheet} */
  static async #onRemoveDoes(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const at = int(target.closest("[data-does]")?.getAttribute("data-does"));
    await this.#changeDoes((rows) => rows.filter((_, i) => i !== at));
  }

  /** @this {AbilityItemSheet} */
  static async #onUses(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    if (this.isEditable) await clickUses(this.document, int(target.dataset.n));
  }

  /**
   * What is typed or picked in a special's own fields, and a tag picked from
   * the list, which goes after the ones typed, its number to change there.
   * @override
   */
  async _onChangeForm(/** @type {any} */ formConfig, /** @type {any} */ event) {
    const el = /** @type {HTMLSelectElement} */ (event.target);
    const { doesField, usesField, cost, asks } = el?.dataset ?? {};
    if (doesField) {
      const at = int(el.closest("[data-does]")?.getAttribute("data-does"));
      await this.#changeDoes((rows) => rows.map((r, i) => (i === at ? { ...r, [doesField]: el.value } : r)));
      return;
    }
    if (usesField) {
      const typed = usesField === "most" ? Math.max(0, int(el.value)) : el.value;
      if (this.isEditable) await inTurn(this.document, () => this.document.update(/** @type {any} */ ({ "system.uses": { ...allowedOf(this.document), [usesField]: typed } })));
      return;
    }
    if (cost !== undefined) {
      // whether it is asked for has its own box here, which a cost left blank ticks
      const { "system.cost": n, "system.asks": blank } = costFrom(el.value);
      if (this.isEditable) await this.document.update(/** @type {any} */ ({ "system.cost": n, ...(blank ? { "system.asks": true } : {}) }));
      return;
    }
    if (asks !== undefined) {
      if (this.isEditable) await this.document.update(/** @type {any} */ ({ "system.asks": /** @type {any} */ (el).checked === true }));
      return;
    }
    if (el?.dataset?.addTag === undefined) {
      await super._onChangeForm(formConfig, event);
      return;
    }
    if (this.isEditable && el.value) await this.document.update(/** @type {any} */ ({ "system.tags": [.../** @type {any} */ (this.document).system.tags, el.value] }));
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
    showPages(this);
    namePickLists(this.element);
    if (options.parts.includes("does")) this.#dragRows();
    if (!options.parts.includes("ref")) return;
    const zone = this.element.querySelector(".sots-special-ref");
    zone?.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    zone?.addEventListener("drop", (event) => {
      void this.#onDropRef(/** @type {DragEvent} */ (event));
    });
  }

  /** The rows of a special's list change places by their handles. */
  #dragRows() {
    const list = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-does"));
    const rowAt = (/** @type {Event} */ event) => /** @type {HTMLElement} */ (event.target)?.closest?.("[data-does]")?.getAttribute("data-does") ?? null;
    list?.addEventListener("dragstart", (event) => event.dataTransfer?.setData("text/plain", JSON.stringify({ type: ROW_DRAG, at: int(rowAt(event)), item: this.document.uuid })));
    list?.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    list?.addEventListener("drop", (event) => {
      const [data, to] = [/** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event)), rowAt(event)];
      if (data?.type !== ROW_DRAG || data.item !== this.document.uuid || to === null) return;
      event.stopPropagation();
      void this.#changeDoes((rows) => {
        const [moved] = rows.splice(data.at, 1);
        rows.splice(int(to), 0, moved);
        return rows;
      });
    });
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
    if (doc?.parent?.sheet) doc.parent.sheet.render(true, { pageId: doc.id });
    else doc?.sheet?.render(true);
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
 * The definition the world already has of an ability, if any.
 * @param {string} kind
 * @param {string} name
 * @param {string} [book]
 * @returns {any}
 */
export const definitionOf = (kind, name, book = "") => game.items?.find((/** @type {any} */ i) => i.getFlag(MODULE_ID, "import")?.id === `${book || "world"}.${kind}.${keyOf(name)}`);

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
  const found = definitionOf(kind, name, book);
  if (found) return found;
  const folder = /** @type {any} */ (await folderFor(kind, book, label));
  const made = await foundry.documents.Item.create(/** @type {any} */ ({ name, type: ABILITY_ITEM, folder: folder?.id, system: { ...seed, kind }, flags: { [MODULE_ID]: { import: { id, book } } } }));
  if (kind === "special") await linkSpecials();
  return made;
}

/**
 * Links the specials of a book that only names them to the same ones in the
 * book whose list says what they do, so they do that too: by their ids, once.
 */
export async function linkSpecials() {
  const all = /** @type {any[]} */ (game.items?.filter((/** @type {any} */ i) => isSpecial(i) && i.getFlag(MODULE_ID, "import")) ?? []);
  const linked = (/** @type {any} */ i) => sourceOf(i) && foundry.utils.fromUuidSync(sourceOf(i), { strict: false });
  const told = new Map(all.filter((i) => i.system.does && i.system.ref).map((i) => [keyOf(i.name), i.uuid]));
  const links = all.filter((i) => !i.system.does && !linked(i) && told.has(keyOf(i.name))).map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.source`]: told.get(keyOf(i.name)) }));
  if (links.length) await foundry.documents.Item.updateDocuments(links);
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
    // GUMSHOE gives a picture to an item made on its own, not to one made with its owner: said here, both look alike
    img: def.img,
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
 * name, with its damage modifier.
 * @param {any} actor the hero
 * @param {{ability: string, name: string, modifier: number, imported: string}[]} rows imported: the book's words for it, by which a second import knows it
 */
export async function giveWeapons(actor, rows) {
  const items = [];
  for (const row of rows) {
    const def = /** @type {any} */ (await attackDefinition(row.ability));
    if (!def) continue;
    const copy = copyOf(def, { damage: { modifier: row.modifier, fixed: 0 } });
    items.push({ ...copy, name: row.name || copy.name, flags: { [MODULE_ID]: { ...copy.flags[MODULE_ID], imported: row.imported } } });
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
 * foe's own cost, note and paying pool. A foe that has specials keeps them;
 * what nobody has filled in on one yet, such as what it does, is.
 * @param {any} actor the foe
 * @param {{name: string, cost: number|null, note: string, pool: string, asks?: boolean, does?: Partial<import("../rules/does-math.mjs").Does>[], uses?: import("../rules/does-math.mjs").Allowed, together?: number, lasts?: string, besides?: boolean}[]} rows besides: one the block tells of outside its list; does: what this foe's own does, over the book's list; lasts: how long, where this foe's block says; cost: null where the foe's own block prints none, for the definition's
 * @param {string} [book] the book's id
 * @param {string} [label] the book's name
 */
export async function giveSpecials(actor, rows, book = "", label = "") {
  if (!actor || !rows.length) return;
  if (actor.items.some(isSpecial)) {
    await fillSpecials(actor, rows, book, label);
    return;
  }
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
    const { cost, does, lasts, ...rest } = row;
    delete rest.besides;
    const def = /** @type {any} */ (await definitionFor("special", row.name, { cost: cost ?? 0, note: row.note }, book, label));
    if (!def) continue;
    const its = does?.map(wholeRow) ?? paidFor(doesOf(def), cost ?? 0).map((r) => (lasts && lastsOf(r.stat).includes(lasts) ? { ...r, lasts } : r));
    items.push({
      ...copyOf(def, {
        ...rest,
        ...(cost === null ? {} : { cost }),
        // what no list said yet is still to be filled in; an empty list would say it does nothing
        does: its.length || def.system.does ? its : null,
        // a price by the point is not one to ask for, and a foe whose block prints another than the list's has that one alone
        ...(byTheOne(its) ? { asks: false } : {}),
        ...(cost !== null && cost !== def.system.cost ? { orCost: null } : {}),
      }),
      sort: (items.length + 1) * 1000,
    });
  }
  return items;
}

/**
 * Whether an older version's fields still say what the import left there: each thing they do is one of the book's.
 * @param {any} system
 * @param {import("../rules/does-math.mjs").Does[]} rows the book's
 */
export const asImported = (system, rows) => doesBefore(system).every((r) => rows.some((x) => x.stat === r.stat && x.n === r.n));

/**
 * Fills in what a foe's specials do where nobody has yet: on foes brought in
 * before there was a list of it. One whose old fields the GM changed keeps those.
 * @param {any} actor
 * @param {Parameters<typeof giveSpecials>[1]} rows
 * @param {string} book
 * @param {string} label
 */
async function fillSpecials(actor, rows, book, label) {
  const wanted = await specialItems(rows, book, label);
  const changes = [];
  const unfilled = actor.items.filter((/** @type {any} */ i) => isSpecial(i) && !i.system.does);
  // one an older version did not read comes along with the first filling in, and never again where the GM removes it
  const extra = unfilled.length ? wanted.filter((w) => rows.some((r) => r.besides && r.name === w.name) && actor.items.every((/** @type {any} */ i) => !(isSpecial(i) && keyOf(i.name) === keyOf(w.name)))) : [];
  for (const item of unfilled) {
    const want = wanted.find((w) => keyOf(w.name) === keyOf(item.name))?.system;
    if (!want?.does && !want?.uses?.most) continue;
    if (!asImported(item.system, want.does ?? [])) continue;
    const { does, uses, asks, orCost, together, cost } = want;
    changes.push({ _id: item.id, system: { does, ...(item.system.uses.most === null ? { uses } : {}), ...(item.system.cost === cost ? { asks, orCost } : {}), ...(together > 1 && !item.system.cost ? { together, cost, asks, orCost } : {}) } });
  }
  if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  if (extra.length) await actor.createEmbeddedDocuments("Item", extra);
}

export function registerAbilityItems() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [ABILITY_ITEM]: AbilityItemData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, AbilityItemSheet, { types: /** @type {any} */ ([ABILITY_ITEM]), makeDefault: true, label: "SOTS-EXTRAS.Special.Sheet" });
  });
}
