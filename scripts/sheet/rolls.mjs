/**
 * Phase 0 rolls from the hero and foe sheets: the roller types every number,
 * and the system's own test and spend post the result. Damage and attack
 * cards name the roller's targets, and damage can be applied (cards.mjs).
 *
 * - A General test: points to spend and a Difficulty (the system's default
 *   Difficulty setting prefilled, a GUMSHOE SRD value); the system's
 *   `testAbility` rolls 1d6 plus the spend and posts its card.
 * - An investigative spend: the system's `spendAbility` posts it.
 * - A damage roll: dice and a modifier, both typed, posted as a plain roll.
 * - A foe's attack: 1d6 plus the bonus its sheet holds, posted as a plain roll.
 *
 * With the rules values imported (rules/rules.mjs), a combat test also offers
 * a best thing in life and an Investigative point as bonuses, and a hit's
 * damage roll comes prefilled: the spend as the die's floor, a critical's die.
 */
import { MODULE_ID } from "./pack.mjs";
import { abilityKey, roleOf, defaultRole } from "./abilities.mjs";
import { weaponOf, weaponsOf } from "./ability-item.mjs";
import { hitTracks } from "./layout.mjs";
import { pendAttack, pendDifficulty, targetDifficulty, targetsNow } from "./cards.mjs";
import { damageFormula } from "./damage-math.mjs";
import { read, update } from "./lists.mjs";
import { inTurn } from "./writes.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { levelOf, levelsOf } from "../rules/levels.mjs";
import { heroPenalty } from "../rules/band-watch.mjs";
import { cureFor, lent, maneuverHelp, readyFor, spendLent, spheresLent, usesOf, wornFor } from "../rules/worn.mjs";
import { sayUse, useUp } from "../rules/uses.mjs";
import { goBerserk, isBerserk, opened, rageOf } from "../rules/frenzy.mjs";
import { addressCorruption, isCorruption } from "../rules/corruption.mjs";
import { buyCorruption, corruptionFields, corruptionSpend, strikeArea } from "../rules/area.mjs";
import { castCurse, cursesOffered, drawGlyph, glyphsOffered } from "../rules/curses.mjs";
import { pendRetry } from "../rules/retry.mjs";
import { blindField, blindPick } from "../rules/blind.mjs";
import { optionOn } from "../rules/options.mjs";
import { boostForRound, boostsOffered } from "../rules/round-boost.mjs";
import { fieldPenalty, fight, reachOf } from "../rules/field.mjs";
import { hasTag } from "../rules/fight-math.mjs";
import { aidFor, alliesOf } from "../rules/teamwork.mjs";
import { possessionBonus } from "../rules/defeat.mjs";
import { askForHelp, mayAsk } from "../rules/assist.mjs";
import { healWith, healsTrack } from "../rules/healing.mjs";

const { DialogV2 } = foundry.applications.api;

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Roll.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/**
 * @param {string} label
 * @param {string} name
 * @param {string|number} value
 * @param {Record<string, string|number>} [attrs]
 */
const field = (label, name, value, attrs = {}) =>
  `<div class="form-group"><label>${esc(label)}</label><input name="${name}" value="${esc(String(value))}" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(String(v))}"`).join(" ")}></div>`;

/**
 * Asks for the numbers; null when the dialog is closed.
 * @param {string} title
 * @param {string} content
 * @param {string} ok
 * @param {Record<string, string|undefined>} [others] other ways out of the dialog, each answered as `{<its key>: "true"}`
 * @returns {Promise<Record<string, string>|null>}
 */
async function ask(title, content, ok, others = {}) {
  const read = (/** @type {Event} */ _event, /** @type {any} */ button) => Object.fromEntries(new FormData(/** @type {HTMLFormElement} */ (button.form)).entries());
  const buttons = [{ action: "ok", label: ok, default: true, callback: read }];
  for (const [action, label] of Object.entries(others)) if (label) buttons.push({ action, label, default: false, callback: (event, button) => ({ ...read(event, button), [action]: "true" }) });
  const result = await DialogV2.wait(/** @type {any} */ ({
    window: { title },
    classes: ["sots-extras", "sots-roll-dialog"],
    content,
    buttons,
    rejectClose: false,
  }));
  return /** @type {any} */ (result) ?? null;
}

/**
 * @param {any} item a General ability
 * @param {{difficulty?: number, help?: {bonus: number, raise: number}, disease?: boolean, retry?: import("../rules/retry.mjs").Retry}} [options] a Difficulty to offer instead, what the others in on it do to the test, whether it resists a disease, and the failed test it tries again
 * @returns {Promise<boolean>} whether it was rolled, or will be once the others have answered
 */
export async function rollTest(item, options = {}) {
  const pool = Math.max(0, Number(item.system.pool ?? 0));
  // the system's own default Difficulty; blank when it has none, so the GM sets it
  /** @type {number|string} */
  let difficulty = "";
  try {
    const d = game.settings?.get("investigator", "defaultTestDifficulty");
    if (d != null) difficulty = Number(d);
  } catch {
    // no such setting on this system version: leave it to the GM
  }
  // a combat test against one target rolls against that target's Threshold
  const role = roleOf(item, MODULE_ID);
  const actor = item.parent;
  const key = abilityKey(item, MODULE_ID);
  const combat = role.hurts.length > 0;
  // each weapon the hero may attack with, and the Threshold met with it: the field's distance and cover are in it
  const weapons = combat ? weaponsOf(actor, key) : [];
  const unloaded = (/** @type {any} */ w) => w?.getFlag(MODULE_ID, "unloaded") === true;
  const meets = (/** @type {any} */ weapon) => (combat ? targetDifficulty(hitTracks(role), actor, { ability: key, reach: reachOf(key, weapon) }) : null);
  const strongest = weaponOf(actor, key);
  const held = unloaded(strongest) ? (weapons.find((w) => !unloaded(w)) ?? null) : strongest;
  const met = meets(held);
  if (met) difficulty = met.total;
  if (typeof options.difficulty === "number") difficulty = options.difficulty;
  // another try meets the same Difficulty, for more points
  if (options.retry) difficulty = options.retry.typed ?? "";
  const least = options.retry?.least ?? 0;
  // the hero's bands raise every General test but Health's and Morale's own; the dialog says by how much
  const none = { total: 0, parts: /** @type {string[]} */ ([]) };
  const [bands, hinder] = item.system.linkToResource ? [none, none] : [heroPenalty(actor), fieldPenalty(actor, combat ? hitTracks(role) : [])];
  const help = options.help ?? { bonus: 0, raise: 0 };
  const raise = { total: bands.total + hinder.total + help.raise, parts: [...bands.parts, ...hinder.parts, ...(help.raise ? [t("Others")] : [])] };
  const rules = rulesValues();
  const heals = healsTrack(item);
  // the bonuses an attack may take, each offered once its rules value is set
  const sheet = actor?.getFlag(MODULE_ID, "sheet") ?? {};
  const best = combat && "bestBonus" in rules ? read("best", sheet.best).filter((e) => !e.mark && e.text) : [];
  const pointBonus = combat ? rules.attackSpendBonus : rules.generalSpendBonus;
  const points = typeof pointBonus === "number" ? (actor?.items ?? []).filter((/** @type {any} */ i) => i.type === "investigativeAbility" && Number(i.system.pool) > 0) : [];
  // what the gear on the hero does here: points it lends to Sorcery, weight in the water, help with a Maneuver
  // an item that opens Spheres answers only to someone Corruption has a hold on
  const corrupted = key === "sorcery" && (actor?.items ?? []).some((/** @type {any} */ i) => isCorruption(i) && Number(i.system.rating) > 0);
  const spheres = corrupted ? spheresLent(actor) : [];
  const lends = key === "sorcery" && typeof pointBonus === "number" ? lent(actor).filter((w) => corrupted || !actor.items.get(w.id).system.fields.spheres) : [];
  const well = key === "sorcery" ? readyFor(actor, "pool")[0] : undefined;
  const inWell = well ? (usesOf(actor.items.get(well.id))?.left ?? 0) : 0;
  const cure = options.disease ? cureFor(actor) : null;
  const rage = combat && key === "warfare" && fight() && !isBerserk(actor) ? rageOf(actor) : null;
  const swim = key === "athletics" ? wornFor(actor, "swim")[0] : undefined;
  // a foe's senses against one who sneaks, its stealth against one who looks for it, and the hero's own Alertness
  const watched = key === "stealth" ? watchers(["alertness", "stealth"]) : key === "burglary" ? watchers(["stealth"]) : [];
  const alert = combat || item.system.linkToResource ? 0 : Math.trunc(Number(rules.alertRank) || 0) * Number((actor?.items ?? []).find((/** @type {any} */ i) => abilityKey(i, MODULE_ID) === "vigilance")?.system.rating ?? 0);
  const maneuvers = combat && ("maneuverLoss" in rules || optionOn("maneuverTest"));
  const aids = maneuvers ? maneuverHelp(actor, weapons) : [];
  const choose = (/** @type {string} */ label, /** @type {string} */ name, /** @type {{id: string, label: string, attrs?: string}[]} */ options, none = `<option value="">${esc(t("None"))}</option>`) =>
    options.length ? `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${none}${options.map((o) => `<option value="${esc(o.id)}" ${o.attrs ?? ""}>${esc(o.label)}</option>`).join("")}</select></div>` : "";
  const got = await ask(
    t("TestTitle", { name: item.name }),
    // points added once the die is seen are asked for then
    (optionOn("pointsAfter") ? "" : field(t("Spend"), "spend", least, { type: "number", min: least, max: pool, step: 1 })) +
      field(t("Difficulty"), "difficulty", difficulty, { type: "number", min: 0, step: 1 }) +
      levelHint(difficulty) +
      (weapons.length > 1 || weapons.some(unloaded)
        ? `<div class="form-group"><label>${esc(t("Weapon"))}</label><select name="weapon">${weapons.map((w) => `<option value="${esc(w.id)}" ${w === held ? "selected" : ""} ${unloaded(w) ? "disabled" : ""} ${metAs(typeof options.difficulty === "number" ? null : meets(w))}>${esc(unloaded(w) ? t("ToReload", { name: w.name }) : w.name)}</option>`).join("")}</select></div>`
        : "") +
      choose(t("Sphere"), "sphere", spheres.map((s, i) => ({ id: String(i), label: t(s.track ? "SphereHurts" : "SphereOf", { name: s.name, item: s.from, track: s.track ? t(`Track.${s.track}`) : "" }), attrs: `data-item="${esc(s.id)}" ${s.own ? "data-own" : ""} ${metAs(typeof options.difficulty === "number" ? null : targetDifficulty(s.track ? [s.track] : hitTracks(role), actor, { ability: key, reach: reachOf(key, held) }))}` })), `<option value="" ${metAs(met)}>${esc(t("OwnSphere"))}</option>`) +
      (well ? field(t("Well", { item: well.name, n: inWell }), "well", 0, { type: "number", min: 0, max: inWell, step: 1 }) : "") +
      (cure ? `<div class="form-group"><label>${esc(t("Cure", { item: cure.name, n: cure.n }))}</label><input type="checkbox" name="cure"></div>` : "") +
      (rage ? `<div class="form-group"><label>${esc(t("Rage", { item: rage.name }))}</label><input type="checkbox" name="rage"></div>` : "") +
      (met ? `<p class="sots-roll-met">${esc(saysMet(met))}</p>` : "") +
      (raise.total ? `<p class="sots-roll-raise">${esc(t("Raised", { n: raise.total, why: raise.parts.join(", ") }))}</p>` : "") +
      (help.bonus ? `<p class="sots-roll-aid">${esc(t("Helped", { n: help.bonus }))}</p>` : "") +
      choose(t("Best", { n: rules.bestBonus }), "best", best.map((e) => ({ id: e.id, label: e.text }))) +
      choose(t("Point", { n: pointBonus }), "point", points.flatMap((/** @type {any} */ i) => Array.from({ length: key === "sorcery" && isCorruption(i) ? Number(i.system.pool) : 1 }, (_, n) => ({ id: `${i.id}:${n + 1}`, label: n ? `${i.name} ×${n + 1} (+${(n + 1) * Number(pointBonus)})` : `${i.name} (${i.system.pool})`, attrs: isCorruption(i) ? "data-corruption" : "" }))).concat(lends.flatMap((w) => Array.from({ length: w.n }, (_, n) => ({ id: `${w.id}:${n + 1}`, label: `${w.name} ×${n + 1} (+${(n + 1) * Number(pointBonus)})`, attrs: `data-item="${esc(w.id)}"` }))))) +
      (swim ? `<div class="form-group"><label>${esc(t("Swim", { n: swim.n, name: swim.name }))}</label><input type="checkbox" name="swim"></div>` : "") +
      (item.system.linkToResource ? "" : blindField(actor)) +
      choose(t("Against"), "watch", watched.map((w) => ({ id: w.id, label: w.label }))) +
      (alert ? `<div class="form-group"><label>${esc(t("Notice", { n: alert }))}</label><input type="checkbox" name="notice"></div>` : "") +
      (maneuvers ? field(t("Maneuver"), "maneuver", "", { type: "text", placeholder: t("ManeuverHint") }) : "") +
      choose(t("ManeuverAid"), "aid", aids.map((w) => ({ id: w.id, label: `${w.name} (+${w.n})` }))) +
      (combat ? teamField(actor) + damageFields(actor) : ""),
    t("Roll"),
    // Bind Wounds and Sway also spend points to restore a track: the second button
    // and others may be asked in on it, before they have been
    {
      heal: heals && !options.help && !options.retry ? game.i18n?.format("SOTS-EXTRAS.Heal.Restore", { track: game.i18n?.localize(`SOTS-EXTRAS.Heal.${heals}`) }) : undefined,
      others: !combat && !item.system.linkToResource && !options.help && !options.retry && mayAsk(actor) ? t("AskOthers") : undefined,
    },
  );
  if (!got) return false;
  if (got.heal) {
    await healWith(item);
    return false;
  }
  if (got.others) {
    await askForHelp(item, Math.max(0, Math.trunc(Number(got.difficulty) || 0)));
    return true;
  }
  const spend = optionOn("pointsAfter") ? 0 : Math.max(least, Math.min(pool, Math.trunc(Number(got.spend) || 0)));
  const typed = String(got.difficulty ?? "").trim();
  let bonus = help.bonus;
  if (got.best && best.some((e) => e.id === got.best)) {
    bonus += rules.bestBonus;
    await inTurn(actor, () => actor.setFlag(MODULE_ID, "sheet", { best: update("best", actor.getFlag(MODULE_ID, "sheet")?.best, String(got.best), { mark: true }) }));
  }
  const [pointId, pointCount] = String(got.point ?? "").split(":");
  // points an item lends go with the Spheres it opens
  const sphere = spheres[got.sphere ? Number(got.sphere) : -1] ?? spheres.find((s) => s.id === pointId) ?? null;
  const point = points.find((/** @type {any} */ i) => i.id === pointId && !(sphere?.own && isCorruption(i)));
  if (point) {
    const n = Math.max(1, Number(pointCount) || 1);
    bonus += n * /** @type {number} */ (pointBonus);
    await point.update({ "system.pool": Number(point.system.pool) - n });
    if (isCorruption(point)) await addressCorruption(actor, n);
  }
  const loan = lends.find((w) => w.id === pointId);
  if (loan) {
    const n = Math.max(1, Math.min(loan.n, Number(pointCount) || 1));
    bonus += n * /** @type {number} */ (pointBonus);
    await spendLent(actor.items.get(loan.id), n);
    await addressCorruption(actor, n);
  }
  const drawn = Math.max(0, Math.min(inWell, Math.trunc(Number(got.well) || 0)));
  if (well && drawn) {
    // each point of it is paid for with one of Morale
    const morale = actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");
    if (morale) await morale.update({ "system.pool": Number(morale.system.pool) - drawn });
    await useUp(actor.items.get(well.id), drawn);
    bonus += drawn;
  }
  if (cure && got.cure) {
    bonus += cure.n;
    await useUp(actor.items.get(cure.id));
    await sayUse(actor.items.get(cure.id));
  }
  if (rage && got.rage) await goBerserk(actor);
  for (const id of new Set([sphere?.id, loan?.id, drawn ? well?.id : undefined])) if (id) await opened(actor.items.get(id));
  if (swim && got.swim) {
    raise.total += swim.n;
    raise.parts.push(t("Swimming", { n: swim.n, name: swim.name }));
  }
  const watch = watched.find((w) => w.id === got.watch);
  if (watch) {
    raise.total += watch.n;
    raise.parts.push(watch.label);
  }
  const blind = blindPick(actor, got);
  if (blind) {
    raise.total += blind.n;
    raise.parts.push(blind.why);
  }
  if (alert && got.notice) bonus += alert;
  const aid = aids.find((w) => w.id === got.aid);
  if (aid && usesOf(actor.items.get(aid.id))) await useUp(actor.items.get(aid.id));
  // the system rolls 1d6 plus the spend against the Difficulty; a bonus lowers
  // it and the bands raise it, so its verdict and the card's hit lines agree
  const against = typed === "" ? null : Math.trunc(Number(typed));
  const weapon = weapons.find((w) => w.id === got.weapon) ?? held;
  const allies = combat ? alliesOf(actor) : [];
  if (combat) pendAttack(item.uuid, { ...(weapon ? { weapon: weapon.id } : {}), ...(hinder.total || blind ? { penaltyWhy: raise.parts.join(", ") } : {}), bonus, penalty: raise.total, rating: Number(item.system.rating ?? 0), help: allies.find((a) => a.id === got.help) ?? null, maneuver: String(got.maneuver ?? "").trim(), ...(aid ? { raised: aid.n } : {}), ...(sphere ? { sphere: `${sphere.name} (${sphere.from})`, modifier: sphere.modifier, ...(sphere.track ? { tracks: [sphere.track] } : {}) } : {}), ...(drawn ? { lent: drawn } : {}), extra: damageExtra(got) });
  // (a d6 always reaches 1, so the Difficulty need not show below it)
  const sent = against === null ? null : Math.max(Math.min(1, against), against - bonus + raise.total);
  // the card says how it was made, so the system's number and the module's line agree
  if (against !== null && sent !== null) pendDifficulty(item.uuid, { typed: against, sent, bonus, raise: raise.total, why: raise.parts });
  // a test something else waits on has done what its failure does: only a plain one is tried again
  const again = !combat && !item.system.linkToResource && item.type === "generalAbility" && options.difficulty === undefined && !options.help;
  pendRetry(item.uuid, again ? { typed: against, least } : null);
  await item.system.testAbility(spend, [], sent);
  // a weapon that reloads is empty once it is shot
  if (weapon && hasTag([...weapon.system.tags], "reload")) await weapon.setFlag(MODULE_ID, "unloaded", true);
  return true;
}

/**
 * The foes whose Alertness or Stealth a test may meet: a Stealth test sneaks
 * past one or spots one, a Burglary test finds a hidden trap. They are the ones
 * targeted, else, for the GM alone, the ones on the viewed scene, whose sheet
 * has a number there: a player is not told who on the scene is in hiding.
 * @param {("alertness"|"stealth")[]} stats
 * @returns {{id: string, n: number, label: string}[]}
 */
function watchers(stats) {
  const targeted = targetsNow().map((x) => /** @type {any} */ (foundry.utils.fromUuidSync(x.uuid)));
  const placed = /** @type {any[]} */ (!game.user?.isGM ? [] : /** @type {any} */ (game.scenes)?.viewed?.tokens?.contents ?? []).filter((x) => !x.hidden);
  const foes = new Map((targeted.length ? targeted : placed).filter((/** @type {any} */ x) => x?.actor?.type === "npc").map((/** @type {any} */ x) => [x.name, x]));
  const signed = (/** @type {number} */ n) => (n < 0 ? `−${-n}` : `+${n}`);
  return [...foes.values()].flatMap((token) => stats.flatMap((what) => {
    const stat = token.actor.system.stats?.[what];
    const n = Math.trunc(Number(stat?.value ?? stat) || 0);
    return n ? [{ id: `${token.id}:${what}`, n, label: t(`Watch.${what}`, { name: token.name, n: signed(n) }) }] : [];
  }));
}

/**
 * Teamwork, as the dialog offers it: the ally the damage goes to, and the help
 * already waiting for this attacker.
 * @param {any} actor
 */
function teamField(actor) {
  const says = (/** @type {string} */ key, data = {}) => esc(game.i18n?.format(`SOTS-EXTRAS.Team.${key}`, data) ?? key);
  const allies = alliesOf(actor);
  const waiting = aidFor(actor);
  return (
    (waiting.length ? `<p class="sots-roll-aid">${says("Waiting", { list: waiting.map((a) => game.i18n?.format("SOTS-EXTRAS.Team.Dice", { n: String(a.dice), by: a.by, foe: a.foe })).join(", ") })}</p>` : "") +
    (allies.length ? `<div class="form-group"><label>${says("Pick")}</label><select name="help"><option value="">${esc(t("None"))}</option>${allies.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div>` : "")
  );
}

/**
 * What made the Threshold an attack meets, when it is more than the sheet's.
 * @param {{total: number, parts: string[]}} met
 */
const saysMet = (met) => (met.parts.length ? (game.i18n?.format("SOTS-EXTRAS.Field.Threshold", { n: String(met.total), why: met.parts.join(", ") }) ?? "") : "");

/**
 * The Threshold a weapon meets, as its option in the dialog carries it.
 * @param {{total: number, parts: string[]}|null} met
 */
const metAs = (met) => (met ? `data-met="${met.total}" data-says="${esc(saysMet(met))}"` : "");

/**
 * The quick reference's name for the Difficulty, under its field, kept in
 * step as the roller types; nothing while the levels are unset.
 * @param {number|string} difficulty
 */
function levelHint(difficulty) {
  const levels = levelsOf(getTable("difficulty"));
  if (!levels.length) return "";
  return `<p class="sots-roll-level" data-levels="${esc(JSON.stringify(levels))}">${esc(difficulty === "" ? "" : levelOf(Number(difficulty), levels))}</p>`;
}

/**
 * Points an item lends go with its own Spheres, and no one's own Corruption with those: picking one picks the other.
 * @param {HTMLSelectElement} changed
 */
function pairPoints(changed) {
  const sphere = /** @type {HTMLSelectElement|null} */ (changed.form?.querySelector("select[name=sphere]") ?? null);
  const point = /** @type {HTMLSelectElement|null} */ (changed.form?.querySelector("select[name=point]") ?? null);
  if (!sphere || !point || changed.name === "weapon") return;
  const item = (/** @type {HTMLSelectElement} */ s) => s.selectedOptions[0]?.dataset.item ?? "";
  if (changed === point && item(point) && item(point) !== item(sphere)) {
    const fit = [...sphere.options].find((o) => o.dataset.item === item(point));
    if (fit) {
      sphere.value = fit.value;
      sphere.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const own = "own" in (sphere.selectedOptions[0]?.dataset ?? {});
  for (const o of point.options) o.disabled = "corruption" in o.dataset && own;
  const stray = item(point) !== item(sphere) && [...sphere.options].some((o) => o.dataset.item && o.dataset.item === item(point));
  if (point.selectedOptions[0]?.disabled || stray) point.value = "";
}

// another weapon or Sphere picked: the Threshold it meets goes into the Difficulty
document.addEventListener("change", (event) => {
  const select = /** @type {HTMLSelectElement} */ (event.target);
  if (!["weapon", "sphere", "point"].includes(select?.name) || !select.closest?.(".sots-roll-dialog")) return;
  pairPoints(select);
  const { met, says } = select.selectedOptions[0]?.dataset ?? {};
  const input = /** @type {HTMLInputElement|null} */ (select.form?.querySelector("[name=difficulty]") ?? null);
  const line = select.form?.querySelector(".sots-roll-met");
  if (!met || !input) return;
  input.value = met;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  if (line) line.textContent = says ?? "";
});

document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (input?.name !== "difficulty" || !input.closest?.(".sots-roll-dialog")) return;
  const hint = /** @type {HTMLElement|null} */ (input.closest("form")?.querySelector(".sots-roll-level") ?? null);
  if (hint) hint.textContent = input.value === "" ? "" : levelOf(Number(input.value), JSON.parse(hint.dataset.levels ?? "[]"));
});

/** @param {any} item an investigative ability */
export async function spendInvestigative(item) {
  const pool = Number(item.system.pool ?? 0);
  // in combat, a point may buy Armor, Grit or a Threshold for the round
  const boosts = pool > 0 && !isCorruption(item) ? boostsOffered() : [];
  // a weapon that lets its wielder spend Social points as another ability's
  const sight = pool > 0 && /social/i.test(String(item.system.category ?? "")) ? (item.parent?.items?.find((/** @type {any} */ i) => hasTag([...(i.system?.tags ?? [])], "social as")) ?? null) : null;
  const as = String([...(sight?.system.tags ?? [])].find((/** @type {string} */ tag) => /^social as /i.test(tag)) ?? "").slice(10);
  const got = await ask(
    t("SpendTitle", { name: item.name }),
    field(t("Spend"), "spend", 1, { type: "number", min: 0, max: pool, step: 1 }) +
      (boosts.length ? `<div class="form-group"><label>${esc(t("SpendBoost"))}</label><select name="boost"><option value="">${esc(t("None"))}</option>${boosts.map((k) => `<option value="${k}">${esc(t(`BoostFor.${k}`))}</option>`).join("")}</select></div>` : "") +
      (as ? `<div class="form-group"><label>${esc(t("SpendAs", { ability: as, item: sight.name }))}</label><input type="checkbox" name="as"></div>` : ""),
    t("SpendOk"),
    // what else Corruption is spent on
    isCorruption(item) && pool > 0 ? { curse: cursesOffered() ? t("Curse") : undefined, glyph: glyphsOffered() ? t("Glyph") : undefined } : {},
  );
  if (!got) return;
  if (got.curse) return castCurse(item);
  if (got.glyph) return drawGlyph(item);
  const boost = boosts.find((k) => k === got.boost);
  // a boost costs one point
  const spend = boost ? 1 : Math.max(0, Math.min(pool, Math.trunc(Number(got.spend) || 0)));
  if (boost) await boostForRound(item.parent, boost);
  if (spend > 0) await item.system.spendAbility(spend);
  if (spend > 0 && isCorruption(item)) await addressCorruption(item.parent, spend);
  if (spend > 0 && got.as) await foundry.documents.ChatMessage.create(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.parent }), content: `<div class="sots-extras sots-special-card"><p>${esc(t("SpentAs", { name: item.parent.name, n: spend, from: item.name, ability: as, item: sight.name }))}</p></div>` }));
}

/**
 * A damage roll of typed dice and modifier, posted to chat for the table to apply.
 * @param {{actor: any, name: string, ability: string, modifier?: number, fixed?: number, targets?: {uuid: string, name: string}[], spent?: number, crit?: number, tracks?: ("health"|"morale")[], dodgeable?: boolean, route?: import("./layout.mjs").Route}} from who rolls, for which attack (its name and key), the modifier to offer, a foe's fixed damage (no dice, no dialog), whom it hurts (the roller's targets unless an attack card names the ones it hit), what the attack earned: points spent, a critical; and, from an attack item, the tracks it hurts and whether it can be dodged
 */
export async function rollDamage({ actor, name, ability, modifier = 0, fixed = 0, targets, spent = 0, crit = 0, tracks, dodgeable, route }) {
  const role = { ...(tracks ? { tracks } : {}), ...(dodgeable !== undefined ? { dodgeable } : {}), ...(route ? { route } : {}) };
  if (fixed > 0) return post(actor, String(fixed), t("DamageFlavor", { name }), { kind: "damage", ability, targets, ...role });
  // the dice a hit earned: the attack's spend sets the die's floor, a critical adds its dice
  const earned = damageFormula({ spent, crit, extraDice: 0, modifier: 0 });
  const got = await ask(
    t("DamageTitle", { name }),
    field(t("Dice"), "dice", earned, { type: "text" }) +
      field(t("Modifier"), "modifier", modifier, { type: "number", step: 1 }) +
      boughtFields(actor),
    t("Roll"),
  );
  if (!got) return;
  const typed = String(got.dice).trim();
  let dice = typed && foundry.dice.Roll.validate(typed) ? typed : earned;
  const { dice: more, flat, area } = await buyDice(actor, damageExtra(got));
  if (more) dice += ` + ${more}d6`;
  const mod = Math.trunc(Number(got.modifier) || 0) + flat;
  const struck = targets ?? targetsNow();
  await post(actor, mod ? `${dice} + ${mod}` : dice, t("DamageFlavor", { name }), { kind: "damage", ability, targets: struck, ...role });
  if (area) await strikeArea(actor, area, struck[0], tracks ?? hitTracks(defaultRole(ability)));
}

/**
 * The damage a hit will add, asked with the attack so one roll does both:
 * Investigative points for more dice, and Corruption for exceptional damage,
 * each offered once its rules value is set. Spent only if the attack hits.
 * @param {any} actor
 * @returns {string}
 */
const damageFields = (actor) => field(t("DamageModifier"), "damageModifier", 0, { type: "number", step: 1 }) + boughtFields(actor);

/**
 * The points a hero may put into damage: Investigative ones for dice, when
 * they can say how the ability hurts the target, and Corruption.
 * @param {any} actor
 * @returns {string}
 */
function boughtFields(actor) {
  const per = rulesValues().spendDice;
  const boosts = typeof per === "number" ? (actor?.items ?? []).filter((/** @type {any} */ i) => i.type === "investigativeAbility" && !isCorruption(i) && Number(i.system.pool) > 0) : [];
  return (
    (boosts.length
      ? `<div class="form-group"><label>${esc(t("Boost", { n: per }))}</label><select name="boost"><option value="">${esc(t("None"))}</option>${boosts.map((/** @type {any} */ i) => `<option value="${esc(i.id)}">${esc(i.name)} (${i.system.pool})</option>`).join("")}</select></div>` + field(t("BoostPoints"), "boostPoints", 1, { type: "number", min: 1, step: 1 })
      : "") + corruptionFields(actor)
  );
}

/**
 * @param {Record<string, any>} got the dialog's answers
 * @returns {Extra}
 */
const damageExtra = (got) => ({ modifier: Math.trunc(Number(got.damageModifier) || 0), boost: String(got.boost ?? ""), boostPoints: Math.max(0, Math.trunc(Number(got.boostPoints) || 0)), corruption: corruptionSpend(got) });

/**
 * The damage a hit does, rolled with the attack. Spends the points the
 * attacker chose for it, now that it hit.
 * @param {any} actor
 * @param {{spent: number, crit: number, modifier?: number, fixed?: number, extra?: Extra}} hit crit: the dice a critical adds
 * @returns {Promise<Damage & {area?: import("../rules/area.mjs").Area|null}>} area: what Corruption does around the target, beside it
 */
export async function hitDamage(actor, { spent, crit, modifier = 0, fixed = 0, extra }) {
  if (fixed > 0) return { formula: String(fixed), total: fixed };
  const bought = await buyDice(actor, extra);
  const dice = damageFormula({ spent, crit: 0, extraDice: 0, modifier: modifier + (extra?.modifier ?? 0) }) + (bought.dice ? ` + ${bought.dice}d6` : "") + (bought.flat ? ` + ${bought.flat}` : "");
  const [roll, more] = await Promise.all([rollOf(dice), crit > 0 ? rollOf(`${crit}d6`) : 0]);
  // a critical's dice are kept apart: they are given up for an extra foe
  return { formula: crit > 0 ? `${dice} + ${crit}d6` : dice, total: roll + more, ...(crit > 0 ? { crit: { formula: dice, total: roll } } : {}), area: bought.area };
}

/** @typedef {{modifier: number, boost: string, boostPoints: number, corruption: import("../rules/area.mjs").Spend}} Extra */
/** @typedef {{formula: string, total: number, crit?: {formula: string, total: number}}} Damage crit: the same damage without the critical's dice */

/**
 * Rolls dice and gives their total.
 * @param {string} formula
 */
export const rollOf = async (formula) => Number((await new foundry.dice.Roll(formula).evaluate()).total);

/**
 * Spends the points the attacker chose for damage, and says what they give.
 * @param {any} actor
 * @param {Extra} [extra]
 * @returns {Promise<{dice: number, flat: number, area: import("../rules/area.mjs").Area|null}>}
 */
export async function buyDice(actor, extra) {
  const per = rulesValues().spendDice;
  const boost = extra?.boost ? actor?.items?.get(extra.boost) : null;
  const bought = boost && typeof per === "number" ? Math.min(Number(boost.system.pool), extra?.boostPoints ?? 0) : 0;
  if (bought) await boost.system.spendAbility(bought);
  const corrupted = await buyCorruption(actor, extra?.corruption);
  return { dice: bought * (per ?? 0) + corrupted.dice, flat: corrupted.flat, area: corrupted.area };
}

/** A foe's pools with something left in them. */
const poolsOf = (/** @type {any} */ actor) => read("pools", actor.getFlag(MODULE_ID, "foe")?.pools).filter((p) => p.value > 0);

/**
 * The fields that spend one of a foe's pools on a roll.
 * @param {ReturnType<typeof poolsOf>} pools
 */
const poolFields = (pools) =>
  pools.length ? `<div class="form-group"><label>${esc(t("FromPool"))}</label><select name="pool">${pools.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${p.value})</option>`).join("")}</select></div>` + field(t("Spend"), "spend", 0, { type: "number", min: 0, step: 1 }) : "";

/**
 * Takes what those fields said out of the pool.
 * @param {any} actor
 * @param {Record<string, string>} got
 * @returns {Promise<number>} the points spent
 */
async function payPool(actor, got) {
  const pool = poolsOf(actor).find((p) => p.id === got.pool);
  const spent = pool ? Math.max(0, Math.min(pool.value, Math.trunc(Number(got.spend) || 0))) : 0;
  if (pool && spent) {
    await inTurn(actor, () => {
      const now = actor.getFlag(MODULE_ID, "foe")?.pools;
      return actor.setFlag(MODULE_ID, "foe", { pools: update("pools", now, pool.id, { value: (read("pools", now).find((p) => p.id === pool.id)?.value ?? 0) - spent }) });
    });
  }
  return spent;
}

/**
 * A foe's test of something other than an attack: 1d6 plus what the GM types and spends.
 * @param {{actor: any, name: string, difficulty: number}} from
 * @returns {Promise<number|null>} the result, or null when the window is closed
 */
export async function rollFoeTest({ actor, name, difficulty }) {
  const got = await ask(t("TestTitle", { name: `${actor.name}: ${name}` }), field(t("Bonus"), "bonus", 0, { type: "number", step: 1 }) + poolFields(poolsOf(actor)) + blindField(actor), t("Roll"));
  if (!got) return null;
  const b = Math.trunc(Number(got.bonus) || 0) + (await payPool(actor, got)) - (blindPick(actor, got)?.n ?? 0);
  const roll = await new foundry.dice.Roll(b ? `1d6 + ${b}` : "1d6").evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: t("FoeTest", { name, n: difficulty }) }));
  return Number(roll.total);
}

/**
 * A foe's attack: 1d6 plus the bonus the foe sheet holds, with any extra the
 * roller types; the table reads the result against the target's Threshold.
 * @param {{actor: any, name: string, ability: string, bonus: number, modifier?: number, fixed?: number, tracks?: ("health"|"morale")[], dodgeable?: boolean, ranges?: number[], route?: import("./layout.mjs").Route}} from the bonus to hit; the damage a hit's damage roll offers: a modifier, or fixed damage; the tracks a hit hurts and whether it can be dodged, as the attack item says
 */
export async function rollFoeAttack({ actor, name, ability, bonus, modifier = 0, fixed = 0, tracks, dodgeable, ranges, route }) {
  const hinder = fieldPenalty(actor, tracks ?? []);
  const maneuvers = "maneuverLoss" in rulesValues() || optionOn("maneuverTest");
  // a foe's pools may be spent on the attack, a point for a point, as a hero's ability is
  const pools = poolsOf(actor);
  const target = targetsNow().length === 1 ? /** @type {any} */ (foundry.utils.fromUuidSync(targetsNow()[0].uuid))?.actor : null;
  const broken = maneuvers ? possessionBonus(target) : 0;
  const got = await ask(
    t("AttackTitle", { name }),
    field(t("Bonus"), "bonus", bonus, { type: "number", step: 1 }) +
      poolFields(pools) +
      (hinder.total ? `<p class="sots-roll-raise">${esc(t("Raised", { n: hinder.total, why: hinder.parts.join(", ") }))}</p>` : "") + (maneuvers ? field(t("Maneuver"), "maneuver", "", { type: "text", placeholder: t("ManeuverHint") }) : "") +
      (broken ? `<div class="form-group"><label>${esc(game.i18n?.format("SOTS-EXTRAS.Defeat.Possession", { n: String(rulesValues().brokenBonus), name: target.name }) ?? "")}</label><input type="checkbox" name="possess"></div>` : "") +
      blindField(actor) +
      field(t("DamageModifier"), "damageModifier", 0, { type: "number", step: 1 }),
    t("Roll"),
  );
  if (!got) return;
  const spent = await payPool(actor, got);
  const b = Math.trunc(Number(got.bonus) || 0) + spent + (got.possess ? broken : 0);
  const blind = blindPick(actor, got);
  if (blind) {
    hinder.total += blind.n;
    hinder.parts.push(blind.why);
  }
  const maneuver = String(got.maneuver ?? "").trim();
  await post(actor, b ? `1d6 + ${b}` : "1d6", t("AttackFlavor", { name }), { kind: "attack", ability, name, modifier, fixed, ...(spent ? { spent } : {}), ...(ranges?.length ? { ranges } : {}), ...(hinder.total ? { penalty: hinder.total, penaltyWhy: hinder.parts.join(", ") } : {}), extra: damageExtra(got), ...(maneuver ? { maneuver } : {}), ...(tracks ? { tracks } : {}), ...(dodgeable !== undefined ? { dodgeable } : {}), ...(route ? { route } : {}) });
}

/**
 * @param {any} actor
 * @param {string} formula
 * @param {string} flavor
 * @param {{kind: "attack"|"damage", ability: string, name?: string, modifier?: number, fixed?: number, spent?: number, targets?: {uuid: string, name: string}[], maneuver?: string, extra?: any, tracks?: ("health"|"morale")[], dodgeable?: boolean, ranges?: number[], penalty?: number, penaltyWhy?: string, route?: import("./layout.mjs").Route}} card
 */
export async function post(actor, formula, flavor, card) {
  const roll = await new foundry.dice.Roll(formula).evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor, flags: { "sots-extras": { card: { ...card, targets: card.targets ?? targetsNow() } } } }));
}
