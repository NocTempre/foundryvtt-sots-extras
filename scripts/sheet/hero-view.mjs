/**
 * What the hero sheet and its small view show of a hero, read from the actor (hero-sheet.mjs draws it).
 */
import { advancement, sheetOf } from "./homes.mjs";
import { CIRCLES, GENDERS, INVESTIGATIVE, TALENT_CIRCLE, TRACKS, bubbles, circles, talentIn, trackCircles, useCircles } from "./layout.mjs";
import { ability, abilityKey, roleOf } from "./abilities.mjs";
import { affliction, ails, asPlayer, isGear } from "./afflictions.mjs";
import { ghostRanksOf } from "../rules/fate.mjs";
import { freeNow, pickedTracks } from "../rules/sorcery-track.mjs";
import { outOfPlay } from "../rules/options.mjs";
import { otherTalent } from "../rules/option-play.mjs";
import { effectChoices } from "../rules/effect-form.mjs";
import { inEffect } from "../rules/in-effect.mjs";
import { givenBy, nameOf, ranksNow } from "../rules/ranks.mjs";
import { effectOf } from "./signature.mjs";
import { iconicGrit, iconicOf, iconicRule, statNow, wornNow } from "../rules/round-boost.mjs";
import { isWorn, rollsOf, spheresLent, usesOf, wearable } from "../rules/worn.mjs";

import { glyphsOf } from "../rules/curses.mjs";
import { namesView } from "../rules/names.mjs";
import { heroPage, linesOf } from "./hero-journal.mjs";
import { read } from "./lists.mjs";
import { groupAbilities } from "./groups.mjs";
import { landsOf } from "./lands.mjs";
import { MODULE_ID } from "./pack.mjs";
import { lessStack, planShown } from "./board.mjs";
import { bandName, heroBands } from "../rules/hero-bands.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable, paletteColor } from "../rules/table-store.mjs";
import { bandOf, edgesOf } from "../rules/bands.mjs";
import { advanceRow, spendsOffered } from "./advance.mjs";
import { goodFor, temporaryOf } from "./temporary.mjs";
import { empty } from "./hero-tips.mjs";
import { bestMost, capOf, sorceryRanks, countsOf, professionOf } from "./hero-build.mjs";
import { lifeContext } from "./lifestyle.mjs";
import { factionsFor } from "./factions.mjs";
import { hasTag } from "../rules/fight-math.mjs";
import { toLoad } from "../rules/loading.mjs";
import { changedInto, grantedBy, originOf } from "./origin.mjs";
import { takeShown } from "../rules/refresh.mjs";
import { noteOf as pageNote, noteUnder, ownNote, refNote } from "./notes.mjs";
import { isAbilityItem, weaponOf } from "./ability-item.mjs";
import { bestIcon, bestSays, bestWorks } from "./best-thing.mjs";
import { abilityGroups, groupColor, groupOf } from "./ability-groups.mjs";
import { foundClues, isKept } from "../adventure/copies.mjs";
import { byScene } from "../adventure/found-list.mjs";
import { adventures, sceneDocs } from "../adventure/scenes.mjs";
import { seatName } from "../adventure/scene-names.mjs";
import { sameView } from "./same-person.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Sheet");
const SHEET = "sheet";

/**
 * The actor's abilities by their registry key; one with no key is the hero's own.
 * @param {any} actor
 * @returns {Map<string, any>}
 */
export function abilitiesByKey(actor) {
  const map = new Map();
  for (const item of actor.items) {
    if (item.type !== "investigativeAbility" && item.type !== "generalAbility") continue;
    const key = abilityKey(item, MODULE_ID);
    if (key && !map.has(key)) map.set(key, item);
  }
  return map;
}

/**
 * The colour an ability's dots take in place of their group's: Corruption's
 * own, and what an Ancestry grants a hero; empty for every other ability.
 * @param {any} actor
 * @returns {(item: any, key: string) => string}
 */
export function grantedColors(actor) {
  const granted = grantedBy([changedInto(actor), originOf(actor)].find((o) => o?.system.kind === "ancestry"));
  return (item, key) => {
    if (roleOf(item, MODULE_ID).corruption) return paletteColor("corruption");
    return granted(item, key) ? paletteColor("ancestry") : "";
  };
}

/**
 * A hero's track for the quick views, its bubbles below 0 shaded by the bands.
 * @param {string} key the track's
 * @param {number} pool
 */
export function quickTrack(key, pool) {
  const edges = edgesOf(getTable(`${key}Bands`));
  return bubbles(pool, edges ? (n) => bandOf(n, edges) : undefined);
}

/** @param {any} item */
export const numbers = (item) => ({ rating: Number(item?.system.rating ?? 0), pool: Number(item?.system.pool ?? 0) });

/** The client setting that holds the groups this user keeps folded. */
export const FOLDED = "folded";

/**
 * The Talent item a General ability links to (`flags.<module>.talent`), if it is there.
 * @param {any} item
 * @returns {any}
 */
export function talentOf(item) {
  const ref = item.getFlag(MODULE_ID, "talent");
  const found = typeof ref === "string" && ref ? /** @type {any} */ (foundry.utils.fromUuidSync(ref, { strict: false })) : null;
  return found?.system && isAbilityItem(found, "talent") ? found : null;
}

/**
 * A hero's abilities of one type, wherever they came from, less those an optional rule takes out; Health and Morale are the tracks.
 * @param {any} actor
 * @param {"investigativeAbility"|"generalAbility"} type
 * @returns {any[]}
 */
const placed = (actor, type) =>
  actor.items
    .filter((/** @type {any} */ i) => i.type === type && !i.system.linkToResource && !outOfPlay(i))
    .map((/** @type {any} */ item) => ({ id: item.id, name: item.name, category: groupOf(item), sort: Number(item.sort ?? 0), key: abilityKey(item, MODULE_ID) || item.id, isNew: item.name === t("NewAbility"), temporary: Boolean(temporaryOf(item)), good: goodFor(item), item, ...numbers(item) }));

/**
 * What using a Talent does, by the part its ability plays.
 * @param {ReturnType<typeof roleOf>} role
 */
function talentUse({ talentUse: use, hurts }) {
  if (use === "dodge") return "card";
  if (use === "heal" || use === "pocket") return use;
  return hurts.length > 0 ? "attack" : "announce";
}

/** What using the Talent an optional rule puts in its place does. */
const otherUse = (/** @type {ReturnType<typeof roleOf>} */ role) => (role.heals === "health" ? "heal" : "announce");

/**
 * A Talent's name and the page or words on it: the one an optional rule puts in its place, else the system's unlock, as the GM edits it; a linked Talent item gives its page.
 * @param {any} item the ability
 * @param {ReturnType<typeof otherTalent>} other
 * @param {string} gender the hero's, for a Talent named by it
 */
function talentTold(item, other, gender) {
  if (other) return { name: other.name, note: `<p>${esc(other.note)}</p>` };
  const name = talentIn(String(item.system.unlocks?.[0]?.description || ability(abilityKey(item, MODULE_ID))?.talent || ""), gender);
  return { name, note: refNote(talentOf(item)?.system?.ref) ?? noteUnder(item, name) ?? null };
}

/**
 * The Talent of a General ability: its name, whether it is open, and what
 * using it does, which depends on the ability.
 * @param {any} item
 * @param {string} gender the hero's, for a Talent named by it
 */
function talentView(item, gender) {
  const other = otherTalent(abilityKey(item, MODULE_ID));
  const { name, note } = talentTold(item, other, gender);
  if (!name) return null;
  // the Talent's circle: the rules' rank, else the rank the ability item keeps
  const at = Number(/** @type {Partial<Record<string, number>>} */ (rulesValues()).talentRank ?? item.system.unlocks?.[0]?.rating ?? TALENT_CIRCLE);
  const open = numbers(item).rating >= at;
  const role = roleOf(item, MODULE_ID);
  const use = other ? otherUse(role) : talentUse(role);
  const hint = open ? t(`Talent.${use}`) : t("Talent.At", { ability: item.name, n: String(at) });
  return { id: item.id, name, ability: item.name, note, at, open, use, rolls: use === "attack" || use === "pocket", usable: open && use !== "card", hint, label: `${name}: ${hint}` };
}

/** The open Talent of a hero's ability: its name, and the page or words on it; null before the rank opens it. */
export function openTalent(/** @type {any} */ actor, /** @type {any} */ item) {
  const view = talentView(item, String(actor.getFlag(MODULE_ID, SHEET)?.gender ?? ""));
  return view?.open ? { name: view.name, tip: view.note ?? "" } : null;
}

/**
 * The small view of a hero, over the hotbar and as the shrunk sheet: Health
 * and Morale with the band each is in, and the trained abilities, each open
 * Talent beside its own.
 * @param {any} actor
 */
export function smallView(actor) {
  const byKey = abilitiesByKey(actor);
  const granted = grantedColors(actor);
  const gender = String(actor.getFlag(MODULE_ID, SHEET)?.gender ?? "");
  const trained = (/** @type {"investigativeAbility"|"generalAbility"} */ type, /** @type {string[]} */ groups) =>
    groupAbilities(placed(actor, type), groups).flatMap((g) => g.rows).filter((r) => r.rating > 0).map((r) => {
      const talent = type === "generalAbility" ? talentView(r.item, gender) : null;
      return { id: r.id, name: r.name, plan: planShown(r.item), take: takeShown(r.item), talent: talent?.open ? talent : null, color: granted(r.item, r.key) || groupColor(r.category), circles: lessStack(r.item, circles(r.rating, r.rating, r.pool)).map((c) => ({ ...c, ghost: c.n <= ghostRanksOf(r.item) })) };
    });
  const box = TRACKS.flatMap(({ name, threshold, soak, soakLabel }) => [[threshold, `${name} Threshold`], [soak, soakLabel]].map(([key, label]) => {
    const [value, own] = [statNow(actor, key), int(actor.system.stats?.[key])];
    return { key, label, value, changed: value === own ? "" : game.i18n?.format("SOTS-EXTRAS.InEffect.Own", { n: String(own) }) };
  }));
  return {
    actor: { name: actor.name, img: actor.img },
    gm: game.user?.isGM ? { box, effects: inEffect(actor) } : null,
    tracks: TRACKS.filter(({ key }) => byKey.has(key)).map(({ name, key }) => {
      const track = /** @type {"health"|"morale"} */ (key);
      const { pool } = numbers(byKey.get(key));
      const edges = edgesOf(getTable(`${track}Bands`));
      return { name, key, id: byKey.get(key).id, pool, color: paletteColor(key), bubbles: quickTrack(key, pool), band: edges ? bandName(track, bandOf(pool, edges)) : "", bands: edges ? getTable(`${track}Bands`).map((_, i) => bandName(track, i)) : [] };
    }),
    investigative: trained("investigativeAbility", abilityGroups("investigative").map((g) => g.name)),
    general: trained("generalAbility", ["General"]),
  };
}

/** The client setting that holds the heroes this user keeps shrunk to the mini view, by actor id. */
export const MINI = "sheetMini";

/** @returns {Record<string, boolean>} */
export function minis() {
  try {
    return /** @type {Record<string, boolean>} */ (game.settings?.get(MODULE_ID, MINI)) ?? {};
  } catch {
    return {};
  }
}

/**
 * A scene's name for a found clue's heading, as this seat may read it: the adventure's Scene, else its number.
 * @param {string} book
 * @param {number|null} n
 */
function sceneTitle(book, n) {
  const f = words("Found");
  if (n === null) return f("NoScene");
  const journal = adventures().find((/** @type {any} */ j) => String(j.getFlag(MODULE_ID, "adventure")) === book);
  const scene = journal ? sceneDocs(journal).find((/** @type {any} */ x) => Number(x.getFlag(MODULE_ID, "adventure")?.n) === n) : null;
  return scene ? seatName(scene) : f("Scene", { n: String(n) });
}

/** @returns {string[]} */
export function foldedGroups() {
  try {
    return /** @type {string[]} */ (game.settings?.get(MODULE_ID, FOLDED)) ?? [];
  } catch {
    return [];
  }
}

/**
 * An item's uses as its Gear line shows them, null for what never runs out.
 * @param {any} item
 */
function usesView(item) {
  const u = usesOf(item);
  if (!u) return null;
  const say = words("Uses");
  return { dots: useCircles(u.most, u.left), rests: !u.ready && u.left > 0, label: say(u.ready || !u.left ? "Left" : "LeftRests", { n: u.left, most: u.most }), recharge: u.used && (u.price || u.each || u.wealth) ? say(u.wealth ? "RechargeWealth" : "RechargeHint", { item: item.name, n: u.wealth || u.price || 1 }) : "" };
}

/**
 * A combat row's weapon: its name and damage modifier, as the row shows it.
 * @param {any} weapon an attack item, or null
 * @returns {{id: string, label: string}|null}
 */
function weaponLine(weapon) {
  if (!weapon) return null;
  const n = Number(weapon.system.damage.modifier) || 0;
  return { id: String(weapon.id), label: `${weapon.name} ${n < 0 ? n : `+${n}`}` };
}

/** What a hero hides a weapon with. */
export const stealthOf = (/** @type {any} */ actor) => actor.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === "stealth");

/** @typedef {import("./hero-sheet.mjs").HeroSheet} HeroSheet */

/** The band that puts a hero out of the fight. */
const OUT = 3;

/** @param {string} text a line where a note would be */
const noNote = (text) => `<p class="sots-note-empty">${esc(text)}</p>`;

/**
 * An ability's hover: its page, its own words, or where one comes from.
 * @param {{item: any, key: string, id: string}} row
 */
function noteFor({ item, key, id }) {
  const written = pageNote(item) ?? ownNote(item);
  if (written) return written;
  if (temporaryOf(item)) return noNote(game.i18n?.localize("SOTS-EXTRAS.Temporary.Title") ?? "");
  // an ability with no key plays no part in the rules: its tip says how to give it one
  return key === id ? noNote(t("Role.Keyless")) : empty(t("NoNote"));
}

/**
 * An Investigative ability's circles with what items on the hero make of it (rules/ranks.mjs): lent ranks as empty rings
 * of their own after the hero's, and the ability it counts as. Its rank is the hero's own while that can be typed.
 * @param {HeroSheet} app
 * @param {import("../rules/ranks-math.mjs").Rank|undefined} now
 * @param {{rating: number, pool: number}} row
 */
function wornRanks(app, now, { rating, pool }) {
  const lent = now?.lent ?? 0;
  const row = circles(Math.max(CIRCLES.investigative, rating + lent), rating, pool);
  return {
    circles: row.map((c) => (c.n > rating && c.n <= rating + lent ? { ...c, state: "is-lent" } : c)),
    shown: rating + (app.editing === "character" ? 0 : lent),
    worn: now?.by.length ? t("ByItem", { item: now.by.join(", ") }) : "",
    as: now?.as ? t("CountsAs", { ability: nameOf(app.document, now.as) }) : "",
  };
}

/**
 * The Investigative abilities, in the order the ability groups table keeps (the blank sheet's, until the GM changes it).
 * @param {HeroSheet} app
 * @param {any[]} rows the abilities, each with its note
 * @param {boolean} ancestry whether the hero has an Ancestry
 */
function investigativeGroups(app, rows, ancestry) {
  const actor = /** @type {any} */ (app.document);
  const placedIn = /** @type {{group: string, printed: boolean, rows: any[]}[]} */ (groupAbilities(rows, abilityGroups("investigative").map((g) => g.name)));
  // a hero with an Ancestry has a box for its own ability, empty until it is added or dropped in
  if (ancestry && placedIn.every((g) => g.printed)) placedIn.push({ group: t("Ancestry"), printed: false, rows: [] });
  const folded = new Set(foldedGroups());
  const ranks = ranksNow(actor);
  // what an Ancestry grants stays in its own group, its dots in the Ancestry's colour
  const granted = grantedColors(actor);
  return placedIn.map((g) => ({
    ...g,
    folded: folded.has(g.group),
    color: groupColor(g.group),
    type: "investigativeAbility",
    rows: g.rows.map(({ item, ...r }) => ({ ...r, color: granted(item, r.key), attacks: roleOf(item, MODULE_ID).hurts.length > 0, cap: capOf(item), over: capOf(item) !== null && r.rating > capOf(item), ...wornRanks(app, ranks[r.key], r) })),
  }));
}

/**
 * The General abilities, each with its Talent, and its weapon if it is one to fight with.
 * @param {any} actor
 * @param {any[]} items
 * @param {any} sheet the sheet's own flags
 */
function generalRows(actor, items, sheet) {
  const granted = grantedColors(actor);
  return /** @type {any[]} */ (groupAbilities(items, ["General"])[0].rows).map(({ item, ...r }) => {
    const notes = noteFor({ ...r, item });
    const view = talentView(item, String(sheet.gender ?? ""));
    const talent = view ? { ...view, tip: `${view.note ?? notes}<p class="sots-talent-hint">${esc(view.hint)}</p>` } : null;
    return {
      ...r,
      color: granted(item, r.key),
      talent,
      combat: roleOf(item, MODULE_ID).hurts.length > 0,
      plan: planShown(item),
      take: takeShown(item),
      weapon: weaponLine(weaponOf(actor, r.key)),
      notes,
      box: Boolean(sheet.boxes?.[r.key]),
      circles: lessStack(item, circles(Math.max(CIRCLES.general, r.rating), r.rating, r.pool)).map((c) => ({ ...c, ghost: c.n <= ghostRanksOf(item), talent: c.n === talent?.at ? talent : null })),
    };
  });
}

/**
 * A stat that gear or an effect changes, as what it comes to: in its box while playing, beside the hero's own while that can be typed over.
 * @param {HeroSheet} app
 * @param {string} stat
 * @returns {{now: string, worn: string}}
 */
function statShown(app, stat) {
  const actor = /** @type {any} */ (app.document);
  const n = statNow(actor, stat);
  if (n === int(actor.system.stats?.[stat])) return { now: "", worn: "" };
  if (app.editing !== "character") return { now: String(n), worn: "" };
  const geared = wornNow(actor, stat);
  return { now: "", worn: n === geared ? t("WithGear", { n: geared }) : (game.i18n?.format("SOTS-EXTRAS.InEffect.Now", { n: String(n) }) ?? "") };
}

/**
 * Health and Morale: the circles, the Threshold and what soaks, and the band each sits in.
 * @param {HeroSheet} app
 * @param {any} sheet the sheet's own flags
 */
function trackRows(app, sheet) {
  const actor = /** @type {any} */ (app.document);
  const stats = actor.system.stats ?? {};
  const byKey = abilitiesByKey(actor);
  const bands = heroBands(actor);
  const kept = /** @type {Record<string, number>} */ (actor.getFlag(MODULE_ID, "lasting") ?? {});
  return TRACKS.map(({ name, key, threshold, soak, soakLabel }) => {
    const item = byKey.get(key);
    const { rating, pool } = numbers(item);
    // the band the track sits in, once the band values are imported; nothing while unharmed
    const band = bands.find((b) => b.track === key);
    const status = band && band.band > 0 ? { name: band.name, penalty: band.penalty, out: band.band >= OUT } : null;
    const lasting = Math.max(0, int(kept[key]));
    // a broken Morale is counted, once the rules say what it costs
    const breaks = key === "morale" && typeof rulesValues().brokenBonus === "number";
    // each circle shaded by the band it falls in, as the quick reference darkens its bands
    const edges = edgesOf(getTable(`${key}Bands`));
    const low = Number(item?.system.min ?? CIRCLES.trackMin);
    const marked = trackCircles(pool, rating, low).map((c) => ({ ...c, band: edges ? bandOf(c.n, edges) : 0 }));
    const [held, soaks] = [statShown(app, threshold), statShown(app, soak)];
    return { name, key, id: item?.id ?? "", missing: !item, rating, pool, low, circles: marked, threshold, thresholdValue: stats[threshold] ?? 0, soak, soakLabel, soakValue: stats[soak] ?? 0, thresholdNow: held.now, soakNow: soaks.now, thresholdWorn: held.worn, soakWorn: soaks.worn, status, lasting, noted: Boolean(status) || lasting > 0 || breaks, breaks, broken: int(sheet.broken) };
  });
}

/**
 * The printed boxes about who the hero is.
 * @param {any} actor
 * @param {any} sheet the sheet's own flags
 * @param {{originItem: any, became: any, ancestry: boolean}} origin the hero's origin item, a copy of a Profession or Ancestry the GM keeps (origin.mjs), the Ancestry they turned into in play, and whether an Ancestry stands where the Profession is printed
 */
function printedBoxes(actor, sheet, { originItem, became, ancestry }) {
  // what checking one off is worth; the GM is told while nothing says so
  const unset = game.user?.isGM ? bestIcon(t("BestUnset"), { still: true }) : "";
  const best = read("best", sheet.best);
  const most = bestMost(actor);
  return {
    trueName: Boolean(sheet.trueName),
    genders: GENDERS.map((value) => ({ value, label: t(`Gender.${value}`), name: t(`Gender.${value}Name`), on: value === (sheet.gender === "m" ? "m" : "f") })),
    profession: professionOf(actor),
    // an Ancestry stands where the Profession is printed (the playtest Ancestry rules); an origin item decides it once there is one
    origin: ancestry ? "ancestry" : "profession",
    originItem: originItem ? { id: originItem.id, name: String(originItem.name) } : null,
    changed: became ? { id: became.id, name: String(became.name) } : null,
    adjectives: sheet.adjectives ?? "",
    learned: sheet.learned ?? "",
    best,
    bestMost: most,
    bestOver: most !== null && best.filter((b) => b.text.trim()).length > most,
    bestHint: bestWorks() ? bestIcon(bestSays("BestHint", t), { still: true }) : unset,
  };
}

/**
 * A line of Gear.
 * @param {any} actor
 * @param {any} i the item
 */
function gearRow(actor, i) {
  const attack = isAbilityItem(i, "attack");
  const gives = Boolean(rollsOf(i)) || givenBy(i).length > 0;
  return {
    id: i.id, name: i.name, uuid: i.uuid,
    unloaded: toLoad(i) > 0,
    obvious: attack && hasTag([...i.system.tags], "obvious") && Boolean(stealthOf(actor)),
    wearable: wearable(i) || isWorn(i),
    worn: isWorn(i),
    told: Boolean(attack || i.system.notes || Object.values(i.system.fields ?? {}).some(Boolean)),
    poison: i.system.categoryId === "poison",
    uses: usesView(i),
    rolls: !usesOf(i) && gives ? game.i18n?.format(`SOTS-EXTRAS.Uses.${rollsOf(i) ? "Rolls" : "Plain"}`, { item: i.name }) : "",
    iconic: Boolean(i.getFlag(MODULE_ID, "iconic")),
    effect: effectOf(i),
  };
}

/** The GM's eye on what the players read of a curse: its Stages, or its Escape clause. */
const eyeOf = (/** @type {boolean} */ shown, /** @type {string} */ what) => ({ icon: shown ? "fa-eye" : "fa-eye-slash", label: t(`Ails.${shown ? "Hide" : "Show"}${what}`) });

/**
 * What ails the hero, a line for each.
 * @param {any} actor
 * @param {{key: string, name: string}[]} tracks
 */
function ailing(actor, tracks) {
  const isGM = Boolean(game.user?.isGM);
  return actor.items.filter(ails).map(affliction).map((/** @type {any} */ a) => (isGM ? a : asPlayer(a))).map((/** @type {any} */ a) => ({
    ...a,
    eye: a.kind === "curse" && isGM ? eyeOf(a.shows.stages, "Stages") : null,
    // how a curse goes on is the GM's alone to say (core p. 123)
    steps: a.kind !== "curse" || isGM,
    resistLabel: a.resist ? t("Ails.Resist", { track: tracks.find((r) => r.key === a.resist.track)?.name ?? "", n: String(a.resist.difficulty) }) : "",
    harderLabel: a.resist && a.harder ? t("Ails.Harder", { n: a.harder.difficulty }) : "",
    commandLabel: a.command && isGM ? t("Ails.Command", { n: a.command.difficulty }) : "",
    lines: a.lines.map((/** @type {any} */ l) => ({ ...l, label: t(`Ails.Field.${l.field}`), eye: l.field === "escape" && isGM ? eyeOf(a.shows.escape, "Escape") : null })),
  }));
}

/**
 * What the hero's Sorcery hurts, for the Spheres box; null without an ability that has the choice.
 * @param {any} actor
 */
function sorceryHurts(actor) {
  const item = actor.items.find((/** @type {any} */ i) => {
    const r = roleOf(i, MODULE_ID);
    return r.choose && r.hurts.length > 1;
  });
  if (!item) return null;
  const picked = pickedTracks(item);
  return { id: item.id, free: freeNow(actor), tracks: TRACKS.map(({ key, name }) => ({ key, name, on: picked.length === 1 && picked[0] === key })) };
}

/** How much of a hero's gear is iconic, and the Grit it gives once it is enough; "" for none. */
function iconicSays(/** @type {any} */ actor) {
  const [n, grit] = [iconicOf(actor), iconicGrit(actor)];
  if (!n) return "";
  return game.i18n?.format(`SOTS-EXTRAS.Homes.${grit ? "IconicGrit" : "IconicCount"}`, { n: String(n), grit: String(grit) }) ?? "";
}

/** @param {any} a an Allegiance's line */
function allegianceRow(a) {
  const owed = a.side === "against" ? "Grudge" : "Favor";
  return { ...a, circles: circles(Math.max(CIRCLES.allegiance, a.rating), a.rating, a.pool), owedMany: a.unranked > 1, owedLabel: `${game.i18n?.localize(`SOTS-EXTRAS.Homes.${owed}`)}: ${a.unranked}`, owedHint: game.i18n?.localize(`SOTS-EXTRAS.Homes.${owed}Hint`) };
}

/**
 * The clues the hero found, under the scene each came from: one kept back only for those who play the hero.
 * @param {any} actor
 */
function cluesFound(actor) {
  const found = foundClues(actor).filter((i) => actor.isOwner || !isKept(i)).map((/** @type {any} */ i) => ({ id: i.id, name: String(i.name), text: String(i.system.text ?? ""), scene: i.system.scene ?? null, book: String(i.system.book ?? "") }));
  return byScene(found).map((g) => ({ title: sceneTitle(g.clues[0].book, g.scene), clues: g.clues }));
}

/**
 * The journal's pages as this reader may see them, the two that are the sheet's own boxes apart from the others.
 * @param {any} entry
 * @param {{editable: boolean, description: string, descriptionShown: string, lines: string[]}} boxes takes what those two say
 */
async function readPages(entry, boxes) {
  const { TextEditor } = foundry.applications.ux;
  const pages = [];
  let own = false;
  for (const page of /** @type {any[]} */ (entry.pages.contents).sort((a, b) => a.sort - b.sort)) {
    if (!page.testUserPermission(game.user, "OBSERVER")) continue;
    const kind = heroPage(page);
    const html = page.type === "text" ? await TextEditor.implementation.enrichHTML(page.text.content ?? "", { secrets: page.isOwner, relativeTo: page }) : "";
    if (kind) own = true;
    if (kind === "description") Object.assign(boxes, { description: page.text.content ?? "", descriptionShown: html });
    // what is drawn from the reader's own view holds no secret; a page they own is read as written, which its lines count by
    else if (kind === "corruption") boxes.lines = linesOf(page.isOwner ? page.text.content ?? "" : html);
    else pages.push({ name: page.name, html, img: page.type === "image" ? page.src : "" });
  }
  return { pages, own };
}

/**
 * The hero's linked journal: its first two pages as boxes of their own, the others as the reader may see them.
 * @param {HeroSheet} app
 */
async function journalContext(app) {
  const uuid = String(/** @type {any} */ (app.document).getFlag(MODULE_ID, "journal") ?? "");
  const canMakeJournal = Boolean(/** @type {any} */ (foundry.documents.JournalEntry).canUserCreate?.(game.user));
  const boxes = { editable: true, description: "", descriptionShown: "", lines: /** @type {string[]} */ ([]) };
  const entry = uuid ? /** @type {any} */ (foundry.utils.fromUuidSync(uuid)) : null;
  // no journal yet, or it was deleted: typing in either box makes one, for whoever may
  if (!entry) return { journal: null, journalHidden: false, canMakeJournal, pages: app.isEditable && canMakeJournal ? boxes : null };
  if (!entry.testUserPermission?.(game.user, "OBSERVER")) return { journal: null, journalHidden: true, canMakeJournal, pages: null };
  boxes.editable = app.isEditable && entry.isOwner;
  const { pages, own } = await readPages(entry, boxes);
  return { journal: { name: entry.name, pages, empty: !pages.length && !own }, journalHidden: false, canMakeJournal, pages: boxes.editable || own ? boxes : null };
}

/**
 * The lists the player grows and shrinks, and what the table offers for them.
 * @param {HeroSheet} app
 * @param {any} sheet the sheet's own flags
 */
function listsContext(app, sheet) {
  const actor = /** @type {any} */ (app.document);
  const counts = countsOf(actor);
  const short = /** @type {Partial<Record<string, string>>} */ (counts.short);
  return {
    spheres: read("spheres", sheet.spheres),
    sphereCount: counts.spheres,
    languages: read("languages", sheet.languages).map((l) => ({ ...l, short: short[l.id] ?? "" })),
    languageCount: counts.languages,
    // how the hero came by it is asked of a sorcerer alone
    learns: sorceryRanks(actor) > 0 || Boolean(sheet.learned),
    learnedId: `${app.id}-learned`,
    sources: getTable("sorcerySources").map((r) => String(r.name ?? "")).filter(Boolean),
    changes: read("changes", sheet.changes),
    advance: { ...advancement(sheet), ...advanceRow(sheet), spends: app.isEditable && spendsOffered() },
    allegiances: read("allegiances", sheet.allegiances).map(allegianceRow),
    lands: landsOf(sheet),
    factions: factionsFor(sheet.land),
    buckets: read("buckets", sheet.buckets),
  };
}

/**
 * Everything the hero sheet's templates show.
 * @param {HeroSheet} app
 */
export async function heroContext(app) {
  const actor = /** @type {any} */ (app.document);
  const sheet = actor.getFlag(MODULE_ID, SHEET) ?? {};
  const originItem = originOf(actor);
  const became = changedInto(actor);
  const ancestry = (originItem?.system.kind ?? sheet.origin) === "ancestry";
  const investigative = placed(actor, "investigativeAbility").map((r) => ({ ...r, notes: noteFor(r) }));
  const generalItems = placed(actor, "generalAbility");
  const groups = investigativeGroups(app, investigative, ancestry || Boolean(became));
  const tracks = trackRows(app, sheet);
  const gear = actor.items.filter(isGear).sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort);
  return {
    actor,
    editable: app.isEditable,
    // what the window lets its user set (`editing`): the hero, or the sheet itself
    mode: { character: app.editing === "character", sheet: app.editing === "sheet" },
    sheet: printedBoxes(actor, sheet, { originItem, became, ancestry }),
    groups: { social: groups[0], sentinel: groups[1], thief: groups[2], sorcerer: groups[3], warrior: groups[4] },
    extraGroups: groups.slice(INVESTIGATIVE.length),
    general: generalRows(actor, generalItems, sheet),
    tracks,
    effects: inEffect(actor),
    effectChoices: effectChoices(actor),
    // a line under the tracks naming their bands
    anyBand: tracks.some((r) => r.noted),
    // the colours the sheet marks things with, from the rules' palette and the ability groups
    colors: { general: groupColor("General") },
    gear: gear.map((/** @type {any} */ i) => gearRow(actor, i)),
    iconic: iconicSays(actor),
    iconicRule: { ...iconicRule(actor), own: { need: sheetOf(actor).iconicNeed ?? null, grit: sheetOf(actor).iconicGrit ?? null } },
    afflictions: ailing(actor, tracks),
    glyphs: glyphsOf(actor),
    names: namesView(actor),
    same: sameView(actor),
    sorcery: sorceryHurts(actor),
    // the ones gear opens while it is on; the gear line takes them off again
    lentSpheres: spheresLent(actor).map((s) => ({ ...s, hurts: tracks.find((r) => r.key === s.track)?.name ?? "" })),
    // a hero with no abilities at all can take the sheet's; one who removed some chose to
    missing: investigative.length || generalItems.length ? 0 : abilityGroups().flatMap((g) => g.abilities).length + tracks.filter((r) => r.missing).length,
    ...listsContext(app, sheet),
    life: lifeContext(app),
    isGM: Boolean(game.user?.isGM),
    mini: minis()[actor.id] ? smallView(actor) : null,
    clues: cluesFound(actor),
    ...(await journalContext(app)),
  };
}
