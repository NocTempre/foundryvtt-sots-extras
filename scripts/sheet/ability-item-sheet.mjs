/**
 * The ability item's own sheet: its name, its kind, and the fields that kind uses.
 */
import { WithItemPen } from "../pen.mjs";
import { MODULE_ID } from "./pack.mjs";
import { KeepsTyping, clearRef, inTurn, saidOnly } from "./writes.mjs";
import { namePickLists } from "./pick-names.mjs";
import { TRACKS, keyOf, routeFrom } from "./layout.mjs";
import { ABILITIES } from "./abilities.mjs";
import { getTable } from "../rules/table-store.mjs";
import { allowedOf, doesOf } from "../rules/does.mjs";
import { BACK, DOES, forAbility, lastsOf, numbered, wholeRow } from "../rules/does-math.mjs";
import { WEAPON_TAGS } from "../rules/weapon-tags.mjs";
import { int } from "../numbers.mjs";
import { closestTo } from "../find.mjs";
import { ABILITY_ITEM, costFrom, sourceOf, useDots, clickUses } from "./ability-item.mjs";
import { AbilityItemData, KINDS } from "./ability-data.mjs";
import { words } from "../text.mjs";
import { onPicture } from "./art-picker.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts, showPages } from "./parts.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Special");

/** What a row of a special's list is dragged as. */
const ROW_DRAG = "SotsExtrasDoes";

/** An ability item's sheet: its name, kind, the fields its kind uses, and the page that describes it. */
export class AbilityItemSheet extends WithItemPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2)))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue", "sots-ability-sheet"],
    position: opensAt("note"),
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { addDoes: AbilityItemSheet.#onAddDoes, removeDoes: AbilityItemSheet.#onRemoveDoes, uses: AbilityItemSheet.#onUses, openRef: AbilityItemSheet.#onOpenRef, clearRef, openSource: AbilityItemSheet.#onOpenSource, picture: onPicture },
  });

  static PARTS = partsOf("ability-item-sheet", ["top", "does", "attack", "note", "ref"]);

  /** An attack's two pages: any other kind has only the first, and no tabs. */
  static TABS = { primary: { initial: "does", tabs: ["does", "attack"].map((id) => ({ id, label: `SOTS-EXTRAS.Special.Page.${id}` })) } };

  /** Its kind and its name: every kind it could be leaves the name no room. */
  get title() {
    const item = /** @type {any} */ (this.document);
    return `${t(`Kind.${item.system.kind}`)}: ${item.name}`;
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    const { name, img } = /** @type {any} */ (this.document);
    return { name, img, typed: this.editing, pick: this.editing ? "picture" : "" };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const item = /** @type {any} */ (this.document);
    const ref = item.system.ref ? foundry.utils.fromUuidSync(item.system.ref) : null;
    const source = sourceOf(item) ? foundry.utils.fromUuidSync(sourceOf(item)) : null;
    const nameOfSource = () => {
      if (source) return /** @type {any} */ (source).name;
      return sourceOf(item) ? t("Missing") : "";
    };
    const nameOfRef = () => {
      if (ref) return /** @type {any} */ (ref).name;
      return item.system.ref ? t("Missing") : "";
    };
    return Object.assign(context, {
      item,
      system: item.system,
      editable: this.editing,
      // a use is spent in play, with the pen off too
      plays: this.isEditable,
      isSpecial: item.system.kind === "special",
      special: item.system.kind === "special" ? this.#special(item) : null,
      isAttack: item.system.kind === "attack",
      kinds: Object.fromEntries(KINDS.map((k) => [k, t(`Kind.${k}`)])),
      isTalent: item.system.kind === "talent",
      named: Object.fromEntries(ABILITIES.filter((a) => a.kind !== "track").map((a) => [a.key, a.name])),
      combat: Object.fromEntries(ABILITIES.filter((a) => a.kind === "general").map((a) => [a.key, a.name])),
      bands: Object.fromEntries(getTable("ranges").flatMap((r, i) => (r.name ? [[i + 1, String(r.name)]] : []))),
      tracks: Object.fromEntries(TRACKS.map((tr) => [tr.key, tr.name])),
      refName: nameOfRef(),
      sourceName: nameOfSource(),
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
    if (this.editing) await inTurn(this.document, () => this.document.update(/** @type {any} */ ({ "system.does": change(doesOf(this.document)).map(wholeRow) })));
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
    const { doesField, usesField, cost, asks } = el.dataset;
    if (doesField) {
      const at = int(el.closest("[data-does]")?.getAttribute("data-does"));
      await this.#changeDoes((rows) => rows.map((r, i) => (i === at ? { ...r, [doesField]: el.value } : r)));
      return;
    }
    if (usesField) {
      const typed = usesField === "most" ? Math.max(0, int(el.value)) : el.value;
      if (this.editing) await inTurn(this.document, () => this.document.update(/** @type {any} */ ({ "system.uses": { ...allowedOf(this.document), [usesField]: typed } })));
      return;
    }
    if (cost !== undefined) {
      // whether it is asked for has its own box here, which a cost left blank ticks
      const { "system.cost": n, "system.asks": blank } = costFrom(el.value);
      if (this.editing) await this.document.update(/** @type {any} */ ({ "system.cost": n, ...(blank ? { "system.asks": true } : {}) }));
      return;
    }
    if (asks !== undefined) {
      if (this.editing) await this.document.update(/** @type {any} */ ({ "system.asks": /** @type {any} */ (el).checked === true }));
      return;
    }
    if (el.dataset.addTag === undefined) {
      await super._onChangeForm(formConfig, event);
      return;
    }
    if (this.editing && el.value) await this.document.update(/** @type {any} */ ({ "system.tags": [.../** @type {any} */ (this.document).system.tags, el.value] }));
  }

  /**
   * The drain order and the tags are typed as words with commas between.
   * @override
   */
  _processFormData(/** @type {any} */ event, /** @type {any} */ form, /** @type {any} */ formData) {
    const data = saidOnly(form, super._processFormData(event, form, formData), event);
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
    const rowAt = (/** @type {Event} */ event) => closestTo(event.target, "[data-does]")?.getAttribute("data-does") ?? null;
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
    if (!["JournalEntryPage", "JournalEntry"].includes(data?.type) || !data.uuid || !this.editing) return;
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

export function registerAbilityItems() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [ABILITY_ITEM]: AbilityItemData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, AbilityItemSheet, { types: /** @type {any} */ ([ABILITY_ITEM]), makeDefault: true, label: "SOTS-EXTRAS.Special.Sheet" });
  });
}
