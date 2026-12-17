/**
 * The hero sheet: a Foundry sheet of the module's own for the GUMSHOE system's
 * `pc` actors, laid out like the blank character sheet (docs/IP.md: its names
 * ship, its art does not). It reads and writes the system's own data, so the
 * system's sheet still works on the same actor:
 *
 * - abilities are the system's ability items, found by our key flag;
 * - Health and Morale are General abilities linked to resources, so token bars
 *   follow; the track's mark is the pool, its ring the rating;
 * - Thresholds, Armor and Grit are the system's stats; Gear and Sorcerous
 *   Spheres its long notes;
 * - what only this sheet prints (True Name, Profession, Adjectives, What is
 *   Best in Life?, Wealth, Lifestyle, the boxes) is a flag;
 * - Allegiances are kept per faction slot (faction1 to faction12) and side,
 *   rating and pool; the sheet's five lines each show one slot and side.
 *
 * Phase 0: values are entered, rolled and tracked; no rule effect is
 * automated. Rolls go through the system's own test and spend.
 */
import { CIRCLES, GENERAL, INVESTIGATIVE, SHEET_PAGE, TALENT_CIRCLE, TRACKS, circles, clickValue, keyOf, trackCircles } from "./layout.mjs";
import { FACTION_SLOTS, allegianceLines, factionNames, setAllegiance } from "./allegiance.mjs";
import { labelTips } from "./tips.mjs";
import { MODULE_ID, PACK } from "./pack.mjs";
import { rollDamage, rollTest, spendInvestigative } from "./rolls.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Sheet.${key}`, data) ?? key;
const SHEET = "sheet";

/**
 * The actor's abilities by our key (else by printed name).
 * @param {any} actor
 * @returns {Map<string, any>}
 */
function abilitiesByKey(actor) {
  const map = new Map();
  for (const item of actor.items) {
    if (item.type !== "investigativeAbility" && item.type !== "generalAbility") continue;
    const key = item.getFlag(MODULE_ID, "key") ?? keyOf(item.name);
    if (!map.has(key)) map.set(key, item);
  }
  return map;
}

/** @param {any} item */
const numbers = (item) => ({ rating: Number(item?.system.rating ?? 0), pool: Number(item?.system.pool ?? 0) });

/**
 * @param {unknown} value
 * @param {number} length
 * @param {() => any} blank
 */
const padded = (value, length, blank) => Array.from({ length }, (_, i) => (Array.isArray(value) && value[i] != null ? value[i] : blank()));

/**
 * The system keeps the occupation as a personal detail item (slot -1) named
 * after the preset's label until it is typed; the sheet shows it blank then.
 * @param {any} actor
 * @returns {any}
 */
const occupation = (actor) => actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
const professionOf = (/** @type {any} */ actor) => {
  const name = occupation(actor)?.name ?? "";
  return name === "Profession" ? "" : name;
};

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

export class HeroSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** Whether circles set ratings (edit) or spend and mark (play). */
  editing = false;

  /**
   * Wraps an action so a sheet the user may only view does nothing.
   * @param {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>} fn
   * @returns {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>}
   */
  static guard(fn) {
    return async function (event, target) {
      if (this.isEditable) await fn.call(this, event, target);
    };
  }

  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero"],
    position: { width: 900, height: 1000 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      pip: HeroSheet.guard(HeroSheet.#onPip),
      track: HeroSheet.guard(HeroSheet.#onTrack),
      test: HeroSheet.guard(HeroSheet.#onTest),
      damage: HeroSheet.guard(HeroSheet.#onDamage),
      refresh: HeroSheet.guard(HeroSheet.#onRefresh),
      edit: HeroSheet.#onEdit,
      addAbilities: HeroSheet.guard(HeroSheet.#onAddAbilities),
      mark: HeroSheet.guard(HeroSheet.#onMark),
      partyPool: HeroSheet.#onPartyPool,
      factionNames: HeroSheet.#onFactionNames,
      allegiance: HeroSheet.guard(HeroSheet.#onAllegiance),
      portrait: HeroSheet.guard(HeroSheet.#onPortrait),
    },
  };

  static PARTS = {
    sheet: { template: `modules/${MODULE_ID}/templates/hero-sheet.hbs`, scrollable: [""] },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const byKey = abilitiesByKey(actor);
    const sheet = actor.getFlag(MODULE_ID, SHEET) ?? {};
    const row = (/** @type {string} */ name, /** @type {number} */ count) => {
      const item = byKey.get(keyOf(name));
      const { rating, pool } = numbers(item);
      const key = keyOf(name);
      // the sheet prints Health and Morale beside Spot Frailty, as labels
      const frailty = key === "spot-frailty" ? TRACKS.map((tr) => tr.name) : null;
      return { name, key, id: item?.id ?? "", missing: !item, rating, pool, circles: circles(count, rating, pool), frailty };
    };
    const groups = INVESTIGATIVE.map(({ group, abilities }) => ({ group, rows: abilities.map((name) => row(name, CIRCLES.investigative)) }));
    const general = GENERAL.map(({ name, talent, combat }) => {
      const r = row(name, CIRCLES.general);
      return { ...r, talent, combat: Boolean(combat), box: Boolean(sheet.boxes?.[r.key]), circles: r.circles.map((c) => ({ ...c, talent: c.n === TALENT_CIRCLE ? talent : "" })) };
    });
    const stats = actor.system.stats ?? {};
    const tracks = TRACKS.map(({ name, key, threshold, soak, soakLabel }) => {
      const item = byKey.get(key);
      const { rating, pool } = numbers(item);
      return { name, key, id: item?.id ?? "", missing: !item, circles: trackCircles(pool, rating), threshold, thresholdValue: stats[threshold] ?? 0, soak, soakLabel, soakValue: stats[soak] ?? 0 };
    });
    const missing = [...groups.flatMap((g) => g.rows), ...general, ...tracks].filter((r) => r.missing).length;
    return Object.assign(context, {
      actor,
      editable: this.isEditable,
      editing: this.editing,
      page: SHEET_PAGE,
      sheet: {
        trueName: Boolean(sheet.trueName),
        profession: professionOf(actor),
        adjectives: sheet.adjectives ?? "",
        best: padded(sheet.best, CIRCLES.best, () => ({ text: "", mark: false })).map((b, i) => ({ ...b, i })),
        wealth: sheet.wealth ?? "",
        lifestyle: sheet.lifestyle ?? "",
        lifestyleMarks: padded(sheet.lifestyleMarks, CIRCLES.lifestyle, () => false).map((on, i) => ({ on: Boolean(on), i })),
      },
      groups: { social: groups[0], sentinel: groups[1], thief: groups[2], sorcerer: groups[3], warrior: groups[4] },
      general,
      tracks,
      gear: actor.system.longNotes?.[0] ?? "",
      spheres: actor.system.longNotes?.[1] ?? "",
      missing,
      allegiances: allegianceLines(actor.getFlag(MODULE_ID, "allegiance"), factionNames()).map((line) => ({ ...line, circles: circles(CIRCLES.allegiance, line.rating, line.pool) })),
      slots: FACTION_SLOTS.map((slot, i) => ({ slot, label: factionNames()[slot] || t("Slot", { n: i + 1 }) })),
      isGM: Boolean(game.user?.isGM),
      partyPool: Number(game.settings?.get(MODULE_ID, "partyPool") ?? 0),
    });
  }

  /**
   * Long notes are one array on the system's data: a form field per note
   * would write an object, so the two boxes are folded back into the array.
   * @override
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const notes = /** @type {any} */ (data).longNote;
    if (notes) {
      const current = [...(/** @type {any} */ (this.document).system.longNotes ?? [])];
      for (const [i, text] of Object.entries(notes)) current[Number(i)] = text;
      foundry.utils.setProperty(data, "system.longNotes", Array.from(current, (v) => v ?? ""));
      delete (/** @type {any} */ (data).longNote);
    }
    return data;
  }

  /**
   * The ability item a control stands for.
   * @param {HTMLElement} target
   * @returns {any}
   */
  #item(target) {
    const id = target.closest("[data-item-id]")?.getAttribute("data-item-id");
    return id ? /** @type {any} */ (this.document).items.get(id) : null;
  }

  /** A rating circle: in edit mode it sets the rating (and refills the pool), in play the pool. */
  /** @this {HeroSheet} */
  static async #onPip(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (!item) return;
    const n = Number(target.dataset.n);
    const { rating, pool } = numbers(item);
    if (this.editing) await item.system.setRatingAndRefreshPool(clickValue(n, rating));
    else await item.system.setPool(Math.min(rating, clickValue(n, pool)));
  }

  /** A track circle: in play it marks the current value, in edit mode it rings the maximum and fills to it. */
  /** @this {HeroSheet} */
  static async #onTrack(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (!item) return;
    const n = Number(target.dataset.n);
    // setting the maximum fills the track to it, as a hero starts the session
    if (this.editing) await item.update({ system: { rating: n, pool: n } });
    else await item.system.setPool(n);
  }

  /** @this {HeroSheet} */
  static async #onTest(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (!item) return;
    if (item.type === "investigativeAbility") await spendInvestigative(item);
    else await rollTest(item);
  }

  /** @this {HeroSheet} */
  static async #onDamage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (item) await rollDamage({ actor: this.document, name: item.name });
  }

  /** @this {HeroSheet} */
  static async #onRefresh() {
    await /** @type {any} */ (this.document).system.confirmRefresh();
  }

  /** @this {HeroSheet} */
  static async #onEdit() {
    this.editing = !this.editing;
    await this.render();
  }

  /** Adds whichever sheet abilities the actor lacks, from the module's compendium. */
  /** @this {HeroSheet} */
  static async #onAddAbilities() {
    const actor = /** @type {any} */ (this.document);
    const have = abilitiesByKey(actor);
    const pack = game.packs?.get(`${MODULE_ID}.${PACK}`);
    if (!pack) return;
    const docs = /** @type {any[]} */ (await pack.getDocuments()).filter((d) => !have.has(d.getFlag(MODULE_ID, "key")));
    // one at a time: the system's createItem hook makes Health's and Morale's resources as each arrives
    for (const doc of docs) await actor.createEmbeddedDocuments("Item", [doc.toObject()]);
  }

  /** An Allegiance circle: in edit mode it sets the line's rating, in play its pool. */
  /** @this {HeroSheet} */
  static async #onAllegiance(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const actor = /** @type {any} */ (this.document);
    const line = Number(target.dataset.i);
    const view = allegianceLines(actor.getFlag(MODULE_ID, "allegiance"), factionNames())[line];
    if (!view?.slot) return;
    const n = Number(target.dataset.n);
    const change = this.editing ? { rating: clickValue(n, view.rating), pool: clickValue(n, view.rating) } : { pool: Math.min(view.rating, clickValue(n, view.pool)) };
    await actor.setFlag(MODULE_ID, "allegiance", setAllegiance(actor.getFlag(MODULE_ID, "allegiance"), line, change));
  }

  /** A flag-only mark: a best-thing circle, a Lifestyle circle, a General ability's box. */
  /** @this {HeroSheet} */
  static async #onMark(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const actor = /** @type {any} */ (this.document);
    const sheet = foundry.utils.deepClone(actor.getFlag(MODULE_ID, SHEET) ?? {});
    const { kind, i, key } = target.dataset;
    const index = Number(i);
    if (kind === "best") {
      sheet.best = padded(sheet.best, CIRCLES.best, () => ({ text: "", mark: false }));
      sheet.best[index].mark = !sheet.best[index].mark;
    } else if (kind === "lifestyle") {
      sheet.lifestyleMarks = padded(sheet.lifestyleMarks, CIRCLES.lifestyle, () => false);
      sheet.lifestyleMarks[index] = !sheet.lifestyleMarks[index];
    } else if (kind === "box" && key) {
      sheet.boxes = { ...sheet.boxes, [key]: !sheet.boxes?.[key] };
    } else return;
    await actor.setFlag(MODULE_ID, SHEET, sheet);
  }

  /** The party's shared pool, a world setting: only a GM moves it. */
  /** @this {HeroSheet} */
  static async #onPartyPool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!game.user?.isGM) return;
    const now = Number(game.settings?.get(MODULE_ID, "partyPool") ?? 0);
    await game.settings?.set(MODULE_ID, "partyPool", Math.max(0, now + Number(target.dataset.step)));
  }

  /** @this {HeroSheet} */
  static async #onPortrait() {
    const actor = /** @type {any} */ (this.document);
    const FP = foundry.applications.apps.FilePicker.implementation;
    await new FP({ type: "image", current: actor.img, callback: (/** @type {string} */ path) => actor.update({ img: path }) }).browse();
  }

  /**
   * Text fields of the flag arrays need their whole array written back.
   * @override
   */
  async _onChangeForm(formConfig, event) {
    if (!this.isEditable) return;
    const el = /** @type {HTMLInputElement} */ (event.target);
    const list = el?.dataset?.list;
    if (!list) return super._onChangeForm(formConfig, event);
    const actor = /** @type {any} */ (this.document);
    if (list === "profession") {
      const item = occupation(actor);
      const name = el.value.trim() || "Profession";
      if (item) return item.update({ name });
      return actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
    }
    const sheet = foundry.utils.deepClone(actor.getFlag(MODULE_ID, SHEET) ?? {});
    const index = Number(el.dataset.i);
    if (list === "best") {
      sheet.best = padded(sheet.best, CIRCLES.best, () => ({ text: "", mark: false }));
      sheet.best[index].text = el.value;
    } else if (list === "allegiance") {
      const field = el.dataset.field;
      const value = field === "favors" || field === "grudges" ? Math.max(0, Math.trunc(Number(el.value) || 0)) : el.value;
      return actor.setFlag(MODULE_ID, "allegiance", setAllegiance(actor.getFlag(MODULE_ID, "allegiance"), index, { [String(field)]: value }));
    }
    await actor.setFlag(MODULE_ID, SHEET, sheet);
  }

  /** Faction names change rarely: redraw open hero sheets. */
  static rerenderAll() {
    for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet) void app.render();
  }

  /**
   * The party pool moves often and from other seats: write the number in
   * place, so a redraw never takes text someone is typing.
   * @param {number} value
   */
  static showPartyPool(value) {
    for (const app of foundry.applications.instances.values()) {
      if (!(app instanceof HeroSheet)) continue;
      const el = app.element?.querySelector(".sots-party-value");
      if (el) el.textContent = String(value);
    }
  }

  /**
   * Every printed label names its field and the page it is printed on.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    labelTips(this.element, SHEET_PAGE);
  }

  /**
   * The GM names the twelve faction slots.
   * @this {HeroSheet}
   */
  static async #onFactionNames() {
    if (!game.user?.isGM) return;
    const names = factionNames();
    const esc = (/** @type {string} */ v) => foundry.utils.escapeHTML(v);
    const content = FACTION_SLOTS.map((slot, i) => `<div class="form-group"><label>${esc(t("Slot", { n: i + 1 }))}</label><input type="text" name="${slot}" value="${esc(names[slot] ?? "")}"></div>`).join("");
    const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
      window: { title: t("FactionNames") },
      classes: ["sots-extras", "sots-roll-dialog"],
      content,
      ok: { label: game.i18n?.localize("Save") ?? "Save", callback: (/** @type {Event} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
      rejectClose: false,
    }));
    if (got) await game.settings?.set(MODULE_ID, "factions", Object.fromEntries(FACTION_SLOTS.map((s) => [s, String(/** @type {any} */ (got)[s] ?? "").trim()])));
  }

  /** @returns {string} */
  get title() {
    return /** @type {any} */ (this.document).name || t("Title");
  }
}
