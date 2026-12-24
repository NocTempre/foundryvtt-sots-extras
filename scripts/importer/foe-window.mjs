/**
 * A foe pasted from the foe builder on the web: its text read, each value
 * shown to check and type over, and a foe of the world's own made of it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { ability } from "../sheet/abilities.mjs";
import { attackItems, specialItems } from "../sheet/ability-item.mjs";
import { listOf, words } from "../text.mjs";
import { foeFields } from "./foe.mjs";
import { foeIn } from "./foe-text.mjs";
import { labelOf } from "./keep.mjs";
import { PasteApp } from "./paste-app.mjs";

/** @typedef {ReturnType<typeof foeFields>} Fields */

const t = words("WebTools");
const WIDTH = 560;
const POOLS = `flags.${MODULE_ID}.foe.pools`;
const LONG = 18;

const signed = (/** @type {number} */ n) => (n < 0 ? String(n) : `+${n}`);
/** The track a field says the size of, as a foe starts with it full; blank for any other field. */
const sizeOf = (/** @type {string} */ key) => /^(?<track>system\.resources\.\w+)\.max$/u.exec(key)?.groups?.track ?? "";
/** What follows from another field, or is always the same, is not asked. */
const asked = (/** @type {[string, unknown]} */ [key, value]) => (typeof value === "boolean" ? value : typeof value !== "object" && !["min", "value"].includes(key.split(".").at(-1) ?? ""));

/** The order a stat block has: who it is, its Health, its Morale, then the rest; its notes last. */
const ORDER = ["name", "tagline", "health", "hitthreshold", "armor", "morale", "moralethreshold", "grit"];
const placeOf = (/** @type {string} */ key) => {
  if (key === "system.notes") return ORDER.length + 1;
  const parts = key.toLowerCase().split(".");
  const at = ORDER.findIndex((x) => parts.includes(x));
  return at < 0 ? ORDER.length : at;
};

/** A foe pasted, checked and made. */
export class FoeTextApp extends PasteApp {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: `${MODULE_ID}-foe-text`,
    classes: ["sots-extras", "sots-frame", "sots-official", "sots-foe-text"],
    window: { title: "SOTS-EXTRAS.WebTools.Bring.foe", icon: "fa-solid fa-skull", resizable: true },
    position: { width: WIDTH, height: "auto" },
    actions: { another: FoeTextApp.#onAnother, make: FoeTextApp.#onMake },
  });

  static PARTS = { body: { template: `modules/${MODULE_ID}/templates/foe-text.hbs`, scrollable: [".sots-foe-text-fields"] } };

  /** @type {Fields|null} */
  #foe = null;
  /** @type {{of: "pools"|"attacks"|"specials", at: number, on: boolean, text: string}[]} */
  #parts = [];
  #busy = false;

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const foe = this.#foe;
    return {
      ...await super._prepareContext(options),
      foe: foe && {
        fields: Object.entries(foe.update).filter(asked).sort(([a], [b]) => placeOf(a) - placeOf(b)).map(([key, value]) => ({ key, value, label: labelOf(key), flag: value === true, number: typeof value === "number", long: typeof value === "string" && value.length > LONG })),
        parts: this.#parts.map((p, i) => ({ ...p, i })),
        misses: foe.misses.length ? t("Missed", { list: listOf(foe.misses.map(labelOf)) }) : "",
      },
    };
  }

  /**
   * Takes what was pasted, ticked or typed; only a paste draws the window anew.
   * @override
   */
  changed(/** @type {HTMLInputElement} */ field) {
    if (field.name === "pasted") this.#read(field.value);
    else if (field.dataset.part) this.#parts[Number(field.dataset.part)].on = field.checked;
    else if (this.#foe && field.dataset.field) this.#set(this.#foe, field.dataset.field, field);
  }

  #set(/** @type {Fields} */ foe, /** @type {string} */ key, /** @type {HTMLInputElement} */ field) {
    if (field.type === "number" && !Number.isInteger(field.valueAsNumber)) return;
    const value = { checkbox: field.checked, number: field.valueAsNumber }[field.type] ?? field.value;
    foe.update[key] = value;
    const track = sizeOf(key);
    if (track) foe.update[`${track}.value`] = value;
  }

  #read(/** @type {string} */ text) {
    if (!text.trim()) return;
    const foe = foeIn(text);
    if (!foe) {
      ui.notifications?.warn(t("NoFoe"));
      return;
    }
    const fields = foeFields(foe);
    this.#foe = fields;
    this.#parts = [
      ...fields.attacks.map((a, at) => ({ of: /** @type {const} */ ("attacks"), at, on: true, text: t(a.fixed ? "AttackFixed" : "Attack", { name: ability(a.ability)?.name ?? a.ability, bonus: signed(a.bonus), n: a.fixed || signed(a.modifier) }) + (a.note ? `: ${a.note}` : "") })),
      ...foe.pools.map((p, at) => ({ of: /** @type {const} */ ("pools"), at, on: true, text: `${p.name} ${p.n}` })),
      ...fields.specials.map((s, at) => ({ of: /** @type {const} */ ("specials"), at, on: true, text: s.name + (s.cost ? ` (${s.cost})` : "") + (s.note ? `: ${s.note}` : "") })),
    ];
    void this.render();
  }

  /** @this {FoeTextApp} */
  static async #onAnother() {
    this.#foe = null;
    await this.render();
  }

  /** @this {FoeTextApp} */
  static async #onMake() {
    const foe = this.#foe;
    if (!foe || this.#busy) return;
    this.#busy = true;
    const kept = (/** @type {string} */ of) => (/** @type {unknown} */ _row, /** @type {number} */ at) => this.#parts.some((p) => p.of === of && p.at === at && p.on);
    const pools = /** @type {{id: string}[]} */ (foe.update[POOLS]).filter(kept("pools"));
    const specials = foe.specials.filter(kept("specials")).map((s) => ({ ...s, pool: pools.some((p) => p.id === s.pool) ? s.pool : "" }));
    const items = [...await specialItems(specials, "", ""), ...await attackItems(foe.attacks.filter(kept("attacks")))];
    const data = foundry.utils.expandObject({ ...foe.update, name: String(foe.update.name).trim() || t("NewFoe"), [POOLS]: pools });
    const actor = /** @type {any} */ (await foundry.documents.Actor.create(/** @type {any} */ ({ ...data, type: "npc", items })));
    await this.close();
    await actor?.sheet.render({ force: true });
  }
}
