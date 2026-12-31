/**
 * Iconic gear a hero is made with that does something: a signature weapon or
 * suit of armor of the player's own, and the examples of the imported books
 * that cost nothing. The size sets a weapon's Damage Modifier (core p. 132),
 * a printed kind sets armor's numbers (core p. 136): the rest is the GM's.
 */
import { ABILITIES, defaultRole } from "./abilities.mjs";
import { ABILITY_ITEM, copyOf } from "./ability-item.mjs";
import { ask, field } from "./ask.mjs";
import { boardHead } from "./board-parts.mjs";
import { MODULE_ID } from "./pack.mjs";
import { isOpen, lockHtml } from "../locks.mjs";
import { int } from "../numbers.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable, paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { isWorn, placesOf } from "../rules/worn.mjs";
import { esc, textOf, words } from "../text.mjs";
import { signed } from "./how-math.mjs";

const t = words("Signature");
const locks = words("Lock.Why");

/** The sizes the book gives a weapon of one's own, each with the rule that holds its number. */
const SIZES = /** @type {const} */ ({ small: "weaponSmall", medium: "weaponMedium", large: "weaponLarge" });
/** The category of what is worn. */
const WORN = "protective";
/** The categories whose blank cost means free; anywhere else it means the book does not say. */
const FREE = new Set(["general", WORN]);

/** @typedef {{name: string, uuid: string, doc: any}} Found an item, or its line in a compendium's index */

/**
 * What an item gives in a word or two, as "Damage +1" or "Armor 2"; "" for one that gives no number.
 * @param {any} item it, or its line in a compendium's index
 */
export function effectOf(item) {
  if (item?.type === ABILITY_ITEM) return item.system?.kind === "attack" ? t("Damage", { n: signed(int(item.system.damage?.modifier)) }) : "";
  if (item?.type !== "equipment") return "";
  const { armor, grit } = item.system?.fields ?? {};
  return [int(armor) > 0 ? t("Armor", { n: int(armor) }) : "", int(grit) > 0 ? t("Grit", { n: int(grit) }) : ""].filter(Boolean).join(", ");
}

/** Whether a price says that a thing is free: none, or nothing but a zero. */
const isFree = (/** @type {unknown} */ price) => /^0?$/u.test(textOf(price).trim());

/** Whether an item is an example a new hero may simply have. */
export const isExample = (/** @type {any} */ i) => (i?.type === ABILITY_ITEM ? i.system?.kind === "attack" && isFree(i.system.price) : i?.type === "equipment" && FREE.has(String(i.system?.categoryId)) && isFree(i.system.fields?.cost));

/** Whether an item is a kind of armor to make one's own from. */
export const isArmor = (/** @type {any} */ i) => i?.type === "equipment" && i.system?.categoryId === WORN && int(i.system.fields?.armor) > 0 && !isFree(i.system.fields.cost);

/** The heading an example stands under in the list. */
export function shelfOf(/** @type {any} */ i) {
  if (i.type === ABILITY_ITEM) return t("Weapons");
  return t(i.system?.categoryId === WORN ? "Armors" : "Others");
}

const group = (/** @type {string} */ label, /** @type {string} */ control) => `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${control}</div></div>`;
const option = (/** @type {string|number} */ value, /** @type {string} */ name, on = false) => `<option value="${esc(String(value))}" ${on ? "selected" : ""}>${esc(name)}</option>`;
const number = (/** @type {string} */ name, /** @type {number} */ value, least = "") => `<input type="number" step="1" ${least} name="${name}" value="${value}" aria-label="${esc(t(name))}">`;

/** The board's title bar and its first line. */
const head = (/** @type {string} */ what, /** @type {any} */ hero) => boardHead({ name: t(what), who: String(hero.name), color: paletteColor("iconic"), icon: paletteIcon("iconic") }) + field(t("name"), "name", "", { type: "text", required: "", autofocus: "" });

/** Keeps locked numbers at what a pick gives, until the GM has unlocked them. */
function follows(/** @type {string} */ pick, /** @type {(value: string) => Record<string, number>} */ given) {
  return (/** @type {HTMLFormElement} */ form) => {
    const from = /** @type {HTMLSelectElement|null} */ (form.querySelector(`select[name="${pick}"]`));
    from?.addEventListener("change", () => {
      for (const [name, n] of Object.entries(given(from.value))) {
        const el = /** @type {HTMLInputElement|null} */ (form.querySelector(`[name="${name}"]`));
        if (!el) continue;
        el.dataset.back = String(n);
        if (!isOpen(el.closest("[data-lock]"))) el.value = String(n);
      }
    });
  };
}

/** An item of the hero's own, iconic from the start; armor is on at once, unless something is in its place. */
function keep(/** @type {any} */ hero, /** @type {any} */ data) {
  const places = placesOf(data);
  const worn = data.type === "equipment" && int(data.system.fields?.armor) > 0 && ![...hero.items].some((i) => isWorn(i) && placesOf(i).some((p) => places.includes(p)));
  return hero.createEmbeddedDocuments("Item", [{ ...data, flags: { ...data.flags, [MODULE_ID]: { ...data.flags?.[MODULE_ID], iconic: true, ...(worn ? { worn } : {}) } } }]);
}

/**
 * Asks for a weapon of the hero's own and adds it.
 * @param {any} hero
 */
export async function signatureWeapon(hero) {
  const rules = rulesValues();
  const modifier = (/** @type {string} */ size) => int(rules[SIZES[/** @type {keyof typeof SIZES} */ (size)]]);
  // with no number for a size there is nothing to hold the modifier to
  const why = Object.values(SIZES).every((key) => typeof rules[key] === "number") ? locks("size") : "";
  const sizes = Object.keys(SIZES);
  const bands = getTable("ranges").flatMap((r, i) => (r.name ? [{ n: i + 1, name: String(r.name) }] : []));
  const combat = ABILITIES.filter((a) => a.combat);
  const got = await ask(t("Weapon"), `${head("Weapon", hero)}
${group(t("ability"), `<select name="ability">${combat.map((a) => option(a.key, a.name, a.key === "warfare")).join("")}</select>`)}
${group(t("size"), `<select name="size">${sizes.map((s) => option(s, t(`Size.${s}`))).join("")}</select>`)}
${group(t("modifier"), lockHtml(number("modifier", modifier(sizes[0])), why))}
${bands.length ? group(t("ranges"), `<select name="ranges">${bands.map((b) => option(b.n, b.name)).join("")}</select>`) : ""}
${group(t("tags"), lockHtml(`<input type="text" name="tags" value="" aria-label="${esc(t("tags"))}">`, locks("tags")))}
<p class="notes">SotS p. 132</p>`, t("Add"), {}, { cls: "sots-signature", follow: follows("size", (size) => ({ modifier: modifier(size) })) });
  if (!got?.name?.trim()) return;
  const { hurts, dodgeable } = defaultRole(got.ability ?? "");
  // a locked field is not in the form: its size still says it
  const system = { kind: "attack", ability: got.ability, size: t(`Size.${got.size}`), damage: { modifier: int(got.modifier ?? modifier(got.size ?? "")), fixed: 0 }, tracks: hurts, dodgeable, ranges: got.ranges ? [int(got.ranges)] : [], tags: (got.tags ?? "").split(",").map((x) => x.trim()).filter(Boolean) };
  await keep(hero, { type: ABILITY_ITEM, name: got.name.trim(), system });
}

/**
 * Asks for armor of the hero's own, of one of the books' kinds, and adds it.
 * @param {any} hero
 * @param {Found[]} kinds
 */
export async function signatureArmor(hero, kinds) {
  const numbers = (/** @type {string} */ uuid) => {
    const fields = kinds.find((k) => k.uuid === uuid)?.doc.system.fields;
    return { armor: int(fields?.armor), swim: int(fields?.swim) };
  };
  const [first] = kinds;
  const now = numbers(kinds.length ? first.uuid : "");
  const why = kinds.length ? locks("kind") : "";
  const got = await ask(t("Suit"), `${head("Suit", hero)}
${kinds.length ? group(t("kind"), `<select name="kind">${kinds.map((k) => option(k.uuid, k.name)).join("")}</select>`) : ""}
${group(t("armor"), lockHtml(number("armor", now.armor, 'min="0"'), why))}
${group(t("swim"), lockHtml(number("swim", now.swim, 'min="0"'), why))}
<p class="notes">SotS p. 136</p>`, t("Add"), {}, { cls: "sots-signature", follow: follows("kind", numbers) });
  if (!got?.name?.trim()) return;
  const given = numbers(got.kind ?? "");
  const from = got.kind ? /** @type {any} */ (await foundry.utils.fromUuid(got.kind)) : null;
  const fields = { ...from?.system.fields, cost: "", armor: int(got.armor ?? given.armor), swim: int(got.swim ?? given.swim) };
  await keep(hero, { type: "equipment", name: got.name.trim(), ...(from ? { img: from.img } : {}), system: { categoryId: WORN, fields, notes: String(from?.system.notes ?? "") } });
}

/**
 * Adds a copy of an example to the hero.
 * @param {any} hero
 * @param {string} uuid
 */
export async function takeExample(hero, uuid) {
  const from = /** @type {any} */ (await foundry.utils.fromUuid(uuid));
  if (!from) return;
  if (from.type === ABILITY_ITEM) {
    await keep(hero, copyOf(from));
    return;
  }
  const { name, type, img, system, flags } = from.toObject();
  await keep(hero, { name, type, img, system, flags: { ...flags, [MODULE_ID]: { ...flags?.[MODULE_ID], source: from.uuid } } });
}
