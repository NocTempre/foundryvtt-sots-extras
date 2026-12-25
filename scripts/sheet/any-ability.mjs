/**
 * The window's own choice of which of a hero's abilities it is for.
 */
import { MODULE_ID } from "./pack.mjs";
import { roleOf } from "./abilities.mjs";
import { switchField } from "./board-parts.mjs";
import { fight } from "../rules/field.mjs";
import { esc, words } from "../text.mjs";

const t = words("Roll");

/**
 * The window's own choice of which ability it is for. A change closes it and opens the one for the new choice.
 * @typedef {{items: any[], attack?: boolean, open: (id: string, attack: boolean) => void}} Any attack: whether a General ability is used as the attack
 */

/** @type {("health"|"morale")[]} */
export const EITHER = ["health", "morale"];

/**
 * An ability's part in the rules, or the one it is given for this roll: any General ability may be the attack (core p. 39).
 * @param {any} item
 * @param {Any} [any]
 */
export const roleFor = (item, any) => (any ? { ...roleOf(item, MODULE_ID), choose: false, hurts: any.attack ? EITHER : [] } : roleOf(item, MODULE_ID));

/**
 * @param {any} item the ability the window is open for
 * @param {Any} [any]
 */
export const anyFields = (item, any) =>
  any
    ? `<div class="form-group"><label>${esc(t("Any.Ability"))}</label><select name="anyAbility">${any.items.map((i) => `<option value="${esc(i.id)}" ${i === item ? "selected" : ""}>${esc(t("Any.Left", { name: i.name, n: Math.max(0, Number(i.system.pool) || 0) }))}</option>`).join("")}</select></div>${
      any.attack === undefined || !fight() ? "" : switchField(t("Any.For"), "anyUse", [{ id: "attack", label: t("Any.Attack") }, { id: "test", label: t("Any.Test") }], any.attack ? "attack" : "test")}`
    : "";

/**
 * @param {HTMLFormElement} form
 * @param {Any} any
 */
export function followAny(form, any) {
  form.addEventListener("change", (event) => {
    const { name } = /** @type {HTMLSelectElement} */ (event.target);
    if (name !== "anyAbility" && name !== "anyUse") return;
    const got = new FormData(form);
    const closed = foundry.applications.instances.get(String(form.closest(".application")?.id))?.close();
    void Promise.resolve(closed).then(() => {
      any.open(/** @type {string} */ (got.get("anyAbility")), got.get("anyUse") === "attack");
    });
  });
}
