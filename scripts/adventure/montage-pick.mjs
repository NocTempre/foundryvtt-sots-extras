/**
 * The pick list of a montage's kind, the same one on a scene, on a beat and in
 * their settings: Off first, the montage table's kinds, and Custom last.
 */
import { CUSTOM, OFF } from "../pick-math.mjs";
import { esc, words } from "../text.mjs";
import { getTable } from "../rules/table-store.mjs";
import montage from "../rules/tables/montage.mjs";

const t = words("Montage");
const tPick = words("Pick");
const tRules = words("Rules");

/**
 * What may be picked; a kind the table does not have stays, and says so.
 * @param {string} now the kind picked
 * @param {string} [whole] a beat's scene's kind, which the beat goes by with none of its own
 * @returns {{value: string, label: string, on: boolean}[]}
 */
export function montageKinds(now, whole = "") {
  const kinds = getTable("montage").filter((r) => r.key).map((r) => ({ value: String(r.key), label: String(r.name || r.key) }));
  const lost = now && now !== CUSTOM && kinds.every((k) => k.value !== now) ? [{ value: now, label: t("Unknown") }] : [];
  const off = whole ? t("AsScene", { name: String(montageKinds(whole).find((k) => k.on)?.label) }) : tPick("Off");
  return [{ value: OFF, label: off }, ...kinds, ...lost, { value: CUSTOM, label: tPick("Custom") }].map((k) => ({ ...k, on: k.value === now }));
}

/** Who may tell a part. */
export const partWho = (/** @type {string} */ now) => montage.choices.who.map((value) => ({ value, label: tRules(`Choice.${value}`), on: value === now }));

/**
 * The pick list as HTML.
 * @param {string} name the form name
 * @param {string} now
 * @param {string} [whole] a beat's scene's kind
 */
export const montageSelect = (name, now, whole = "") => `<select name="${esc(name)}" aria-label="${esc(t("Kind"))}">${montageKinds(now, whole).map((k) => `<option value="${esc(k.value)}" ${k.on ? "selected" : ""}>${esc(k.label)}</option>`).join("")}</select>`;
