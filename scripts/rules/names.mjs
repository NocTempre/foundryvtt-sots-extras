/**
 * True names. A hero who learns their own may be called by it once an
 * adventure; one who knows another's finds them easier to hurt by Sorcery
 * (field.mjs). The names stand on the sheets of whoever bears or knows them,
 * typed by hand, and the GM keeps a foe's.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { swap } from "./effects.mjs";
import { rulesValues } from "./rules.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { postCard } from "../chat.mjs";

const t = words("Names");

/** @param {any} actor */
export function namesOf(actor) {
  const n = actor?.getFlag(MODULE_ID, "names") ?? {};
  return { own: String(n.own ?? ""), told: String(n.told ?? ""), known: String(n.known ?? ""), used: Boolean(n.used), tokens: whole(n.tokens) };
}

/**
 * The box a sheet shows its owner: once the rules have true names, or the sheet holds one.
 * @param {any} actor
 */
export function namesView(actor) {
  if (!actor?.isOwner) return null;
  const rules = rulesValues();
  const names = namesOf(actor);
  if (!rules.trueNameTokens && !rules.trueNameEase && !names.own && !names.known) return null;
  return { ...names, calls: Boolean(names.own && rules.trueNameTokens) };
}

/**
 * Calls on a hero's true name, for the one thing its player picks.
 * @param {any} actor
 */
export async function callName(actor) {
  const names = namesOf(actor);
  const tokens = whole(rulesValues().trueNameTokens);
  if (!names.own || names.used || !actor.isOwner) return;
  const what = String(
    (await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
      window: { title: t("CallTitle", { name: actor.name }) },
      classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
      content: `${boardHead({ name: t("CallTitle", { name: actor.name }), color: paletteColor("ancestry"), icon: paletteIcon("ancestry") })}<div class="form-group"><label>${esc(t("For"))}</label><select name="what">${["tokens", "shape", "mind"].map((k) => `<option value="${k}">${esc(t(`Gives.${k}`, { n: tokens }))}</option>`).join("")}</select></div>`,
      ok: { label: t("Call"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.what.value },
      rejectClose: false,
    }))) ?? "",
  );
  if (!what) return;
  await actor.setFlag(MODULE_ID, "names", { used: true, ...(what === "tokens" ? { tokens: names.tokens + tokens } : {}) });
  // what the module keeps of a mind not their own is that they are possessed
  if (what === "mind") await swap(actor, ["possessed"]);
  await postCard(actor, `<p>${esc(t(`Did.${what}`, { name: actor.name, n: tokens }))}</p>`, { kind: "refresh" });
}
