/**
 * A clue as its own item, a type this module adds to Foundry's Items: what
 * the finder learns, the GM's notes, who can find it and whether the
 * adventure moves on through it. The importer writes one for every clue the
 * book prints, in a folder for its scene; the GM edits any of it on the
 * clue's sheet, or makes new ones. Whether the table has found it is play,
 * kept with the table's progress, never on the item.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { GENERAL, INVESTIGATIVE, keyOf } from "../sheet/layout.mjs";
import { allegianceKey } from "../importer/allegiance.mjs";

/** The sheet's abilities' printed names, by key. */
const NAMES = new Map([...INVESTIGATIVE.flatMap((g) => g.abilities), ...GENERAL.map((g) => g.name)].map((name) => [keyOf(name), name]));

/**
 * An ability's name by its key, as the sheet prints it.
 * @param {string} key
 */
export const abilityName = (key) => NAMES.get(key) ?? key;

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
      section: new f.StringField({ blank: true, initial: "" }),
      text: new f.StringField({ blank: true, initial: "" }),
      gm: new f.StringField({ blank: true, initial: "" }),
      note: new f.StringField({ blank: true, initial: "" }),
      abilities: names(),
      allegiances: names(),
      allies: names(),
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
 * @returns {import("../importer/clues.mjs").Clue & {uuid: string, allies: string[]}}
 */
export function clueOf(item) {
  const s = item.system;
  return {
    id: String(s.key || item.id),
    uuid: String(item.uuid),
    abilities: [...s.abilities],
    allegiances: [...s.allegiances],
    allies: s.allies.length ? [...s.allies] : [...s.allegiances],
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
 * @param {{text: string, abilities: string[], allies?: string[], allegiances: string[], general: boolean}} clue
 * @param {(key: string) => string} nameOf an ability's name by its key
 */
export function clueName(clue, nameOf) {
  const who = clue.general ? t("Anyone") : [...clue.abilities.map(nameOf), ...(clue.allies ?? clue.allegiances)].join(", ");
  const said = clue.text.replace(/\s+/g, " ").trim();
  const start = said.length > 60 ? `${said.slice(0, 60).replace(/\s+\S*$/, "")}…` : said;
  return who ? `${who}: ${start}` : start;
}

/** The clue's sheet: every field the GM may change, the lists one name a line. */
export class ClueSheet extends HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-clue"],
    position: { width: 480, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { giveTo: ClueSheet.#onGiveTo },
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

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const item = /** @type {any} */ (this.document);
    const s = item.system;
    return Object.assign(context, {
      item,
      system: s,
      editable: this.isEditable,
      isGM: Boolean(game.user?.isGM),
      lists: { abilities: s.abilities.map(abilityName).join("\n"), allegiances: s.allies.length ? s.allies.join("\n") : s.allegiances.join("\n") },
    });
  }

  /** @override */
  _processFormData(/** @type {any} */ event, /** @type {any} */ form, /** @type {any} */ formData) {
    const data = super._processFormData(event, form, formData);
    // a list is typed one name a line
    const lines = (/** @type {unknown} */ v) => String(v ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    const system = /** @type {any} */ (data).system ?? {};
    if (typeof system.abilities === "string") system.abilities = lines(system.abilities).map(keyOf);
    if (typeof system.allies === "string") {
      system.allies = lines(system.allies);
      // the names typed are also what a hero's Allegiances match
      system.allegiances = system.allies.map((/** @type {string} */ a) => allegianceKey(a));
    }
    return data;
  }
}

export function registerClues() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [CLUE]: ClueData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, ClueSheet, { types: /** @type {any} */ ([CLUE]), makeDefault: true, label: "SOTS-EXTRAS.Clue.Sheet" });
  });
}
