/**
 * A clue as its own item, a type this module adds to Foundry's Items: what
 * the finder learns, the GM's notes, who can find it and whether the
 * adventure moves on through it. The importer writes one for every clue the
 * book prints, in a folder for its scene; the GM edits any of it on the
 * clue's sheet, or makes new ones. Whether the table has found it is play,
 * kept with the table's progress, never on the item.
 */
import { partyHeroes } from "../party.mjs";
import { trackName } from "../sheet/cards.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityChoices } from "../sheet/ability-groups.mjs";
import { lowChoice } from "../sheet/lifestyle.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { namePickLists } from "../sheet/pick-names.mjs";
import { allegianceName, allegianceOptions, isUuid } from "./allegiances.mjs";
import { beatsOf } from "./beats.mjs";
import { openers, openersFrom } from "../dashboard/clue-state.mjs";
import { moveClue } from "./scene-flag.mjs";
import { seatName } from "./scene-names.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts, showPages } from "../sheet/parts.mjs";

/** What may find a clue: every ability, and low Repute among the poor (core p. 127). */
export const clueChoices = () => [...abilityChoices(), lowChoice()];

/**
 * An ability's name by its key, as the GM's ability groups name it.
 * @param {string} key
 */
export const abilityName = (key) => clueChoices().find((a) => a.value === key)?.label ?? key;

/**
 * Who a finder is, by what a clue stores: an ability's key or an Allegiance's uuid.
 * @param {string} value
 */
export const finderName = (value) => (isUuid(value) ? allegianceName(value) : abilityName(value));

/** The item type, as Foundry names a module's own types. */
export const CLUE = `${MODULE_ID}.clue`;

const { HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Clue");

/** Yes, no, or null for what the table's setting says: a form's blank choice, which Foundry would read as no, is null. */
class TableBooleanField extends foundry.data.fields.BooleanField {
  constructor() {
    super(/** @type {any} */ ({ nullable: true, initial: null }));
  }

  /** @override */
  _cast(/** @type {any} */ value) {
    return value === "" ? /** @type {any} */ (null) : super._cast(value);
  }
}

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
      // what the table is told freely, before anyone asks
      lead: new f.StringField({ blank: true, initial: "" }),
      // other clues, of any scene, that open it as well as `after`
      also: names(),
      // which of those are mandatory, and how many of the others it needs; one while null
      must: names(),
      need: new f.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
      rank: new f.NumberField({ integer: true, min: 1, nullable: true, initial: null }),
      // the heroes it is for, by actor id; anyone's while empty
      meant: names(),
      // what finding it does to the finder, as dice or a number
      costs: new f.SchemaField({ health: new f.StringField({ blank: true, initial: "" }), morale: new f.StringField({ blank: true, initial: "" }) }),
      // clues with the same words here teach the same thing
      fact: new f.StringField({ blank: true, initial: "" }),
      // where it leads: scenes by number, and beats of its own scene by id
      scenes: new f.ArrayField(new f.NumberField({ integer: true, nullable: false })),
      beats: names(),
      // the place it is about: a journal page, or an entry, by uuid
      place: new f.StringField({ blank: true, initial: "" }),
      // whether players see what finds it and that it is core; null goes by the table's setting
      showSkills: new TableBooleanField(),
      showCore: new TableBooleanField(),
    };
  }
}

/**
 * A clue item as the scene screen reads a clue.
 * @param {any} item
 * @returns {import("../importer/clues.mjs").Clue & {uuid: string, name: string, unlinked: string[]}}
 */
export function clueOf(item) {
  const s = item.system;
  return {
    id: String(s.key || item.id),
    uuid: String(item.uuid),
    name: String(item.name),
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
    ...(s.lead ? { lead: String(s.lead) } : {}),
    ...(s.also.length ? { also: [...s.also] } : {}),
    ...(s.must.length ? { must: [...s.must] } : {}),
    ...(s.need === null ? {} : { need: Number(s.need) }),
    ...(s.rank ? { rank: Number(s.rank) } : {}),
    ...(s.meant.length ? { meant: [...s.meant] } : {}),
    ...(s.fact.trim() ? { fact: s.fact.trim() } : {}),
    ...(s.scenes.length ? { scenes: [...s.scenes] } : {}),
    ...(s.beats.length ? { beats: [...s.beats] } : {}),
    ...(s.showSkills === null ? {} : { showSkills: s.showSkills }),
    ...(s.showCore === null ? {} : { showCore: s.showCore }),
  };
}

/**
 * A clue's item name: who finds it, then the start of what they learn.
 * @param {{text: string, abilities: string[], allegiances: string[], general: boolean}} clue
 * @param {(key: string) => string} nameOf a finder's name by what the clue stores: an ability's key, an Allegiance's uuid or name
 */
export function clueName(clue, nameOf) {
  const who = clue.general ? t("Anyone") : [...clue.abilities, ...clue.allegiances].map(nameOf).join(", ");
  const said = clue.text.replaceAll(/\s+/gu, " ").trim();
  const start = said.length > 60 ? `${said.slice(0, 60).replace(/\s+\S*$/u, "")}…` : said;
  return who ? `${who}: ${start}` : start;
}

/** The clue's sheet: every field the GM may change, the lists one name a line. */
export class ClueSheet extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue"],
    position: opensAt("note"),
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { giveTo: ClueSheet.#onGiveTo, unlink: ClueSheet.#onUnlink, noPlace: ClueSheet.#onNoPlace },
  });

  static PARTS = partsOf("clue-sheet", ["words", "who", "meant", "marks", "where", "place", "follows", "leads"]);

  static TABS = { primary: { initial: "says", tabs: ["says", "finds", "leads"].map((id) => ({ id, label: `SOTS-EXTRAS.Clue.Page.${id}` })) } };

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

  /** @this {ClueSheet} */
  static async #onNoPlace() {
    await this.document.update(/** @type {any} */ ({ "system.place": "" }));
  }

  /**
   * A journal entry dropped on the Allegiances adds it as one that finds the clue.
   * @override
   */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    showPages(this);
    namePickLists(this.element);
    const drawn = (/** @type {string} */ id, /** @type {string} */ at) => (options.parts.includes(id) ? this.element.querySelector(at) : null);
    const zone = drawn("who", ".sots-clue-allies");
    zone?.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    zone?.addEventListener("drop", (event) => {
      void this.#onDropAllegiance(/** @type {DragEvent} */ (event));
    });
    const place = drawn("place", ".sots-clue-place");
    place?.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    place?.addEventListener("drop", (event) => {
      void this.#onDropPlace(/** @type {DragEvent} */ (event));
    });
  }

  /** @param {DragEvent} event */
  async #onDropPlace(event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (!["JournalEntry", "JournalEntryPage"].includes(data?.type) || !data.uuid || !this.isEditable) return;
    await this.document.update(/** @type {any} */ ({ "system.place": data.uuid }));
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
    // every other clue of its adventure may open it, by the key the screen finds them by
    const clues = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE && i.system.book === s.book && keyOf(i) !== keyOf(item)).sort((a, b) => (a.system.scene ?? Infinity) - (b.system.scene ?? Infinity) || String(a.name).localeCompare(String(b.name)));
    const opens = openers(s);
    const scenes = (game.scenes?.contents ?? []).filter((/** @type {any} */ x) => s.book && x.getFlag(MODULE_ID, "adventure")?.book === s.book).map((/** @type {any} */ x) => ({ value: Number(x.getFlag(MODULE_ID, "adventure").n), label: seatName(x) })).sort((a, b) => a.value - b.value);
    const openerOptions = [...clues.map((i) => ({ value: keyOf(i), label: i.system.scene ? t("OpenerIn", { scene: scenes.find((x) => x.value === i.system.scene)?.label ?? t("InScene", { n: String(i.system.scene) }), name: String(i.name) }) : String(i.name) })), ...opens.filter((k) => clues.every((i) => keyOf(i) !== k)).map((k) => ({ value: k, label: t("FollowsMissing") }))];
    const show = [{ value: "", label: t("ShowTable") }, { value: "true", label: t("ShowYes") }, { value: "false", label: t("ShowNo") }];
    return Object.assign(context, {
      item,
      system: s,
      editable: this.isEditable,
      isGM: Boolean(game.user?.isGM),
      // where it leads is the GM's to know
      pages: Object.values(context.tabs ?? {}).filter((tab) => tab.id !== "leads" || game.user?.isGM),
      // every ability the sheet prints, and any key the clue holds that the registry does not
      // every ability the GM's ability groups name, and any key the clue holds that they do not
      abilityOptions: withUnknown(clueChoices(), s.abilities),
      // every imported Allegiance, and any other journal entry the GM dropped in
      allegianceOptions: allegianceOptions(s.allegiances, (u) => allegianceName(u) || t("MissingAllegiance")),
      unlinked: s.unlinked,
      placeLink: s.place ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(`@UUID[${s.place}]`) : "",
      // the party, and any other hero it already is for
      meantOptions: meantOptions(s.meant),
      costs: /** @type {const} */ (["health", "morale"]).map((track) => ({ name: `system.costs.${track}`, value: s.costs[track], label: trackName(track) })),
      // the beats of the clue's scene, the one it is in chosen
      beats: beats.map((b, i) => ({ id: b.id, label: b.title || t("BeatN", { n: String(i + 1) }), chosen: b.clues.includes(keyOf(item)) })),
      // shown once enough of the clues picked are found; a key no clue of the adventure has stays listed, marked
      opens,
      openerOptions,
      mustOptions: openerOptions.filter((o) => opens.includes(o.value)),
      several: opens.length > 1,
      sceneOptions: [...scenes, ...s.scenes.filter((/** @type {number} */ n) => scenes.every((x) => x.value !== n)).map((/** @type {number} */ n) => ({ value: n, label: t("InScene", { n: String(n) }) }))],
      beatOptions: [...beats.map((b, i) => ({ value: b.id, label: b.title || t("BeatN", { n: String(i + 1) }) })), ...s.beats.filter((/** @type {string} */ id) => beats.every((b) => b.id !== id)).map((/** @type {string} */ id) => ({ value: id, label: t("BeatMissing") }))],
      shows: [
        { name: "system.showSkills", label: t("ShowSkills"), value: String(s.showSkills ?? ""), options: show },
        { name: "system.showCore", label: t("ShowCore"), value: String(s.showCore ?? ""), options: show },
      ],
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
    // the clues that open it are one pick, kept as the book's own and the rest
    if (Array.isArray(data.opens)) data.system = Object.assign(data.system ?? {}, openersFrom(data.opens, { after: item.system.after, must: data.system?.must ?? item.system.must }));
    delete data.opens;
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
export const withUnknown = (picks, held) => [...picks, ...held.filter((k) => picks.every((p) => p.value !== k)).map((k) => ({ value: k, label: t("UnknownAbility", { key: k }) }))];

/**
 * The heroes a clue may be for: the party, and whoever it already names.
 * @param {string[]} held actor ids
 */
function meantOptions(held) {
  const party = partyHeroes().map((/** @type {any} */ a) => ({ value: String(a.id), label: String(a.name) }));
  return [...party, ...held.filter((id) => !party.some((p) => p.value === id)).map((id) => ({ value: id, label: String(game.actors?.get(id)?.name ?? t("MeantGone")) }))];
}

/** @param {any} item a clue */
export const keyOf = (item) => String(item.system.key || item.id);

/**
 * The Scene a clue is found in: its book's scene of its number.
 * @param {any} item
 */
const sceneOf = (item) => (item.system.scene ? (game.scenes?.contents ?? []).find((/** @type {any} */ s) => {
  const a = s.getFlag(MODULE_ID, "adventure");
  return a?.book === item.system.book && Number(a?.n) === item.system.scene;
}) : null);

export function registerClues() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [CLUE]: ClueData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, ClueSheet, { types: /** @type {any} */ ([CLUE]), makeDefault: true, label: "SOTS-EXTRAS.Clue.Sheet" });
  });
  // clues an older world kept with Allegiance names get their uuids, once
}

/**
 * The Clue item of the row an element is in.
 * @param {Element} el
 * @returns {any}
 */
export const clueAt = (el) => foundry.utils.fromUuidSync(String(el.closest("[data-item]")?.getAttribute("data-item") ?? ""));

/** Opens the sheet of that clue, for a window's actions. */
export const openClue = (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => {
  void clueAt(target)?.sheet.render({ force: true });
};
