/**
 * True names. A hero who learns their own may be called by it once an
 * adventure; one who knows another's finds them easier to hurt by Sorcery
 * (field.mjs). The names stand on the sheets of whoever bears or knows them,
 * typed by hand, and the GM keeps a foe's.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { askClaim, refill } from "./refresh.mjs";
import { rulesValues } from "./rules.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Names.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.max(0, Math.trunc(Number(v) || 0));

/** @param {any} actor */
export function namesOf(actor) {
  const n = actor?.getFlag(MODULE_ID, "names") ?? {};
  return { own: String(n.own ?? ""), told: String(n.told ?? ""), known: String(n.known ?? ""), used: Boolean(n.used), tokens: int(n.tokens) };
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
  const tokens = int(rulesValues().trueNameTokens);
  if (!names.own || names.used || !actor.isOwner) return;
  const what = String(
    (await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
      window: { title: t("CallTitle", { name: actor.name }) },
      classes: ["sots-extras", "sots-roll-dialog"],
      content: `<div class="form-group"><label>${esc(t("For"))}</label><select name="what">${["tokens", "shape", "mind"].map((k) => `<option value="${k}">${esc(t(`Gives.${k}`, { n: tokens }))}</option>`).join("")}</select></div>`,
      ok: { label: t("Call"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.what.value },
      rejectClose: false,
    }))) ?? "",
  );
  if (!what) return;
  await actor.setFlag(MODULE_ID, "names", { used: true, ...(what === "tokens" ? { tokens: names.tokens + tokens } : {}) });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-refresh-card"><p>${esc(t(`Did.${what}`, { name: actor.name, n: tokens }))}</p></div>`,
  }));
}

/**
 * Refills a General pool from the tokens a hero's own name gave.
 * @param {any} actor
 */
export async function claimOwn(actor) {
  const { tokens } = namesOf(actor);
  if (!tokens || !actor.isOwner) return;
  const got = await askClaim(actor, t("Own"), tokens);
  const ability = got ? actor.items.find((/** @type {any} */ i) => i.uuid === got.item) : null;
  if (!got || !ability) return;
  const { take, points } = await refill(ability, Math.min(got.n, tokens));
  if (!take) return;
  await actor.setFlag(MODULE_ID, "names", { tokens: tokens - take });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-refresh-card"><p>${esc(game.i18n?.format("SOTS-EXTRAS.Refresh.Claimed", { name: actor.name, n: String(take), pool: t("Own"), ability: ability.name, points: String(points) }) ?? "")}</p></div>`,
  }));
}
