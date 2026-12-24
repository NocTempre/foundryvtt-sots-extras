/**
 * The foe sheet: a Foundry sheet of the module's own for the GUMSHOE system's
 * `npc` actors, holding every field a foe's stat block fills, typed by hand in
 * phase 0. Labels are generic (docs/IP.md): the stat block's own headings are
 * not on the blank sheet, so they arrive with the import.
 *
 * - Health and Morale are the system's resources, so token bars follow;
 * - Thresholds, Armor, Grit, Alertness and Stealth are the system's stats;
 * - notes and GM notes are the system's;
 * - each combat ability's bonus, damage modifier and note are flags, and so
 *   are the foe's pools of tokens, which the GM names, adds and removes, and
 *   the Threshold, Armor or Grit it has only at times (rules/foe-alt.mjs);
 * - its specials are ability items (ability-item.mjs), each a row the GM edits like the
 *   pools: a name, a cost, the pool that pays it and a note, with a button
 *   that uses it;
 * - what makes its numbers other than these right now is listed under its
 *   tracks, to change or end (rules/in-effect.mjs).
 *
 * It is the foe's card (foe-card.mjs), and Edit on the card turns its fields on
 * and off (the `locked` flag, which an import sets).
 */
import { CIRCLES, TRACKS, lacksTrack } from "./layout.mjs";
import { GENERAL_KEYS, changePools, foeCard, foeField, foeItems, playFoe, setTrack } from "./foe-card.mjs";
import { rulesNames, rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { figuresFor } from "./foe-build.mjs";
import { MODULE_ID } from "./pack.mjs";
import { add, read, remove, update } from "./lists.mjs";
import { ABILITY_ITEM, copyOf, costFrom, giveAttack, isAbilityItem, isSpecial } from "./ability-item.mjs";
import { onPortrait } from "./art-picker.mjs";
import { RedrawsParts } from "./parts.mjs";
import { KeepsTyping, removal, saidOnly } from "./writes.mjs";
import { doesOf } from "../rules/does.mjs";
import { sizeForFont } from "./scale.mjs";
import { namesView } from "../rules/names.mjs";
import { onLinkSame, openSame, sameView } from "./same-person.mjs";
import { effectField, setEffect } from "../rules/in-effect.mjs";
import { addForm, dropForm, nameForm } from "../rules/foe-forms.mjs";
import { int } from "../numbers.mjs";
import { closestTo } from "../find.mjs";

/** How large it opens, at the default Font Size. */
const OPENS = { width: 700, height: 640 };

const FOE = "foe";
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The sheet of an `npc` actor. */
export class FoeSheet extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ActorSheetV2))) {
  /**
   * The window opens at a width that grows with core's Font Size, as its rem contents do, and as tall as they are.
   * @override
   */
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    const { height } = options.position ?? {};
    if (sizeForFont(this, options, OPENS.width, OPENS.height)) options.position.height = height ?? "auto";
  }

  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero", "sots-foe"],
    position: { width: 700, height: /** @type {const} */ ("auto") },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      attack: FoeSheet.#onPlay,
      damage: FoeSheet.#onPlay,
      special: FoeSheet.#onPlay,
      uses: FoeSheet.#onPlay,
      openItem: FoeSheet.#onPlay,
      track: FoeSheet.#onPlay,
      pool: FoeSheet.#onPlay,
      spend: FoeSheet.#onPlay,
      defeated: FoeSheet.#onPlay,
      seen: FoeSheet.#onPlay,
      resetRefresh: FoeSheet.#onPlay,
      wave: FoeSheet.#onPlay,
      together: FoeSheet.#onPlay,
      askFoes: FoeSheet.#onPlay,
      weave: FoeSheet.#onPlay,
      form: FoeSheet.#onPlay,
      ends: FoeSheet.#onPlay,
      addForm: FoeSheet.#onAddForm,
      dropForm: FoeSheet.#onDropForm,
      notes: FoeSheet.#onNotes,
      addPool: FoeSheet.#onAddPool,
      removePool: FoeSheet.#onRemovePool,
      removeAlt: FoeSheet.#onRemoveAlt,
      endEffect: FoeSheet.#onEndEffect,
      addSpecial: FoeSheet.#onAddSpecial,
      removeItem: FoeSheet.#onRemoveItem,
      portrait: onPortrait,
      figure: FoeSheet.#onFigure,
      scale: FoeSheet.#onScale,
      toggleLock: FoeSheet.#onToggleLock,
      openSame,
      linkSame: onLinkSame,
    },
  };

  static PARTS = {
    sheet: { template: `modules/${MODULE_ID}/templates/foe-sheet.hbs`, scrollable: [""] },
    ...Object.fromEntries(["top", "build", "live", "acts", "foot", "notes"].map((id) => [id, { template: `modules/${MODULE_ID}/templates/foe-${id}.hbs` }])),
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
    return Object.assign(context, foeCard(actor, { editable: this.isEditable, edit: this.#shapes, notesOpen: this.#notes }), {
      build: this.#shapes && game.user?.isGM ? this.#build(foe) : null,
      notes: actor.system.notes ?? "",
      gmNotes: actor.system.gmNotes ?? "",
      names: game.user?.isGM ? namesView(actor) : null,
      same: sameView(actor),
    });
  }

  /**
   * The book's danger levels beside this foe, for the GM building it; null while none are in the rules tables.
   * @param {any} foe the foe's flags
   */
  #build(foe) {
    const rows = /** @type {import("./foe-build.mjs").Level[]} */ (getTable("dangerLevels")).filter((r) => r.name);
    if (!rows.length) return null;
    const { resources: res = {}, stats = {} } = /** @type {any} */ (this.document).system;
    const level = rows.find((r) => r.name === foe.danger);
    const tracks = TRACKS.map(({ key, threshold }) => ({ key, none: lacksTrack(this.document, key), max: int(res[key]?.max), threshold: int(stats[threshold]) }));
    const attacks = foeItems(this.document, "attack").map((i) => ({ id: i.id, name: i.name, bonus: int(i.system.bonus) }));
    return {
      levels: Object.fromEntries(rows.map((r) => [r.name, r.name])),
      danger: level?.name ?? "",
      level,
      tokens: rulesNames().refreshTokens,
      figures: figuresFor(level, { tracks, attacks }, rulesValues()).map((f) => ({ ...f, label: game.i18n?.format(`SOTS-EXTRAS.Foe.Build.${f.what}`, { name: f.name, n: String(f.n) }) })),
    };
  }

  /** Whether the foe's sheet is locked: its stat block stays as it is while play goes on. An imported foe starts so. */
  get locked() {
    return Boolean(/** @type {any} */ (this.document).getFlag(MODULE_ID, FOE)?.locked);
  }

  /** Whether the foe's stat block may be changed here now. */
  get #shapes() {
    return this.isEditable && !this.locked;
  }

  /** @this {FoeSheet} */
  static async #onToggleLock() {
    if (!this.isEditable) return;
    await /** @type {any} */ (this.document).setFlag(MODULE_ID, FOE, { locked: !this.locked });
  }

  /** Whether the notes stand open under the card in play. */
  #notes = false;

  /** @this {FoeSheet} */
  static #onNotes() {
    this.#notes = !this.#notes;
    void this.render();
  }

  /**
   * Opens the sheet with its notes, or with Edit pressed, for the fight's card.
   * @param {"notes"|"edit"} on
   */
  async open(on) {
    if (on === "notes") this.#notes = true;
    else if (this.isEditable && this.locked) await /** @type {any} */ (this.document).setFlag(MODULE_ID, FOE, { locked: false });
    await this.render({ force: true });
  }

  /**
   * What the card's buttons do in play (foe-card.mjs).
   * @this {FoeSheet}
   */
  static async #onPlay(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (this.isEditable || target.dataset.action === "openItem") await playFoe(this.document, target);
  }

  /**
   * The GM takes one of the book's figures for this foe.
   * @this {FoeSheet}
   */
  static async #onFigure(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.#shapes) return;
    const actor = /** @type {any} */ (this.document);
    const { what, key = "" } = target.dataset;
    const n = int(target.dataset.n);
    if (what === "bonus") await actor.items.get(key)?.update({ "system.bonus": n });
    else if (what === "track") await actor.update({ [`system.resources.${key}`]: { min: Number(actor.system.resources?.[key]?.min ?? CIRCLES.foeMin), value: n, max: n } });
    else if (what === "threshold") await actor.update({ [`system.stats.${TRACKS.find((x) => x.key === key)?.threshold}`]: n });
  }

  /**
   * A track the book gives per Hero, made whole for the players' heroes; its
   * mark goes, so it is not scaled twice.
   * @this {FoeSheet}
   */
  static async #onScale(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.#shapes) return;
    const actor = /** @type {any} */ (this.document);
    const { key = "" } = target.dataset;
    const r = actor.system.resources?.[key];
    if (!r || !actor.getFlag(MODULE_ID, FOE)?.perHero?.[key]) return;
    const n = int(r.max) * int(target.dataset.n);
    await actor.update({ [`system.resources.${key}`]: { min: Number(r.min ?? CIRCLES.foeMin), value: n, max: n }, [`flags.${MODULE_ID}.${FOE}.perHero.${key}`]: false });
    // a special that heals the whole track heals the whole of the new one
    const heals = key === "health" ? "healHealth" : "healMorale";
    const whole = [...actor.items].filter(isSpecial).filter((i) => doesOf(i).some((d) => d.stat === heals && d.n === int(r.max)));
    if (whole.length) await actor.updateEmbeddedDocuments("Item", whole.map((i) => ({ "_id": i.id, "system.does": doesOf(i).map((d) => (d.stat === heals && d.n === int(r.max) ? { ...d, n } : d)) })));
  }

  /**
   * A resource's value and maximum go in as one object, with the low end the
   * blank sheet prints, so the system's bar and sync see a whole resource.
   * @override
   */
  _processFormData(event, form, formData) {
    const data = /** @type {any} */ (super._processFormData(event, form, formData));
    const res = data.system?.resources;
    if (res) {
      // the low end typed on the sheet, else the one the foe keeps, else 0, where a foe is out of the fight
      const kept = /** @type {any} */ (this.document).system.resources ?? {};
      const low = (/** @type {any} */ r, /** @type {string} */ key) => (r.min !== undefined && r.min !== "" ? Math.min(0, int(r.min)) : Number(kept[key]?.min ?? CIRCLES.foeMin));
      for (const [key, r] of Object.entries(res)) {
        // a track nobody has filled in stays unwritten
        if (!kept[key] && !int(/** @type {any} */ (r).value) && !int(/** @type {any} */ (r).max) && low(r, key) === CIRCLES.foeMin) Reflect.deleteProperty(res, key);
        else {
          const max = int(/** @type {any} */ (r).max);
          // a track given its first maximum is full
          const fresh = !int(kept[key]?.max) && !int(kept[key]?.value);
          res[key] = { min: low(r, key), value: int(/** @type {any} */ (r).value) || (fresh ? max : 0), max };
        }
      }
    }
    // the tracks go whole; of the rest, only what was filled in
    const { resources, ...system } = data.system ?? {};
    const said = saidOnly(this.document, form, { ...data, system });
    return resources && Object.keys(resources).length ? foundry.utils.mergeObject(said, { system: { resources } }) : said;
  }

  /** @returns {any[]} the foe's pools as stored */
  #pools() {
    return /** @type {any} */ (this.document).getFlag(MODULE_ID, FOE)?.pools;
  }

  /** @param {(pools: any[]) => any[]} change */
  #changePools(change) {
    return changePools(this.document, change);
  }

  /**
   * A new special, made on the foe: it pays from the foe's only pool, when it has just one.
   * @this {FoeSheet}
   */
  static async #onAddSpecial() {
    if (!this.#shapes) return;
    const pools = read("pools", this.#pools());
    const name = game.i18n?.localize("SOTS-EXTRAS.Foe.NewSpecial") ?? "";
    await /** @type {any} */ (this.document).createEmbeddedDocuments("Item", [{ name, type: ABILITY_ITEM, sort: this.#lastSort(), system: { kind: "special", pool: pools.length === 1 ? pools[0].id : "" } }]);
  }

  /**
   * A sort that puts a new row after the foe's others.
   * @returns {number}
   */
  #lastSort() {
    return Math.max(0, .../** @type {any[]} */ (/** @type {any} */ (this.document).items.contents).map((i) => Number(i.sort) || 0)) + 1000;
  }

  /** @this {FoeSheet} */
  static async #onRemoveItem(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (this.#shapes) await /** @type {any} */ (this.document).items.get(id)?.delete();
  }

  /**
   * An ability item dropped from the sidebar, a compendium or another foe
   * lands as this foe's copy, linked to its definition; a special pays from
   * the foe's only pool when it has one. Any other item drops as core drops it.
   * @override
   */
  async _onDropItem(/** @type {DragEvent} */ event, /** @type {any} */ item) {
    if (!isAbilityItem(item)) return super._onDropItem(event, item);
    return !this.isEditable || item.parent === this.document ? null : this.#takeItem(item);
  }

  /**
   * This foe's own copy of an ability item, after its others.
   * @param {any} item
   */
  #takeItem(item) {
    const pools = read("pools", this.#pools());
    const pool = isSpecial(item) && pools.length === 1 ? pools[0].id : "";
    return /** @type {any} */ (this.document).createEmbeddedDocuments("Item", [{ ...copyOf(item, { pool }), sort: this.#lastSort() }]);
  }

  /** @this {FoeSheet} */
  static async #onRemoveAlt(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const key = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (this.#shapes) await /** @type {any} */ (this.document).update({ [`flags.${MODULE_ID}.${FOE}.alt.${key}`]: removal() });
  }

  /** @this {FoeSheet} */
  static async #onEndEffect(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (this.isEditable) await setEffect(this.document, target.closest("[data-entry]")?.getAttribute("data-entry") ?? "", 0);
  }

  /** @type {[string, number][]} what it listens to while open: a round or the cover is kept on the fight */
  #hooks = [];

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    for (const hook of ["updateCombat", "deleteCombat", "createCombatant", "deleteCombatant"]) {
      this.#hooks.push([hook, Hooks.on(/** @type {any} */ (hook), () => {
        void this.render();
      })]);
    }
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    super._onClose(options);
    for (const [hook, id] of this.#hooks.splice(0)) Hooks.off(/** @type {any} */ (hook), id);
  }

  /** @this {FoeSheet} */
  static async #onAddForm() {
    if (this.#shapes) await addForm(this.document);
  }

  /** @this {FoeSheet} */
  static async #onDropForm(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (this.#shapes) await dropForm(this.document, String(target.dataset.form));
  }

  /** @this {FoeSheet} */
  static async #onAddPool() {
    if (this.#shapes) await this.#changePools((pools) => add("pools", pools, foundry.utils.randomID(), { name: "" }));
  }

  /** @this {FoeSheet} */
  static async #onRemovePool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (this.#shapes) await this.#changePools((pools) => remove("pools", pools, id));
  }

  /**
   * A pool's name or most, or a special's name, cost, pool or note, typed or picked.
   * @override
   */
  async _onChangeForm(formConfig, event) {
    const el = /** @type {HTMLInputElement} */ (event.target);
    // a new attack, with the combat ability picked: a copy of the world's attack with it
    if (el.dataset.addAttack !== undefined) {
      if (this.isEditable && el.value) await giveAttack(this.document, { ability: el.value, bonus: 0, modifier: 0, fixed: 0 });
      return;
    }
    if (el.dataset.formName !== undefined) {
      if (this.isEditable) await nameForm(this.document, el.dataset.formName, el.value);
      return;
    }
    // a special picked from the world's definitions lands as one dropped on the sheet does
    if (el.dataset.addSpecial !== undefined) {
      const def = el.value ? game.items?.get(el.value) : null;
      if (def) await this.#takeItem(def);
      return;
    }
    // a number the foe has only at times: a stat picked for one, or a part of one
    if (el.dataset.addAlt !== undefined || el.dataset.altField) {
      const key = el.dataset.altField ? (el.closest("[data-entry]")?.getAttribute("data-entry") ?? "") : el.value;
      const part = el.dataset.altField ?? "on";
      const whichValue = () => {
        if (part === "n") return el.value === "" ? null : Math.max(0, int(el.value));
        return part === "on" ? "checked" in el && el.checked : el.value;
      };
      // the list a stat is picked in has no tick: its row starts off
      const value = whichValue();
      if (this.isEditable && key) await /** @type {any} */ (this.document).update({ [`flags.${MODULE_ID}.${FOE}.alt.${key}.${part}`]: value });
      return;
    }
    const inPlay = effectField(/** @type {any} */ (this), el);
    if (inPlay) {
      await inPlay;
      return;
    }
    const played = this.isEditable ? foeField(this.document, el) : null;
    if (played) {
      await played;
      return;
    }
    const field = el.dataset.poolField ?? el.dataset.itemField;
    if (!field) {
      await super._onChangeForm(formConfig, event);
      return;
    }
    if (!this.isEditable) return;
    const id = el.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (el.dataset.itemField === "cost") {
      await /** @type {any} */ (this.document).items.get(id)?.update(costFrom(el.value));
      return;
    }
    const value = el.type === "number" ? int(el.value) : el.value;
    if (el.dataset.poolField === "key") {
      // a pool picked as a General ability takes its name, unless the GM named it otherwise
      const name = GENERAL_KEYS.find((a) => a.key === value)?.name;
      await this.#changePools((pools) => {
        const was = read("pools", pools).find((p) => p.id === id);
        const named = was?.name && was.name !== GENERAL_KEYS.find((a) => a.key === was.key)?.name;
        return update("pools", pools, id, { key: value, ...(name && !named ? { name } : {}) });
      });
    } else if (el.dataset.poolField) {
      await this.#changePools((pools) => {
        // a new pool's most fills it, as an imported foe's is full
        const was = read("pools", pools).find((p) => p.id === id);
        const fills = field === "max" && !was?.max && !was?.value;
        return update("pools", pools, id, { [field]: value, ...(fills ? { value } : {}) });
      });
    } else await /** @type {any} */ (this.document).items.get(id)?.update({ [field === "name" ? "name" : `system.${field}`]: value });
  }

  /**
   * Right-click refills a track; Foundry's actions answer left clicks only.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.classList.toggle("is-locked", !this.#shapes);
    if (!options.isFirstRender) return;
    this.element.addEventListener("contextmenu", (event) => {
      const target = closestTo(event.target, "[data-action=track]");
      if (!(target instanceof HTMLElement)) return;
      event.preventDefault();
      const key = target.closest("[data-what]")?.getAttribute("data-what") ?? "";
      if (this.isEditable) void setTrack(this.document, key, int(/** @type {any} */ (this.document).system.resources?.[key]?.max));
    });
  }
}
