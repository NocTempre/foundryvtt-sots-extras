/**
 * The foe's card: one drawing of a foe, for its own sheet and for the fight's
 * card of whoever is up. In play its points are pips and what it does is
 * buttons; with Edit pressed the same places hold the fields. Where the user
 * may not see something of the foe (rules/sees.mjs), it is left out here, so it
 * never reaches their page.
 */
import { partyHeroes } from "../party.mjs";
import { CIRCLES, TRACKS, UNFILLED, bubbles, circles, clickValue, isUnfilled, lacksTrack } from "./layout.mjs";
import { ABILITIES } from "./abilities.mjs";
import { ALT_STATS } from "../rules/foe-alt.mjs";
import { aidFor, setAid } from "../rules/teamwork.mjs";
import { awardRefresh, takeBackRefresh, worthOf } from "../rules/refresh.mjs";
import { bandOf, edgesOf } from "../rules/bands.mjs";
import { bringWave, comesAgain } from "../rules/waves.mjs";
import { change as changeWard, loreOf, weaveWard } from "../rules/weave.mjs";
import { wardsOf } from "../rules/wards.mjs";
import { combatantOf, fight, setCover, setSurprised, standing } from "../rules/field.mjs";
import { askFoes } from "../rules/fight-end.mjs";
import { isFoe } from "../rules/sides.mjs";
import { askTogether, isUp } from "../rules/initiative.mjs";
import { onNow } from "../rules/effects.mjs";
import { effectChoices } from "../rules/effect-form.mjs";
import { inEffect } from "../rules/in-effect.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { malusOf } from "../rules/malus.mjs";
import { boostsOn } from "../rules/boost.mjs";
import { groupColor, placeOf } from "./ability-groups.mjs";
import { pipsHtml } from "./pips.mjs";
import { seenNext, seenNow, seesFoe } from "../rules/sees.mjs";
import { getTable, paletteColor } from "../rules/table-store.mjs";
import { damageNow, statNow, watchNow } from "../rules/round-boost.mjs";
import { spendFoePoints } from "./malus-spend.mjs";
import { attackOf, clickUses, isAbilityItem, sourceOf, useDots } from "./ability-item.mjs";
import { isLit, useSpecial } from "../rules/special-use.mjs";
import { THRESHOLD } from "./damage-math.mjs";
import { read, update } from "./lists.mjs";
import { MODULE_ID } from "./pack.mjs";
import { rollDamage } from "./damage-roll.mjs";
import { rollFoeAttack } from "./foe-rolls.mjs";
import { inTurn } from "./writes.mjs";
import { endsView, markEnds } from "../rules/foe-ends.mjs";
import { formsView, turnTo } from "../rules/foe-forms.mjs";
import { int } from "../numbers.mjs";
import { signed } from "./how-math.mjs";

const FOE = "foe";
/** The effects that are someone's cover, by their keys. */
const COVERS = ["cover", "exposed", "coverMorale", "exposedMorale"];
/** The abilities an attack may roll with: the General ones. */
export const GENERAL_KEYS = ABILITIES.filter((a) => a.kind === "general");
/** What each stat that may have another number is called. */
const STAT_NAMES = /** @type {Record<string, string>} */ (Object.fromEntries(TRACKS.flatMap((x) => [[x.threshold, `${x.name} Threshold`], [x.soak, x.soakLabel]])));

const say = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.${key}`, data) ?? key;

/**
 * The foe's ability items of one kind, in their order.
 * @param {any} actor
 * @param {string} kind
 * @returns {any[]}
 */
export const foeItems = (actor, kind) => /** @type {any[]} */ (actor.items.contents).filter((i) => isAbilityItem(i, kind)).sort((a, b) => a.sort - b.sort);

/** The specials the world has a definition of, by name, each with its cost. */
const listedSpecials = () =>
  /** @type {any[]} */ (game.items?.contents ?? [])
    .filter((i) => isAbilityItem(i, "special"))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((i) => ({ value: i.id, label: i.system.cost ? `${i.name} (${i.system.cost})` : i.name }));

/**
 * A pool's points as pips: more than its most are drawn too.
 * @param {number} value
 * @param {number} max
 */
const pipsOf = (value, max) => circles(Math.max(0, value, max), Math.max(value, max), value);

/**
 * A Threshold as a target's line says it: a dash for a track it has none of.
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {(actor: any, key: string) => number} now what the Threshold is
 */
export function thresholdSaid(actor, track, now) {
  if (lacksTrack(actor, track)) return "–";
  return isUnfilled(actor, THRESHOLD[track]) ? UNFILLED : String(now(actor, THRESHOLD[track]));
}

/**
 * What the fight says of the foe: its cover, surprise, wards, help and target.
 * @param {any} c its combatant
 */
function liveOf(c) {
  const combat = /** @type {any} */ (game).combat;
  const [actor, up, gm] = [c.actor, isUp(c), Boolean(game.user?.isGM)];
  const aimed = new Set([...(game.user?.targets ?? [])].map((/** @type {any} */ x) => x.id));
  return {
    up, gm,
    says: say(up ? "FoeCard.UpNow" : "FoeCard.InFight"),
    ...standing(combat, c),
    wards: wardsOf(actor).map((w) => ({ id: w.id, left: w.left, label: say("Ward.Left", { name: w.by }) })),
    weave: Boolean(loreOf(actor)),
    wave: comesAgain(actor),
    fights: gm && isFoe(c),
    aid: aidFor(actor).map((a) => ({ id: a.id, dice: a.dice, label: say("Team.Line", { by: a.by, foe: a.foe }) })),
    targets: combat.turns.filter((/** @type {any} */ x) => x.visible && aimed.has(x.tokenId)).map((/** @type {any} */ x) => say("Carousel.TargetLine", { name: String(x.name), h: thresholdSaid(x.actor, "health", statNow), m: thresholdSaid(x.actor, "morale", statNow) })),
    aim: say(gm ? "Carousel.AimGm" : "Carousel.Aim"),
  };
}

/**
 * The numbers the foe has only at times, and the stats that have none yet. A
 * track it has none of has no such numbers either.
 * @param {any} actor
 * @param {boolean} edit
 */
function altsOf(actor, edit) {
  const alt = actor.getFlag(MODULE_ID, FOE)?.alt ?? {};
  const stats = ALT_STATS.filter((key) => TRACKS.every((x) => !((x.threshold === key || x.soak === key) && lacksTrack(actor, x.key))));
  const free = edit ? stats.filter((key) => !alt[key]) : [];
  return {
    alts: stats.filter((key) => alt[key]).map((key) => {
      const { n = null, when = "", on = false, hits = null } = alt[key];
      const name = STAT_NAMES[key];
      return { key, name, n, when, on, hits, hitsSaid: hits ? signed(hits) : "", nowLabel: say("Foe.Alt.Now", { name, n: String(n ?? "") }), numberLabel: say("Foe.Alt.Number", { name }) };
    }),
    altChoices: free.length ? Object.fromEntries(free.map((key) => [key, STAT_NAMES[key]])) : null,
  };
}

/**
 * The box of Thresholds, Armor and Grit, as they hold now; to edit, the foe's own.
 * @param {any} actor
 * @param {boolean} edit
 */
const boxOf = (actor, edit) => seesFoe(actor, "threshold") ? TRACKS.flatMap(({ key, threshold, soak }) => [threshold, soak].map((stat) => {
  const [none, own, now] = [lacksTrack(actor, key), int(actor.system.stats?.[stat]), statNow(actor, stat)];
  const unfilled = !none && isUnfilled(actor, stat);
  const whichValue = () => {
    if (none) return "";
    if (unfilled) return edit ? "" : UNFILLED;
    return edit ? own : now;
  };
  return { key: stat, none, unfilled, label: STAT_NAMES[stat], value: whichValue(), changed: !none && !unfilled && now !== own ? say("FoeCard.Own", { n: own }) : "" };
})) : null;

/**
 * The GM's Defeat: how many Refresh tokens the foe gives, and whether it has.
 * @param {any} actor
 */
function defeatOf(actor) {
  const { refresh, refreshed } = actor.getFlag(MODULE_ID, FOE) ?? {};
  return { refresh: int(refresh), worth: worthOf(actor), refreshed: Boolean(refreshed), tokenColor: paletteColor("refresh"), defeat: Boolean(game.user?.isGM && worthOf(actor)) };
}

/**
 * The effects the card lists: a boost with its points as pips; those the fight's line has to pick are not said twice.
 * @param {any} actor
 * @param {ReturnType<typeof liveOf>|null} live
 */
function effectsNow(actor, live) {
  const shown = live ? [...(live.cover.length ? COVERS : []), ...(live.surprise ? ["surprised"] : [])].map((id) => `effect.${onNow(actor, id)?.id}`) : [];
  const boosts = boostsOn(actor);
  return inEffect(actor).filter((e) => !shown.includes(e.key) && !(live && e.key.startsWith("ward."))).map((e) => {
    const boost = boosts.find((b) => `effect.${b.id}` === e.key);
    return boost ? { ...e, pips: pipsHtml({ rating: boost.n, pool: boost.n, color: groupColor(placeOf(boost.key)?.group ?? "General"), ring: paletteColor("foe"), label: `${e.label}: ${boost.n}` }) } : e;
  });
}

/** Whether an attack or a special was made from one the world or a page has. */
const isLinked = (/** @type {any} */ item) => Boolean(sourceOf(item) || item.system.ref);

const attacksOf = (/** @type {any} */ actor) => foeItems(actor, "attack").map((i) => {
  const { ability, bonus, note, damage } = i.system;
  const abilityName = GENERAL_KEYS.find((a) => a.key === ability)?.name ?? "";
  return { id: i.id, name: i.name, ability, abilityName, hint: [abilityName, note].filter(Boolean).join(" · "), bonus, modifier: damage.modifier, fixed: damage.fixed, note, linked: isLinked(i) };
});

/** The foe's specials; one paid from its own pool has the foe's colour. */
const specialsOf = (/** @type {any} */ actor, /** @type {string|undefined} */ malus) => foeItems(actor, "special").map((i) => {
  const { asks, cost, pool, note } = i.system;
  return { id: i.id, name: i.name, cost: asks ? "" : cost, says: asks ? "?" : cost, pool, note, color: pool === malus ? paletteColor(FOE) : "", linked: isLinked(i), lit: isLit(actor, i), dots: useDots(i) };
});

/** The box of what the foe does; empty, it shows only to edit. */
function doesNow(/** @type {any} */ actor, /** @type {string|undefined} */ malus, /** @type {boolean} */ edit) {
  const [attacks, specials] = [attacksOf(actor), specialsOf(actor, malus)];
  return { does: edit || attacks.length + specials.length > 0, attacks, specials };
}

/** The foe's Health and Morale, those this user may see. */
function tracksOf(/** @type {any} */ actor, /** @type {boolean} */ edit) {
  const [res, perHero] = [actor.system.resources ?? {}, actor.getFlag(MODULE_ID, FOE)?.perHero ?? {}];
  const heroes = partyHeroes().length;
  return TRACKS.filter(({ key }) => seesFoe(actor, /** @type {any} */ (key)) && (edit || !lacksTrack(actor, key))).map(({ name, key }) => {
    const [value, max, min] = [int(res[key]?.value), int(res[key]?.max), Number(res[key]?.min ?? CIRCLES.foeMin)];
    const edges = edgesOf(getTable(/** @type {any} */ (`${key}Bands`)));
    const unfilled = isUnfilled(actor, key);
    return {
      name, key, unfilled, value: unfilled ? "" : value, max: unfilled ? "" : max, min, color: paletteColor(key), none: lacksTrack(actor, key),
      pips: pipsOf(Math.max(0, value), max),
      below: value < 0 ? bubbles(value, edges ? (n) => bandOf(n, edges) : undefined) : [],
      // the book gives this track per Hero: the GM scales it to the table
      perHero: Boolean(perHero[key]),
      scale: edit && perHero[key] && heroes > 1 ? heroes : 0,
    };
  });
}

const poolName = (/** @type {any} */ p) => p.name || say("Sheet.NewPool");

/** Those of the foe's pools this user may see; its own points are in the foe's colour. */
const poolsOf = (/** @type {any} */ actor, /** @type {any[]} */ pools, /** @type {string|undefined} */ malus) =>
  pools.filter((p) => seesFoe(actor, "rest") || (p.id === malus && seesFoe(actor, "malus"))).map((p) => ({ ...p, label: poolName(p), color: p.id === malus ? paletteColor(FOE) : "", own: p.id === malus, pips: pipsOf(p.value, p.max) }));

/** The GM's mark for the foe the optional rule has the Mooks guard. */
const villainOf = (/** @type {any} */ foe) => ({ guards: Boolean(game.user?.isGM) && optionOn("mooksGuard"), villain: Boolean(foe.villain) });

/**
 * Everything the card's templates draw (templates/foe-top, -live, -acts, -foot).
 * @param {any} actor
 * @param {{editable: boolean, edit?: boolean, notesOpen?: boolean}} as editable: whether this user plays the foe; edit: whether Edit is pressed
 */
export function foeCard(actor, { editable, edit = false, notesOpen = false }) {
  const foe = actor.getFlag(MODULE_ID, FOE) ?? {};
  const all = seesFoe(actor, "rest");
  const pools = read("pools", foe.pools);
  const malus = malusOf(actor)?.id;
  const c = editable ? combatantOf(actor) : null;
  const live = c ? liveOf(c) : null;
  const effects = all ? effectsNow(actor, live) : [];
  const isGM = Boolean(game.user?.isGM);
  const watch = (/** @type {"alertness"|"stealth"} */ stat) => (isUnfilled(actor, stat) ? { n: "", said: UNFILLED, unfilled: true } : { n: int(actor.system.stats?.[stat]), said: signed(watchNow(actor, stat)), unfilled: false });
  return {
    editable, edit, notesOpen: all && (edit || notesOpen), held: !editable,
    // its notes and its specials' pages open documents, for who may open them
    reads: Boolean(actor.testUserPermission(game.user, "OBSERVER")),
    isGM,
    // that it has another form at all is for the GM
    forms: isGM && editable ? formsView(actor) : [],
    ends: endsView(actor, edit),
    name: actor.name, img: actor.img, tagline: all ? (foe.tagline ?? "") : "",
    tracks: tracksOf(actor, edit),
    pools: poolsOf(actor, pools, malus),
    box: boxOf(actor, edit),
    live, ...(all ? altsOf(actor, edit) : { alts: [], altChoices: null }),
    effects, effectChoices: effectChoices(actor), inEffect: all && (editable || effects.length > 0),
    ...(all ? doesNow(actor, malus, edit) : { does: false, attacks: [], specials: [] }),
    combatChoices: Object.fromEntries(GENERAL_KEYS.map((a) => [a.key, a.name])),
    poolChoices: Object.fromEntries(pools.map((p) => [p.id, poolName(p)])),
    listedSpecials: edit ? listedSpecials() : [],
    foot: all,
    alertness: watch("alertness"),
    stealth: watch("stealth"),
    ...defeatOf(actor),
    seen: seenNow(),
    ...villainOf(foe),
    vehicle: Boolean(actor.getFlag(MODULE_ID, "vehicle")),
  };
}

/**
 * The colour of a track's number or token: darker in each band below the top, as its circles are.
 * @param {string} key the track's
 * @param {number} value
 */
export function trackColor(key, value) {
  const edges = edgesOf(getTable(`${key}Bands`));
  const band = edges ? bandOf(value, edges) : 0;
  return (band && paletteColor(`${key}${band}`)) || paletteColor(key);
}

/**
 * What a small card in the fight says of someone: each pool's number, and for a
 * foe the box and the GM's Defeat.
 * @param {any} actor
 * @param {boolean} seen whether this user may see a hero's numbers
 */
export function marksOf(actor, seen) {
  if (!actor || (actor.type !== "npc" && !seen)) return null;
  const token = (/** @type {string} */ name, /** @type {number|string} */ n, /** @type {string} */ color) => ({ n, color, label: `${name} ${n}` });
  const tokens = TRACKS.filter(({ key }) => seesFoe(actor, /** @type {any} */ (key)) && !lacksTrack(actor, key)).map(({ name, key }) => {
    if (isUnfilled(actor, key)) return token(name, UNFILLED, paletteColor(key));
    const n = int(actor.system.resources?.[key]?.value);
    return token(name, n, trackColor(key, n));
  });
  if (actor.type !== "npc") return { tokens };
  const malus = seesFoe(actor, "malus") ? malusOf(actor) : null;
  return { ...defeatOf(actor), tokens: [...tokens, ...(malus ? [token(malus.name || say("Sheet.NewPool"), malus.value, paletteColor(FOE))] : [])], box: boxOf(actor, false) };
}

/**
 * Sets one of the foe's tracks, never under its low end.
 * @param {any} actor
 * @param {string} key
 * @param {number} n
 */
export async function setTrack(actor, key, n) {
  const r = actor?.system.resources?.[key];
  if (!r) return;
  const min = Number(r.min ?? CIRCLES.foeMin);
  await actor.update({ [`system.resources.${key}`]: { min, max: int(r.max), value: Math.max(min, n) } });
}

/**
 * A number typed where the card has none yet: a track starts full.
 * @param {any} actor
 * @param {string} key a track's or a stat's
 * @param {string} typed
 */
async function fillIn(actor, key, typed) {
  if (typed.trim() === "") return;
  const n = int(typed);
  const track = TRACKS.some((x) => x.key === key);
  await actor.update({
    [track ? `system.resources.${key}` : `system.stats.${key}`]: track ? { min: Number(actor.system.resources?.[key]?.min ?? CIRCLES.foeMin), max: n, value: n } : n,
    [`flags.${MODULE_ID}.unfilled.${key}`]: false,
  });
}

/**
 * Changes the foe's pools, after any change before it is saved.
 * @param {any} actor
 * @param {(pools: any[]) => any[]} change
 */
export const changePools = (actor, change) => inTurn(actor, () => actor.setFlag(MODULE_ID, FOE, { pools: change(actor.getFlag(MODULE_ID, FOE)?.pools) }));

/** The id of the row a control is in. */
export const entryOf = (/** @type {HTMLElement} */ target) => target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";

/**
 * What the card's buttons do in play, by their action.
 * @type {Partial<Record<string, (actor: any, target: HTMLElement) => unknown>>}
 */
const PLAY = {
  attack: (actor, target) => {
    const a = attackOf(actor.items.get(entryOf(target)));
    return a && rollFoeAttack({ actor, ...a });
  },
  damage: (actor, target) => {
    const a = attackOf(actor.items.get(entryOf(target)));
    return a && rollDamage({ actor, name: a.name, ability: a.ability, modifier: a.modifier + damageNow(actor, a.ability), fixed: a.fixed, tracks: a.tracks, dodgeable: a.dodgeable, route: a.route });
  },
  special: (actor, target) => useSpecial(actor, entryOf(target)),
  uses: (actor, target) => clickUses(actor.items.get(entryOf(target)), int(target.dataset.n)),
  openItem: (actor, target) => actor.items.get(entryOf(target))?.sheet?.render(true),
  // the last pip there takes its point back, as on the hero's sheet
  track: (actor, target) => {
    const key = target.closest("[data-what]")?.getAttribute("data-what") ?? "";
    return setTrack(actor, key, clickValue(int(target.dataset.n), int(actor.system.resources?.[key]?.value)));
  },
  pool: (actor, target) => changePools(actor, (pools) => update("pools", pools, entryOf(target), { value: clickValue(int(target.dataset.n), int(read("pools", pools).find((p) => p.id === entryOf(target))?.value)) })),
  spend: (actor) => spendFoePoints(actor),
  defeated: (actor) => awardRefresh(actor),
  resetRefresh: (actor) => takeBackRefresh(actor),
  wave: (actor) => bringWave(combatantOf(actor)),
  together: (actor) => askTogether(combatantOf(actor)),
  askFoes: () => askFoes(fight()),
  seen: () => seenNext(),
  form: (actor, target) => turnTo(actor, String(target.dataset.form)),
  ends: (actor, target) => markEnds(actor, String(target.dataset.ends)),
  weave: (actor) => weaveWard(actor),
};

/**
 * A button of the card, pressed by someone who plays the foe.
 * @param {any} actor
 * @param {HTMLElement} target
 * @param {Event} [event]
 */
export async function playFoe(actor, target, event) {
  // the second click of a double one would pay a special again, or end what the first began
  if (target.dataset.action === "special" && int(/** @type {UIEvent|undefined} */ (event)?.detail) > 1) return;
  // the button may be drawn anew under the pointer, and its hint would stay
  /** @type {any} */ (game).tooltip?.deactivate();
  if (actor?.isOwner) await PLAY[String(target.dataset.action)]?.(actor, target);
}

/**
 * A field of the card in play: a track's or a pool's points typed, or what the fight's line holds.
 * @param {any} actor
 * @param {any} el
 * @returns {Promise<unknown>|null} null for any other field
 */
export function foeField(actor, el) {
  const { field, trackValue, track, unfilled } = el?.dataset ?? {};
  if (unfilled !== undefined) return fillIn(actor, unfilled, el.value);
  if (trackValue !== undefined) return setTrack(actor, el.closest("[data-what]")?.getAttribute("data-what") ?? "", int(el.value));
  if (field === "cover") return Promise.resolve(setCover(actor, track, Number(el.value)));
  if (field === "ward") return Promise.resolve(changeWard({ kind: "left", id: String(el.dataset.ward), n: Number(el.value) }));
  if (field === "aid") return Promise.resolve(setAid(combatantOf(actor), String(el.dataset.aid), Number(el.value)));
  if (field === "surprised") return Promise.resolve(setSurprised(actor, el.checked));
  return null;
}
