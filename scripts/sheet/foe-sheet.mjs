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
 *   that uses it.
 */
import { CIRCLES, TRACKS, lacksTrack, trackCircles } from "./layout.mjs";
import { ABILITIES } from "./abilities.mjs";
import { awardRefresh, takeBackRefresh } from "../rules/refresh.mjs";
import { rulesNames, rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { figuresFor } from "./foe-build.mjs";
import { MODULE_ID } from "./pack.mjs";
import { rollDamage, rollFoeAttack } from "./rolls.mjs";
import { add, read, remove, update } from "./lists.mjs";
import { ABILITY_ITEM, attackOf, copyOf, giveAttack, isAbilityItem, isSpecial, sourceOf, useSpecial } from "./ability-item.mjs";
import { pickPortrait } from "./art-picker.mjs";
import { RedrawsParts } from "./parts.mjs";
import { inTurn, KeepsTyping, saidOnly } from "./writes.mjs";
import { sizeForFont } from "./scale.mjs";
import { ALT_STATS } from "../rules/foe-alt.mjs";
import { namesView } from "../rules/names.mjs";


const FOE = "foe";
/** The abilities an attack may roll with: the General ones. */
const GENERAL_KEYS = ABILITIES.filter((a) => a.kind === "general");
const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
/** What each stat that may have another number is called. */
const STAT_NAMES = /** @type {Record<string, string>} */ (Object.fromEntries(TRACKS.flatMap((x) => [[x.threshold, `${x.name} Threshold`], [x.soak, x.soakLabel]])));

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The specials the world has a definition of, by name, each with its cost. */
const listedSpecials = () =>
  /** @type {any[]} */ (game.items?.contents ?? [])
    .filter((i) => isAbilityItem(i, "special"))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((i) => ({ value: i.id, label: i.system.cost ? `${i.name} (${i.system.cost})` : i.name }));

export class FoeSheet extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ActorSheetV2))) {
  /**
   * The window opens at a size that grows with core's Font Size, as its rem contents do.
   * @override
   */
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    sizeForFont(this, options, 900, 640);
  }

  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero", "sots-foe"],
    position: { width: 900, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      attack: FoeSheet.#onAttack,
      damage: FoeSheet.#onDamage,
      track: FoeSheet.#onTrack,
      pool: FoeSheet.#onPool,
      addPool: FoeSheet.#onAddPool,
      removePool: FoeSheet.#onRemovePool,
      removeAlt: FoeSheet.#onRemoveAlt,
      addSpecial: FoeSheet.#onAddSpecial,
      removeItem: FoeSheet.#onRemoveItem,
      openItem: FoeSheet.#onOpenItem,
      portrait: FoeSheet.#onPortrait,
      defeated: FoeSheet.#onDefeated,
      resetRefresh: FoeSheet.#onResetRefresh,
      special: FoeSheet.#onSpecial,
      figure: FoeSheet.#onFigure,
      scale: FoeSheet.#onScale,
    },
  };

  static PARTS = {
    sheet: { template: `modules/${MODULE_ID}/templates/foe-sheet.hbs`, scrollable: [""] },
    ...Object.fromEntries(["pools", "build", "who", "attacks", "tracks", "notes"].map((id) => [id, { template: `modules/${MODULE_ID}/templates/foe-${id}.hbs` }])),
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
    const res = actor.system.resources ?? {};
    const stats = actor.system.stats ?? {};
    const heroes = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.hasPlayerOwner).length;
    return Object.assign(context, {
      actor,
      editable: this.isEditable,
      isGM: Boolean(game.user?.isGM),
      tracks: TRACKS.map(({ name, key, threshold, soak, soakLabel }) => ({
        name, key, value: num(res[key]?.value), max: num(res[key]?.max), min: Number(res[key]?.min ?? CIRCLES.foeMin), circles: trackCircles(num(res[key]?.value), num(res[key]?.max)),
        // the book gives this track per Hero: the GM scales it to the table
        perHero: Boolean(foe.perHero?.[key]),
        scale: this.isEditable && foe.perHero?.[key] && heroes > 1 ? heroes : 0,
        none: lacksTrack(actor, key),
        threshold, thresholdName: `${name} Threshold`, thresholdValue: num(stats[threshold]),
        soak, soakLabel, soakValue: num(stats[soak]),
      })),
      ...this.#alts(foe),
      attacks: this.#items("attack").map((i) => ({ id: i.id, name: i.name, ability: i.system.ability, bonus: i.system.bonus, modifier: i.system.damage.modifier, fixed: i.system.damage.fixed, note: i.system.note, linked: Boolean(sourceOf(i) || i.system.ref) })),
      // the abilities a new attack may roll with, and each attack's, by key
      combatChoices: Object.fromEntries(GENERAL_KEYS.map((a) => [a.key, a.name])),
      abilityName: Object.fromEntries(GENERAL_KEYS.map((a) => [a.key, a.name])),
      pools: read("pools", foe.pools),
      poolChoices: Object.fromEntries(read("pools", foe.pools).map((p) => [p.id, p.name || game.i18n?.localize("SOTS-EXTRAS.Sheet.NewPool")])),
      specials: this.#items("special").map((i) => ({ id: i.id, name: i.name, cost: i.system.cost, pool: i.system.pool, note: i.system.note, linked: Boolean(sourceOf(i) || i.system.ref) })),
      build: this.isEditable && game.user?.isGM ? this.#build(foe) : null,
      listedSpecials: this.isEditable ? listedSpecials() : [],
      alertness: num(stats.alertness),
      stealth: num(stats.stealth),
      refresh: num(foe.refresh),
      refreshed: Boolean(foe.refreshed),
      tagline: foe.tagline ?? "",
      notes: actor.system.notes ?? "",
      gmNotes: actor.system.gmNotes ?? "",
      names: game.user?.isGM ? namesView(actor) : null,
    });
  }

  /**
   * The numbers the foe has only at times, and the stats that have none yet. A
   * track it has none of has no such numbers either.
   * @param {any} foe the foe's flags
   */
  #alts(foe) {
    const stats = ALT_STATS.filter((key) => !TRACKS.some((x) => (x.threshold === key || x.soak === key) && lacksTrack(this.document, x.key)));
    const free = this.isEditable ? stats.filter((key) => !foe.alt?.[key]) : [];
    return {
      alts: stats.filter((key) => foe.alt?.[key]).map((key) => {
        const { n = null, when = "", on = false } = foe.alt[key];
        const name = STAT_NAMES[key];
        return { key, name, n, when, on, nowLabel: game.i18n?.format("SOTS-EXTRAS.Foe.Alt.Now", { name, n: String(n ?? "") }), numberLabel: game.i18n?.format("SOTS-EXTRAS.Foe.Alt.Number", { name }) };
      }),
      altChoices: free.length ? Object.fromEntries(free.map((key) => [key, STAT_NAMES[key]])) : null,
    };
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
    const tracks = TRACKS.map(({ key, threshold }) => ({ key, none: lacksTrack(this.document, key), max: num(res[key]?.max), threshold: num(stats[threshold]) }));
    const attacks = this.#items("attack").map((i) => ({ id: i.id, name: i.name, bonus: num(i.system.bonus) }));
    return {
      levels: Object.fromEntries(rows.map((r) => [r.name, r.name])),
      danger: level?.name ?? "",
      level,
      tokens: rulesNames().refreshTokens ?? "",
      figures: figuresFor(level, { tracks, attacks }, rulesValues()).map((f) => ({ ...f, label: game.i18n?.format(`SOTS-EXTRAS.Foe.Build.${f.what}`, { name: f.name, n: String(f.n) }) })),
    };
  }

  /**
   * The GM takes one of the book's figures for this foe.
   * @this {FoeSheet}
   */
  static async #onFigure(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const actor = /** @type {any} */ (this.document);
    const { what, key = "" } = target.dataset;
    const n = num(target.dataset.n);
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
    if (!this.isEditable) return;
    const actor = /** @type {any} */ (this.document);
    const { key = "" } = target.dataset;
    const r = actor.system.resources?.[key];
    if (!r || !actor.getFlag(MODULE_ID, FOE)?.perHero?.[key]) return;
    const n = num(r.max) * num(target.dataset.n);
    await actor.update({ [`system.resources.${key}`]: { min: Number(r.min ?? CIRCLES.foeMin), value: n, max: n }, [`flags.${MODULE_ID}.${FOE}.perHero.${key}`]: false });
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
      const low = (/** @type {any} */ r, /** @type {string} */ key) => (r.min !== undefined && r.min !== "" ? Math.min(0, num(r.min)) : Number(kept[key]?.min ?? CIRCLES.foeMin));
      for (const [key, r] of Object.entries(res)) {
        // a track nobody has filled in stays unwritten
        if (!kept[key] && !num(/** @type {any} */ (r).value) && !num(/** @type {any} */ (r).max) && low(r, key) === CIRCLES.foeMin) delete res[key];
        else {
          const max = num(/** @type {any} */ (r).max);
          // a track given its first maximum is full
          const fresh = !num(kept[key]?.max) && !num(kept[key]?.value);
          res[key] = { min: low(r, key), value: num(/** @type {any} */ (r).value) || (fresh ? max : 0), max };
        }
      }
    }
    // the tracks go whole; of the rest, only what was filled in
    const { resources, ...system } = data.system ?? {};
    const said = saidOnly(this.document, form, { ...data, system });
    return resources && Object.keys(resources).length ? foundry.utils.mergeObject(said, { system: { resources } }) : said;
  }

  /**
   * The foe's ability items of one kind, in their order.
   * @param {string} kind
   * @returns {any[]}
   */
  #items(kind) {
    return /** @type {any[]} */ (/** @type {any} */ (this.document).items.contents).filter((i) => isAbilityItem(i, kind)).sort((a, b) => a.sort - b.sort);
  }

  /**
   * The attack item a row's button belongs to, as the rolls take it.
   * @param {HTMLElement} target
   */
  #attack(target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    return attackOf(/** @type {any} */ (this.document).items.get(id));
  }

  /**
   * The GM marks the foe defeated: its Refresh tokens go to the party.
   * @this {FoeSheet}
   */
  static async #onDefeated() {
    await awardRefresh(this.document);
  }

  /**
   * The foe uses a special: its cost comes from the pool the row names, and a
   * card says what was paid. A special that costs nothing only posts the card.
   * @this {FoeSheet}
   */
  static async #onSpecial(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    await useSpecial(this.document, id);
  }

  /**
   * The foe can give its tokens again (met again, or marked by mistake).
   * @this {FoeSheet}
   */
  static async #onResetRefresh() {
    await takeBackRefresh(this.document);
  }

  /** @this {FoeSheet} */
  static async #onAttack(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const a = this.#attack(target);
    if (a) await rollFoeAttack({ actor: this.document, ...a });
  }

  /** @this {FoeSheet} */
  static async #onDamage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const a = this.#attack(target);
    if (a) await rollDamage({ actor: this.document, name: a.name, ability: a.ability, modifier: a.modifier, fixed: a.fixed, tracks: a.tracks, dodgeable: a.dodgeable, route: a.route });
  }

  /** @returns {any[]} the foe's pools as stored */
  #pools() {
    return /** @type {any} */ (this.document).getFlag(MODULE_ID, FOE)?.pools;
  }

  /**
   * Changes the pools, after any change before it is saved.
   * @param {(pools: any[]) => any[]} change
   */
  async #changePools(change) {
    const actor = /** @type {any} */ (this.document);
    await inTurn(actor, () => actor.setFlag(MODULE_ID, FOE, { pools: change(this.#pools()) }));
  }

  /**
   * A new special, made on the foe: it pays from the foe's only pool, when it has just one.
   * @this {FoeSheet}
   */
  static async #onAddSpecial() {
    if (!this.isEditable) return;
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
    if (this.isEditable) await /** @type {any} */ (this.document).items.get(id)?.delete();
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

  /**
   * An ability item's own sheet: its description and the definition it came from.
   * @this {FoeSheet}
   */
  static async #onOpenItem(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    await /** @type {any} */ (this.document).items.get(id)?.sheet?.render(true);
  }

  /**
   * A pool steps by one: a foe spends a point, or gains one.
   * @this {FoeSheet}
   */
  static async #onPool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    const step = num(target.dataset.step);
    await this.#changePools((pools) => {
      const pool = read("pools", pools).find((p) => p.id === id);
      const value = (pool?.value ?? 0) + step;
      return update("pools", pools, id, { value: pool?.max ? Math.min(value, pool.max) : value });
    });
  }

  /** @this {FoeSheet} */
  static async #onRemoveAlt(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const key = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (this.isEditable) await /** @type {any} */ (this.document).update({ [`flags.${MODULE_ID}.${FOE}.alt.${key}`]: new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)() });
  }

  /** @this {FoeSheet} */
  static async #onAddPool() {
    if (this.isEditable) await this.#changePools((pools) => add("pools", pools, foundry.utils.randomID(), { name: "" }));
  }

  /** @this {FoeSheet} */
  static async #onRemovePool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (this.isEditable) await this.#changePools((pools) => remove("pools", pools, id));
  }

  /**
   * A pool's name or most, or a special's name, cost, pool or note, typed or picked.
   * @override
   */
  async _onChangeForm(formConfig, event) {
    const el = /** @type {HTMLInputElement} */ (event.target);
    // a new attack, with the combat ability picked: a copy of the world's attack with it
    if (el?.dataset?.addAttack !== undefined) {
      if (this.isEditable && el.value) await giveAttack(this.document, { ability: el.value, bonus: 0, modifier: 0, fixed: 0 });
      return;
    }
    // a special picked from the world's definitions lands as one dropped on the sheet does
    if (el?.dataset?.addSpecial !== undefined) {
      const def = el.value ? game.items?.get(el.value) : null;
      if (def) await this.#takeItem(def);
      return;
    }
    // a number the foe has only at times: a stat picked for one, or a part of one
    if (el?.dataset?.addAlt !== undefined || el?.dataset?.altField) {
      const key = el.dataset.altField ? (el.closest("[data-entry]")?.getAttribute("data-entry") ?? "") : el.value;
      const part = el.dataset.altField ?? "on";
      const value = part === "n" ? (el.value === "" ? null : Math.max(0, num(el.value))) : part === "on" ? el.checked === true : el.value;
      if (this.isEditable && key) await /** @type {any} */ (this.document).update({ [`flags.${MODULE_ID}.${FOE}.alt.${key}.${part}`]: value });
      return;
    }
    const field = el?.dataset?.poolField ?? el?.dataset?.itemField;
    if (!field) return super._onChangeForm(formConfig, event);
    if (!this.isEditable) return;
    const id = el.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    const value = el.type === "number" ? num(el.value) : el.value;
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
    }
    else await /** @type {any} */ (this.document).items.get(id)?.update({ [field === "name" ? "name" : `system.${field}`]: value });
  }

  /**
   * A track circle, as on the hero sheet: a click marks the current value, a
   * right-click fills the track to its maximum. The maximum is typed.
   * @this {FoeSheet}
   */
  static async #onTrack(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const actor = /** @type {any} */ (this.document);
    const what = target.closest("[data-what]")?.getAttribute("data-what") ?? "";
    const r = actor.system.resources?.[what];
    if (!r) return;
    const n = num(target.dataset.n);
    const refill = event.type === "contextmenu";
    // the low end the GM typed stays
    await actor.update({ [`system.resources.${what}`]: { min: Number(r.min ?? CIRCLES.foeMin), max: num(r.max), value: refill ? num(r.max) : n } });
  }

  /**
   * Right-click refills a track; Foundry's actions answer left clicks only.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (!options.isFirstRender) return;
    this.element.addEventListener("contextmenu", (event) => {
      const target = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-action=track]");
      if (!(target instanceof HTMLElement)) return;
      event.preventDefault();
      void FoeSheet.#onTrack.call(this, /** @type {PointerEvent} */ (event), target);
    });
  }

  /** @this {FoeSheet} */
  static async #onPortrait() {
    if (this.isEditable) await pickPortrait(this.document);
  }
}
