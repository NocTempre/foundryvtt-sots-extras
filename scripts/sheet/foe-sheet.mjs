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
import { CIRCLES, FOE_NUMBERS, TRACKS, isUnfilled, lacksTrack } from "./layout.mjs";
import { GENERAL_KEYS, entryOf, foeCard, foeField, foeItems, playFoe } from "./foe-card.mjs";
import { editPools } from "../rules/malus.mjs";
import { rulesNames, rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { figuresFor } from "./foe-build.mjs";
import { WithPen } from "../frame.mjs";
import { MODULE_ID } from "./pack.mjs";
import { add, move, read, remove, update } from "./lists.mjs";
import { ABILITY_ITEM, copyOf, costFrom, giveAttack, isAbilityItem, isSpecial } from "./ability-item.mjs";
import { ENTRY_DRAG } from "./hero-drops.mjs";
import { onPortrait } from "./art-picker.mjs";
import { RedrawsParts, showPages } from "./parts.mjs";
import { isAsDrawn, KeepsTyping, removal, saidOnly } from "./writes.mjs";
import { doesOf } from "../rules/does.mjs";
import { namesView } from "../rules/names.mjs";
import { onLinkSame, openSame, sameView } from "./same-person.mjs";
import { effectField, setEffect } from "../rules/in-effect.mjs";
import { addForm, dropForm, nameForm } from "../rules/foe-forms.mjs";
import { int, isTyped } from "../numbers.mjs";
import { closestTo } from "../find.mjs";
import { opensAt, sizeForFont } from "../window-size.mjs";
import { current, setTrack, trackFrom } from "./tracks.mjs";

const FOE = "foe";
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * What a field of a number the foe has only at times says.
 * @param {HTMLInputElement} el
 */
function altSaid(el) {
  const part = el.dataset.altField ?? "on";
  if (part === "hits") return el.value === "" ? null : int(el.value);
  if (part === "n") return el.value === "" ? null : Math.max(0, int(el.value));
  // the list a stat is picked in has no tick: its row starts off
  return part === "on" ? "checked" in el && el.checked : el.value;
}

/**
 * Marks the numbers a submitted sheet fills in where the foe had none, and
 * leaves out its stats still empty.
 * @param {any} actor
 * @param {any} data the form's values, nested; changed in place
 * @returns {string[]} the keys now filled in
 */
function nowFilled(actor, data) {
  const { resources = {}, stats = {} } = data.system ?? {};
  const said = (/** @type {string} */ key) => (resources[key] ? [resources[key].value, resources[key].max] : [stats[key]]).some(isTyped);
  const open = FOE_NUMBERS.filter((key) => isUnfilled(actor, key));
  const filled = open.filter(said);
  for (const key of open) if (!filled.includes(key)) Reflect.deleteProperty(stats, key);
  for (const key of filled) foundry.utils.setProperty(data, `flags.${MODULE_ID}.unfilled.${key}`, false);
  return filled;
}

/**
 * The numbers of a track nobody typed: as kept, which may be newer than as drawn.
 * @param {any} kept
 * @param {string} key
 * @param {HTMLFormElement} form
 * @param {Event} event what the form is submitted for
 */
const unsaid = (kept, key, form, event) => Object.fromEntries(["value", "max", "min"].filter((part) => kept[part] !== undefined && isAsDrawn(form, `system.resources.${key}.${part}`, event)).map((part) => [part, kept[part]]));

/** The sheet of an `npc` actor. */
export class FoeSheet extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ActorSheetV2))), "toggleLock") {
  /**
   * The window opens at a width that grows with core's Font Size, as its rem contents do, and as tall as they are.
   * @override
   */
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    const { height } = options.position ?? {};
    if (sizeForFont(this, options, opensAt("page"))) options.position.height = height ?? "auto";
  }

  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero", "sots-foe"],
    position: opensAt("page"),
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
    ...Object.fromEntries(["top", "build", "live", "acts", "foot", "notes"].map((id) => [id, { template: `modules/${MODULE_ID}/templates/foe-${id}.hbs`, scrollable: id === "acts" ? ["[data-list-name=attack]", "[data-list-name=special]"] : [] }])),
  };

  /** The pages of its fields; in play the card is one page, and its notes stand in place of what it does. */
  static TABS = {
    primary: { initial: "numbers", tabs: ["numbers", "acts", "notes"].map((id) => ({ id, label: `SOTS-EXTRAS.Foe.Tab.${id}` })) },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
    return Object.assign(context, foeCard(actor, { editable: this.isEditable, edit: this.editing, notesOpen: this.#notes }), {
      barred: true,
      editing: this.editing,
      build: this.editing && game.user?.isGM ? this.#build(foe) : null,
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
  get editing() {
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
    if (on === "notes") {
      this.#notes = true;
      this.tabGroups.primary = "notes";
    } else if (this.isEditable && this.locked) await /** @type {any} */ (this.document).setFlag(MODULE_ID, FOE, { locked: false });
    await this.render({ force: true });
  }

  /**
   * What the card's buttons do in play (foe-card.mjs).
   * @this {FoeSheet}
   */
  static async #onPlay(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    if (this.isEditable || target.dataset.action === "openItem") await playFoe(this.document, target, event);
  }

  /**
   * The GM takes one of the book's figures for this foe.
   * @this {FoeSheet}
   */
  static async #onFigure(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.editing) return;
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
    if (!this.editing) return;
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
    const filled = nowFilled(this.document, data);
    const res = data.system?.resources;
    if (res) {
      // the low end typed on the sheet, else the one the foe keeps, else 0, where a foe is out of the fight
      const kept = /** @type {any} */ (this.document).system.resources ?? {};
      const low = (/** @type {any} */ r, /** @type {string} */ key) => (r.min !== undefined && r.min !== "" ? Math.min(0, int(r.min)) : Number(kept[key]?.min ?? CIRCLES.foeMin));
      for (const [key, r] of Object.entries(res)) {
        Object.assign(/** @type {any} */ (r), unsaid(kept[key] ?? {}, key, form, event));
        // a track nobody has filled in stays unwritten; a 0 typed where it said unknown is a 0
        if (!filled.includes(key) && !kept[key] && !int(/** @type {any} */ (r).value) && !int(/** @type {any} */ (r).max) && low(r, key) === CIRCLES.foeMin) Reflect.deleteProperty(res, key);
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
    const said = saidOnly(form, { ...data, system }, event);
    return resources && Object.keys(resources).length ? foundry.utils.mergeObject(said, { system: { resources } }) : said;
  }

  /** @returns {any[]} the foe's pools as stored */
  #pools() {
    return /** @type {any} */ (this.document).getFlag(MODULE_ID, FOE)?.pools;
  }

  /** @param {(pools: any[]) => any[]} change */
  #changePools(change) {
    return editPools(this.document, change);
  }

  /**
   * A new special, made on the foe: it pays from the foe's only pool, when it has just one.
   * @this {FoeSheet}
   */
  static async #onAddSpecial() {
    if (!this.editing) return;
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
    if (this.editing) await /** @type {any} */ (this.document).items.get(id)?.delete();
  }

  /**
   * A row dragged by its grip takes the place of the one it lands on, in its own list; anything else drops as Foundry drops it.
   * @override
   */
  async _onDrop(/** @type {DragEvent} */ event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type !== ENTRY_DRAG) {
      await super._onDrop(event);
      return;
    }
    const row = closestTo(event.target, "[data-entry]");
    const list = row?.closest("[data-list-name]")?.getAttribute("data-list-name");
    if (row && list && this.editing && data.list === list && data.actor === this.document.uuid) await this.#moveRow(list, String(data.id), entryOf(row));
  }

  /**
   * @param {string} list "pools", or the kind of its items
   * @param {string} id
   * @param {string} onto
   */
  async #moveRow(list, id, onto) {
    if (list === "pools") {
      await this.#changePools((pools) => move("pools", pools, id, onto));
      return;
    }
    const rows = foeItems(this.document, list);
    const [from, to] = [id, onto].map((x) => rows.findIndex((i) => i.id === x));
    if (from < 0 || to < 0 || from === to) return;
    rows.splice(to, 0, ...rows.splice(from, 1));
    await /** @type {any} */ (this.document).updateEmbeddedDocuments("Item", rows.map((i, at) => ({ _id: i.id, sort: (at + 1) * 1000 })));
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
    if (this.editing) await /** @type {any} */ (this.document).update({ [`flags.${MODULE_ID}.${FOE}.alt.${key}`]: removal() });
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
    if (this.editing) await addForm(this.document);
  }

  /** @this {FoeSheet} */
  static async #onDropForm(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (this.editing) await dropForm(this.document, String(target.dataset.form));
  }

  /** @this {FoeSheet} */
  static async #onAddPool() {
    if (this.editing) await this.#changePools((pools) => add("pools", pools, foundry.utils.randomID(), { name: "" }));
  }

  /** @this {FoeSheet} */
  static async #onRemovePool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (this.editing) await this.#changePools((pools) => remove("pools", pools, id));
  }

  /**
   * What an "add" list or the name of a form gave, which is no field of the foe.
   * @param {HTMLInputElement} el
   * @returns {Promise<unknown>|null} null for any other field
   */
  #added(el) {
    const { addAttack, formName, addSpecial, addAlt, altField } = el.dataset;
    const may = this.isEditable;
    const nothing = Promise.resolve();
    // a new attack, with the combat ability picked: a copy of the world's attack with it
    if (addAttack !== undefined) return may && el.value ? giveAttack(this.document, { ability: el.value, bonus: 0, modifier: 0, fixed: 0 }) : nothing;
    if (formName !== undefined) return may ? nameForm(this.document, formName, el.value) : nothing;
    if (addSpecial !== undefined) {
      // a special picked from the world's definitions lands as one dropped on the sheet does
      const def = el.value ? game.items?.get(el.value) : null;
      return def ? this.#takeItem(def) : nothing;
    }
    if (addAlt === undefined && !altField) return null;
    // a number the foe has only at times: a stat picked for one, or a part of one
    const key = altField ? entryOf(el) : el.value;
    return may && key ? /** @type {any} */ (this.document).update({ [`flags.${MODULE_ID}.${FOE}.alt.${key}.${altField ?? "on"}`]: altSaid(el) }) : nothing;
  }

  /**
   * One field of a pool.
   * @param {string} id
   * @param {string} field
   * @param {string|number} value
   */
  async #changePool(id, field, value) {
    await this.#changePools((pools) => {
      const was = read("pools", pools).find((p) => p.id === id);
      const nameOf = (/** @type {unknown} */ key) => GENERAL_KEYS.find((a) => a.key === key)?.name;
      /** @type {Record<string, string|number>} */
      const change = { [field]: value };
      // a pool picked as a General ability takes its name, unless the GM named it otherwise
      const name = field === "key" ? nameOf(value) : "";
      if (name && (!was?.name || was.name === nameOf(was.key))) change.name = name;
      // a new pool's most fills it, as an imported foe's is full
      if (field === "max" && !was?.max && !was?.value) change.value = value;
      return update("pools", pools, id, change);
    });
  }

  /**
   * A pool's name or most, or a special's name, cost, pool or note, typed or picked.
   * @override
   */
  async _onChangeForm(formConfig, event) {
    const el = /** @type {HTMLInputElement} */ (event.target);
    // Foundry's own answer reads the event, so nothing is waited for before it
    const inPlay = this.#added(el) ?? effectField(/** @type {any} */ (this), el) ?? (this.isEditable ? foeField(this.document, el) : null);
    if (inPlay) {
      await inPlay;
      return;
    }
    const { poolField, itemField } = el.dataset;
    if (!poolField && !itemField) {
      await super._onChangeForm(formConfig, event);
      return;
    }
    if (!this.isEditable) return;
    const value = el.type === "number" ? int(el.value) : el.value;
    if (poolField) await this.#changePool(entryOf(el), poolField, value);
    else await /** @type {any} */ (this.document).items.get(entryOf(el))?.update(itemField === "cost" ? costFrom(el.value) : { [itemField === "name" ? "name" : `system.${itemField}`]: value });
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    const { name, img } = /** @type {any} */ (this.document);
    return { name, img, typed: this.editing, pick: this.editing ? "portrait" : "" };
  }

  /** @type {Map<string, number>} how many rows each list had when last drawn */
  #rows = new Map();

  /** Brings a row just added into view, at the foot of a list that scrolls. */
  #showAdded() {
    for (const list of this.element.querySelectorAll(".sots-foe-list")) {
      const [name, rows] = [String(list.getAttribute("data-list-name")), list.childElementCount];
      if (rows > (this.#rows.get(name) ?? rows)) list.lastElementChild?.scrollIntoView({ block: "nearest" });
      this.#rows.set(name, rows);
    }
  }

  /**
   * Right-click refills a track; Foundry's actions answer left clicks only.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    showPages(this);
    this.#showAdded();
    this.element.classList.toggle("is-locked", !this.editing);
    if (!options.isFirstRender) return;
    this.element.addEventListener("dragstart", (event) => {
      const row = closestTo(event.target, ".sots-entry-handle")?.closest("[data-entry]");
      const list = row?.closest("[data-list-name]")?.getAttribute("data-list-name");
      if (row && list) event.dataTransfer?.setData("text/plain", JSON.stringify({ type: ENTRY_DRAG, list, id: row.getAttribute("data-entry"), actor: this.document.uuid }));
    });
    this.element.addEventListener("contextmenu", (event) => {
      const target = closestTo(event.target, "[data-action=track]");
      if (!(target instanceof HTMLElement)) return;
      event.preventDefault();
      const key = trackFrom(target.closest("[data-what]")?.getAttribute("data-what"));
      if (this.isEditable) void setTrack(this.document, key, current(this.document, key).max);
    });
  }
}
