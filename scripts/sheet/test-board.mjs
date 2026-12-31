/**
 * The window of a General test, an attack among them, drawn from what holds for it (test-facts.mjs).
 */
import { gmBlank, limitNote, toldField } from "./told.mjs";
import { putsFields } from "./maneuver-fields.mjs";
import { hallRow } from "../rules/sanctum.mjs";
import { wealthExtra } from "../rules/wealth-test.mjs";
import { planned } from "./board.mjs";
import { targetsNow } from "./card-store.mjs";
import { groupOf, itemColor } from "./ability-groups.mjs";
import { boardHead, damageRow, extra, extras, oddsBand, pointsRow, sumRow, switchField } from "./board-parts.mjs";
import { drawPieces } from "./pieces.mjs";
import { savePieces, saveValue } from "./board-save.mjs";
import { signed } from "./how-math.mjs";
import { bestBonus, bestPick } from "./best-thing.mjs";
import { isCorruption } from "../rules/corruption-cost.mjs";
import { blindField } from "../rules/blind.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { WAYS } from "../rules/twice.mjs";
import { lockHtml } from "../locks.mjs";
import { toLoad } from "../rules/loading.mjs";
import { aidFor, alliesOf } from "../rules/teamwork.mjs";
import { readyNow } from "../rules/unrated.mjs";
import { leaveNotes } from "./leave.mjs";
import { mayAsk } from "../rules/assist.mjs";
import { healsTrack } from "../rules/healing.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { EITHER, anyFields } from "./any-ability.mjs";
import { field } from "./ask.mjs";
import { levelPicks, notesOf, oneTarget, saveStood, saysGood, saysNoTarget, saysOut } from "./board-says.mjs";
import { boughtFields, ordinaryDice } from "./damage-roll.mjs";
import { piecesFor, toldOfIt, unloaded, weaponDamage } from "./test-facts.mjs";
import { affects } from "../rules/sorcery-track.mjs";

const t = words("Roll");
const board = words("Board");
const locks = words("Lock.Why");

/** @typedef {import("./test-facts.mjs").Facts} Facts */

const row = (/** @type {string} */ label, /** @type {string} */ input, cls = "") => `<div class="form-group ${cls}"><label>${esc(label)}</label>${input}</div>`;

/** A box to tick for something that makes the test easier by so much. */
const tick = (/** @type {string} */ label, /** @type {string} */ name, /** @type {number} */ adds, on = false) => row(label, `<input type="checkbox" name="${name}" data-adds="${adds}" ${on ? "checked" : ""}>`);

/**
 * @param {string} label
 * @param {string} name
 * @param {{id: string, label: string, attrs?: string}[]} choices
 * @param {string} [none] the option that picks nothing
 */
const choose = (label, name, choices, none = `<option value="">${esc(t("None"))}</option>`) =>
  choices.length ? row(label, `<select name="${name}">${none}${choices.map((o) => `<option value="${esc(o.id)}" ${o.attrs ?? ""}>${esc(o.label)}</option>`).join("")}</select>`) : "";

/**
 * Teamwork, as the dialog offers it: the ally the damage goes to, and the help
 * already waiting for this attacker.
 * @param {any} actor
 */
export function teamField(actor) {
  const says = (/** @type {string} */ key, data = {}) => esc(game.i18n?.format(`SOTS-EXTRAS.Team.${key}`, data) ?? key);
  const allies = alliesOf(actor);
  const waiting = aidFor(actor);
  return (
    (waiting.length ? `<p class="sots-roll-aid">${says("Waiting", { list: waiting.map((a) => game.i18n?.format("SOTS-EXTRAS.Team.Dice", { n: String(a.dice), by: a.by, foe: a.foe })).join(", ") })}</p>` : "")
    + (allies.length ? `<div class="form-group"><label>${says("Pick")}</label><select name="help"><option value="">${esc(t("None"))}</option>${allies.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div>` : "")
  );
}

/** @param {Facts} at */
const headOf = ({ item, options, actor, combat, first }) =>
  boardHead({ name: item.name, who: actor?.name, category: groupOf(item), color: itemColor(item), track: first, attack: combat })
  + anyFields(item, options.any)
  + saysGood(item)
  + (options.any?.attack ? switchField(t("Any.Hurts"), "track", EITHER.map((x) => ({ id: x, label: t(`Track.${x}`) })), first) : "")
  + (options.on?.says ? `<p class="sots-roll-any">${esc(options.on.says)}</p>` : "")
  + saysOut(actor, Boolean(options.out), "NoActions")
  + saysNoTarget(options.missing);

/** @param {Facts} at */
const oddsOf = ({ combat, loss, tries, things }) => `<div class="sots-odds-row">${oddsBand()}${
  tries.length ? bestPick(t(combat ? "ReadyWith" : "TryWith"), tries, loss ? `data-lifts="${loss}"` : "") : bestPick(t("Best", { n: bestBonus() }), things, `data-adds="${bestBonus()}"`)}</div>`;

/** The row of points where there are no ranks to have any. */
const noPoints = () => `<div class="sots-points"><b>${esc(board("Points"))}</b> <i>${esc(t("Leave.points"))}</i></div>`;

/** The points the roll may spend; those added once the die is seen are asked for then. */
function pointsOf(/** @type {Facts} */ { item, least, pool, leave }) {
  if (optionOn("pointsAfter")) return "";
  return leave && !pool ? noPoints() : pointsRow({ name: "spend", value: Math.max(least, planned(item)), min: least, max: pool, category: groupOf(item), color: itemColor(item) });
}

/** @param {Facts} at */
const spendsOf = (at) => pointsOf(at) + hallRow(at.item, at.hall);

/**
 * What the window says of an ability with no ranks, or of Sorcery without Corruption.
 * @param {Facts} at
 */
function unratedNotes({ item, actor, key, combat, rating, rules, loss, gives, leave }) {
  const says = (/** @type {string} */ text) => `<p class="sots-roll-unrated">${esc(text)}</p>`;
  const unrated = () => {
    if (loss) return says(t("Unrated", { name: item.name, n: loss }));
    return combat && !(rating > 0) && readyNow(actor) ? says(t("UnratedReady")) : "";
  };
  return (leave ? leaveNotes(item.name) : unrated()) + (key === "sorcery" && !gives && typeof rules.unratedDamage === "number" ? says(t("NoCorruption")) : "");
}

/** @param {Facts} at */
function weaponField(at) {
  const { weapons, held } = at;
  if (weapons.length < 2 && !weapons.some(unloaded)) return "";
  const why = (/** @type {any} */ w) => (unloaded(w) ? `disabled data-held="${esc(locks(toLoad(w) > 1 ? "reloadMore" : "reload", { n: toLoad(w) }))}"` : "");
  return row(t("Weapon"), `<select name="weapon">${weapons.map((w) => `<option value="${esc(w.id)}" ${w === held ? "selected" : ""} data-damage="${weaponDamage(at, w)}" ${why(w)}>${esc(w.name)}</option>`).join("")}</select>`);
}

/** @param {Facts} at */
function sphereField({ instead, ownSpheres, firstSphere, spheres }) {
  const ownPick = () => {
    if (instead) return undefined;
    return ownSpheres.length ? "" : `<option value="">${esc(t("OwnSphere"))}</option>`;
  };
  return choose(t("Sphere"), "sphere", [
    ...ownSpheres.map((s) => ({ id: `own:${s.id}`, label: s.name, attrs: `data-tracks="${affects(s).join(",")}" ${s === firstSphere ? "selected" : ""}` })),
    ...spheres.map((s, i) => ({ id: String(i), label: t(s.track ? "SphereHurts" : "SphereOf", { name: s.name, item: s.from, track: s.track ? t(`Track.${s.track}`) : "" }), attrs: `data-item="${esc(s.id)}" ${s.track ? `data-tracks="${s.track}" data-free` : ""} ${s.own ? "data-own" : ""}` })),
  ], ownPick());
}

/**
 * Which track the attack hurts, and the price of the one the hero did not pick.
 * @param {Facts} at
 */
function trackField({ options, may, first }) {
  if (may.all.length < 2 || options.any) return "";
  const shutMark = (/** @type {"health"|"morale"} */ x) => {
    if (may.open.includes(x)) return "";
    return may.price === null ? "data-shut" : "data-price";
  };
  const pick = row(t("Hurts"), `<select name="track">${may.all.map((x) => `<option value="${x}" ${x === first ? "selected" : ""} ${shutMark(x)}>${esc(t(`Track.${x}`))}</option>`).join("")}</select>`);
  if (may.price === null) return pick;
  const left = Number(may.corruption.system.pool);
  return `${pick}<div class="form-group sots-roll-price" data-price="${may.price}" data-left="${left}" hidden><label>${esc(t("FreeTrack", { n: may.price }))}</label>${lockHtml(`<input type="checkbox" name="freeTrack" ${left >= may.price ? "checked" : ""}>`, left >= may.price ? "" : locks("tooFew", { n: left }))}</div>`;
}

/**
 * What each track and weapon meet, for the board to follow the picks.
 * @param {Facts} at
 */
function metsOf(at) {
  const { weapons, may, held, unseen } = at;
  const met = (/** @type {any} */ weapon, /** @type {"health"|"morale"} */ track) => {
    const { stood, met: over, held: back } = piecesFor(at, weapon, track);
    return { met: unseen ? null : (stood?.own ?? null), says: unseen ? toldOfIt(at, stood, track) : notesOf(stood), html: drawPieces([...over, ...back]) };
  };
  return Object.fromEntries(may.all.map((track) => [track, Object.fromEntries([["", met(held, track)], ...weapons.map((w) => [w.id, met(w, track)])])]));
}

/**
 * What the test meets: the Difficulty, what moves it, and what comes of both.
 * @param {Facts} at
 */
function difficultyRows(at) {
  const { combat, asked, help, first, held, unseen, difficulty } = at;
  const start = piecesFor(at, held, first);
  const startField = () => {
    if (unseen) return '<input name="difficulty" type="hidden" value="">';
    return start.stood ? field(board("Threshold", { track: t(`Track.${first}`) }), "difficulty", String(difficulty), { type: "number", min: 0, step: 1 }) : gmBlank({ label: board("Base"), name: "difficulty", value: difficulty, what: board("Difficulty") });
  };
  return `${(combat ? `<span class="sots-roll-mets" hidden data-mets="${esc(JSON.stringify(metsOf(at)))}"></span>` : "")
    + (combat || asked ? "" : levelPicks(difficulty))
    + sumRow({
      title: board("Difficulty"),
      start: startField(),
      pieces: drawPieces([...start.met, ...start.held]),
      final: unseen ? "" : field(board("Meet"), "final", "", { "type": "number", "step": 1, "data-base": help.bonus }),
    })
  }<p class="sots-roll-met">${esc(unseen ? toldOfIt(at, start.stood, first) : notesOf(start.stood))}</p>${
    help.bonus ? `<p class="sots-roll-aid">${esc(t("Helped", { n: help.bonus }))}</p>` : ""}`;
}

/**
 * How many dice, where more than one may be rolled.
 * @param {Facts} at
 */
function diceField({ dice, many }) {
  if (many) return switchField(t("Dice"), "dice", WAYS.map((way) => ({ id: way || "usual", label: t(`Many.${way || "usual"}`, { n: many[way] }) })), dice || "usual");
  return dice ? row(t(dice === "best" ? "Twice" : "TwiceWorst"), '<input type="checkbox" name="twice" checked>') : "";
}

/**
 * What makes this one test harder or easier, each to tick where it counts.
 * @param {Facts} at
 */
function ticksOf(at) {
  const { actor, key, linked, swim, ills, watched, alert, well, inWell, cure, next, disguise, seer, sensed } = at;
  return [
    swim && tick(t("Swim", { n: swim.n, name: swim.name }), "swim", -swim.n),
    ...ills.map((r, i) => tick(t(r.when ? "Ill" : "IllAll", r), `ill${i}`, -r.n, !r.when)),
    linked ? "" : blindField(actor),
    choose(t("Against"), "watch", watched.map((w) => ({ id: w.id, label: w.label, attrs: `data-adds="${-w.n}"` }))),
    diceField(at),
    alert && tick(t("Notice", { n: alert }), "notice", alert),
    well && field(t("Well", { item: well.name, n: inWell }), "well", 0, { "type": "number", "min": 0, "max": inWell, "step": 1, "data-each": 1 }),
    cure && tick(t("Cure", { item: cure.name, n: cure.n }), "cure", cure.n),
    next && tick(t(`Next.${next.kind}`, { n: signed(next.n) }), "next", next.n, next.on),
    disguise && tick(t("Disguise", { n: signed(disguise) }), "disguise", disguise),
    key === "burglary" && limitNote("Trap"),
    sensed && tick(t("Traps", { name: seer?.name, n: signed(sensed) }), "traps", sensed),
  ].filter(Boolean).join("");
}

/**
 * What an attack does besides: a blow from hiding, a rage, and the damage a hit adds.
 * @param {Facts} at
 */
function hurtsRows(at) {
  const { options, key, combat, held, ambush, fromHiding, rage } = at;
  const own = weaponDamage(at, held);
  const offered = own + (fromHiding ? (ambush?.n ?? 0) : 0);
  return [
    ambush && row(t("Hiding", { n: signed(ambush.n) }), `<input type="checkbox" name="hiding" data-lifts="${ambush.n}" ${fromHiding ? "checked" : ""}>`, "sots-roll-hurts"),
    rage && row(t("Rage", { item: rage.name }), '<input type="checkbox" name="rage">'),
    combat && `<div class="sots-roll-hurts">${damageRow((options.any ? field(t("Any.Dice"), "damageDice", ordinaryDice(), { type: "text" }) : "") + field(t("DamageModifier"), "damageModifier", offered, { "type": "number", "step": 1, "data-own": offered, "data-plain": own }))}</div>`,
    options.any?.attack && `<p class="sots-roll-any">${esc(t("Any.Hint"))}${key === "preparedness" ? ` ${esc(t("Any.Flashback"))}` : ""}</p>`,
  ].filter(Boolean).join("");
}

/**
 * The points besides the ability's own that may go on the test, each source by how many.
 * @param {Facts} at
 */
function pointChoices({ pointBonus, points, lends, halls }) {
  const upTo = (/** @type {number} */ most, /** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ attrs, one = "") => Array.from({ length: most }, (_, i) => {
    const adds = (i + 1) * Number(pointBonus);
    return { id: `${id}:${i + 1}`, label: one && i === 0 ? one : `${name} ×${i + 1} (+${adds})`, attrs: `data-adds="${adds}" ${attrs}` };
  });
  return [
    ...points.flatMap((i) => upTo(Number(i.system.pool), i.id, i.name, isCorruption(i) ? "data-corruption" : "", `${i.name} (${i.system.pool})`)),
    ...lends.flatMap((w) => upTo(w.n, w.id, w.name, `data-item="${esc(w.id)}"`)),
    ...halls.flatMap((h) => upTo(h.n, h.entry, `${h.ability}, ${h.name}`, h.key === "corruption" ? "data-corruption" : "")),
  ];
}

/**
 * What is put away until it is wanted.
 * @param {Facts} at
 */
const extrasOf = (at) => extras([
  extra("point", choose(t("Point", { n: at.pointBonus }), "point", pointChoices(at))),
  optionOn("pointsAfter") ? null : wealthExtra(at.item),
  extra("maneuver", (at.maneuvers ? field(t("Maneuver"), "maneuver", "", { type: "text", placeholder: t("ManeuverHint") }) + putsFields(at.key) : "") + choose(t("ManeuverAid"), "aid", at.aids.map((w) => ({ id: w.id, label: `${w.name} (+${w.n})` })))),
  extra("help", at.combat ? teamField(at.actor) : "", "sots-roll-hurts"),
  extra("bought", at.combat ? boughtFields(at.actor) : "", "sots-roll-hurts"),
  extra("told", toldField(at.key === "sorcery" ? { limit: "Sorcery" } : {})),
  extra("modifier", field(t("TestModifier"), "modifier", 0, { "type": "number", "step": 1, "data-each": 1 })),
]);

/** @param {Facts} at */
export const testBoard = (at) => headOf(at) + oddsOf(at) + spendsOf(at) + unratedNotes(at) + weaponField(at) + sphereField(at) + trackField(at) + difficultyRows(at) + ticksOf(at) + hurtsRows(at) + extrasOf(at);

/** @param {Facts} at */
export const testTitle = ({ item, combat }) => (combat && oneTarget() ? t("AttackAt", { name: item.name, at: targetsNow()[0].name }) : item.name);

/**
 * The window's other buttons: Bind Wounds and Sway also spend points to restore a track,
 * and others may be asked in on a test, before they have been.
 * @param {Facts} at
 */
export function otherWays({ item, options, actor, combat, linked, leave }) {
  const heals = healsTrack(item);
  const fresh = !options.help && !options.retry;
  return {
    heal: heals && fresh ? game.i18n?.format("SOTS-EXTRAS.Heal.Restore", { track: game.i18n.localize(`SOTS-EXTRAS.Heal.${heals}`) }) : undefined,
    others: fresh && !leave && !combat && !linked && !options.words && mayAsk(actor) ? t("AskOthers") : undefined,
  };
}

/**
 * What a changed value is saved to: the target's own Threshold, the fight, the weapon, the GM's own lists.
 * @param {Facts} at
 * @param {Record<string, any>} now the window as it stands
 */
export function testSavers(at, now) {
  const { actor, weapons, may, held, first, loss, ambush, unseen } = at;
  const weapon = /** @type {any} */ (weapons.find((w) => w.id === now.weapon) ?? held);
  const track = may.all.find((x) => x === now.track) ?? first;
  const { stood, met: over, held: back } = piecesFor(at, weapon, track);
  const damage = () => {
    if (!weapon || (now.damageModifier ?? "") === "") return [];
    const added = int(now.damageModifier) - weaponDamage(at, weapon) - (now.best ? loss : 0) - (now.hiding ? (ambush?.n ?? 0) : 0);
    return added ? saveValue(weapon, "system.damage.modifier", Number(weapon.system.damage.modifier) + added, t("DamageModifier")) : [];
  };
  return [
    ...(unseen ? [] : saveStood(stood, track, now)),
    ...savePieces([...over, ...back], now, { actor, target: stood ? oneTarget() : null, track }),
    ...damage(),
  ];
}
