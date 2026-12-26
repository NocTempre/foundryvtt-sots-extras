/**
 * Healing from the sheet: Bind Wounds restores Health and Sway restores
 * Morale, more to another than to oneself, less in the second band (the
 * amounts in heal-math.mjs, the values in the rules), and the dialog shows how
 * it comes to that, to type over. A point of Leechcraft or Trustworthy heals
 * by itself too, from the window it is spent in. The healer spends the points; the patient's
 * track rises to no more than its rating, and the line in the chat can be undone. A patient the
 * healer's player does not own is healed through the GM (relay.mjs).
 */
import { heroes } from "../dashboard/table-heroes.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { optionOn } from "./options.mjs";
import { payerOf, waysOf } from "./ranks.mjs";
import { rulesValues } from "./rules.mjs";
import { heroBands } from "./band-watch.mjs";
import { boardHead, pointsRow, stackField } from "../sheet/board-parts.mjs";
import { drawStack } from "../sheet/stack.mjs";
import { paletteColor } from "./table-store.mjs";
import { groupOf } from "../sheet/ability-groups.mjs";
import { healWorking } from "./heal-math.mjs";
import { isSuffocating } from "./hazards.mjs";
import { hallChange, hallNote, isHallChange, payWith, poolWith } from "./sanctum.mjs";
import { partyActor } from "../party.mjs";
import { change, pendUndo, tell } from "./undo.mjs";
import { nowOf } from "./effects.mjs";
import { onRelay, relay } from "../relay.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const { DialogV2 } = foundry.applications.api;
const t = words("Heal");

/** The Investigative ability whose point heals each track at the full rate. */
const FULL = { health: "leechcraft", morale: "trustworthy" };

/**
 * The track an Investigative point heals by itself, while the values for it are set.
 * @param {string} key of the ability it is spent as
 * @returns {"health"|"morale"|null}
 */
export function pointHeals(key) {
  const rules = rulesValues();
  if (typeof rules.spendHeal !== "number" || typeof rules.spendHealLow !== "number") return null;
  if (key === FULL.health) return "health";
  return key === FULL.morale ? "morale" : null;
}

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
 * The patient's track: a hero's track item, else a foe's resource; `doc` and
 * `path` say where its value is kept.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
function trackOf(actor, track) {
  const item = actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);
  return item ? { value: int(item.system.pool), max: int(item.system.rating), doc: item, path: "system.pool" } : { value: int(actor?.system?.resources?.[track]?.value), max: int(actor?.system?.resources?.[track]?.max), doc: actor, path: `system.resources.${track}.value` };
}

/**
 * Raises the patient's track, no higher than its rating, and says so.
 * @param {any} healer
 * @param {any} patient
 * @param {"health"|"morale"} track
 * @param {number} n
 * @param {{spent: import("./undo.mjs").Change[], working: string}} how the points the healer paid, and how it came to that
 */
async function restore(healer, patient, track, n, { spent, working }) {
  const now = trackOf(patient, track);
  const next = Math.min(Math.max(now.max, now.value), now.value + n);
  const healed = await change(now.doc, { [now.path]: next });
  await tell(healer, `<p>${esc(t("Done", { healer: healer.name, patient: patient.name, n: next - now.value, track: t(track) }))}</p>${working ? `<p>${esc(working)}</p>` : ""}`, { changes: [...spent, ...healed] });
}

/**
 * One use of Sway, its points split among whoever listens (core p. 83): a line for each, with what it restores to type over.
 * @param {any} item
 * @param {{uuid: string, name: string}[]} patients
 * @param {{pool: number, skill: any, cost: number, work: (answers: {patient?: unknown, points?: unknown, full?: unknown}) => {patient: any, points: number, full: boolean, sum: {n: number}, says: string}}} by
 */
async function bolster(item, patients, { pool, skill, cost, work }) {
  const healer = item.parent;
  const { ask } = await import("../sheet/rolls.mjs");
  const lines = (/** @type {Record<string, any>} */ got) => patients.map((p, i) => ({ i, ...work({ patient: p.uuid, points: got[`points${i}`], full: got.full }) }));
  const total = (/** @type {{points: number}[]} */ rows) => rows.reduce((n, r) => n + r.points, 0);
  const got = /** @type {any} */ (await ask(
    t("Title", { name: item.name }),
    `${boardHead({ name: item.name, who: healer.name, category: groupOf(item) })}<div class="sots-bolster"><span></span><b>${esc(t("PointsEach"))}</b><b>${esc(t("Amount", { track: t("morale") }))}</b>${patients.map((p, i) => `<span>${esc(p.name)}</span><input name="points${i}" type="number" min="0" max="${pool}" step="1" value="0" aria-label="${esc(p.name)}"><input name="amount${i}" type="number" min="0" step="1" value="0" aria-label="${esc(p.name)}">`).join("")}</div>${fullBox(skill, cost)}<p class="hint sots-heal-works"></p>`,
    t("Heal"),
    {},
    { follow: (/** @type {HTMLFormElement} */ form) => {
      const typed = new Set();
      const follow = (/** @type {Event} */ event) => {
        const el = /** @type {HTMLInputElement|null} */ (event.target);
        if (el?.name.startsWith("amount")) typed.add(el.name);
        const rows = lines(Object.fromEntries(new FormData(form).entries()));
        for (const r of rows) if (!typed.has(`amount${r.i}`)) /** @type {HTMLInputElement} */ (form.elements.namedItem(`amount${r.i}`)).value = String(r.points ? r.sum.n : 0);
        const line = form.querySelector(".sots-heal-works");
        if (line) line.textContent = t("Split", { n: total(rows), pool });
      };
      form.addEventListener("input", follow);
      form.addEventListener("change", follow);
      follow(new Event("open"));
    } },
  ));
  if (!got) return;
  const rows = lines(got).filter((r) => r.patient && r.points);
  if (total(rows) > pool) {
    void ui.notifications?.warn(t("TooMany", { n: total(rows), pool }), { console: false });
    return;
  }
  /** @type {import("./undo.mjs").Change[]} */
  let once = [];
  if (rows.some((r) => r.full)) {
    once = [await payFull(skill, cost)];
  }
  for (const r of rows) {
    const typed = Math.max(0, int(got[`amount${r.i}`]));
    const now = trackOf(r.patient, "morale");
    const n = Math.min(typed, Math.max(0, now.max - now.value));
    // points that would restore nothing stay unspent
    if (n <= 0) continue;
    const spent = [...(await payWith(item, r.points)), ...once];
    once = [];
    const working = typed === r.sum.n ? r.says : `${r.says}. ${t("Typed", { n: typed })}`;
    if (r.patient.isOwner) await restore(healer, r.patient, "morale", n, { spent, working });
    else await relay("heal", { healer: healer.uuid, patient: r.patient.uuid, track: "morale", n, spent, working });
  }
}

/**
 * @typedef {{uuid: string, name: string}} Patient
 * @typedef {{patient?: unknown, points?: unknown, full?: unknown}} Answers
 * @typedef {object} Facts what is known before anyone is asked
 * @property {any} item what heals
 * @property {any} healer who heals
 * @property {"health"|"morale"} track what it heals
 * @property {boolean} byPoint whether an Investigative point heals by itself
 * @property {number} pool the points there are to spend
 * @property {Patient[]} patients whom it may heal
 * @property {boolean} choking whether the healer has no air to heal their own wounds with
 * @property {any} skill the ability whose point heals the badly hurt at the full rate, where it may
 * @property {number} cost of that
 */

/**
 * Whom it may heal: the healer, unless they have no air to heal their own wounds with, whoever the user targets, and the other heroes.
 * @param {any} healer
 * @param {boolean} choking
 * @returns {Patient[]}
 */
function patientsFor(healer, choking) {
  const all = [{ uuid: healer.uuid, name: healer.name }, ...[...(game.user?.targets ?? [])].map((/** @type {any} */ tok) => ({ uuid: tok.actor?.uuid, name: tok.name || tok.actor?.name })), ...heroes().map((/** @type {any} */ h) => ({ uuid: `Actor.${h.id}`, name: h.name }))];
  return all.filter((p, i) => p.uuid && !(choking && p.uuid === healer.uuid) && all.findIndex((o) => o.uuid === p.uuid) === i);
}

/** The band that counts for a patient's track. */
const bandOf = (/** @type {any} */ patient, /** @type {string} */ track) => heroBands(patient).find((b) => b.track === track)?.band ?? 0;

/**
 * The Investigative ability a point of which heals the badly hurt at the full rate, where one of them is and the healer has it.
 * @param {any} healer
 * @param {"health"|"morale"} track
 * @param {Patient[]} patients
 * @param {number} cost
 */
const fullPayer = (healer, track, patients, cost) => (cost > 0 && patients.some((p) => bandOf(foundry.utils.fromUuidSync(p.uuid), track) >= 2) ? payerOf(healer, FULL[track], cost) : null);

/**
 * Whether the healer's Talent heals the healer at the full rate too: Bind Wounds' alone, unless an optional rule gives it to all.
 * @param {Facts} facts
 */
function talentHeals({ item, track, byPoint }) {
  if (byPoint || track !== "health") return false;
  const rank = rulesValues().talentRank;
  return optionOn("healSame") || (!optionOn("otherTalents") && typeof rank === "number" && int(item.system.rating) >= rank);
}

/**
 * The values it heals by.
 * @param {Facts} facts
 */
function ratesFor({ healer, track, byPoint }) {
  const rules = rulesValues();
  if (!byPoint) return rules;
  // a point heals an ally at the higher rate only for someone who can heal without one
  const trained = healer.items.some((/** @type {any} */ i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).heals === track && int(i.system.rating) > 0);
  return { ...rules, healOther: trained ? rules.spendHeal : rules.spendHealLow, healSelf: rules.spendHealLow };
}

/** The words for how a sum came about: at the full rate, at the slower one, or some of each. */
const worksBy = (/** @type {{divisor: number, full: number}} */ sum) => {
  if (sum.divisor <= 1) return "Works";
  return sum.full ? "WorksBoth" : "WorksCut";
};

/**
 * What the answers come to by the rules.
 * @param {Facts} facts
 */
function workingFor(facts) {
  const { healer, track, byPoint, pool, skill } = facts;
  const talent = talentHeals(facts);
  const rates = ratesFor(facts);
  return (/** @type {Answers} */ answers) => {
    const patient = /** @type {any} */ (foundry.utils.fromUuidSync(String(answers.patient)));
    const points = Math.max(0, Math.min(pool, int(answers.points)));
    const full = Boolean(skill && answers.full && bandOf(patient, track) >= 2);
    const band = full || byPoint ? 0 : bandOf(patient, track);
    const sum = healWorking({ points, self: patient?.uuid === healer.uuid, talent, band, at: trackOf(patient, track).value }, rates);
    const says = t(worksBy(sum), { ...sum, slow: sum.points - sum.full, track: t(track) });
    // a poison that keeps wounds from closing (core p. 90; rounded down: an inference), by nothing while the value is blank
    const { healsLess, healsNone } = nowOf(patient);
    if (healsNone) return { patient, points, full, sum: { ...sum, n: 0 }, says: `${says}. ${t("PoisonNone")}` };
    const by = int(rulesValues().poisonHealDivisor);
    if (healsLess && by > 1) return { patient, points, full, sum: { ...sum, n: Math.floor(sum.n / by) }, says: `${says}. ${t("PoisonCut", { by, n: Math.floor(sum.n / by) })}` };
    return { patient, points, full, sum, says };
  };
}

/** The box that has a point of the right ability heal the badly hurt at the full rate. */
const fullBox = (/** @type {any} */ skill, /** @type {number} */ cost) => (skill ? `<div class="form-group"><label>${esc(t("Full", { name: skill.name, n: cost }))}</label><input type="checkbox" name="full"></div>` : "");

/**
 * Asks whom to heal, with how many points, and for how much.
 * @param {Facts} facts
 * @param {ReturnType<typeof workingFor>} work
 * @returns {Promise<any>}
 */
function askHeal({ item, healer, track, pool, patients, choking, skill, cost }, work) {
  return DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title", { name: item.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: item.name, who: healer.name, category: groupOf(item) })}<div class="form-group"><label>${esc(t("Patient"))}</label><select name="patient">${patients.map((p) => `<option value="${esc(p.uuid)}">${esc(p.name)}</option>`).join("")}</select></div>
${pointsRow({ name: "points", value: 1, min: 1, max: pool, category: groupOf(item) })}${hallNote(item)}${fullBox(skill, cost)}
${stackField({ name: "amount", label: t("Amount", { track: t(track) }), value: 0, color: paletteColor(track) })}<p class="hint sots-heal-works"></p>${choking ? `<p class="hint">${esc(t("NoAir", { name: healer.name }))}</p>` : ""}`,
    render: (/** @type {any} */ _e, /** @type {any} */ dialog) => {
      const form = /** @type {HTMLFormElement} */ (dialog.element.querySelector("form"));
      const amount = /** @type {HTMLInputElement} */ (form.elements.namedItem("amount"));
      let typed = false;
      /** the amount follows the points until someone types over it; the line keeps saying what the rules make it */
      const follow = (/** @type {Event} */ event) => {
        if (event.target === amount) typed = amount.value !== "";
        const { sum, says } = work(Object.fromEntries(new FormData(form).entries()));
        if (!typed) {
          amount.value = String(sum.n);
          drawStack(amount);
        }
        const line = form.querySelector(".sots-heal-works");
        if (line) line.textContent = says;
      };
      form.addEventListener("input", follow);
      form.addEventListener("change", follow);
      follow(new Event("open"));
    },
    ok: { label: t("Heal"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
    rejectClose: false,
  }));
}

/**
 * Asks whom to heal and with how many points, then heals.
 * @param {any} item Bind Wounds or Sway, or the Investigative ability a point of which heals
 * @param {string} [as] the key of the ability the point is spent as
 */
export async function healWith(item, as = "") {
  const byPoint = item?.type === "investigativeAbility" ? pointHeals(as || waysOf(item)[0].key) : null;
  const track = byPoint ?? healsTrack(item);
  const healer = item?.parent;
  if (!track || !healer) return;
  const pool = poolWith(item);
  if (pool < 1) {
    ui.notifications?.info(t("Empty", { name: item.name }));
    return;
  }
  const choking = track === "health" && isSuffocating(healer);
  const patients = patientsFor(healer, choking);
  if (!patients.length) {
    void ui.notifications?.info(t("NoAir", { name: healer.name }));
    return;
  }
  const cost = int(rulesValues().healFull);
  const skill = byPoint ? null : fullPayer(healer, track, patients, cost);
  /** @type {Facts} */
  const facts = { item, healer, track, byPoint: Boolean(byPoint), pool, patients, choking, skill, cost };
  const work = workingFor(facts);
  if (track === "morale" && !byPoint && patients.length > 1) {
    await bolster(item, patients, { pool, skill, cost, work });
    return;
  }
  const got = await askHeal(facts, work);
  if (got) await healBy(facts, got, work(got));
}

/** Pays the points of the ability that heals at the full rate, for an Undo to give back. */
async function payFull(/** @type {any} */ skill, /** @type {number} */ cost) {
  const was = int(skill.system.pool);
  // the line of the healing has the Undo for both
  pendUndo(skill.uuid, { changes: [], told: { text: t("FullFor") } });
  try {
    await skill.system.spendAbility(cost);
  } finally {
    pendUndo(skill.uuid, null);
  }
  return { uuid: String(skill.uuid), path: "system.pool", was, now: int(skill.system.pool) };
}

/**
 * Pays, and restores what the answers come to or was typed over it.
 * @param {Facts} facts
 * @param {{amount?: unknown}} got
 * @param {ReturnType<ReturnType<typeof workingFor>>} worked
 */
async function healBy({ item, healer, track, skill, cost }, got, { patient, points, full, sum, says }) {
  if (!patient || !points) return;
  const now = trackOf(patient, track);
  const amount = got.amount === "" ? sum.n : Math.max(0, int(got.amount));
  const n = Math.min(amount, Math.max(0, now.max - now.value));
  // points that would restore nothing stay unspent
  if (n <= 0) {
    ui.notifications?.info(t("Nothing", { name: patient.name }));
    return;
  }
  const spent = await payWith(item, points);
  if (full) spent.push(await payFull(skill, cost));
  const working = amount === sum.n ? says : `${says}. ${t("Typed", { n: amount })}`;
  if (patient.isOwner) await restore(healer, patient, track, n, { spent, working });
  else await relay("heal", { healer: healer.uuid, patient: patient.uuid, track, n, spent, working });
}

export function registerHealing() {
  // the GM heals a patient the healer's player does not own; the line shows the working, typed over or not
  onRelay("heal", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const user = game.users?.get(userId);
    const healer = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.healer)));
    const patient = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.patient)));
    const track = data?.track === "morale" ? "morale" : "health";
    if (!user || !healer || !patient || !healer.testUserPermission(user, "OWNER")) return undefined;
    // an Undo gives back only what the healer's own abilities paid
    const shared = [data?.spent].flat().filter(isHallChange).map((c) => hallChange(partyActor(), { entry: String(c.row), n: int(c.was) }, int(c.was) - int(c.now)));
    const paid = [data?.spent].flat().filter((c) => c?.path === "system.pool" && healer.items.some((/** @type {any} */ i) => i.uuid === c.uuid)).map((c) => ({ uuid: String(c.uuid), path: "system.pool", was: int(c.was), now: int(c.now) }));
    return restore(healer, patient, track, Math.max(0, int(data?.n)), { spent: [...paid, ...shared], working: String(data?.working ?? "") });
  });
}
