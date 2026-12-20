/**
 * A clue as its own item, a type this module adds to Foundry's Items: what
 * the finder learns, the GM's notes, who can find it and whether the
 * adventure moves on through it. The importer writes one for every clue the
 * book prints, in a folder for its scene; the GM edits any of it on the
 * clue's sheet, or makes new ones. Whether the table has found it is play,
 * kept with the table's progress, never on the item.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityChoices } from "../sheet/ability-groups.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { allegianceChoices, allegianceName, isUuid } from "./allegiances.mjs";
import { beatsOf } from "./beats.mjs";
import { moveClue } from "./scene-flag.mjs";

/**
 * An ability's name by its key, as the GM's ability groups name it.
 * @param {string} key
 */
export const abilityName = (key) => abilityChoices().find((a) => a.value === key)?.label ?? key;

/**
 * Who a finder is, by what a clue stores: an ability's key or an Allegiance's uuid.
 * @param {string} value
 */
export const finderName = (value) => (isUuid(value) ? allegianceName(value) : abilityName(value));

/** The item type, as Foundry names a module's own types. */
export const CLUE = `${MODULE_ID}.clue`;

const { HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Clue.${key}`, data) : game.i18n?.localize(`SOTS-EXTRAS.Clue.${key}`)) ?? key;

/** What a clue item holds. */
export class ClueData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const names = () => new f.ArrayField(new f.StringField({ blank: false }));
    return {
      key: new f.StringField({ blank: true, initial: "" }),
      book: new f.StringField({ blank: true, initial: "" }),
      scene: new f.NumberField({ integer: true, nullable: true, initial: null }),
      text: new f.StringField({ blank: true, initial: "" }),
      gm: new f.StringField({ blank: true, initial: "" }),
      note: new f.StringField({ blank: true, initial: "" }),
      abilities: names(),
      // the Allegiances that find it, by their journal entries' uuids
      allegiances: names(),
      // names an older world gave that no imported Allegiance has: shown until the GM links them
      unlinked: names(),
      general: new f.BooleanField({ initial: false }),
      core: new f.BooleanField({ initial: false }),
      together: new f.BooleanField({ initial: false }),
      after: new f.StringField({ blank: true, initial: "" }),
    };
  }
}

/**
 * A clue item as the scene screen reads a clue.
 * @param {any} item
 * @returns {import("../importer/clues.mjs").Clue & {uuid: string, unlinked: string[]}}
 */
export function clueOf(item) {
  const s = item.system;
  return {
    id: String(s.key || item.id),
    uuid: String(item.uuid),
    abilities: [...s.abilities],
    allegiances: [...s.allegiances],
    unlinked: [...s.unlinked],
    general: Boolean(s.general),
    core: Boolean(s.core),
    together: Boolean(s.together),
    text: String(s.text),
    ...(s.gm ? { gm: String(s.gm) } : {}),
    ...(s.note ? { note: String(s.note) } : {}),
    ...(s.after ? { after: String(s.after) } : {}),
  };
}

/**
 * A clue's item name: who finds it, then the start of what they learn.
 * @param {{text: string, abilities: string[], allegiances: string[], general: boolean}} clue
 * @param {(key: string) => string} nameOf a finder's name by what the clue stores: an ability's key, an Allegiance's uuid or name
 */
export function clueName(clue, nameOf) {
  const who = clue.general ? t("Anyone") : [...clue.abilities, ...clue.allegiances].map(nameOf).join(", ");
  const said = clue.text.replace(/\s+/g, " ").trim();
  const start = said.length > 60 ? `${said.slice(0, 60).replace(/\s+\S*$/, "")}…` : said;
  return who ? `${who}: ${start}` : start;
}

/** The clue's sheet: every field the GM may change, the lists one name a line. */
export class ClueSheet extends KeepsTyping(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { giveTo: ClueSheet.#onGiveTo, unlink: ClueSheet.#onUnlink },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/clue-sheet.hbs` } };

  /** A world clue's "Give to…", for the GM: a copy on each hero chosen (found.mjs). */
  /** @override */
  _getHeaderControls() {
    const item = /** @type {any} */ (this.document);
    const give = game.user?.isGM && !item.parent ? [{ icon: "fa-solid fa-hand-holding", label: "SOTS-EXTRAS.Found.GiveTo", action: "giveTo" }] : [];
    return [...super._getHeaderControls(), ...give];
  }

  /** @this {ClueSheet} */
  static async #onGiveTo() {
    const { giveDialog } = await import("./found.mjs");
    await giveDialog(this.document);
  }

  /** A name an older world gave, taken off once the GM has linked its Allegiance or does not want it. */
  /** @this {ClueSheet} */
  static async #onUnlink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document);
    const name = target.dataset.name ?? "";
    await item.update({ "system.unlinked": item.system.unlinked.filter((/** @type {string} */ n) => n !== name) });
  }

  /**
   * A journal entry dropped on the Allegiances adds it as one that finds the clue.
   * @override
   */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const zone = this.element.querySelector(".sots-clue-allies");
    zone?.addEventListener("dragover", (event) => event.preventDefault());
    zone?.addEventListener("drop", (event) => void this.#onDropAllegiance(/** @type {DragEvent} */ (event)));
  }

  /** @param {DragEvent} event */
  async #onDropAllegiance(event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type !== "JournalEntry" || !data.uuid || !this.isEditable) return;
    const item = /** @type {any} */ (this.document);
    if (!item.system.allegiances.includes(data.uuid)) await item.update({ "system.allegiances": [...item.system.allegiances, data.uuid] });
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const item = /** @type {any} */ (this.document);
    const s = item.system;
    const beats = beatsOf(/** @type {any} */ (sceneOf(item))?.getFlag(MODULE_ID, "adventure"));
    // the clues of its scene it may follow from, by the key the screen finds them by
    const others = beats.flatMap((b) => b.clues).filter((k) => k !== keyOf(item));
    const clues = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE && others.includes(keyOf(i)));
    return Object.assign(context, {
      item,
      system: s,
      editable: this.isEditable,
      isGM: Boolean(game.user?.isGM),
      // every ability the sheet prints, and any key the clue holds that the registry does not
      // every ability the GM's ability groups name, and any key the clue holds that they do not
      abilityOptions: withUnknown(abilityChoices(), s.abilities),
      // every imported Allegiance, and any other journal entry the GM dropped in
      allegianceOptions: [...allegianceChoices().map((a) => ({ value: a.uuid, label: a.name })), ...s.allegiances.filter((u) => !allegianceChoices().some((a) => a.uuid === u)).map((u) => ({ value: u, label: allegianceName(u) || t("MissingAllegiance") }))],
      unlinked: s.unlinked,
      // the beats of the clue's scene, the one it is in chosen
      beats: beats.map((b, i) => ({ id: b.id, label: b.title || t("BeatN", { n: String(i + 1) }), chosen: b.clues.includes(keyOf(item)) })),
      // shown once the clue it follows is found; a key no clue of the scene has stays listed, marked
      follows: [{ value: "", label: t("FollowsNone") }, ...clues.map((i) => ({ value: keyOf(i), label: String(i.name) })), ...(s.after && !clues.some((i) => keyOf(i) === s.after) ? [{ value: s.after, label: t("FollowsMissing") }] : [])],
    });
  }


  /**
   * The beat picked is kept on the scene, which lists its beats' clues; the
   * clue itself stores no beat.
   * @override
   */
  _processFormData(/** @type {any} */ event, /** @type {any} */ form, /** @type {any} */ formData) {
    const data = /** @type {any} */ (super._processFormData(event, form, formData));
    const beat = typeof data.beat === "string" ? data.beat : null;
    delete data.beat;
    const item = /** @type {any} */ (this.document);
    const scene = /** @type {any} */ (sceneOf(item));
    if (beat !== null && scene) {
      const beats = beatsOf(scene.getFlag(MODULE_ID, "adventure"));
      if (!beats.find((b) => b.id === beat)?.clues.includes(keyOf(item))) void scene.setFlag(MODULE_ID, "adventure.sections", moveClue(beats, keyOf(item), beat));
    }
    return data;
  }
}

/**
 * Picks for an ability select, with any held key the picks lack kept and marked.
 * @param {{value: string, label: string}[]} picks
 * @param {string[]} held
 */
export const withUnknown = (picks, held) => [...picks, ...held.filter((k) => !picks.some((p) => p.value === k)).map((k) => ({ value: k, label: t("UnknownAbility", { key: k }) }))];

/** @param {any} item a clue */
const keyOf = (item) => String(item.system.key || item.id);

/**
 * The Scene a clue is found in: its book's scene of its number.
 * @param {any} item
 */
const sceneOf = (item) => (item.system.scene ? (game.scenes?.contents ?? []).find((/** @type {any} */ s) => { const a = s.getFlag(MODULE_ID, "adventure"); return a?.book === item.system.book && Number(a?.n) === item.system.scene; }) : null);

export function registerClues() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [CLUE]: ClueData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, ClueSheet, { types: /** @type {any} */ ([CLUE]), makeDefault: true, label: "SOTS-EXTRAS.Clue.Sheet" });
  });
  // clues an older world kept with Allegiance names get their uuids, once
}
