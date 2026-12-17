/**
 * The rules values the automations read: the numbers in a book's rules,
 * imported from the user's own copy or typed by hand, never shipped
 * (docs/IP.md). Each automation runs only while the values it reads are set.
 * The table's schema is in schema.mjs; what each value means is in the lang
 * file, in our own words.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { RULES } from "./schema.mjs";

export { RULES };

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The world setting holding the values, by key. */
export const RULES_SETTING = "rules";


const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Rules.${key}`, data) ?? key;

const stored = () => /** @type {any} */ (game.settings)?.get(MODULE_ID, RULES_SETTING) ?? {};

/** @returns {Record<string, number>} the numbers set, by key */
export function rulesValues() {
  const all = stored();
  /** @type {Record<string, number>} */
  const out = {};
  for (const { key, text } of RULES) if (!text && typeof all[key] === "number" && Number.isFinite(all[key])) out[key] = all[key];
  return out;
}

/** @returns {Record<string, string>} the names set, by key */
export function rulesNames() {
  const all = stored();
  /** @type {Record<string, string>} */
  const out = {};
  for (const { key, text } of RULES) if (text && typeof all[key] === "string" && all[key]) out[key] = all[key];
  return out;
}

/**
 * The values an automation needs, or null while any is unset: the automation is off.
 * @template {string} K
 * @param {K[]} keys
 * @returns {Record<K, number>|null}
 */
export function needs(keys) {
  const values = rulesValues();
  return keys.every((k) => k in values) ? /** @type {Record<K, number>} */ (values) : null;
}

/**
 * Merges values into the table; null or blank clears one.
 * @param {Record<string, number|string|null>} values
 */
export async function setRules(values) {
  /** @type {Record<string, number|string>} */
  const next = { ...rulesValues(), ...rulesNames() };
  for (const [k, v] of Object.entries(values)) {
    const rule = RULES.find((r) => r.key === k);
    if (!rule) continue;
    const ok = rule.text ? typeof v === "string" && v.trim() !== "" : typeof v === "number" && Number.isFinite(v);
    if (ok) next[k] = rule.text ? String(v).trim() : /** @type {number} */ (v);
    else delete next[k];
  }
  await /** @type {any} */ (game.settings)?.set(MODULE_ID, RULES_SETTING, next);
}

/** The table as a form: each value, what it does, its page; blank turns its automation off. */
export class RulesApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-rules",
    tag: "form",
    classes: ["sots-extras", "sots-rules"],
    window: { title: "SOTS-EXTRAS.Rules.Title", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: RulesApp.#onSubmit, closeOnSubmit: true },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/rules.hbs` } };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    /** @type {Record<string, number|string>} */
    const values = { ...rulesValues(), ...rulesNames() };
    /** @type {Record<string, any[]>} */
    const groups = {};
    // the book's own terms in the labels once imported (owner, 2026-12-17), plain words until then
    const named = (/** @type {string} */ key, /** @type {string} */ plain) => String(values[key] ?? "").trim() || t(`Plain.${plain}`);
    const terms = (/** @type {string} */ track) => ({
      band1: named(`${track}Band1`, "band1"),
      band2: named(`${track}Band2`, "band2"),
      band3: named(`${track}Band3`, "band3"),
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`level${n}`, named(`level${n}Name`, `level${n}`)])),
    });
    const formatted = (/** @type {string} */ key) => game.i18n?.format(`SOTS-EXTRAS.Rules.Value.${key}`, terms(key.startsWith("morale") ? "morale" : "health")) ?? key;
    for (const r of RULES) (groups[r.group] ??= []).push({ key: r.key, page: r.page, text: Boolean(r.text), label: formatted(r.key), value: values[r.key] ?? "" });
    return Object.assign(context, { groups: Object.entries(groups).map(([g, rows]) => ({ title: t(`Group.${g}`), rows })) });
  }

  /**
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} _form
   * @param {any} data
   */
  static async #onSubmit(_event, _form, data) {
    /** @type {Record<string, number|string|null>} */
    const values = {};
    for (const { key, text } of RULES) {
      const raw = String(data.object[key] ?? "").trim();
      values[key] = raw === "" ? null : text ? raw : Math.trunc(Number(raw));
    }
    await setRules(values);
  }
}

export function registerRules() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, RULES_SETTING, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
    game.settings?.registerMenu(MODULE_ID, "rules", {
      name: "SOTS-EXTRAS.Rules.Title",
      label: "SOTS-EXTRAS.Rules.Open",
      hint: "SOTS-EXTRAS.Rules.Hint",
      icon: "fa-solid fa-scale-balanced",
      type: /** @type {any} */ (RulesApp),
      restricted: true,
    });
  });
}
