/**
 * Rolls from the hero and foe sheets: a click rolls with every number as it is
 * filled in, a right click opens the window where the roller types over any of
 * them (board.mjs), and the system's own test and spend post the result. Damage and attack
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
 * Investigative points as bonuses, and a hit's damage roll comes prefilled:
 * the spend as the die's floor, a critical's die. Whatever the module works
 * out, a typed modifier adds to it. Once rolled the roll stands: only a best
 * thing in life still adds to it, on its card (best-thing.mjs).
 */
import { abilityPage, gmBlank, limitNote, pendTold, toldField, toldOf } from "./told.mjs";
import { putsFields, readPuts } from "./maneuver-effects.mjs";
import { enemyFields, payEnemy, readEnemy } from "./enemy-point.mjs";
import { hallAsked, hallFor, hallPays, hallPoints, hallRow, hallSpheres } from "../rules/sanctum.mjs";
import { payersOf, testPaid, wealthExtra } from "../rules/wealth-test.mjs";
import { wealthLeft } from "../rules/spending.mjs";
import { boughtHtml, buy, buyFields, followBuy, spentHtml } from "./buy.mjs";
import { MODULE_ID } from "./pack.mjs";
import { abilityKey, roleOf, defaultRole } from "./abilities.mjs";
import { weaponOf, weaponsOf } from "./ability-item.mjs";
import { affliction, ails } from "./afflictions.mjs";
import { boardAsked, plan, planned } from "./board.mjs";
import { hitTracks } from "./layout.mjs";
import { damageModifierOf, pendAttack, targetDifficulty, targetsNow } from "./cards.mjs";
import { howFlag, pendHow } from "./how.mjs";
import { abilityOf, groupColor, groupOf, itemColor, placeOf } from "./ability-groups.mjs";
import { boardHead, damageRow, extra, extras, oddsBand, pickedSum, pointsRow, refreshOdds, showFor, sumRow, switchField } from "./board-parts.mjs";
import { drawPieces, piecesOf, readPieces } from "./pieces.mjs";
import { followSaves, save, savePieces, saveValue } from "./board-save.mjs";
import { finalOf, signed, split, sumLine } from "./how-math.mjs";
import { damageFormula, liftOf, THRESHOLD } from "./damage-math.mjs";
import { addBest, bestBonus, bestPick, tryWithBest, unusedBest, withTerm } from "./best-thing.mjs";
import { read, update } from "./lists.mjs";
import { inTurn, lending } from "./writes.mjs";
import { castSpell, spellsOffered } from "../rules/spells.mjs";
import { bondOf } from "../rules/bond.mjs";
import { rulesNames, rulesValues } from "../rules/rules.mjs";
import { getTable, paletteColor } from "../rules/table-store.mjs";
import { comesTo, eachMakes, usedOf } from "../rules/malus-math.mjs";
import { comparedTo, levelOf, levelsOf } from "../rules/levels.mjs";
import { seesFoe } from "../rules/sees.mjs";
import { bandEntries, heroPenalty, isPastLast } from "../rules/band-watch.mjs";
import { goodFor } from "./temporary.mjs";
import { cureFor, lent, maneuverHelp, readyFor, spendLent, spheresLent, usesOf, wornFor } from "../rules/worn.mjs";
import { sayUse, useUp } from "../rules/uses.mjs";
import { givenBy, nameOf, rankOf, waysOf } from "../rules/ranks.mjs";
import { goBerserk, isBerserk, opened, rageOf } from "../rules/frenzy.mjs";
import { addressCorruption, corruptionWays, followWays, isCorruption, typedWays } from "../rules/corruption.mjs";
import { buyCorruption, corruptionFields, corruptionSpend, strikeArea } from "../rules/area.mjs";
import { castCurse, cursesOffered, drawGlyph, dying, glyphsOffered } from "../rules/curses.mjs";
import { pendRetry } from "../rules/retry.mjs";
import { change, noted, paidFlag, pendPaid, pendUndo, rowChange, spendPoints, tell } from "../rules/undo.mjs";
import { blindField, blindPick } from "../rules/blind.mjs";
import { optionOn } from "../rules/options.mjs";
import { boostChange, boostsOn } from "../rules/boost.mjs";
import { changeEffect, endStat, nowOf } from "../rules/effects.mjs";
import { diceFor, diceOf, formulaOf, manyDice, pendDice, WAYS } from "../rules/twice.mjs";
import { apartNow, damageNow, piercing, readyForRound, watchNow } from "../rules/round-boost.mjs";
import { bandNames, bandTo, coverEntries, fieldPenalty, fight, rangeEntries, reachOf, thrownTo } from "../rules/field.mjs";
import { affects, opensSorcery, setFree, trackChoice } from "../rules/sorcery-track.mjs";
import { shoot, toLoad } from "../rules/loading.mjs";
import { isFoe } from "../rules/sides.mjs";
import { aidFor, alliesOf } from "../rules/teamwork.mjs";
import { readyNow, unratedLoss } from "../rules/unrated.mjs";
import { possessionBonus } from "../rules/defeat.mjs";
import { readyOn } from "../rules/does.mjs";
import { askForHelp, mayAsk } from "../rules/assist.mjs";
import { healWith, healsTrack, pointHeals } from "../rules/healing.mjs";
import { esc, words, textOf } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { closestTo } from "../find.mjs";

const { DialogV2 } = foundry.applications.api;

const t = words("Roll");
const how = words("How");
const board = words("Board");

/**
 * @param {string} label
 * @param {string} name
 * @param {string|number} value
 * @param {Record<string, string|number>} [attrs]
 */
const field = (label, name, value, attrs = {}) =>
  `<div class="form-group"><label>${esc(label)}</label><input name="${name}" value="${esc(String(value))}" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(String(v))}"`).join(" ")}></div>`;

/**
 * The numbers a roll goes by: as filled in, or as the roller leaves them in the window; null when that is closed.
 * @param {string} title
 * @param {string} content
 * @param {string} ok
 * @param {Record<string, string|undefined>} [others] other ways out of the dialog, each answered as `{<its key>: "true"}`
 * @param {{board?: boolean, typed?: Record<string, string>, menu?: any[], savers?: (got: Record<string, any>) => import("./board-save.mjs").Saver[], cls?: string, follow?: (form: HTMLFormElement) => void, many?: string[], width?: number}} [how] cls: a class of its own; follow: keeps its fields in step; many: fields with several answers, each given as a list; board: whether to open the window; typed: fields filled in as if by hand, so what follows from them follows; menu: what else the window's own menu offers; savers: what "Save changes" would save as the window stands, and whether it has that button
 * @returns {Promise<Partial<Record<string, string>>|null>}
 */
export async function ask(title, content, ok, others = {}, { board: asBoard = true, typed = {}, menu = [], savers, cls = "", follow, many = [], width } = {}) {
  const answers = (/** @type {HTMLFormElement} */ form) => {
    const data = new FormData(form);
    return { ...Object.fromEntries(data.entries()), ...Object.fromEntries(many.map((k) => [k, data.getAll(k).map(String)])) };
  };
  if (!asBoard) {
    // the same form, read as it would open
    const form = document.createElement("form");
    form.innerHTML = content;
    const track = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=track]"));
    for (const [name, value] of Object.entries(typed)) {
      const el = /** @type {HTMLInputElement|HTMLSelectElement|null} */ (form.querySelector(`[name="${name}"]`));
      if (el) el.value = value;
    }
    if (track) pairTrack(track);
    return /** @type {any} */ (answers(form));
  }
  const found = (/** @type {Event} */ _event, /** @type {any} */ button) => answers(button.form);
  const buttons = [{ action: "ok", label: ok, default: true, callback: found }];
  for (const [action, label] of Object.entries(others)) if (label) buttons.push({ action, label, default: false, callback: (event, button) => ({ ...found(event, button), [action]: "true" }) });
  // saves what has a home of its own, and rolls nothing
  if (savers) buttons.push({ action: "save", label: game.i18n?.localize("SOTS-EXTRAS.Save.Button") ?? "", default: false, callback: (event, button) => ({ ...found(event, button), save: "true" }) });
  /** @type {any} */
  let open = null;
  const result = await DialogV2.wait(/** @type {any} */ ({
    // what its menu changes is what the window was filled in from: it closes, to be opened anew
    window: { title, controls: menu.map((m) => ({ ...m, onClick: () => {
      void open?.close();
      m.onClick();
    } })) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", ...(cls ? [cls] : [])],
    ...(width ? { position: { width } } : {}),
    content,
    buttons,
    rejectClose: false,
    render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => {
      open = dialog;
      const track = dialog.element.querySelector("select[name=track]");
      if (track) pairTrack(track);
      const form = dialog.element.querySelector("form");
      if (form) refresh(form);
      if (form) follow?.(form);
      if (form) followBuy(form);
      form?.querySelector(".sots-sum:has([name=difficulty]) .sots-sum-pieces")?.setAttribute("data-from", standsFor(form)?.html ?? "");
      if (form && savers) followSaves(form, savers);
      for (const [name, value] of Object.entries(typed)) {
        const el = /** @type {HTMLInputElement|HTMLSelectElement|null} */ (dialog.element.querySelector(`[name="${name}"]`));
        if (!el) continue;
        el.value = value;
        showFor(el);
        for (const kind of ["input", "change"]) el.dispatchEvent(new Event(kind, { bubbles: true }));
      }
    },
  }));
  return /** @type {any} */ (result) ?? null;
}

/** @type {Set<string>} the abilities a click is rolling now, by uuid */
const rolling = new Set();

/** Whether a click on this ability is still being rolled: another waits for a new click. */
export const isRolling = (/** @type {any} */ item) => rolling.has(item.uuid);

/**
 * A test of an ability: rolled at once, or from the window a right click opens.
 * An attack with nobody to meet opens it on either click.
 * @param {any} item a General ability
 * @param {TestOptions} [options]
 * @returns {Promise<boolean>} whether it was rolled, or will be once the others have answered
 */
export async function rollTest(item, options = {}) {
  const asBoard = options.board ?? boardAsked();
  if (isRolling(item)) return false;
  const missing = typeof options.difficulty !== "number" && roleFor(item, options.any).hurts.length > 0 && noTarget();
  const out = !item.system.linkToResource && isPastLast(item.parent);
  if (asBoard || missing || out) return testWith(item, { ...options, board: true, missing, out });
  rolling.add(item.uuid);
  try {
    return await testWith(item, { ...options, board: false });
  } finally {
    rolling.delete(item.uuid);
  }
}

/**
 * What a hit adds to its damage: the weapon's own, and what was typed over it.
 * @param {any} weapon
 * @param {number} own
 * @param {number} typed
 * @param {{n: number, item: any}|null} [more] what an ability adds besides
 * @returns {import("./how.mjs").Row[]}
 */
const damageRows = (weapon, own, typed, more = null) => [
  ...(own ? [{ text: how("Damage", { n: signed(own), name: weapon?.name ?? how("Unranked") }), ...(weapon?.uuid ? { uuid: String(weapon.uuid) } : {}) }] : []),
  ...(more ? [{ text: how("Damage", { n: signed(more.n), name: more.item.name }), uuid: String(more.item.uuid) }] : []),
  ...(typed !== own + (more?.n ?? 0) ? [{ text: how("DamageTyped", { n: signed(typed), was: signed(own + (more?.n ?? 0)) }) }] : []),
];

/**
 * The window's own choice of which ability it is for. A change closes it and opens the one for the new choice.
 * @typedef {{items: any[], attack?: boolean, open: (id: string, attack: boolean) => void}} Any attack: whether a General ability is used as the attack
 */

/** @type {("health"|"morale")[]} */
const EITHER = ["health", "morale"];

/**
 * An ability's part in the rules, or the one it is given for this roll: any General ability may be the attack (core p. 39).
 * @param {any} item
 * @param {Any} [any]
 */
const roleFor = (item, any) => (any ? { ...roleOf(item, MODULE_ID), choose: false, hurts: any.attack ? EITHER : [] } : roleOf(item, MODULE_ID));

/**
 * @param {any} item the ability the window is open for
 * @param {Any} [any]
 */
const anyFields = (item, any) =>
  any
    ? `<div class="form-group"><label>${esc(t("Any.Ability"))}</label><select name="anyAbility">${any.items.map((i) => `<option value="${esc(i.id)}" ${i === item ? "selected" : ""}>${esc(t("Any.Left", { name: i.name, n: Math.max(0, Number(i.system.pool) || 0) }))}</option>`).join("")}</select></div>${
      any.attack === undefined || !fight() ? "" : switchField(t("Any.For"), "anyUse", [{ id: "attack", label: t("Any.Attack") }, { id: "test", label: t("Any.Test") }], any.attack ? "attack" : "test")}`
    : "";

/**
 * @param {HTMLFormElement} form
 * @param {Any} any
 */
function followAny(form, any) {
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

/**
 * A window for any of a hero's abilities of one kind: the Investigative spend,
 * or the General test, which in a fight may be the attack. The abilities made
 * for attacks have buttons of their own there, so it offers them for a test alone.
 * @param {any} actor
 * @param {"investigativeAbility"|"generalAbility"} kind
 * @param {string} [id] the ability it opens with; else the first with points left
 * @param {boolean} [attack]
 */
export async function useAny(actor, kind, id = "", attack = Boolean(fight())) {
  const general = kind === "generalAbility";
  /** @type {any[]} */
  const items = actor.items.filter((/** @type {any} */ i) => i.type === kind && !i.system.linkToResource && !(general && attack && roleOf(i, MODULE_ID).hurts.length));
  items.sort((a, b) => String(a.name).localeCompare(String(b.name), game.i18n?.lang));
  const item = items.find((i) => i.id === id) ?? items.find((i) => Number(i.system.pool) > 0) ?? items[0];
  if (!item) return;
  /** @type {Any} */
  const any = { items, ...(general ? { attack } : {}), open: (next, as) => {
    void useAny(actor, kind, next, as);
  } };
  if (general) await rollTest(item, { board: true, any });
  else await spendInvestigative(item, { board: true, any });
}

/**
 * Picks a pocket: a test that takes no action, once a round (core p. 38). A second one in the round opens the window, which says so.
 * @param {any} item
 * @param {string} name the Talent's
 */
export async function pickPocket(item, name) {
  const { pocketTest, pocketSeen, pocketRange } = rulesValues();
  const now = fight()?.started ? `${fight().id}:${fight().round}` : "";
  const again = now !== "" && item.getFlag(MODULE_ID, "pocketAt") === now;
  // whoever is aimed at, where the maps say they stand
  const aim = targetsNow().at(0);
  const at = aim ? bandTo(item.parent, /** @type {any} */ (foundry.utils.fromUuidSync(aim.uuid))?.actor) : 0;
  const far = aim && typeof pocketRange === "number" && at > pocketRange ? t("Pocket.Far", { target: aim.name, name, range: bandNames()[at - 1] ?? "" }) : "";
  const pocketHint = () => {
    if (again) return t("Pocket.Again", { name });
    return far ? "" : t("Pocket.Hint", { name });
  };
  const rolled = await rollTest(item, {
    board: again || Boolean(far) || boardAsked(),
    ...(typeof pocketTest === "number" ? { difficulty: pocketTest } : {}),
    on: {
      label: name,
      rows: [],
      ...(typeof pocketSeen === "number" ? { offers: { seen: { label: t("Pocket.Seen"), entries: [{ id: "seen", name: t("Pocket.Notice"), n: -pocketSeen }] } } } : {}),
      says: [pocketHint(), far].filter(Boolean).join(" "),
    },
  });
  if (rolled && now) await item.setFlag(MODULE_ID, "pocketAt", now);
}

/**
 * Hides a weapon on oneself: a Stealth test whose Difficulty the book leaves to the GM (core p. 132), so its window opens every time.
 * @param {any} item the hero's Stealth
 * @param {any} weapon
 */
export const hideWeapon = (item, weapon) =>
  rollTest(item, { board: true, typed: { difficulty: "" }, on: { label: "", rows: [], what: { text: t("Hide", { name: weapon.name }), uuid: String(weapon.uuid) }, says: t("HideHint") } });

/** An attack in a fight needs someone to meet; outside one it rolls for the table to read. */
const noTarget = () => Boolean(fight()) && !targetsNow().length;

/** What the window says of a hero who is defeated: the rules leave them nothing to do here, and the GM may let them. */
const saysOut = (/** @type {any} */ actor, /** @type {boolean} */ out, /** @type {string} */ key) => (out ? `<p class="sots-roll-missing">${esc(game.i18n?.format(`SOTS-EXTRAS.Defeat.${key}`, { name: actor.name }) ?? key)}</p>` : "");

/** What the window says of points lent for one use: the GM judges whether it fits. */
const saysGood = (/** @type {any} */ item) => (goodFor(item) ? `<p>${esc(game.i18n?.format("SOTS-EXTRAS.Temporary.GoodFor", { what: goodFor(item) }) ?? "")}</p>` : "");

/** What the window says where an attack has nobody to meet. */
const saysNoTarget = (/** @type {boolean|undefined} */ missing) => (missing ? `<p class="sots-roll-missing">${esc(t("NoTarget"))}</p>` : "");

/**
 * @typedef {{difficulty?: number, help?: {bonus: number, raise: number, paid?: import("../rules/undo.mjs").Change[]}, disease?: boolean, resist?: boolean, noticed?: boolean, retry?: import("../rules/retry.mjs").Retry, spell?: {maneuver: string, point: string}, board?: boolean, menu?: any[], missing?: boolean, out?: boolean, typed?: Record<string, string>, on?: On, any?: Any, words?: string}} TestOptions a Difficulty to offer instead, what the others in on it do to the test, whether it resists a disease, or anything that ails, the failed test it tries again, and the spell it casts: its words as the Maneuver, and its Corruption as the point picker names it; board: whether to open the window; menu: what else the window's menu offers; missing: nobody is targeted; out: the hero is defeated; typed: fields filled in as if by hand; on: what else it stands at; any: the window's own choice of ability; words: all a player is told of the Difficulty given, where the GM keeps the number
 */

/** @typedef {{label: string, rows: import("./how-math.mjs").Row[], offers?: Record<string, {label: string, entries: import("../pick-math.mjs").Entry[]}>, says?: string, what?: import("./how-math.mjs").Row}} On what: what the test is for, a line on its card; values of whoever asks for the roll, each with a key of its own: a pick on the board like any other; offers: picks that start off; says: a line of its own on the board */

/** Their picks' labels, by key. */
const labelled = (/** @type {On|undefined} */ on) => ({ ...on?.offers, ...Object.fromEntries((on?.rows ?? []).map((r) => [String(r.key), { label: String(on?.label), entries: [] }])) });

/** The actor of the only target; null with none, or several. */
const oneTarget = (at = targetsNow()) => (at.length === 1 ? (/** @type {any} */ (foundry.utils.fromUuidSync(at[0].uuid))?.actor ?? null) : null);

/** @typedef {NonNullable<ReturnType<typeof targetDifficulty>>} Stood what an attack meets */

/**
 * The picks of what a target stands behind and how far off it is.
 * @param {Stood|null} stood
 * @param {string} ability
 * @param {number[]} reach
 * @param {number} most the last band it can be thrown to
 */
const stoodPieces = (stood, ability, reach, most) =>
  stood
    ? piecesOf(stood.rows, {
        cover: { label: how("Piece.cover"), entries: coverEntries(), value: String(stood.rows.find((r) => r.key === "cover")?.n ?? 0) },
        range: { label: how("Piece.range"), entries: rangeEntries(ability, reach, most), value: stood.at ? String(stood.at) : "" },
      })
    : [];

/** The attacker's own cover, which is in their way too. */
const ownCoverList = () => (coverEntries().length ? { ownCover: { label: how("Piece.ownCover"), entries: coverEntries().filter((e) => e.n > 0) } } : {});

/** The Difficulty a test has when nobody sets one; blank while the system has none. */
export function usualDifficulty() {
  try {
    const usual = game.settings?.get("investigator", "defaultTestDifficulty");
    return usual ?? "";
  } catch {
    // no such setting on this system version: leave it to the GM
    return "";
  }
}

/** How a Difficulty stands to the usual one, in words. */
export const thanUsual = (/** @type {number} */ n, /** @type {number|string} */ usual = usualDifficulty()) => (usual === "" ? "" : how(`Than.${comparedTo(levelsOf(getTable("difficulty")), Number(usual), n)}`));

/**
 * A target's Threshold in words, for a player who may not see the number.
 * @param {number|undefined} n
 * @param {"health"|"morale"} track
 * @param {number|string} usual the Difficulty a test has when nobody sets one
 */
const inWords = (n, track, usual) =>
  n === undefined || usual === "" ? "" : how("Words", { track: t(`Track.${track}`), than: thanUsual(n, usual) });

/**
 * A Threshold typed over, for the target's own sheet. One a boost or a special stands in for is not the sheet's to write.
 * @param {Stood|null} stood
 * @param {"health"|"morale"} track
 * @param {Record<string, any>} now
 * @param {any} [target] whose sheet it is
 */
function saveStood(stood, track, now, target = oneTarget()) {
  const at = `system.stats.${THRESHOLD[track]}`;
  return target && stood && foundry.utils.getProperty(target, at) === stood.own ? saveValue(target, at, now.difficulty, board("Threshold", { track: t(`Track.${track}`) })) : [];
}

/** What a sheet says apart from its numbers, such as a range out of reach. */
const notesOf = (/** @type {Stood|null} */ stood) => (stood?.rows ?? []).filter((r) => r.n === undefined).map((r) => r.text).join(", ");

/**
 * @param {any} item
 * @param {TestOptions} options
 * @returns {Promise<boolean>}
 */
async function testWith(item, options) {
  // what may be spent: a hero strains Health and Morale below 0 on their own tests, down to the track's Min (core pp. 77 and 81)
  const pool = Math.max(0, Number(item.system.pool ?? 0) - (item.system.linkToResource ? Number(item.system.min) || 0 : 0));
  // the system's own default Difficulty; blank when it has none, so the GM sets it
  /** @type {number|string} */
  let difficulty = usualDifficulty();
  const usual = difficulty;
  // a combat test against one target rolls against that target's Threshold
  const role = roleFor(item, options.any);
  const actor = item.parent;
  const key = abilityKey(item, MODULE_ID);
  const combat = role.hurts.length > 0;
  // each weapon the hero may attack with, and the Threshold met with it: the field's distance and cover are in it
  const weapons = combat ? weaponsOf(actor, key) : [];
  const unloaded = (/** @type {any} */ w) => toLoad(w) > 0;
  // one attack hurts Health or Morale: the hero's pick first, the other where the rules let them have it
  const may = options.any ? { all: role.hurts, open: role.hurts, price: null, corruption: null } : trackChoice(item);
  // with no Sorcery to attack with, Warfare and Sway do what the hero's Spheres can
  const instead = combat && key !== "sorcery" && optionOn("noSorcery");
  const ownSpheres = key === "sorcery" || instead ? [...read("spheres", actor?.getFlag(MODULE_ID, "sheet")?.spheres), ...hallSpheres(actor)].filter((s) => s.name && (!instead || affects(s).some((x) => may.open.includes(x)))) : [];
  // the first Sphere that can do what the hero may is the one offered
  const firstSphere = instead ? undefined : ownSpheres.find((s) => affects(s).some((x) => may.open.includes(x))) ?? ownSpheres[0];
  const first = may.all.find((x) => !firstSphere || affects(firstSphere).includes(x)) ?? may.all[0];
  const meets = (/** @type {any} */ weapon, /** @type {"health"|"morale"} */ track = first) => (combat ? targetDifficulty([track], actor, { ability: key, reach: reachOf(key, weapon), most: thrownTo(weapon?.system.tags) }) : null);
  const strongest = weaponOf(actor, key);
  const held = unloaded(strongest) ? (weapons.find((w) => !unloaded(w)) ?? null) : strongest;
  const met = meets(held);
  if (met) difficulty = met.own;
  if (typeof options.difficulty === "number") difficulty = options.difficulty;
  // another try meets the same Difficulty, for more points
  if (options.retry) difficulty = options.retry.typed ?? "";
  const least = options.retry?.least ?? 0;
  const rules = rulesValues();
  // the damage a hit adds before anything typed: the weapon's, less for an ability with no rank
  const weaponDamage = (/** @type {any} */ w) => damageModifierOf(w, ready ? 1 : rating, actor, key);
  const rating = Number(item.system.rating ?? 0);
  // no ranks in it: the damage that costs, until a best thing in life sets it aside for the round
  let ready = false;
  const loss = combat ? unratedLoss(actor, rating) : 0;
  // a blow from hiding does more for someone skilled at it
  const sly = key === "warfare" ? rankedIn(actor, "skulduggery") : null;
  const ambush = sly && Number(rules.hiddenDamage) > 0 ? { item: sly, n: Number(rules.hiddenDamage) * sly.n } : null;
  const fromHiding = Boolean(ambush && nowOf(actor).hidden);
  // the hero's bands raise every General test but Health's and Morale's own; the dialog says by how much
  const bands = item.system.linkToResource ? [] : heroPenalty(actor);
  const help = options.help ?? { bonus: 0, raise: 0, paid: [] };
  // what stands before anything is picked, for the track the attack hurts
  const standing = (/** @type {"health"|"morale"|undefined} */ track) => [...(options.on?.rows ?? []), ...bands, ...(item.system.linkToResource ? [] : fieldPenalty(actor, track ? [track] : [], key)), ...(help.raise ? [{ key: "others", n: help.raise, text: how("Eases", { n: signed(help.raise), name: t("Others") }) }] : [])];
  // a Difficulty given beforehand is not the target's Threshold: what the target stands behind is not in it
  const stands = (/** @type {any} */ weapon, /** @type {"health"|"morale"} */ track) => (typeof options.difficulty === "number" || options.retry ? null : meets(weapon, track));
  /** The picks of the Difficulty: the target's cover and range, then what holds the roller back. */
  const piecesFor = (/** @type {any} */ weapon, /** @type {"health"|"morale"} */ track) => {
    const stood = stands(weapon, track);
    return {
      stood,
      met: stoodPieces(stood, key, reachOf(key, weapon), thrownTo(weapon?.system.tags)),
      held: piecesOf(standing(track), item.system.linkToResource ? labelled(options.on) : { ...labelled(options.on), band: { label: how("Piece.band"), entries: bandEntries() }, ...(combat ? ownCoverList() : {}) }),
    };
  };
  // a Threshold the roller may not see is met all the same: the board and the card say it in words
  // so is a Difficulty the GM asked for in words
  const asked = options.words && !game.user?.isGM ? how("InWords", { than: options.words }) : "";
  const unseen = Boolean(asked) || (Boolean(stands(held, first)) && !seesFoe(oneTarget(), "threshold"));
  const says = (/** @type {Stood|null} */ stood, /** @type {"health"|"morale"} */ track) => asked || inWords(stood?.own, track, usual);
  const heals = healsTrack(item);
  // an ability with no ranks may be tried by checking off a best thing in life (core p. 17), an attack with one made without its drawbacks (p. 70)
  const ranked = rating > 0;
  const tries = (combat ? loss > 0 : !item.system.linkToResource && !ranked) ? unusedBest(actor) : [];
  // any other roll may take its bonus on the die
  const things = tries.length || optionOn("bestReroll") ? [] : unusedBest(actor);
  // the bonuses an attack may take, each offered once its rules value is set
  const pointBonus = combat ? rules.attackSpendBonus : rules.generalSpendBonus;
  const points = typeof pointBonus === "number" ? (actor?.items ?? []).filter((/** @type {any} */ i) => i.type === "investigativeAbility" && Number(i.system.pool) > 0) : [];
  // what the gear on the hero does here: points it lends to Sorcery, weight in the water, help with a Maneuver
  // an item that opens Spheres answers only to someone Corruption has a hold on
  const corrupted = key === "sorcery" && (actor?.items ?? []).some((/** @type {any} */ i) => isCorruption(i) && Number(i.system.rating) > 0);
  const gives = corrupted || (actor?.items ?? []).some((/** @type {any} */ i) => opensSorcery(i) && Number(i.system.rating) > 0);
  const spheres = corrupted ? spheresLent(actor) : [];
  const lends = key === "sorcery" && typeof pointBonus === "number" ? lent(actor).filter((w) => corrupted || !actor.items.get(w.id).system.fields.spheres) : [];
  // what the sanctum adds, to this ability and of the Investigative points behind an attack
  const hall = optionOn("pointsAfter") ? null : hallFor(item);
  const halls = typeof pointBonus === "number" ? hallPoints(actor) : [];
  const well = key === "sorcery" ? readyFor(actor, "pool")[0] : undefined;
  const inWell = well ? (usesOf(actor.items.get(well.id))?.left ?? 0) : 0;
  const cure = options.disease ? cureFor(actor) : null;
  const heldBonus = () => {
    if (key === "stealth") return "nextStealth";
    if (key === "preparedness") return "nextPrepared";
    return item.system.linkToResource ? "nextResist" : "";
  };
  // what someone's point put on for the next test of this kind: used up by it
  const kind = heldBonus();
  const next = kind && Number(nowOf(actor)[kind]) ? { kind, n: Number(nowOf(actor)[kind]), on: kind !== "nextResist" || Boolean(options.resist) } : null;
  // in disguise all scene, but only against being recognized (core p. 135)
  const disguise = key === "stealth" ? Number(nowOf(actor).disguise) || 0 : 0;
  // a sense of disaster, for whoever looks for traps
  const seer = key === "burglary" ? rankedIn(actor, "prophecy") : null;
  const sensed = seer ? (Number(rules.trapSense) || 0) * seer.n : 0;
  const dice = diceOf(actor, key);
  const many = manyDice(actor);
  const rage = combat && key === "warfare" && fight() && !isBerserk(actor) ? rageOf(actor) : null;
  const swim = key === "athletics" ? wornFor(actor, "swim")[0] : undefined;
  // what a disease's stage adds to tests of this ability, for what its item says they are to do
  const ills = combat ? [] : (actor?.items ?? []).filter(ails).map((/** @type {any} */ i) => ({ name: i.name, ...affliction(i).raises })).filter((/** @type {any} */ r) => r.n && r.on.toLowerCase() === item.name.toLowerCase());
  const watchedBy = () => {
    if (key === "stealth") return watchers(["alertness", "stealth"]);
    return key === "burglary" ? watchers(["stealth"]) : [];
  };
  // a foe's senses against one who sneaks, its stealth against one who looks for it, and the hero's own Alertness
  const watched = watchedBy();
  const alert = combat || options.noticed || item.system.linkToResource ? 0 : alertOf(actor);
  const maneuvers = combat && ("maneuverLoss" in rules || optionOn("maneuverTest"));
  const aids = maneuvers ? maneuverHelp(actor, weapons) : [];
  const choose = (/** @type {string} */ label, /** @type {string} */ name, /** @type {{id: string, label: string, attrs?: string}[]} */ choices, none = `<option value="">${esc(t("None"))}</option>`) =>
    choices.length ? `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${none}${choices.map((o) => `<option value="${esc(o.id)}" ${o.attrs ?? ""}>${esc(o.label)}</option>`).join("")}</select></div>` : "";
  // what each track and weapon meet, for the board to follow the picks
  const mets = () => Object.fromEntries(may.all.map((track) => [track, Object.fromEntries([["", held], ...weapons.map((w) => [w.id, w])].map(([id, w]) => {
    const { stood, met: over, held: back } = piecesFor(w, track);
    return [id, { met: unseen ? null : (stood?.own ?? null), says: unseen ? says(stood, track) : notesOf(stood), html: drawPieces([...over, ...back]) }];
  }))]));
  const start = piecesFor(held, first);
  // what a changed value is saved to: the target's own Threshold, the fight, the weapon, the GM's own lists
  const savers = (/** @type {Record<string, any>} */ now) => {
    const weapon = /** @type {any} */ (weapons.find((w) => w.id === now.weapon) ?? held);
    const track = may.all.find((x) => x === now.track) ?? first;
    const { stood, met: over, held: back } = piecesFor(weapon, track);
    const lifted = loss && now.best ? loss : 0;
    const added = int(now.damageModifier) - weaponDamage(weapon) - lifted - (now.hiding ? (ambush?.n ?? 0) : 0);
    return [
      ...(unseen ? [] : saveStood(stood, track, now)),
      ...savePieces([...over, ...back], now, { actor, target: stood ? oneTarget() : null, track }),
      ...(weapon && added && now.damageModifier !== undefined && now.damageModifier !== "" ? saveValue(weapon, "system.damage.modifier", Number(weapon.system.damage.modifier) + added, t("DamageModifier")) : []),
    ];
  };
  const diceField = () => {
    if (many) return switchField(t("Dice"), "dice", WAYS.map((way) => ({ id: way || "usual", label: t(`Many.${way || "usual"}`, { n: many[way] }) })), dice || "usual");
    return dice ? `<div class="form-group"><label>${esc(t(dice === "best" ? "Twice" : "TwiceWorst"))}</label><input type="checkbox" name="twice" checked></div>` : "";
  };
  const startField = () => {
    if (unseen) return '<input name="difficulty" type="hidden" value="">';
    return start.stood ? field(board("Threshold", { track: t(`Track.${first}`) }), "difficulty", String(difficulty), { type: "number", min: 0, step: 1 }) : gmBlank({ label: board("Base"), name: "difficulty", value: difficulty, what: board("Difficulty") });
  };
  const ownPick = () => {
    if (instead) return undefined;
    return ownSpheres.length ? "" : `<option value="">${esc(t("OwnSphere"))}</option>`;
  };
  const unratedNote = () => {
    if (loss) return `<p class="sots-roll-unrated">${esc(t("Unrated", { name: item.name, n: loss }))}</p>`;
    return combat && !(rating > 0) && readyNow(actor) ? `<p class="sots-roll-unrated">${esc(t("UnratedReady"))}</p>` : "";
  };
  const got = await ask(
    combat && oneTarget() ? t("AttackAt", { name: item.name, at: targetsNow()[0].name }) : t(combat ? "AttackTitle" : "TestTitle", { name: item.name }),
    `${boardHead({ name: item.name, who: actor?.name, category: groupOf(item), color: itemColor(item), track: first, attack: combat })
    + anyFields(item, options.any)
    + saysGood(item)
    + (options.any?.attack ? switchField(t("Any.Hurts"), "track", EITHER.map((x) => ({ id: x, label: t(`Track.${x}`) })), first) : "")
    + (options.on?.says ? `<p class="sots-roll-any">${esc(options.on.says)}</p>` : "")
    + saysOut(actor, Boolean(options.out), "NoActions")
    + saysNoTarget(options.missing)
    }<div class="sots-odds-row">${oddsBand()}${tries.length ? bestPick(t(combat ? "ReadyWith" : "TryWith"), tries, loss ? `data-lifts="${loss}"` : "") : bestPick(t("Best", { n: bestBonus() }), things, `data-adds="${bestBonus()}"`)}</div>${
      // points added once the die is seen are asked for then
      optionOn("pointsAfter") ? "" : pointsRow({ name: "spend", value: Math.max(least, planned(item)), min: least, max: pool, category: groupOf(item), color: itemColor(item) })
    }${hallRow(item, hall)
    }${unratedNote()
    }${key === "sorcery" && !gives && typeof rules.unratedDamage === "number" ? `<p class="sots-roll-unrated">${esc(t("NoCorruption"))}</p>` : ""
    }${weapons.length > 1 || weapons.some(unloaded)
      ? `<div class="form-group"><label>${esc(t("Weapon"))}</label><select name="weapon">${weapons.map((w) => `<option value="${esc(w.id)}" ${w === held ? "selected" : ""} data-damage="${weaponDamage(w)}" ${unloaded(w) ? "disabled" : ""}>${esc(unloaded(w) ? t(toLoad(w) > 1 ? "ToReloadMore" : "ToReload", { name: w.name, n: toLoad(w) }) : w.name)}</option>`).join("")}</select></div>`
      : ""
    }${choose(t("Sphere"), "sphere", [
      ...ownSpheres.map((s) => ({ id: `own:${s.id}`, label: s.name, attrs: `data-tracks="${affects(s).join(",")}" ${s === firstSphere ? "selected" : ""}` })),
      ...spheres.map((s, i) => ({ id: String(i), label: t(s.track ? "SphereHurts" : "SphereOf", { name: s.name, item: s.from, track: s.track ? t(`Track.${s.track}`) : "" }), attrs: `data-item="${esc(s.id)}" ${s.track ? `data-tracks="${s.track}" data-free` : ""} ${s.own ? "data-own" : ""}` })),
    ], ownPick())
    }${may.all.length > 1 && !options.any
      ? `<div class="form-group"><label>${esc(t("Hurts"))}</label><select name="track">${may.all.map((x) => {
        const shutMark = () => {
          if (may.open.includes(x)) return "";
          return may.price === null ? "data-shut" : "data-price";
        };
        return `<option value="${x}" ${x === first ? "selected" : ""} ${shutMark()}>${esc(t(`Track.${x}`))}</option>`;
      }).join("")}</select></div>${
        may.price === null ? "" : `<div class="form-group sots-roll-price" data-price="${may.price}" data-left="${Number(may.corruption.system.pool)}" hidden><label>${esc(t("FreeTrack", { n: may.price }))}</label><input type="checkbox" name="freeTrack" ${Number(may.corruption.system.pool) >= may.price ? "checked" : "disabled"}></div>`}`
      : ""
    }${combat ? `<span class="sots-roll-mets" hidden data-mets="${esc(JSON.stringify(mets()))}"></span>` : ""
    }${combat || asked ? "" : levelPicks(difficulty)
    }${sumRow({
      title: board("Difficulty"),
      start: startField(),
      pieces: drawPieces([...start.met, ...start.held]),
      final: unseen ? "" : field(board("Meet"), "final", "", { "type": "number", "step": 1, "data-base": help.bonus }),
    })
    }<p class="sots-roll-met">${esc(unseen ? says(start.stood, first) : notesOf(start.stood))}</p>${
      help.bonus ? `<p class="sots-roll-aid">${esc(t("Helped", { n: help.bonus }))}</p>` : ""
    }${swim ? `<div class="form-group"><label>${esc(t("Swim", { n: swim.n, name: swim.name }))}</label><input type="checkbox" name="swim" data-adds="${-swim.n}"></div>` : ""
    }${ills.map((/** @type {any} */ r, /** @type {number} */ i) => `<div class="form-group"><label>${esc(t(r.when ? "Ill" : "IllAll", r))}</label><input type="checkbox" name="ill${i}" ${r.when ? "" : "checked"} data-adds="${-r.n}"></div>`).join("")
    }${item.system.linkToResource ? "" : blindField(actor)
    }${choose(t("Against"), "watch", watched.map((w) => ({ id: w.id, label: w.label, attrs: `data-adds="${-w.n}"` })))
    }${diceField()
    }${alert ? `<div class="form-group"><label>${esc(t("Notice", { n: alert }))}</label><input type="checkbox" name="notice" data-adds="${alert}"></div>` : ""
    }${well ? field(t("Well", { item: well.name, n: inWell }), "well", 0, { "type": "number", "min": 0, "max": inWell, "step": 1, "data-each": 1 }) : ""
    }${cure ? `<div class="form-group"><label>${esc(t("Cure", { item: cure.name, n: cure.n }))}</label><input type="checkbox" name="cure" data-adds="${cure.n}"></div>` : ""
    }${next ? `<div class="form-group"><label>${esc(t(`Next.${next.kind}`, { n: signed(next.n) }))}</label><input type="checkbox" name="next" data-adds="${next.n}" ${next.on ? "checked" : ""}></div>` : ""
    }${disguise ? `<div class="form-group"><label>${esc(t("Disguise", { n: signed(disguise) }))}</label><input type="checkbox" name="disguise" data-adds="${disguise}"></div>` : ""
    }${key === "burglary" ? limitNote("Trap") : ""
    }${sensed ? `<div class="form-group"><label>${esc(t("Traps", { name: seer?.name, n: signed(sensed) }))}</label><input type="checkbox" name="traps" data-adds="${sensed}"></div>` : ""
    }${ambush ? `<div class="form-group sots-roll-hurts"><label>${esc(t("Hiding", { n: signed(ambush.n) }))}</label><input type="checkbox" name="hiding" data-lifts="${ambush.n}" ${fromHiding ? "checked" : ""}></div>` : ""
    }${rage ? `<div class="form-group"><label>${esc(t("Rage", { item: rage.name }))}</label><input type="checkbox" name="rage"></div>` : ""
    }${combat ? `<div class="sots-roll-hurts">${damageRow((options.any ? field(t("Any.Dice"), "damageDice", ordinaryDice(), { type: "text" }) : "") + field(t("DamageModifier"), "damageModifier", weaponDamage(held) + (fromHiding ? (ambush?.n ?? 0) : 0), { "type": "number", "step": 1, "data-own": weaponDamage(held) + (fromHiding ? (ambush?.n ?? 0) : 0), "data-plain": weaponDamage(held) }))}</div>` : ""
    }${options.any?.attack ? `<p class="sots-roll-any">${esc(t("Any.Hint"))}${key === "preparedness" ? ` ${esc(t("Any.Flashback"))}` : ""}</p>` : ""
    }${extras([
      extra("point", choose(t("Point", { n: pointBonus }), "point", points.flatMap((/** @type {any} */ i) => Array.from({ length: Number(i.system.pool) }, (_, n) => ({ id: `${i.id}:${n + 1}`, label: n ? `${i.name} ×${n + 1} (+${(n + 1) * Number(pointBonus)})` : `${i.name} (${i.system.pool})`, attrs: `data-adds="${(n + 1) * Number(pointBonus)}" ${isCorruption(i) ? "data-corruption" : ""}` }))).concat(lends.flatMap((w) => Array.from({ length: w.n }, (_, n) => ({ id: `${w.id}:${n + 1}`, label: `${w.name} ×${n + 1} (+${(n + 1) * Number(pointBonus)})`, attrs: `data-adds="${(n + 1) * Number(pointBonus)}" data-item="${esc(w.id)}"` }))), halls.flatMap((h) => Array.from({ length: h.n }, (_, n) => ({ id: `${h.entry}:${n + 1}`, label: `${h.ability}, ${h.name} ×${n + 1} (+${(n + 1) * Number(pointBonus)})`, attrs: `data-adds="${(n + 1) * Number(pointBonus)}" ${h.key === "corruption" ? "data-corruption" : ""}` })))))),
      optionOn("pointsAfter") ? null : wealthExtra(item),
      extra("maneuver", (maneuvers ? field(t("Maneuver"), "maneuver", "", { type: "text", placeholder: t("ManeuverHint") }) + putsFields(key) : "") + choose(t("ManeuverAid"), "aid", aids.map((w) => ({ id: w.id, label: `${w.name} (+${w.n})` })))),
      extra("help", combat ? teamField(actor) : "", "sots-roll-hurts"),
      extra("bought", combat ? boughtFields(actor) : "", "sots-roll-hurts"),
      extra("told", toldField(key === "sorcery" ? { limit: "Sorcery" } : {})),
      extra("modifier", field(t("TestModifier"), "modifier", 0, { "type": "number", "step": 1, "data-each": 1 })),
    ])}`,
    board("RollOnce"),
    // Bind Wounds and Sway also spend points to restore a track: the second button
    // and others may be asked in on it, before they have been
    {
      heal: heals && !options.help && !options.retry ? game.i18n?.format("SOTS-EXTRAS.Heal.Restore", { track: game.i18n.localize(`SOTS-EXTRAS.Heal.${heals}`) }) : undefined,
      others: !combat && !item.system.linkToResource && !options.help && !options.retry && !options.words && mayAsk(actor) ? t("AskOthers") : undefined,
    },
    { board: options.board, typed: { ...options.typed, ...options.spell }, menu: options.menu, savers, ...(options.any ? { follow: (/** @type {HTMLFormElement} */ form) => { followAny(form, /** @type {Any} */ (options.any)); } } : {}) },
  );
  if (!got) return false;
  if (got.save) {
    await save(actor, savers(got));
    return false;
  }
  if (got.heal) {
    await healWith(item);
    return false;
  }
  if (got.others) {
    await askForHelp(item, whole(got.difficulty));
    return true;
  }
  // a staff's Sphere hurts what it hurts; else the track picked, if it is one the hero may have
  const [pointId, pointCount] = (got.point ?? "").split(":", 2);
  // points an item lends go with the Spheres it opens
  const sphere = spheres.find((_, i) => String(i) === got.sphere) ?? spheres.find((s) => s.id === pointId) ?? null;
  const ownSphere = sphere ? null : ownSpheres.find((s) => `own:${s.id}` === got.sphere);
  const track = sphere?.track || (may.all.find((x) => x === got.track) ?? first);
  const paying = optionOn("pointsAfter") ? { spend: 0, own: 0, wealth: 0, row: null } : payersOf(item, got.wealth, got.spend, { pool, least });
  const fromHall = hallAsked(hall, got.sanctum);
  paying.spend += fromHall;
  const { spend } = paying;
  const typed = (got.difficulty ?? "").trim();
  // each value that moves the Difficulty; what is rolled against and what the card says are both made from these
  const weapon = /** @type {any} */ (weapons.find((w) => w.id === got.weapon) ?? held);
  const pieces = piecesFor(weapon, track);
  const over = readPieces(pieces.met, got);
  const rows = [...(options.on?.what ? [options.on.what] : []), ...readPieces(pieces.held, got)];
  const harder = (/** @type {number} */ n, /** @type {string} */ text, foe = false) => rows.push({ n, text, ...(foe ? { foe } : {}) });
  const eases = (/** @type {number} */ n, /** @type {string} */ name, /** @type {string} */ uuid = "") => rows.push({ n: -n, text: how("Eases", { n: signed(-n), name }), ...(uuid ? { uuid } : {}) });
  if (help.bonus) eases(help.bonus, t("Others"));
  // what the roller typed besides: a bonus, or what makes the test harder
  const typedModifier = int(got.modifier);
  if (typedModifier) eases(typedModifier, t("ByHand"));
  let corruption = 0;
  /** @type {import("../rules/undo.mjs").Change[]} every point this test takes, for the Undo on its card */
  const paid = [...(help.paid ?? [])];
  /** @type {{made: string[], ended: import("../rules/undo.mjs").Ended[]}} */
  const came = { made: [], ended: [] };
  // the track the hero did not pick, bought for the scene
  if (combat && !sphere?.track && !may.open.includes(track) && may.price && got.freeTrack) {
    corruption += may.price;
    paid.push(...(await change(may.corruption, { "system.pool": Number(may.corruption.system.pool) - may.price })));
    const free = await setFree(actor, true);
    came.made.push(...free.made);
    came.ended.push(...free.ended);
  }
  const point = points.find((/** @type {any} */ i) => i.id === pointId && !(sphere?.own && isCorruption(i)));
  if (point) {
    const n = Math.min(Number(point.system.pool), Math.max(1, Number(pointCount) || 1));
    eases(n * /** @type {number} */ (pointBonus), how("Of", { n, name: point.name }), point.uuid);
    paid.push(...(await change(point, { "system.pool": Number(point.system.pool) - n })));
    if (isCorruption(point)) corruption += n;
  }
  const shared = halls.find((h) => h.entry === pointId);
  if (shared) {
    const n = Math.max(1, Math.min(shared.n, Number(pointCount) || 1));
    eases(n * /** @type {number} */ (pointBonus), how("Of", { n, name: `${shared.ability}, ${shared.name}` }));
    paid.push(...(await hallPays(actor, shared, n)));
    if (shared.key === "corruption") corruption += n;
  }
  const loan = lends.find((w) => w.id === pointId);
  if (loan) {
    const n = Math.max(1, Math.min(loan.n, Number(pointCount) || 1));
    eases(n * /** @type {number} */ (pointBonus), how("Of", { n, name: loan.name }), actor.items.get(loan.id)?.uuid);
    paid.push(...(await noted(actor.items.get(loan.id), [`flags.${MODULE_ID}.lent`], () => spendLent(actor.items.get(loan.id), n))));
    corruption += n;
  }
  // all of it spent on one casting is addressed at once
  if (corruption) {
    const choice = await addressCorruption(actor, corruption);
    if (choice) came.made.push(choice);
  }
  const drawn = Math.max(0, Math.min(inWell, int(got.well)));
  if (well && drawn) {
    // each point of it is paid for with one of Morale
    const morale = actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");
    if (morale) paid.push(...(await change(morale, { "system.pool": Number(morale.system.pool) - drawn })));
    paid.push(...(await useUp(actor.items.get(well.id), drawn)));
    eases(drawn, how("Of", { n: drawn, name: well.name }), actor.items.get(well.id)?.uuid);
  }
  if (cure && got.cure) {
    eases(cure.n, cure.name, actor.items.get(cure.id)?.uuid);
    paid.push(...(await useUp(actor.items.get(cure.id))));
    await sayUse(actor.items.get(cure.id));
  }
  if (disguise && got.disguise) eases(disguise, t("Disguise", { n: signed(disguise) }).replace(/ [+−-]\d+$/u, ""));
  if (next && got.next) {
    eases(next.n, t(`Next.${next.kind}`, { n: signed(next.n) }).replace(/ [+−-]\d+$/u, ""));
    await endStat(actor, next.kind);
  }
  if (seer && sensed && got.traps) eases(sensed, seer.name, seer.uuid);
  // whoever strikes from hiding is seen
  const struck = ambush && got.hiding ? ambush : null;
  if (struck) await endStat(actor, "hidden");
  if (rage && got.rage) await goBerserk(actor);
  for (const id of new Set([sphere?.id, loan?.id, drawn ? well?.id : undefined])) if (id) await opened(actor.items.get(id));
  for (const [i, r] of ills.entries()) if (got[`ill${i}`]) harder(r.n, t("Illness", r));
  if (swim && got.swim) harder(swim.n, t("Swimming", { n: swim.n, name: swim.name }));
  const watch = watched.find((w) => w.id === got.watch);
  // who the GM has the hero up against stays with the GM: a test may be asked for without its reason
  if (watch) rows.push({ n: watch.n, text: watch.label, ...(game.user?.isGM ? { gm: true } : {}) });
  const blind = blindPick(actor, got);
  if (blind) harder(blind.n, blind.why);
  if (alert && got.notice) eases(alert, t("Notice", { n: alert }));
  const aid = aids.find((w) => w.id === got.aid);
  if (aid && usesOf(actor.items.get(aid.id))) paid.push(...(await useUp(actor.items.get(aid.id))));
  const startsAt = () => {
    if (asked) return Number(options.difficulty);
    if (unseen) return (stands(weapon, track)?.own ?? null);
    return typed === "" ? null : Math.trunc(Number(typed));
  };
  // the system rolls 1d6 plus the spend against the Difficulty; a bonus lowers
  // it and the bands raise it, so its verdict and the card's hit lines agree
  let base = startsAt();
  // the Threshold as it stands for this attack: what the target has, and what it stands behind and how far off
  const behind = split(over).up - split(over).down;
  // a final Difficulty typed over the one worked out stands: what it differs by is one more modifier
  if (got.finalTyped && (got.final ?? "").trim() !== "") {
    const final = int(got.final);
    const { up, down } = split(rows);
    if (base === null) base = final + down - up - behind;
    else if (final !== finalOf(base + behind, down - up)) harder(final - (base + behind - down + up), how("Typed", { n: final, was: finalOf(base + behind, down - up) }), true);
  }
  const against = base === null ? null : base + behind;
  const { up: penalty, down: bonus } = split(rows);
  const sent = against === null ? null : finalOf(against, bonus - penalty);
  ready = combat && tries.some((e) => e.id === got.best);
  // a Difficulty typed over the target's Threshold is the Threshold this attack meets, on the card too
  const stood = combat ? stands(weapon, track) : null;
  const moved = stood && against !== null ? against - stood.total : 0;
  const allies = combat ? alliesOf(actor) : [];
  const sphereOf = () => {
    if (sphere) return { sphere: `${sphere.name} (${sphere.from})`, modifier: sphere.modifier };
    return ownSphere ? { sphere: ownSphere.name } : {};
  };
  if (combat) pendAttack(item.uuid, { ...(weapon ? { weapon: weapon.id } : {}), ...(moved ? { moved: { [track]: moved } } : {}), ...(penalty ? { penaltyWhy: rows.filter((r) => (r.n ?? 0) > 0).map((r) => r.text).join(", ") } : {}), bonus, penalty, rating, ...(ready ? { ready } : {}), help: allies.find((a) => a.id === got.help) ?? null, maneuver: (got.maneuver ?? "").trim(), ...readPuts(got), ...(aid ? { raised: aid.n } : {}), tracks: [track], ...(options.any ? { any: { dice: diceTyped(got.damageDice), dodgeable: track === "health" } } : {}), ...sphereOf(), ...(drawn ? { lent: drawn } : {}), extra: damageExtra(got, weaponDamage(weapon)) });
  const dieWay = () => {
    if (many) return (WAYS.find((x) => x === got.dice) ?? "");
    return got.twice ? dice : "";
  };
  // more dice than one, by what holds now or as the roller picked
  const way = dieWay();
  // the points of the die, each named for who paid it
  const dieRows = [...(paying.row ? [paying.row] : []), ...(paying.own ? [{ text: how("Die", { n: paying.own, name: item.name }), uuid: item.uuid }] : []), ...(hall && fromHall ? [{ text: how("Die", { n: fromHall, name: hall.name }) }] : [])];
  const howMade = () => {
    if (against === null || sent === null) return paying.row ? { line: paying.row.text, rows: dieRows } : null;
    const dieKind = () => {
      if (many) return [{ text: t(`Many.${way || "usual"}`, { n: many[way] }) }];
      return way ? [{ text: t(way === "best" ? "Twice" : "TwiceWorst") }] : [];
    };
    const startSays = () => {
      if ((stood ?? difficulty) === "") return how("Set", { n: Number(base) });
      const startWord = () => {
        if (options.retry) return "Before";
        return typeof options.difficulty === "number" ? "Asked" : "Usual";
      };
      return base !== (stood?.own ?? Number(difficulty)) ? how("Typed", { n: Number(base), was: stood?.own ?? difficulty }) : how(startWord(), { n: base });
    };
    return {
      sent,
      ...(options.words ? { words: how("InWords", { than: options.words }) } : {}),
      ...(stood ? { foe: { uuid: String(/** @type {any} */ (oneTarget())?.uuid ?? ""), says: inWords(stood.own + moved, track, usual) } } : {}),
      line: how(penalty || bonus || over.some((r) => r.n) ? "Difficulty" : "Plain", { n: sent, sum: sumLine(Number(base), [...over, ...rows]) }),
      rows: [
      // where the Difficulty starts: the target's Threshold and what moved it, what a rule or the roller set, or the usual one
        ...(stood && Object.is(base, stood.own)
          ? [{ text: how("Threshold", { n: stood.own, name: targetsNow()[0]?.name ?? "", track: t(`Track.${track}`) }), uuid: /** @type {any} */ (foundry.utils.fromUuidSync(targetsNow()[0]?.uuid ?? ""))?.actor?.uuid, foe: true }, ...stood.rows.filter((r) => r.n === undefined).map((r) => ({ ...r, foe: true }))]
          : [{ text: startSays(), foe: Boolean(stood ?? options.words) }]),
        ...over,
        ...rows,
        ...(against - bonus + penalty < sent ? [{ text: how("Floor"), foe: true }] : []),
        ...dieKind(),
        ...dieRows,
        ...(combat && !(got.maneuver ?? "").trim() ? damageRows(weapon, weaponDamage(weapon), int(got.damageModifier), struck) : []),
      ],
    };
  };
  // the card says how it was made, so the system's number and the module's line agree
  pendHow(item.uuid, howMade());
  if (tries.some((e) => e.id === got.best)) {
    await tryWithBest(actor, item.uuid, String(got.best), ready);
    if (ready) await readyForRound(actor);
  } else if (got.best) addBest(actor, item.uuid, got.best);
  // a test something else waits on has done what its failure does: only a plain one is tried again
  const again = !combat && !item.system.linkToResource && item.type === "generalAbility" && options.difficulty === undefined && !options.help;
  pendRetry(item.uuid, again ? { typed: base, least } : null);
  pendTold(item.uuid, toldOf(got));
  await pendDice(item.uuid, diceFor(actor, way));
  // what the ability paid itself, and what Wealth paid for it
  if (paying.own) paid.push({ uuid: String(item.uuid), path: "system.pool", was: Number(item.system.pool), now: Number(item.system.pool) - paying.own });
  if (paying.wealth) paid.push({ uuid: String(actor.uuid), path: `flags.${MODULE_ID}.sheet.wealth`, was: wealthLeft(actor), now: wealthLeft(actor) - paying.wealth });
  paid.push(...(await hallPays(actor, hall, fromHall)));
  pendPaid(item.uuid, paid, came.made, came.ended);
  await testPaid(item, paying, () => item.system.testAbility(spend, [], sent));
  // the points set for this roll are spent
  await plan(item, 0);
  // a weapon that reloads is empty once it is shot
  if (weapon) await shoot(weapon);
  return true;
}

/**
 * A hero's ranks in an Investigative ability, by its key; null without any.
 * @param {any} actor
 * @param {string} key
 */
function rankedIn(actor, key) {
  const n = rankOf(actor, key);
  return n ? { name: nameOf(actor, key), uuid: String(abilityOf(actor, key)?.uuid ?? ""), n } : null;
}

/**
 * What a hero's Vigilance takes off the Difficulty of noticing something: its ranks, and what a point bought for the scene.
 * @param {any} actor
 */
export const alertOf = (actor) =>
  int(rulesValues().alertRank) * rankOf(actor, "vigilance") + int(nowOf(actor).alertness);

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
  const placed = /** @type {any[]} */ (!game.user?.isGM ? [] : /** @type {any} */ (game.scenes).viewed?.tokens?.contents ?? []).filter((x) => !x.hidden && isFoe(x));
  const foes = new Map((targeted.length ? targeted : placed).filter((/** @type {any} */ x) => x?.actor?.type === "npc").map((/** @type {any} */ x) => [x.name, x]));
  return [...foes.values()].flatMap((token) => stats.flatMap((what) => {
    const n = watchNow(token.actor, what);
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
    (waiting.length ? `<p class="sots-roll-aid">${says("Waiting", { list: waiting.map((a) => game.i18n?.format("SOTS-EXTRAS.Team.Dice", { n: String(a.dice), by: a.by, foe: a.foe })).join(", ") })}</p>` : "")
    + (allies.length ? `<div class="form-group"><label>${says("Pick")}</label><select name="help"><option value="">${esc(t("None"))}</option>${allies.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div>` : "")
  );
}

/**
 * The quick reference's levels as buttons that set the Difficulty; none while the levels are unset.
 * @param {number|string} difficulty
 */
export function levelPicks(difficulty) {
  const levels = levelsOf(getTable("difficulty"));
  if (!levels.length) return "";
  const now = difficulty === "" ? "" : levelOf(Number(difficulty), levels);
  return `<div class="sots-roll-levels" data-levels="${esc(JSON.stringify(levels))}">${levels.map((l) => `<button type="button" data-level="${l.n}" aria-pressed="${l.name === now}"><b>${l.n}</b> <span>${esc(l.name)}</span></button>`).join("")}</div>`;
}

/**
 * Points an item lends go with its own Spheres, and no one's own Corruption with those: picking one picks the other.
 * @param {HTMLSelectElement} changed
 */
function pairPoints(changed) {
  const sphere = /** @type {HTMLSelectElement|null} */ (changed.form?.querySelector("select[name=sphere]") ?? null);
  const point = /** @type {HTMLSelectElement|null} */ (changed.form?.querySelector("select[name=point]") ?? null);
  if (!sphere || !point || changed.name === "weapon") return;
  const item = (/** @type {HTMLSelectElement} */ s) => s.selectedOptions.item(0)?.dataset.item ?? "";
  if (changed === point && item(point) && item(point) !== item(sphere)) {
    const fit = [...sphere.options].find((o) => o.dataset.item === item(point));
    if (fit) {
      sphere.value = fit.value;
      sphere.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const own = "own" in (sphere.selectedOptions.item(0)?.dataset ?? {});
  for (const o of point.options) o.disabled = "corruption" in o.dataset && own;
  const stray = item(point) !== item(sphere) && [...sphere.options].some((o) => o.dataset.item && o.dataset.item === item(point));
  if (point.selectedOptions.item(0)?.disabled || stray) point.value = "";
}

/**
 * One ability's points go into an attack: picking another for the roll or for the damage picks it in the other place too.
 * The books say so of any one attack while speaking of its damage (SotS pp. 51 and 359); that the points on the roll count too is our reading.
 * The one that followed can be picked again by hand, and the window then says what the book holds.
 * @param {HTMLFormElement} form
 * @param {HTMLElement} [changed]
 */
function oneAbility(form, changed) {
  const note = /** @type {HTMLElement|null} */ (form.querySelector(".sots-roll-one-ability"));
  const point = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=point]"));
  const boost = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=boost]"));
  if (!note) return;
  const idOf = (/** @type {HTMLSelectElement|null} */ s) => s?.value.split(":", 1)[0] ?? "";
  const otherPick = () => {
    if (changed === point) return boost;
    return changed === boost ? point : null;
  };
  const other = otherPick();
  const picked = changed && other ? idOf(/** @type {HTMLSelectElement} */ (changed)) : "";
  if (other?.value && picked && idOf(other) !== picked && !("followed" in /** @type {HTMLElement} */ (changed).dataset)) {
    const same = [...other.options].find((o) => o.value.split(":", 1)[0] === picked);
    if (same) {
      other.dataset.followed = "";
      other.value = same.value;
      other.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const corrupt = Number(/** @type {HTMLInputElement|null} */ (form.querySelector("[name=corruption]"))?.value) > 0;
  const from = [point?.selectedOptions.item(0)?.hasAttribute("data-corruption") ? "corruption" : idOf(point), idOf(boost), corrupt ? "corruption" : ""];
  note.hidden = new Set(from.filter(Boolean)).size < 2;
}

/**
 * What the attack may hurt follows its Sphere: the hero's pick where the Sphere
 * can affect it, and the other with its price. A staff's costs nothing.
 * @param {HTMLSelectElement} changed
 */
function pairTrack(changed) {
  const { form } = changed;
  const track = /** @type {HTMLSelectElement|null} */ (form?.querySelector("select[name=track]") ?? null);
  if (!form || !track) return;
  const sphere = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=sphere]"))?.selectedOptions.item(0)?.dataset ?? {};
  const can = [...track.options].filter((o) => !sphere.tracks || sphere.tracks.split(",").includes(o.value));
  // a track the rules keep shut is left out while the Sphere can do another
  const left = can.filter((o) => "free" in sphere || !("shut" in o.dataset));
  for (const o of track.options) o.disabled = !(left.length ? left : can).includes(o);
  if (changed.name === "sphere" || track.selectedOptions.item(0)?.disabled) track.value = (left[0] ?? can[0]).value;
  const row = /** @type {HTMLElement|null} */ (form.querySelector(".sots-roll-price"));
  if (!row) return;
  row.hidden = "free" in sphere || !("price" in (track.selectedOptions.item(0)?.dataset ?? {}));
  // a point paid for the choice is not there for the roll
  const paid = !row.hidden && /** @type {HTMLInputElement} */ (row.querySelector("input")).checked ? Number(row.dataset.price) : 0;
  const point = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=point]"));
  for (const o of point?.options ?? []) if ("corruption" in o.dataset) o.disabled = "own" in sphere || Number(o.value.split(":", 2)[1]) > Number(row.dataset.left) - paid;
  if (point?.selectedOptions.item(0)?.disabled) point.value = "";
}

/**
 * What the track and weapon picked on a board meet: the Threshold, what the sheet says of it, and its picks.
 * @param {HTMLFormElement} form
 * @returns {{met: number|null, says: string, html: string}|undefined}
 */
function standsFor(form) {
  const mets = JSON.parse(/** @type {HTMLElement|null} */ (form.querySelector(".sots-roll-mets"))?.dataset.mets ?? "{}");
  const of = (/** @type {string} */ name) => /** @type {HTMLSelectElement|null} */ (form.querySelector(`select[name=${name}]`))?.value;
  return mets[of("track") ?? Object.keys(mets)[0]]?.[of("weapon") ?? ""];
}

// another weapon, Sphere or track picked: the Threshold it meets goes into the Difficulty
document.addEventListener("change", (event) => {
  const select = /** @type {HTMLSelectElement} */ (event.target);
  const { form } = select;
  if (!form || !["weapon", "sphere", "point", "track", "freeTrack"].includes(select.name) || !select.closest(".sots-roll-dialog")) return;
  pairPoints(select);
  pairTrack(select);
  if (select.name === "point" || select.name === "freeTrack") return;
  const now = standsFor(form);
  if (!now) return;
  const picks = form.querySelector(".sots-sum:has([name=difficulty]) .sots-sum-pieces");
  // what was picked by hand stays while the values it was picked from do
  if (picks && picks.getAttribute("data-from") !== now.html) {
    picks.innerHTML = now.html;
    picks.setAttribute("data-from", now.html);
  }
  const line = form.querySelector(".sots-roll-met");
  if (line) line.textContent = now.says;
  const input = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=difficulty]"));
  if (!input || now.met === null) return;
  const caption = input.closest(".form-group")?.querySelector("label");
  const track = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=track]"))?.value;
  if (caption && track) caption.textContent = board("Threshold", { track: t(`Track.${track}`) });
  input.value = String(now.met);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

document.addEventListener("click", (event) => {
  const button = closestTo(event.target, ".sots-roll-dialog [data-level]");
  const input = /** @type {HTMLInputElement|null} */ (button?.closest("form")?.querySelector("[name=difficulty]") ?? null);
  if (!button || !input) return;
  input.value = String(button.dataset.level);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (input.name !== "difficulty" || !input.closest(".sots-roll-dialog")) return;
  const levels = /** @type {HTMLElement|null} */ (input.closest("form")?.querySelector(".sots-roll-levels") ?? null);
  if (!levels) return;
  const list = JSON.parse(levels.dataset.levels ?? "[]");
  const now = input.value === "" ? "" : levelOf(Number(input.value), list);
  for (const [i, el] of [...levels.children].entries()) el.setAttribute("aria-pressed", String(list[i].name === now));
});

/**
 * Works the final Difficulty out from what the board holds, and what the die needs for it.
 * @param {HTMLFormElement} form
 */
function refresh(form) {
  const final = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=final]"));
  const base = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=difficulty]"));
  if (!final || !base) {
    refreshOdds(form);
    return;
  }
  if (base.value === "") {
    final.value = "";
    refreshOdds(form);
    return;
  }
  let bonus = Number(final.dataset.base);
  // the points of the ability itself go on the die, not off the Difficulty
  for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll("[data-each]:not([name=spend], [name=sanctum])"))) bonus += int(el.value);
  bonus -= pickedSum(form);
  for (const el of form.querySelectorAll("option:checked[data-adds], input:checked[data-adds]")) if (!el.closest("[data-die]")) bonus += Number(/** @type {HTMLElement} */ (el).dataset.adds);
  final.value = String(finalOf(Math.trunc(Number(base.value)), bonus));
  refreshOdds(form);
}

/**
 * The final Difficulty follows every choice above it until it is typed over;
 * a choice made after that works it out again. The damage a hit adds follows the weapon.
 */
for (const kind of ["input", "change"]) {
  document.addEventListener(kind, (event) => {
    const from = /** @type {HTMLInputElement|HTMLSelectElement} */ (event.target);
    const form = from.closest(".sots-roll-dialog") ? from.form : null;
    const final = /** @type {HTMLInputElement|null} */ (form?.querySelector("[name=final]") ?? null);
    if (!form || !final) return;
    const flag = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=finalTyped]"));
    if (from === final) {
      if (!flag) final.insertAdjacentHTML("afterend", '<input type="hidden" name="finalTyped" value="1">');
      refreshOdds(form);
      return;
    }
    oneAbility(form, event.type === "change" ? from : undefined);
    if (["spend", "sanctum", "maneuver", "puts", "putsBy", "putsLasts", "help", "aid", "boost", "boostPoints", "damageModifier", "effect"].includes(from.name)) {
      refreshOdds(form);
      return;
    }
    flag?.remove();
    const damage = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=damageModifier]"));
    // a best thing in life that sets the drawbacks of no ranks aside gives their damage back; a blow from hiding adds its own
    let lifts = 0;
    for (const el of form.querySelectorAll("option:checked[data-lifts], input:checked[data-lifts]")) lifts += Number(/** @type {HTMLElement} */ (el).dataset.lifts);
    const plain = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=weapon]"))?.selectedOptions.item(0)?.dataset.damage ?? damage?.dataset.plain;
    const own = plain === undefined ? undefined : String(Number(plain) + lifts);
    if (damage && own !== undefined && own !== damage.dataset.own) {
      damage.value = String(Number(damage.value || 0) + Number(own) - Number(damage.dataset.own));
      damage.dataset.own = own;
    }
    refresh(form);
  });
}

// a maneuver does no damage of its own and gives no ally any (core p. 72): what adds to damage goes while one is typed
document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (input.name !== "maneuver" || !input.closest(".sots-roll-dialog")) return;
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (input.form?.querySelectorAll(".sots-roll-hurts") ?? [])) el.hidden = input.value.trim() !== "";
});

/** What a point may be spent as, as the board's switch lists it: the ability's name, and the item that lets it. */
const waySays = (/** @type {any} */ actor, /** @type {import("../rules/ranks.mjs").Way} */ way) => (way.by ? t("WayBy", { ability: nameOf(actor, way.key), item: way.by }) : nameOf(actor, way.key));

/**
 * What the points on a board are spent as: a choice where there is one, a line where an item leaves none.
 * @param {any} actor
 * @param {import("../rules/ranks.mjs").Way[]} ways
 * @param {number} at the one picked
 */
const waysField = (actor, ways, at = 0) => {
  if (ways.length > 1) return switchField(t("SpentAs"), "as", ways.map((w, i) => ({ id: String(i), label: waySays(actor, w) })), String(at));
  return ways[0]?.by ? `<p class="hint">${esc(t("SpentAs"))} ${esc(waySays(actor, ways[0]))}</p>` : "";
};

/**
 * What the points buy follows what they are spent as.
 * @param {HTMLFormElement} form
 * @param {(at: number) => void} draw
 */
const followWay = (form, draw) => {
  form.addEventListener("change", (event) => {
    const select = /** @type {HTMLSelectElement} */ (event.target);
    if (select.name === "as") draw(int(select.value));
  });
};

/**
 * Puts what one ability's points buy in place of another's.
 * @param {HTMLFormElement} form
 * @param {any} item
 * @param {import("../rules/ranks.mjs").Way} way
 */
function drawBuys(form, item, way) {
  const old = form.querySelector(".sots-buys");
  if (!old) return;
  old.outerHTML = buyFields(item, way);
  followBuy(form);
}

const LUCK = "ridiculous-luck";
/** In a scene of bad luck no point of this ability goes (core p. 29), nor one spent as it; the GM ends the scene of it. */
const outOfLuck = (/** @type {any} */ actor, /** @type {string} */ key) => key === LUCK && Boolean(nowOf(actor).badLuck);
const warnLuck = (/** @type {any} */ actor) => {
  void ui.notifications?.warn(t("BadLuck", { name: actor.name, ability: nameOf(actor, LUCK) }), { console: false });
};

/**
 * A spend of one point at once, or of what the window says. Corruption always opens it: what it buys is the choice.
 * @param {any} item an investigative ability
 * @param {{menu?: any[], board?: boolean, any?: Any, as?: string}} [options] what else the window's menu offers, whether to open it, its own choice of ability, and the key of the one the point is wanted as
 */
export async function spendInvestigative(item, { menu, board: asked = boardAsked(), any, as = "" } = {}) {
  // a defeated hero spends only on pleading for their life
  const out = groupOf(item) !== "Social" && isPastLast(item.parent);
  const hall = hallFor(item);
  const pool = Number(item.system.pool ?? 0);
  const all = pool + (hall?.n ?? 0);
  // with no point but the sanctum's, whose place matters, the window asks
  const asBoard = asked || out || isCorruption(item) || (pool < 1 && all > 0);
  if (!asBoard && isRolling(item)) return;
  if (!asBoard && pool < 1) {
    void ui.notifications?.warn(t("NoPoints", { name: item.name }), { console: false });
    return;
  }
  const ways = waysOf(item).filter((w) => !outOfLuck(item.parent, w.key));
  if (!ways.length) {
    warnLuck(item.parent);
    return;
  }
  const wanted = Math.max(0, ways.findIndex((w) => w.key === as));
  const buys = all > 0 && !isCorruption(item);
  const heals = (/** @type {import("../rules/ranks.mjs").Way|undefined} */ way) => {
    const track = way && all > 0 ? pointHeals(way.key) : null;
    return track ? (game.i18n?.format("SOTS-EXTRAS.Heal.Restore", { track: game.i18n.localize(`SOTS-EXTRAS.Heal.${track}`) }) ?? "") : "";
  };
  const got = await ask(
    t("SpendTitle", { name: item.name }),
    boardHead({ name: item.name, who: item.parent?.name, category: groupOf(item), color: itemColor(item) })
    + anyFields(item, any)
    + saysGood(item)
    + saysOut(item.parent, out, "Pleads")
    + (buys ? waysField(item.parent, ways, wanted) : "")
    + pointsRow({ name: "spend", value: Math.min(1, pool), min: 0, max: pool, category: groupOf(item), color: itemColor(item) })
    + hallRow(item, hall, { start: pool > 0 ? 0 : 1, total: true })
    + (buys ? buyFields(item, ways[wanted]) + toldField({ limit: "Spend" }) : "")
    + (isCorruption(item) ? corruptionWays(Math.min(1, all)) + (all > 0 ? toldField({ limit: "Sorcery" }) : "") : ""),
    t("SpendOk"),
    // what else Corruption is spent on
    {
      curse: isCorruption(item) && cursesOffered() && (all > 0 || dying(item.parent)) ? t("Curse") : undefined,
      glyph: isCorruption(item) && all > 0 && glyphsOffered() ? t("Glyph") : undefined,
      heal: ways.map(heals).find(Boolean),
      spell: isCorruption(item) && all > 0 && spellsOffered() ? game.i18n?.localize("SOTS-EXTRAS.Spells.Button") : undefined,
    },
    {
      board: asBoard,
      menu,
      follow: (form) => {
        if (isCorruption(item)) followWays(form);
        if (any) followAny(form, any);
        const heal = /** @type {HTMLElement|null} */ (form.querySelector('button[data-action="heal"]'));
        const healsAs = (/** @type {number} */ at) => {
          if (!heal) return;
          heal.hidden = !heals(ways[at]);
          heal.textContent = heals(ways[at]);
        };
        healsAs(wanted);
        followWay(form, (at) => {
          drawBuys(form, item, ways[at]);
          healsAs(at);
        });
      },
    },
  );
  if (!got) return;
  if (got.curse) {
    await castCurse(item);
    return;
  }
  if (got.glyph) {
    await drawGlyph(item);
    return;
  }
  if (got.spell) {
    await castSpell(item);
    return;
  }
  const way = ways.find((_, i) => i === int(got.as ?? wanted)) ?? ways[0];
  if (got.heal) {
    await healWith(item, way.key);
    return;
  }
  const own = Math.max(0, Math.min(pool, int(got.spend)));
  const fromHall = hallAsked(hall, got.sanctum);
  const spend = own + fromHall;
  const bought = buys ? await buy(item, got, way) : null;
  const text = toldOf(got);
  const told = { text, page: text ? abilityPage(way.key) : "", ...(spend && bought?.asks ? { asks: true } : {}) };
  // no point spent, as for one the GM gives: the effect has a line of its own
  if ((bought || text) && !spend) await tell(item.parent, bought ? boughtHtml(bought.bought) : "", { ...bought, told });
  if (spend > 0) {
    rolling.add(item.uuid);
    const shared = await hallPays(item.parent, hall, fromHall);
    const says = bought || text || way.by || fromHall ? { says: spentHtml(item, spend, way, hall && fromHall ? { n: fromHall, name: hall.name } : null) } : {};
    pendUndo(item.uuid, { ...bought, told, ...says, changes: [...(own ? [{ uuid: item.uuid, path: "system.pool", was: pool, now: pool - own }] : []), ...shared, ...(bought?.changes ?? [])] });
    try {
      await lending(item, fromHall, () => item.system.spendAbility(spend));
    } finally {
      rolling.delete(item.uuid);
      pendUndo(item.uuid, null);
    }
  }
  if (spend > 0 && isCorruption(item)) await addressCorruption(item.parent, spend, typedWays(got));
}

/**
 * A use of an item that is worth points of an ability: the window asks what
 * they buy, and the item pays. Its card's Undo gives the use back.
 * @param {any} item
 */
export async function usePoints(item) {
  const actor = item.parent;
  const ways = givenBy(item).filter((w) => !outOfLuck(actor, w.key));
  if (!ways.length) {
    warnLuck(actor);
    return;
  }
  const points = (/** @type {import("../rules/ranks.mjs").Way} */ way) => pointsRow({ name: "spend", value: int(way.n), min: 1, max: int(way.n), category: placeOf(way.key)?.group ?? "" });
  const got = await ask(
    t("UseTitle", { name: item.name }),
    `${boardHead({ name: item.name, who: actor.name, category: placeOf(ways[0].key)?.group ?? "" })}${saysOut(actor, isPastLast(actor), "Pleads")}${ways.length > 1 ? waysField(actor, ways) : `<p class="hint">${esc(t("SpentAs"))} ${esc(waySays(actor, ways[0]))}</p>`}${points(ways[0])}${buyFields(item, ways[0])}${toldField({ limit: "Spend" })}`,
    t("Use"),
    {},
    {
      board: true,
      follow: (form) => {
        followWay(form, (at) => {
          const row = form.querySelector(".sots-points");
          if (row) row.outerHTML = points(ways[at]);
          drawBuys(form, item, ways[at]);
        });
      },
    },
  );
  if (!got || usesOf(item)?.ready === false) return;
  const way = ways[int(got.as)] ?? ways[0];
  const n = Math.max(1, Math.min(int(way.n), int(got.spend)));
  const bought = await buy(item, got, way);
  const used = usesOf(item) ? await useUp(item) : [];
  const text = toldOf(got);
  const says = `<p>${t(n === 1 ? "UsedAsOne" : "UsedAs", { name: `<b>${esc(actor.name)}</b>`, item: `<b>${esc(item.name)}</b>`, n, ability: `<b>${esc(nameOf(actor, way.key))}</b>` })}</p>`;
  await tell(actor, says + (bought ? boughtHtml(bought.bought) : ""), { ...bought, changes: [...used, ...(bought?.changes ?? [])], told: { text, page: text ? abilityPage(way.key) : "", ...(bought?.asks ? { asks: true } : {}) } });
}

/**
 * Which of the two an attack that may hurt either hurts this time; nothing to ask when it hurts one.
 * @param {("health"|"morale")[]} tracks
 */
const hurtsField = (tracks) => (tracks.length > 1 ? `<div class="form-group"><label>${esc(t("Hurts"))}</label><select name="track">${tracks.map((x) => `<option value="${x}">${esc(t(`Track.${x}`))}</option>`).join("")}</select></div>` : "");

/**
 * @param {("health"|"morale")[]} tracks
 * @param {any} got the dialog's answer
 * @returns {{tracks?: ("health"|"morale")[]}} the one picked, or nothing where there was no choice
 */
const hurtsPicked = (tracks, got) => (tracks.length > 1 ? { tracks: [tracks.find((x) => x === got.track) ?? tracks[0]] } : {});

/**
 * A damage roll of typed dice and modifier, posted to chat for the table to apply.
 * @param {{actor: any, item?: any, name: string, ability: string, modifier?: number, fixed?: number, targets?: {uuid: string, name: string}[], spent?: number, crit?: number, tracks?: ("health"|"morale")[], dodgeable?: boolean, route?: import("./layout.mjs").Route, board?: boolean}} from who rolls, for which attack (its name and key), the modifier to offer, a foe's fixed damage, offered to be typed over, whom it hurts (the roller's targets unless an attack card names the ones it hit), what the attack earned: points spent, a critical; and, from an attack item, the tracks it hurts and whether it can be dodged
 */
export async function rollDamage({ actor, item, name, ability, modifier: own = 0, fixed = 0, targets, spent = 0, crit = 0, tracks, dodgeable, route, board: asked = boardAsked() }) {
  const both = tracks?.length ? tracks : hitTracks(defaultRole(ability));
  const modifier = own || (bondOf(actor)?.n ?? 0);
  const pierces = piercing(actor, route);
  const role = { ...(tracks ? { tracks } : {}), ...(dodgeable !== undefined ? { dodgeable } : {}), ...(pierces ? { route: pierces } : {}) };
  const savers = (/** @type {Record<string, any>} */ now) => (item ? [...saveValue(item, "system.damage.modifier", now.modifier, t("Modifier")), ...saveValue(item, "system.damage.fixed", now.fixed, board("Fixed"))] : []);
  // the dice a hit earned: the attack's spend sets the die's floor, a critical adds its dice
  const floor = (/** @type {number} */ n) => (optionOn("raiseLowest") ? 0 : n);
  const earned = damageFormula({ spent: floor(spent), crit, extraDice: 0, modifier: 0 });
  const got = await ask(
    t("DamageTitle", { name }),
    hurtsField(both)
    + field(t("AttackSpend"), "spent", spent, { type: "number", min: 0, step: 1 })
    + damageRow(fixedField(fixed) + field(t("Dice"), "dice", earned, { type: "text" }) + field(t("Modifier"), "modifier", modifier, { type: "number", step: 1 }))
    + extras([extra("bought", boughtFields(actor))]),
    board("RollOnce"),
    {},
    { board: asked, savers },
  );
  if (!got) return;
  if (got.save) {
    await save(actor, savers(got));
    return;
  }
  const effect = damageExtra(got).effect;
  if (effect !== undefined) {
    await post(actor, String(effect), t("DamageFlavor", { name }), { kind: "damage", ability, targets, ...role, ...hurtsPicked(both, got), net: true }, { line: how("Fixed", { n: effect }), rows: [{ text: t("ByHand") }] });
    return;
  }
  const set = fixedTyped(got);
  if (set) {
    await post(actor, String(set), t("DamageFlavor", { name }), { kind: "damage", ability, targets, ...role, ...hurtsPicked(both, got) }, { line: how("Fixed", { n: set }), rows: set === fixed || !fixed ? [] : [{ text: how("Typed", { n: set, was: fixed }) }] });
    return;
  }
  const typed = String(got.dice).trim();
  // dice typed by hand stand as typed; the ones offered take the floor said
  let dice = typed && typed !== earned && foundry.dice.Roll.validate(typed) ? typed : damageFormula({ spent: floor(int(got.spent)), crit, extraDice: 0, modifier: 0 });
  const { dice: more, flat, area } = await buyDice(actor, damageExtra(got));
  if (more) dice += ` + ${more}d6`;
  const mod = int(got.modifier) + flat;
  const struck = targets ?? targetsNow();
  await post(actor, mod ? `${dice} + ${mod}` : dice, t("DamageFlavor", { name }), { kind: "damage", ability, targets: struck, ...role, ...hurtsPicked(both, got) }, {
    line: how("Dice", { formula: mod ? `${dice} ${signed(mod)}` : dice }),
    rows: [
      ...(Number(got.spent) > 0 ? [{ text: how(floor(1) ? "Floored" : "Lifted", { n: Math.trunc(Number(got.spent)) }) }] : []),
      ...damageRows({ name }, modifier, mod - flat),
      ...(flat ? [{ text: how("Damage", { n: signed(flat), name: t("ByHand") }) }] : []),
    ],
  }, [], floor(1) ? 0 : int(got.spent));
  if (area) await strikeArea(actor, area, struck[0], hurtsPicked(both, got).tracks ?? both);
}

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
    `${(boosts.length
      ? `<div class="form-group"><label>${esc(t("Boost", { n: per }))}</label><select name="boost"><option value="">${esc(t("None"))}</option>${boosts.map((/** @type {any} */ i) => `<option value="${esc(i.id)}">${esc(i.name)} (${i.system.pool})</option>`).join("")}</select></div>${field(t("BoostPoints"), "boostPoints", 1, { type: "number", min: 1, step: 1 })}`
      : "") + corruptionFields(actor)}<p class="sots-roll-one-ability" hidden>${esc(t("OneAbility"))}</p>`
  );
}

/**
 * @param {Record<string, any>} got the dialog's answers
 * @param {number} [own] what the weapon or the foe's attack adds by itself, which the field showed
 * @returns {Extra}
 */
const damageExtra = (got, own = 0) => ({ modifier: int(got.damageModifier) - own, boost: String(got.boost ?? ""), boostPoints: whole(got.boostPoints), corruption: corruptionSpend(got), ...(String(got.effect ?? "").trim() === "" ? {} : { effect: whole(got.effect) }) });

/**
 * The damage a hit does, rolled with the attack. Spends the points the
 * attacker chose for it, now that it hit.
 * @param {any} actor
 * @param {{spent: number, crit: number, modifier?: number, fixed?: number, dice?: string, extra?: Extra}} hit crit: the dice a critical adds; dice: in place of the ordinary die
 * @returns {Promise<Damage & {area?: import("../rules/area.mjs").Area|null}>} area: what Corruption does around the target, beside it
 */
export async function hitDamage(actor, { spent, crit, modifier = 0, fixed = 0, dice: base, extra: added }) {
  const typed = added?.effect;
  if (fixed > 0 && typeof typed !== "number") return { formula: String(fixed), total: fixed };
  const bought = await buyDice(actor, added);
  if (typeof typed === "number") return { formula: String(typed), total: typed, net: true, area: bought.area };
  const lifts = optionOn("raiseLowest");
  const dice = damageFormula({ spent: lifts ? 0 : spent, crit: 0, extraDice: 0, modifier: modifier + (added?.modifier ?? 0), base }) + (bought.dice ? ` + ${bought.dice}d6` : "") + (bought.flat ? ` + ${bought.flat}` : "");
  const [roll, more] = await Promise.all([rolled(dice), crit > 0 ? rolled(`${crit}d6`) : null]);
  const own = lifts ? liftOf(facesOf([roll]), spent) : 0;
  // a critical's dice are kept apart: they are given up for an extra foe
  if (!more) return { ...lifted(dice, roll.total, own), area: bought.area };
  return { ...lifted(`${dice} + ${crit}d6`, roll.total + more.total, lifts ? liftOf(facesOf([roll, more]), spent) : 0), crit: lifted(dice, roll.total, own), critDice: crit, area: bought.area };
}

/**
 * A foe's fixed damage, to type over; blank rolls the dice instead (core p. 158: a die may be rolled for it).
 * @param {number} fixed
 */
const fixedField = (fixed) => (fixed > 0 ? field(t("FixedDamage"), "fixed", fixed, { type: "number", min: 0, step: 1 }) : "");

/** The damage dice of an ability that is no attack of its own: the rules value, else the ordinary die. */
const ordinaryDice = () => (rulesNames().generalDamage ?? damageFormula({ spent: 0, crit: 0, extraDice: 0, modifier: 0 }));

/** @param {unknown} typed the damage dice as typed; what is no roll goes back to the ordinary ones */
const diceTyped = (typed) => [textOf(typed).trim(), ordinaryDice()].find((x) => x && foundry.dice.Roll.validate(x));

/** @param {Record<string, any>} got the dialog's answers */
const fixedTyped = (got) => whole(got.fixed);

/** @typedef {{effect?: number, dice?: number, modifier: number, boost: string, boostPoints: number, corruption: import("../rules/area.mjs").Spend}} Extra */
/** @typedef {{net?: boolean, formula: string, total: number, lift?: number, crit?: {formula: string, total: number}, critDice?: number}} Damage crit: the same damage without the critical's dice; critDice: how many those are; lift: what the points spent added to the lowest die; net: a number the roller set, that no Armor or Grit is taken off */

const rolled = async (/** @type {string} */ formula) => /** @type {any} */ (await new foundry.dice.Roll(formula).evaluate());

/** What each die of some rolls shows. */
const facesOf = (/** @type {any[]} */ rolls) => rolls.flatMap((r) => r.dice.flatMap((/** @type {any} */ d) => d.results.map((/** @type {any} */ x) => ({ shows: Number(x.result), faces: Number(d.faces) }))));

/** A damage roll whose lowest die the points spent raised by so much. */
const lifted = (/** @type {string} */ formula, /** @type {number} */ total, /** @type {number} */ by) => ({ formula, total: total + by, ...(optionOn("raiseLowest") ? { lift: by } : {}) });

/**
 * Rolls dice and gives their total.
 * @param {string} formula
 */
export const rollOf = async (formula) => Number((await rolled(formula)).total);

/**
 * Spends the points the attacker chose for damage, and says what they give.
 * @param {any} actor
 * @param {Extra} [dice]
 * @returns {Promise<{dice: number, flat: number, area: import("../rules/area.mjs").Area|null}>}
 */
export async function buyDice(actor, dice) {
  const per = rulesValues().spendDice;
  const boost = dice?.boost ? actor?.items?.get(dice.boost) : null;
  const bought = boost && typeof per === "number" ? Math.min(Number(boost.system.pool), dice?.boostPoints ?? 0) : 0;
  if (bought) await spendPoints(boost, bought);
  const corrupted = await buyCorruption(actor, dice?.corruption);
  return { dice: bought * (per ?? 0) + corrupted.dice + Math.max(0, Number(dice?.dice) || 0), flat: corrupted.flat, area: corrupted.area };
}

/** The hero's Warfare a bonded animal attacks with (core p. 32), as one more pool, where whoever rolls may spend it. */
const bondPool = (/** @type {any} */ actor) => {
  const { hero, warfare } = bondOf(actor) ?? {};
  const value = Number(warfare?.system.pool) || 0;
  return value > 0 && warfare.isOwner ? [{ id: "bond", name: game.i18n?.format("SOTS-EXTRAS.Bond.Pool", { name: hero.name, ability: warfare.name }) ?? "", value, key: "warfare", item: warfare }] : [];
};

/** The pools a foe's roll may be paid from; a boost only on a test of the ability it is for. */
const payable = (/** @type {any} */ actor, /** @type {"attack"|"general"} */ kind, ability = "") => /** @type {{id: string, name: string, value: number, key: string, item?: any, boost?: boolean}[]} */ ([...(kind === "attack" ? bondPool(actor) : []), ...poolsOf(actor), ...(kind === "general" ? boostsOn(actor).filter((b) => b.key === ability).map((b) => ({ id: b.id, name: b.name, value: b.n, key: b.key, boost: true })) : [])]);

/** The colour of a pool's points: its ability's, or a foe's own. */
const poolColor = (/** @type {{item?: any, boost?: boolean, key?: string}} */ { item, boost, key }) => {
  if (item) return itemColor(item);
  return boost ? groupColor(placeOf(key ?? "")?.group ?? "General") : paletteColor("foe");
};

/** The ring of points bought with Malus, or none. */
const poolRing = (/** @type {{boost?: boolean}} */ { boost }) => (boost ? paletteColor("foe") : "");

/** A foe's pools with something left in them. */
const poolsOf = (/** @type {any} */ actor) => read("pools", actor.getFlag(MODULE_ID, "foe")?.pools).filter((p) => p.value > 0);

/**
 * The fields that spend one of a foe's pools on a roll.
 * The first is on the pile's colour and count; another is picked over it.
 * @param {any} actor
 * @param {"attack"|"general"} kind what the points go on
 */
const poolFields = (actor, kind, ability = "") => {
  const pools = payable(actor, kind, ability);
  if (!pools.length) return "";
  const worth = (/** @type {typeof pools[number]} */ p) => poolWorth(p, kind);
  const which = pools.length > 1
    ? `<div class="form-group"><label>${esc(t("FromPool"))}</label><select name="pool">${pools.map((p) => `<option value="${esc(p.id)}" data-max="${p.value}" data-each="${worth(p)}" data-dot="${esc(poolColor(p))}" data-ring="${esc(poolRing(p))}">${esc(p.name)} (${p.value})</option>`).join("")}</select></div>`
    : `<input type="hidden" name="pool" value="${esc(pools[0].id)}">`;
  return which + pointsRow({ name: "spend", label: pools.length > 1 ? "" : pools[0].name, value: 0, min: 0, max: pools[0].value, color: poolColor(pools[0]), ring: poolRing(pools[0]), each: worth(pools[0]) });
};

/**
 * How much one point of a pool adds to a roll: a point for a point, or for its own points what the rules say.
 * @param {{key: string}} pool
 * @param {"attack"|"general"} kind
 */
const poolWorth = (pool, kind) => (pool.key ? 1 : eachMakes(kind, rulesValues()));

// another pool picked: the pile goes no higher than what is in it
document.addEventListener("change", (event) => {
  const select = /** @type {HTMLSelectElement} */ (event.target);
  if (select.name !== "pool" || !select.closest(".sots-roll-dialog")) return;
  const input = /** @type {HTMLInputElement|null} */ (select.form?.querySelector("[name=spend]") ?? null);
  const { max, each, dot, ring } = select.selectedOptions.item(0)?.dataset ?? {};
  if (!input || !max) return;
  input.max = max;
  input.dataset.each = each ?? "1";
  const row = /** @type {HTMLElement|null} */ (input.closest(".sots-points"));
  if (dot) row?.style.setProperty("--sots-extras-dot", dot);
  row?.classList.toggle("is-ringed", Boolean(ring));
  if (ring) row?.style.setProperty("--sots-extras-ring", ring);
  input.value = String(Math.min(Number(input.value) || 0, Number(max)));
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

/**
 * Takes what those fields said out of the pool.
 * @param {any} actor
 * @param {Partial<Record<string, string>>} got
 * @param {"attack"|"general"} kind
 * @returns {Promise<{spent: number, paid: import("../rules/undo.mjs").Change[]}>} spent: what the points add
 */
async function payPool(actor, got, kind, ability = "") {
  const pool = payable(actor, kind, ability).find((p) => p.id === got.pool);
  // what buys nothing stays in the pool
  const spent = pool ? usedOf(Math.min(pool.value, Number(got.spend) || 0), poolWorth(pool, kind)) : 0;
  if (!pool || !spent) return { spent: 0, paid: [] };
  if (pool.item) {
    const paid = await inTurn(pool.item, () => change(pool.item, { "system.pool": Math.max(0, Number(pool.item.system.pool) - spent) }));
    return { spent: comesTo(spent, 1), paid };
  }
  if (pool.boost) {
    await changeEffect(actor, pool.id, pool.value - spent);
    return { spent: comesTo(spent, 1), paid: [boostChange(actor, pool.key, { was: pool.value, now: pool.value - spent })] };
  }
  await inTurn(actor, () => {
    const now = actor.getFlag(MODULE_ID, "foe")?.pools;
    return actor.setFlag(MODULE_ID, "foe", { pools: update("pools", now, pool.id, { value: (read("pools", now).find((p) => p.id === pool.id)?.value ?? 0) - spent }) });
  });
  return { spent: comesTo(spent, poolWorth(pool, kind)), paid: [rowChange(actor, `flags.${MODULE_ID}.foe.pools`, pool.id, "value", { was: pool.value, now: pool.value - spent })] };
}

/** The dice a foe rolls for an ability: two while an effect says so, the better or the worse kept, or as many as an optional rule gives it. */
const foeDie = (/** @type {any} */ actor, /** @type {string} */ ability) => formulaOf(diceFor(actor, diceOf(actor, ability)));

/**
 * A foe's test of something other than an attack: 1d6 plus what the GM types and spends.
 * @param {{actor: any, name: string, ability?: string, difficulty: number, on?: On, typed?: Record<string, string>, flags?: Record<string, unknown>}} from on: what counts against the die, below 0 what helps it; typed: fields filled in as if by hand; flags: what its card carries besides
 * @returns {Promise<number|null>} the result, or null when the window is closed
 */
export async function rollFoeTest({ actor, name, ability = "", difficulty, on, typed: filled, flags = {} }) {
  const poolsWere = payable(actor, "general", ability);
  // what one of its specials adds to such a test, picked where it counts
  const own = readyOn(actor, "test", name);
  const held = piecesOf([...(on?.rows ?? []), ...fieldPenalty(actor, [], ability).filter((r) => r.key === "tactics")], { ...labelled(on), ...(own.length ? { special: { label: t("WithSpecial"), entries: own.map((x) => ({ ...x, n: -x.n })) } } : {}) });
  const got = await ask(t("TestTitle", { name: `${actor.name}: ${name}` }), `${oddsBand()}<input type="hidden" name="final" value="${difficulty}">${poolFields(actor, "general", ability)}${sumRow({ die: true, title: board("OnDie"), start: field(t("Bonus"), "bonus", 0, { type: "number", step: 1 }), pieces: drawPieces(held) + blindField(actor) })}`, board("RollOnce"), {}, { board: boardAsked(), typed: filled });
  if (!got) return null;
  const [typed, { spent, paid }, blind] = [int(got.bonus), await payPool(actor, got, "general", ability), blindPick(actor, got)];
  /** @type {import("./how-math.mjs").Row[]} */
  const rows = [
    ...(typed ? [{ n: typed, text: how("Own", { n: signed(typed), name: t("ByHand") }) }] : []),
    ...(spent ? [{ n: spent, text: how("Own", { n: signed(spent), name: poolsWere.find((p) => p.id === got.pool)?.name ?? "" }), uuid: actor.uuid, spentBy: actor.uuid }] : []),
    ...readPieces(held, got).map((r) => ({ ...r, n: -(r.n ?? 0) })),
    ...(blind ? [{ n: -blind.n, text: how("Against", { text: blind.why }) }] : []),
  ];
  const b = split(rows).up - split(rows).down;
  const roll = await new foundry.dice.Roll(b ? `${foeDie(actor, ability)} + ${b}` : foeDie(actor, ability)).evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: t("FoeTest", { name, n: difficulty }), flags: { [MODULE_ID]: { ...flags, ...paidFlag(paid), ...howFlag({ line: sumLine("1d6", rows), rows }) } } }));
  return roll.total;
}

/**
 * A foe's attack: 1d6 plus the bonus the foe sheet holds, with any extra the
 * roller types; the table reads the result against the target's Threshold.
 * @param {{actor: any, item?: any, name: string, ability: string, bonus: number, modifier?: number, fixed?: number, tracks?: ("health"|"morale")[], dodgeable?: boolean, ranges?: number[], route?: import("./layout.mjs").Route, possesses?: string, board?: boolean, aimed?: {uuid: string, name: string}[]}} from aimed: who it is for, where that is not everyone targeted; possesses: the Maneuver filled in, one that possesses its target; the bonus to hit; the damage a hit's damage roll offers: a modifier, or fixed damage; the tracks a hit hurts and whether it can be dodged, as the attack item says
 */
export async function rollFoeAttack({ actor, item, name, ability, bonus, modifier: own = 0, fixed = 0, tracks, dodgeable, ranges, route, possesses = "", board: asked = boardAsked(), aimed }) {
  // the one hero this is for, or whoever is targeted by the time it is rolled
  const at = () => aimed ?? targetsNow();
  const apart = () => at().length > 1 && apartNow(actor);
  // each has a board, a roll and a card of their own; one closed skips that one alone
  const forEach = async (/** @type {boolean} */ shown) => {
    for (const x of at()) await rollFoeAttack({ actor, item, name, ability, bonus, modifier: own, fixed, tracks, dodgeable, ranges, route, possesses, board: shown, aimed: [x] });
  };
  if (apart()) {
    await forEach(asked);
    return;
  }
  const missing = noTarget();
  const lift = damageNow(actor, ability);
  const pierces = piercing(actor, route);
  const both = tracks?.length ? tracks : hitTracks(defaultRole(ability));
  const held = piecesOf(fieldPenalty(actor, tracks ?? [], ability), ownCoverList());
  const maneuvers = "maneuverLoss" in rulesValues() || optionOn("maneuverTest");
  const aids = maneuvers ? readyOn(actor, "maneuver") : [];
  // a foe's pools may be spent on the attack, as a hero's ability is
  const pools = payable(actor, "attack");
  // a bonded animal whose sheet has no Damage Modifier has the bond's
  const bond = own ? null : bondOf(actor);
  const modifier = (own || (bond?.n ?? 0)) + lift;
  const target = oneTarget(at());
  const broken = maneuvers ? possessionBonus(target) : 0;
  const reach = ranges?.length ? ranges : reachOf(ability);
  const most = thrownTo(route?.tags);
  // one target's Threshold, by what the attack hurts; of several, each has its own
  const stands = (/** @type {"health"|"morale"} */ track) => (target ? targetDifficulty([track], actor, { ability, reach, most }, at()) : null);
  const mets = Object.fromEntries(both.map((track) => {
    const stood = stands(track);
    return [track, { "": { met: stood?.own ?? null, says: notesOf(stood), html: drawPieces(stoodPieces(stood, ability, reach, most)) } }];
  }));
  const start = stands(both[0]);
  const trackIn = (/** @type {Record<string, any>} */ got) => both.find((x) => x === got.track) ?? both[0];
  const savers = (/** @type {Record<string, any>} */ now) => {
    const track = trackIn(now);
    const stood = stands(track);
    return [
      ...saveStood(stood, track, now, target),
      ...savePieces([...stoodPieces(stood, ability, reach, most), ...held], now, { actor, target, track }),
      ...(item ? [...saveValue(item, "system.bonus", now.bonus, t("Bonus")), ...(bond && Number(now.damageModifier) === modifier ? [] : saveValue(item, "system.damage.modifier", int(now.damageModifier) - lift, t("DamageModifier"))), ...saveValue(item, "system.damage.fixed", now.fixed, board("Fixed"))] : []),
    ];
  };
  const thresholdFields = () => {
    if (start) {
      return `<span class="sots-roll-mets" hidden data-mets="${esc(JSON.stringify(mets))}"></span>${
        sumRow({
          title: board("Meet"),
          start: field(board("Threshold", { track: t(`Track.${both[0]}`) }), "difficulty", start.own, { type: "number", min: 0, step: 1 }),
          pieces: drawPieces(stoodPieces(start, ability, reach, most)),
          final: field(board("Meet"), "final", start.total, { "type": "number", "step": 1, "data-base": 0 }),
        })
      }<p class="sots-roll-met">${esc(notesOf(start))}</p>`;
    }
    return at().length ? field(t("AgainstAll"), "metAll", 0, { type: "number", step: 1 }) : "";
  };
  const got = await ask(
    target ? t("AttackAt", { name, at: at()[0].name }) : t("AttackTitle", { name }),
    `${boardHead({ name, who: actor.name, track: tracks?.[0], attack: true })
    + saysNoTarget(missing)
    + oddsBand()
    + hurtsField(both)
    + poolFields(actor, "attack")
    + sumRow({
      die: true,
      title: board("OnDie"),
      start: field(t("Bonus"), "bonus", bonus, { type: "number", step: 1 }),
      pieces: drawPieces(held) + blindField(actor) + (broken ? `<div class="form-group"><label>${esc(game.i18n?.format("SOTS-EXTRAS.Defeat.Possession", { n: String(rulesValues().brokenBonus), name: target.name }) ?? "")}</label><input type="checkbox" name="possess" data-adds="${broken}" ${possesses ? "checked" : ""}></div>` : ""),
    })
    + thresholdFields()
    }<div class="sots-roll-hurts">${damageRow(fixedField(fixed) + field(t("DamageModifier"), "damageModifier", modifier, { type: "number", step: 1 }))}${bond?.n ? `<p class="hint">${esc(game.i18n?.format("SOTS-EXTRAS.Bond.Hint", { n: signed(bond.n) }) ?? "")}</p>` : ""}</div>${
      extras([extra("maneuver", maneuvers ? field(t("Maneuver"), "maneuver", possesses, { type: "text", placeholder: t("ManeuverHint") }) + (aids.length ? `<div class="form-group"><label>${esc(t("ManeuverAid"))}</label><select name="aid"><option value="">${esc(t("None"))}</option>${aids.map((x) => `<option value="${esc(x.id)}">${esc(`${x.name} (${signed(x.n)})`)}</option>`).join("")}</select></div>` : "") + putsFields(ability) : "", possesses ? "is-shown" : ""), extra("enemy", enemyFields(target, maneuvers ? ["raise", "die"] : ["die"]))])}`,
    board("RollOnce"),
    {},
    { board: asked || missing, savers },
  );
  if (!got) return;
  if (got.save) {
    await save(actor, savers(got));
    return;
  }
  // several picked only once the board was open: a board for each
  if (apart()) {
    await forEach(true);
    return;
  }
  const { spent, paid } = await payPool(actor, got, "attack");
  const blind = blindPick(actor, got);
  // an Enemy's point goes only where it does something: a Maneuver has no damage dice, a plain hit no Difficulty
  const grudge = readEnemy(got);
  const enemy = grudge && (grudge.use === "raise") === Boolean((got.maneuver ?? "").trim()) ? grudge : null;
  if (enemy) await payEnemy(target, enemy.id);
  const typed = int(got.bonus);
  // what the roll adds, and apart from it what counts against it; the card's sums are both of these
  /** @type {import("./how-math.mjs").Row[]} */
  const adds = [
    { n: bonus, text: how("Own", { n: signed(bonus), name }), uuid: actor.uuid },
    ...(typed !== bonus ? [{ n: typed - bonus, text: how("Typed", { n: signed(typed), was: signed(bonus) }) }] : []),
    ...(spent ? [{ n: spent, text: how("Own", { n: signed(spent), name: pools.find((p) => p.id === got.pool)?.name ?? "" }), ...(got.pool === "bond" ? { uuid: String(bondOf(actor)?.warfare?.uuid ?? "") } : { uuid: actor.uuid, spentBy: actor.uuid }) }] : []),
    ...(got.possess && broken ? [{ n: broken, text: how("Own", { n: signed(broken), name: target?.name ?? "" }) }] : []),
  ];
  const hinder = readPieces(held, got);
  if (blind) hinder.push({ n: blind.n, text: blind.why });
  const b = split(adds).up - split(adds).down;
  const penalty = split(hinder).up - split(hinder).down;
  const maneuver = (got.maneuver ?? "").trim();
  // what a special and an Enemy's point add to a Maneuver's Difficulty
  const raised = maneuver ? (aids.find((x) => x.id === got.aid)?.n ?? 0) + (enemy?.use === "raise" ? enemy.n : 0) : 0;
  const movedBy = () => {
    if (start) return got.final === "" ? 0 : Math.trunc(Number(got.final)) - Number(stands(trackIn(got))?.total);
    return int(got.metAll);
  };
  // how far the Threshold on the board is from the one each target has
  const by = movedBy();
  const moved = by ? { moved: Object.fromEntries((start ? [trackIn(got)] : both).map((track) => [track, by])) } : {};
  /** @type {import("./how.mjs").How} */
  const made = {
    line: sumLine("1d6", [...adds, ...hinder.map((r) => ({ ...r, n: -(r.n ?? 0) }))]),
    rows: [
      ...adds,
      ...hinder.map((r) => ({ ...r, text: how("Against", { text: r.text }) })),
      ...(maneuver || fixedTyped(got) ? [] : damageRows({ name: bond?.n ? (game.i18n?.localize("SOTS-EXTRAS.Bond.Title") ?? "") : name, uuid: actor.uuid }, modifier, int(got.damageModifier))),
    ],
  };
  await post(actor, b ? `${foeDie(actor, ability)} + ${b}` : foeDie(actor, ability), t("AttackFlavor", { name }), { kind: "attack", targets: at(), ability, name, modifier, fixed: fixedTyped(got), ...moved, ...(spent ? { spent } : {}), ...(ranges?.length ? { ranges } : {}), ...(penalty ? { penalty, penaltyWhy: hinder.map((r) => r.text).join(", ") } : {}), extra: { ...damageExtra(got, modifier), ...(enemy?.use === "die" ? { dice: enemy.n } : {}) }, ...(raised ? { raised } : {}), ...(maneuver ? { maneuver, ...readPuts(got) } : {}), ...(tracks ? { tracks } : {}), ...hurtsPicked(both, got), ...(dodgeable !== undefined ? { dodgeable } : {}), ...(pierces ? { route: pierces } : {}) }, made, paid);
}

/**
 * @param {any} actor
 * @param {string} formula
 * @param {string} flavor
 * @param {{kind: "attack"|"damage", ability: string, name?: string, modifier?: number, fixed?: number, moved?: Partial<Record<"health"|"morale", number>>, spent?: number, raised?: number, targets?: {uuid: string, name: string}[], maneuver?: string, extra?: any, net?: boolean, tracks?: ("health"|"morale")[], dodgeable?: boolean, ranges?: number[], penalty?: number, penaltyWhy?: string, route?: import("./layout.mjs").Route}} card
 * @param {import("./how.mjs").How} [made] how it was worked out
 * @param {import("../rules/undo.mjs").Change[]} [paid] the points it took
 * @param {number} [spent] what its lowest die is raised to
 */
export async function post(actor, formula, flavor, card, made, paid = [], spent = 0) {
  const fell = await rolled(formula);
  const by = liftOf(facesOf([fell]), spent);
  const roll = by ? withTerm(fell, by) : fell;
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor, flags: { "sots-extras": { ...(made ? howFlag(made) : {}), ...paidFlag(paid), card: { ...card, targets: card.targets ?? targetsNow() } } } }));
}
