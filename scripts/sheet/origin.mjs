/**
 * A hero's origin as an item of the module's own: a Profession, or an
 * Ancestry (the playtest rules for heroes who are not human). It holds what
 * the origin brings, each by link, never by name: the abilities it grants and
 * forbids (registry keys, or the uuids of ability items), natural weapons
 * (the uuids of attack ability items), its factions (journal entry uuids),
 * natural Armor, the least Lifestyle level it needs, a note, and the page
 * that describes it.
 *
 * An origin is defined once as a world item (or one in a compendium). A hero
 * holds a copy linked back by `flags.sots-extras.source`, the same way as the
 * module's ability items; dropping one on the hero sheet makes the copy and
 * names the system's occupation after it, so the system's own sheet agrees.
 * Nothing here applies the origin's rules: it is where they are kept.
 */
import { MODULE_ID } from "./pack.mjs";
import { ABILITIES, ability } from "./abilities.mjs";
import { addLink, dropLink } from "./homes.mjs";
import { KeepsTyping, clearRef } from "./writes.mjs";
import { words } from "../text.mjs";

/** The item type, as Foundry names a module's own types. */
export const ORIGIN = `${MODULE_ID}.origin`;
/** What an origin can be. */
export const ORIGIN_KINDS = /** @type {const} */ (["profession", "ancestry"]);
const ABILITY_TYPES = new Set(["generalAbility", "investigativeAbility", `${MODULE_ID}.ability`]);
/** The link lists an origin keeps, and whether a dropped document may join each. */
const LISTS = {
  abilities: (/** @type {any} */ doc) => doc?.documentName === "Item" && ABILITY_TYPES.has(doc.type),
  forbidden: (/** @type {any} */ doc) => doc?.documentName === "Item" && ABILITY_TYPES.has(doc.type),
  attacks: (/** @type {any} */ doc) => doc?.documentName === "Item" && doc.type === `${MODULE_ID}.ability` && doc.system?.kind === "attack",
  factions: (/** @type {any} */ doc) => doc?.documentName === "JournalEntry",
};

const { HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Origin");

/** What an origin item holds. */
export class OriginData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const links = () => new f.ArrayField(new f.StringField({ blank: false }));
    return {
      kind: new f.StringField({ choices: [...ORIGIN_KINDS], initial: "ancestry", blank: false }),
      // abilities it grants and forbids: registry keys, or ability item uuids
      abilities: links(),
      forbidden: links(),
      // natural weapons: attack ability item uuids
      attacks: links(),
      // its factions: journal entry uuids
      factions: links(),
      armor: new f.NumberField({ integer: true, min: 0, initial: 0, nullable: false }),
      // the least Lifestyle level it needs (the rules values' numbering); 0 for none
      lifestyle: new f.NumberField({ integer: true, min: 0, initial: 0, nullable: false }),
      note: new f.StringField({ blank: true, initial: "" }),
      // the journal page that describes it, by its uuid
      ref: new f.StringField({ blank: true, initial: "" }),
    };
  }
}

/** @param {any} item */
export const isOrigin = (item) => item?.type === ORIGIN;

/**
 * Tells which abilities a hero's origin grants it.
 * @param {any} origin the hero's origin item, if it has one
 * @returns {(item: any, key?: string) => boolean} by an ability item, and the sheet key it stands under
 */
export function grantedBy(origin) {
  const granted = new Set(/** @type {string[]} */ (origin?.system.abilities ?? []));
  return (item, key = String(item.getFlag(MODULE_ID, "key") ?? "")) => [key, item.getFlag(MODULE_ID, "source"), item._stats?.compendiumSource, item._stats?.duplicateSource].some((x) => Boolean(x) && granted.has(x));
}

/**
 * A link's name as the sheet shows it: a registry ability's printed name, a
 * document's name, or a note that it is gone.
 * @param {string} link
 */
export function linkName(link) {
  const printed = ability(link);
  if (printed) return printed.name;
  const doc = /** @type {any} */ (foundry.utils.fromUuidSync(link));
  return doc?.name ? String(doc.name) : t("Missing");
}

/**
 * A hero's copy of an origin, linked back to its definition.
 * @param {any} def a world or compendium origin, or another hero's copy
 */
export function originCopy(def) {
  const source = def.parent ? String(def.getFlag(MODULE_ID, "source") ?? "") : def.uuid;
  return { name: def.name, type: ORIGIN, img: def.img, system: def.toObject().system, flags: { [MODULE_ID]: { source } } };
}

/**
 * Gives a hero an origin: its copy replaces any it had, and the system's
 * occupation takes the origin's name. The hero sheet's drop calls it.
 * @param {any} actor
 * @param {any} def
 */
export async function giveOrigin(actor, def) {
  const old = actor.items.filter(isOrigin).map((/** @type {any} */ i) => i.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  await actor.createEmbeddedDocuments("Item", [originCopy(def)]);
  const occupation = actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
  if (occupation) await occupation.update({ name: def.name });
  else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name: def.name, system: { slotIndex: -1 } }]);
  await actor.setFlag(MODULE_ID, "sheet", { origin: def.system.kind });
}

/** An origin's sheet: its kind, links, numbers, note and page. */
export class OriginSheet extends KeepsTyping(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue", "sots-origin-sheet"],
    position: { width: 440, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { openLink: OriginSheet.#onOpenLink, removeLink: OriginSheet.#onRemoveLink, addKey: OriginSheet.#onAddKey, clearRef },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/origin-sheet.hbs` } };

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const item = /** @type {any} */ (this.document);
    const rows = (/** @type {keyof typeof LISTS} */ list) => ({ list, title: t(`List.${list}`), hint: t(`Hint.${list}`), keys: list === "abilities" || list === "forbidden", links: /** @type {string[]} */ (item.system[list]).map((link) => ({ link, name: linkName(link) })) });
    const ref = item.system.ref ? /** @type {any} */ (foundry.utils.fromUuidSync(item.system.ref)) : null;
    const source = String(item.getFlag(MODULE_ID, "source") ?? "");
    return Object.assign(context, {
      item,
      system: item.system,
      editable: this.isEditable,
      kinds: Object.fromEntries(ORIGIN_KINDS.map((k) => [k, t(`Kind.${k}`)])),
      lists: Object.keys(LISTS).map((l) => rows(/** @type {any} */ (l))),
      registry: Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])),
      refName: ref ? String(ref.name) : item.system.ref ? t("Missing") : "",
      source,
      sourceName: source ? linkName(source) : "",
    });
  }

  /**
   * Each list takes its documents dropped on it; the description takes a journal page or entry.
   * @override
   */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    for (const zone of this.element.querySelectorAll("[data-drop]")) {
      zone.addEventListener("dragover", (event) => event.preventDefault());
      zone.addEventListener("drop", (event) => void this.#onDrop(/** @type {DragEvent} */ (event), String(/** @type {HTMLElement} */ (zone).dataset.drop)));
    }
  }

  /**
   * @param {DragEvent} event
   * @param {string} where
   */
  async #onDrop(event, where) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable) return;
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (!data?.uuid) return;
    if (where === "ref") {
      if (["JournalEntryPage", "JournalEntry"].includes(data.type)) await this.document.update(/** @type {any} */ ({ "system.ref": data.uuid }));
      return;
    }
    const fits = /** @type {Record<string, (doc: any) => boolean>} */ (LISTS)[where];
    // a document of the wrong kind is refused, not stored: say so, as table feedback
    if (!fits?.(await foundry.utils.fromUuid(data.uuid))) return void ui.notifications?.warn(t(`Refused.${where}`), { console: false });
    await this.document.update(/** @type {any} */ ({ [`system.${where}`]: addLink(/** @type {any} */ (this.document).system[where], data.uuid) }));
  }

  /** @this {OriginSheet} */
  static async #onOpenLink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const link = String(target.dataset.link ?? "");
    if (ability(link)) return;
    const doc = /** @type {any} */ (await foundry.utils.fromUuid(link));
    doc?.parent?.sheet?.render(true, { pageId: doc.id }) ?? doc?.sheet?.render(true);
  }

  /** @this {OriginSheet} */
  static async #onRemoveLink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const list = String(target.closest("[data-drop]")?.getAttribute("data-drop") ?? "");
    if (!this.isEditable || !(list in LISTS)) return;
    await this.document.update(/** @type {any} */ ({ [`system.${list}`]: dropLink(/** @type {any} */ (this.document).system[list], String(target.dataset.link)) }));
  }

  /** A printed ability picked from the registry joins the list beside the picker. */
  /** @this {OriginSheet} */
  static async #onAddKey(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const zone = target.closest("[data-drop]");
    const list = String(zone?.getAttribute("data-drop") ?? "");
    const key = String(/** @type {HTMLSelectElement | null} */ (zone?.querySelector("select.sots-origin-key"))?.value ?? "");
    if (!this.isEditable || !key || !(list in LISTS)) return;
    await this.document.update(/** @type {any} */ ({ [`system.${list}`]: addLink(/** @type {any} */ (this.document).system[list], key) }));
  }
}

export function registerOrigins() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [ORIGIN]: OriginData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, OriginSheet, { types: /** @type {any} */ ([ORIGIN]), makeDefault: true, label: "SOTS-EXTRAS.Origin.Sheet" });
  });
}
