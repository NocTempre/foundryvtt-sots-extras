/**
 * Healing from the sheet: Bind Wounds restores Health and Sway restores
 * Morale, more to another than to oneself, less in the second band (the
 * amounts in heal-math.mjs, the values in the rules). The healer spends the
 * points; the patient's track rises to no more than its rating. A patient the
 * healer's player does not own is healed through the GM (relay.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey, roleOf } from "../sheet/abilities.mjs";
import { rulesValues } from "./rules.mjs";
import { heroBands } from "./band-watch.mjs";
import { healAmount } from "./heal-math.mjs";
import { onRelay, relay } from "../relay.mjs";

const { DialogV2 } = foundry.applications.api;
const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Heal.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/** The Investigative ability whose point heals each track at the full rate. */
const FULL = { health: "leechcraft", morale: "trustworthy" };

/**
 * The track an ability heals, while the healing values are set.
 * @param {any} item
 * @returns {"health"|"morale"|null}
 */
export function healsTrack(item) {
  const rules = rulesValues();
  if (typeof rules.healOther !== "number" || typeof rules.healSelf !== "number") return null;
  return roleOf(item, MODULE_ID).heals || null;
}

/**
 * The patient's track: a hero's track item, else a foe's resource.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
function trackOf(actor, track) {
  const item = actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);
  return item ? { value: num(item.system.pool), max: num(item.system.rating), write: (/** @type {number} */ v) => item.update({ "system.pool": v }) } : { value: num(actor?.system?.resources?.[track]?.value), max: num(actor?.system?.resources?.[track]?.max), write: (/** @type {number} */ v) => actor.update({ [`system.resources.${track}.value`]: v }) };
}

/**
 * Raises the patient's track, no higher than its rating, and says so.
 * @param {any} healer
 * @param {any} patient
 * @param {"health"|"morale"} track
 * @param {number} n
 */
async function restore(healer, patient, track, n) {
  const now = trackOf(patient, track);
  const next = Math.min(Math.max(now.max, now.value), now.value + n);
  await now.write(next);
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: healer }),
    content: `<div class="sots-extras sots-heal-card"><p>${esc(t("Done", { healer: healer.name, patient: patient.name, n: next - now.value, track: t(track) }))}</p></div>`,
  }));
}

/**
 * Asks whom to heal and with how many points, then heals.
 * @param {any} item Bind Wounds or Sway
 */
export async function healWith(item) {
  const track = healsTrack(item);
  const healer = item?.parent;
  const pool = num(item?.system?.pool);
  if (!track || !healer) return;
  if (pool < 1) {
    ui.notifications?.info(t("Empty", { name: item.name }));
    return;
  }
  // the healer, and whoever the user targets
  const patients = [{ uuid: healer.uuid, name: healer.name }, ...[...(game.user?.targets ?? [])].map((/** @type {any} */ tok) => ({ uuid: tok.actor?.uuid, name: tok.name || tok.actor?.name })).filter((p) => p.uuid && p.uuid !== healer.uuid)];
  // a point of the right Investigative ability heals the badly hurt at the full rate
  const cost = num(rulesValues().healFull);
  const inSecond = (/** @type {any} */ p) => heroBands(/** @type {any} */ (foundry.utils.fromUuidSync(String(p.uuid)))).find((b) => b.track === track)?.band === 2;
  const skill = cost > 0 && patients.some(inSecond) ? healer.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && abilityKey(i, MODULE_ID) === FULL[track] && num(i.system.pool) >= cost) : null;
  const got = /** @type {any} */ (await DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title", { name: item.name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("Patient"))}</label><select name="patient">${patients.map((p) => `<option value="${esc(p.uuid)}">${esc(p.name)}</option>`).join("")}</select></div>
<div class="form-group"><label>${esc(t("Points"))}</label><input name="points" type="number" min="1" max="${pool}" step="1" value="1"></div>${skill ? `<div class="form-group"><label>${esc(t("Full", { name: skill.name, n: cost }))}</label><input type="checkbox" name="full"></div>` : ""}`,
    ok: { label: t("Heal"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    rejectClose: false,
  })));
  if (!got) return;
  const patient = /** @type {any} */ (foundry.utils.fromUuidSync(String(got.patient)));
  const points = Math.max(0, Math.min(pool, num(got.points)));
  if (!patient || !points) return;
  const self = patient.uuid === healer.uuid;
  // only Bind Wounds' Talent heals the healer at the full rate
  const rank = rulesValues().talentRank;
  const talent = track === "health" && typeof rank === "number" && num(item.system.rating) >= rank;
  const full = Boolean(skill && got.full && inSecond(patient));
  const band = full ? 0 : heroBands(patient).find((b) => b.track === track)?.band ?? 0;
  const now = trackOf(patient, track);
  const n = Math.min(healAmount({ points, self, talent, band }, rulesValues()), Math.max(0, now.max - now.value));
  // points that would restore nothing stay unspent
  if (n <= 0) {
    ui.notifications?.info(t("Nothing", { name: patient.name }));
    return;
  }
  await item.update({ "system.pool": pool - points });
  if (full) await skill.system.spendAbility(cost);
  if (patient.isOwner) await restore(healer, patient, track, n);
  else await relay("heal", { healer: healer.uuid, patient: patient.uuid, track, n, points });
}

export function registerHealing() {
  // the GM heals a patient the healer's player does not own, no more than the points could
  onRelay("heal", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const user = game.users?.get(userId);
    const healer = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.healer)));
    const patient = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.patient)));
    const track = data?.track === "morale" ? "morale" : "health";
    const most = num(data?.points) * num(rulesValues().healOther);
    if (!user || !healer || !patient || !healer.testUserPermission(user, "OWNER")) return;
    return restore(healer, patient, track, Math.max(0, Math.min(most, num(data?.n))));
  });
}
