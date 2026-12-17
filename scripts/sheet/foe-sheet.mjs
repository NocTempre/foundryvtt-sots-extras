/**
 * The foe sheet: a Foundry sheet of the module's own for the GUMSHOE system's
 * `npc` actors, holding every field a foe's stat block fills, typed by hand in
 * phase 0. Labels are generic (docs/IP.md): the stat block's own headings are
 * not on the blank sheet, so they arrive with the import.
 *
 * - Health and Morale are the system's resources, so token bars follow;
 * - Thresholds, Armor, Grit, Alertness and Stealth are the system's stats;
 * - notes and GM notes are the system's;
 * - each combat ability's bonus, damage modifier and note, the foe pool and
 *   the party pool award are flags.
 */
import { GENERAL, TRACKS } from "./layout.mjs";
import { MODULE_ID } from "./pack.mjs";
import { rollDamage, rollFoeAttack } from "./rolls.mjs";
import { labelTips } from "./tips.mjs";

/** Where foe stat blocks are printed in the baseline book. */
const FOE_PAGE = "LF p. 16";

const FOE = "foe";
const COMBAT = GENERAL.filter((g) => g.combat).map((g) => g.name);
const keyOf = (/** @type {string} */ name) => name.toLowerCase();
const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

export class FoeSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero", "sots-foe"],
    position: { width: 620, height: 780 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      attack: FoeSheet.#onAttack,
      damage: FoeSheet.#onDamage,
      step: FoeSheet.#onStep,
      award: FoeSheet.#onAward,
      portrait: FoeSheet.#onPortrait,
    },
  };

  static PARTS = {
    sheet: { template: `modules/${MODULE_ID}/templates/foe-sheet.hbs`, scrollable: [""] },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
    const res = actor.system.resources ?? {};
    const stats = actor.system.stats ?? {};
    return Object.assign(context, {
      actor,
      editable: this.isEditable,
      isGM: Boolean(game.user?.isGM),
      tracks: TRACKS.map(({ name, key, threshold, soak, soakLabel }) => ({
        name, key, value: num(res[key]?.value), max: num(res[key]?.max),
        threshold, thresholdName: `${name} Threshold`, thresholdValue: num(stats[threshold]),
        soak, soakLabel, soakValue: num(stats[soak]),
      })),
      attacks: COMBAT.map((name) => {
        const a = foe.attacks?.[keyOf(name)] ?? {};
        return { name, key: keyOf(name), bonus: num(a.bonus), damage: num(a.damage), note: a.note ?? "" };
      }),
      pool: { value: num(foe.pool?.value), max: num(foe.pool?.max) },
      award: num(foe.award),
      alertness: num(stats.alertness),
      stealth: num(stats.stealth),
      abilities: foe.abilities ?? "",
      notes: actor.system.notes ?? "",
      gmNotes: actor.system.gmNotes ?? "",
    });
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
      for (const [key, r] of Object.entries(res)) res[key] = { min: -12, value: num(/** @type {any} */ (r).value), max: num(/** @type {any} */ (r).max) };
    }
    return data;
  }

  /**
   * Every printed label names its field and where stat blocks are printed.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    labelTips(this.element, FOE_PAGE);
  }

  /** @param {HTMLElement} target */
  #attack(target) {
    const key = target.closest("[data-attack]")?.getAttribute("data-attack") ?? "";
    const foe = /** @type {any} */ (this.document).getFlag(MODULE_ID, FOE) ?? {};
    const name = COMBAT.find((n) => keyOf(n) === key) ?? key;
    return { name, bonus: num(foe.attacks?.[key]?.bonus), damage: num(foe.attacks?.[key]?.damage) };
  }

  /** @this {FoeSheet} */
  static async #onAttack(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const a = this.#attack(target);
    await rollFoeAttack({ actor: this.document, name: a.name, bonus: a.bonus });
  }

  /** @this {FoeSheet} */
  static async #onDamage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const a = this.#attack(target);
    await rollDamage({ actor: this.document, name: a.name, modifier: a.damage });
  }

  /**
   * A one-point step on a track or the foe pool: mark damage, spend a point.
   * @this {FoeSheet}
   */
  static async #onStep(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!this.isEditable) return;
    const actor = /** @type {any} */ (this.document);
    const step = num(target.dataset.step);
    const what = target.dataset.what ?? "";
    if (what === "pool") {
      const foe = foundry.utils.deepClone(actor.getFlag(MODULE_ID, FOE) ?? {});
      const value = Math.max(0, num(foe.pool?.value) + step);
      foe.pool = { max: num(foe.pool?.max), value };
      await actor.setFlag(MODULE_ID, FOE, foe);
      return;
    }
    const r = actor.system.resources?.[what];
    if (!r) return;
    await actor.update({ [`system.resources.${what}`]: { min: -12, max: num(r.max), value: Math.max(-12, num(r.value) + step) } });
  }

  /**
   * Adds this foe's award to the party pool; only a GM moves the pool.
   * @this {FoeSheet}
   */
  static async #onAward() {
    if (!game.user?.isGM) return;
    const award = num(/** @type {any} */ (this.document).getFlag(MODULE_ID, FOE)?.award);
    const now = Number(game.settings?.get(MODULE_ID, "partyPool") ?? 0);
    await game.settings?.set(MODULE_ID, "partyPool", now + award);
  }

  /** @this {FoeSheet} */
  static async #onPortrait() {
    if (!this.isEditable) return;
    const actor = /** @type {any} */ (this.document);
    const FP = foundry.applications.apps.FilePicker.implementation;
    await new FP({ type: "image", current: actor.img, callback: (/** @type {string} */ path) => actor.update({ img: path }) }).browse();
  }
}
