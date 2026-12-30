/**
 * Temporary effects, as Foundry's own Active Effects. The GM's table of
 * ready-made ones (tables/effects.mjs) fills the token's status icons and is
 * what a spend puts on; each effect carries its own number and how long it
 * lasts, to change in Foundry's effect window. Foundry applies and ends them:
 * the module tells it when a round, an attack or a scene is over, since
 * GUMSHOE's fights, where the turn is passed, never do. A scene is the
 * adventure's: a battle map opened for it is still the same one.
 */
import { DASHBOARD, sceneInPlay, STAGE } from "../dashboard/table-record.mjs";
import { groupColor, placeOf } from "../sheet/ability-groups.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { bandPenalty } from "./bands.mjs";
import { standingOn } from "./does.mjs";
import { withStanding } from "./does-math.mjs";
import { blindStatus } from "./blind.mjs";
import { bareName, changesOf, costOf, fixedId, EVERY, isTold, LEAST, NOW, onAbility, onFoe, onPerson, readyMade, spiritSide, takesFoe } from "./effect-math.mjs";
import { rulesValues } from "./rules.mjs";
import { same } from "./undo-math.mjs";
import { seesFoe } from "./sees.mjs";
import { getTable, onRules } from "./table-store.mjs";
import { columnsOf } from "./table-schema.mjs";
import table from "./tables/effects.mjs";
import { minutesSaid } from "../text.mjs";

/** @typedef {NonNullable<ReturnType<typeof readyMade>> & {of?: string, harm?: {more: number, adds: number, lower: string[]}, changes?: ReturnType<typeof changesOf>, special?: string, quiet?: boolean}} Ready quiet: only the GM knows of it; changes: all it makes, where it makes more than its stat's; special: the id of the foe's special it is of; harm: what goes on besides (harm.mjs); of: the key of the one ability it is for, or the id of the one foe it is against */

/** What the module's own rules put on: its key, icon, stat, how, the rules value it takes its number from, and how long it lasts. What a book has a point buy comes with that book (importer/effect-list.mjs). */
const STATES = [
  // as many points as the rules have a foe spend on it before a chase
  ["boost", "up", "boost", "add", "chaseMalus", "scene"],
  ["hidden", "invisible", "hidden", null, null, "fight"],
  ["half", "mage-shield", "half", null, null, "round"],
  ["ready", "combat", "ready", null, null, "round"],
  ["cover", "castle", "coverHealth", "add", "coverMost", "fight"],
  ["exposed", "target", "coverHealth", "less", "coverExposed", "fight"],
  ["coverMorale", "tower", "coverMorale", "add", "coverMost", "fight"],
  ["exposedMorale", "eye", "coverMorale", "less", "coverExposed", "fight"],
  ["surprised", "hazard", "surprised", "add", "surpriseRaise", "round"],
  ["climate", "fire", "climate", "add", "hurtRaise", "removed"],
  ["spared", "sun", "spared", null, null, "scene"],
  ["dazed", "daze", "dazed", "add", "airDazed", "removed"],
  ["berserk", "blood", "berserk", null, null, "fight"],
  ["possessed", "terror", "possessed", null, null, "adventure"],
  ["freeTrack", "explosion", "freeTrack", null, null, "scene"],
  ["spirit", "invisible", "note", null, null, "scene"],
  ["aSpirit", "mystery-man", "note", null, null, "removed"],
  ["spiritSeen", "aura", "note", null, null, "removed"],
  // what a failed test a beat asks for leaves (group-ask.mjs)
  ["askStunned", "daze", "harder", "add", "maneuverDaze", "removed"],
  ["askHurt", "blood", "climate", "add", "hurtRaise", "removed"],
  // Foundry's own status, with what it does (defeat.mjs)
  ["bleeding", "blood", "bleeds", "least", "bleedLoss", "removed"],
];

/**
 * The rows of the effects the module's own rules put on, which an import lays beside the book's.
 * A tick is false, never blank: the GM's form gives a tick back so.
 */
export const stateRows = () => STATES.map(([key, icon, stat, how, rule, lasts]) => ({ key, name: game.i18n?.localize(`SOTS-EXTRAS.Effects.${key}`) ?? key, icon: `icons/svg/${icon}.svg`, stat, how, n: null, rule, lasts, by: null, points: null, ends: null, asks: false, open: false, foe: false }));

/** The moment each length ends at, by Foundry's name for it. Foundry fires its own when a fight ends; the rest are the module's to tell. */
const ENDS = /** @type {Record<string, string|null>} */ ({ attack: "sotsextras.attack", round: "sotsextras.round", next: "sotsextras.next", fight: "combatEnd", scene: "sotsextras.scene", adventure: "sotsextras.adventure", removed: null });
const STATUS = "sots-";
/** The one that is Foundry's own status, under its own icon: the token's menu puts on the same effect. */
export const BLEEDS = "bleeding";
/** Foundry's own statuses that a few of them are too, so its rules and the module's for blindness know them. */
const ALSO = /** @type {Record<string, string>} */ ({ blinded: blindStatus(), held: "restrain", strangled: "silence", prone: "prone" });

/** What each pick of the table may be: what an effect changes, how, and how long it lasts. */
export const effectColumns = () => /** @type {Record<string, string[]>} */ (Object.fromEntries(columnsOf(table).filter((c) => c.choices).map((c) => [c.key, c.choices])));

/** Foundry's list of effects waiting on a moment. */
const waiting = () => /** @type {any} */ (foundry.documents.ActiveEffect).registry;

/** An effect's data as Foundry's own status alone, before the rules say what it does. */
let bare = /** @type {any} */ (null);

/** The hook that says some lengths are over: for a fight's, with the fight. */
export const OVER = `${MODULE_ID}.over`;
/** Said on every client when another scene is in play, or none. */
export const MOVED = `${MODULE_ID}.moved`;
/** Said on the GM's client of an effect of the module's that ran its time, once it is off. */
export const RAN_OUT = `${MODULE_ID}.ranOut`;

/** The numbers a row may take its own from: the rules values, and what the first wound adds. */
const numbers = () => ({ ...rulesValues(), hurtRaise: bandPenalty(1, getTable("healthBands")) || null });

/** The ready-made effects, in the table's order. */
export const readyMades = () => /** @type {Ready[]} */ (getTable("effects").map((r) => readyMade(r, numbers())).filter(Boolean));

/**
 * What a point of an ability may buy, in the table's order: the rows any buys, and its own.
 * @param {import("./ranks.mjs").Way} way the ability the point is spent as
 */
export const boughtWith = ({ key, rank }) => /** @type {(Ready & {points: number, asks: boolean, open: boolean, foe: boolean})[]} */ (getTable("effects").filter((r) => r.by && ["any", key].includes(r.by)).flatMap((r) => {
  const rules = /** @type {Record<string, any>} */ ({ ...numbers(), rank, frailtyRank: Number(rulesValues().frailtyRank) * Number(rank) || null });
  const ready = readyMade(r, rules);
  const points = costOf(r, rules);
  return ready && points !== null ? [{ ...ready, points, asks: r.asks === true, open: r.open === true, foe: r.foe === true }] : [];
}));

/**
 * The ready-made effects something other than an ability's point puts on, by the word in the table's column for it.
 * @param {string} by
 */
export const boughtFor = (by) => /** @type {Ready[]} */ (getTable("effects").filter((r) => r.by === by).map((r) => readyMade(r, numbers())).filter(Boolean));

/** The ready-made effects that can go on a hero without more being asked than which foe one is against. */
export const givable = () => readyMades().filter(({ stat }) => stat !== "bond" && !onAbility(stat) && !onPerson(stat) && !takesFoe(stat) && !isTold(stat) && !spiritSide(stat));

const rowOf = (/** @type {string} */ id) => getTable("effects").find((r) => r.key === id) ?? stateRows().find((r) => r.key === id);

/**
 * An effect the rules put on: as the table has it, or as the module does while the table has no row of it.
 * @param {string} id
 * @param {number|null} [n] its number, in place of the row's
 * @returns {Ready|null}
 */
export function kindOf(id, n = null) {
  const row = rowOf(id);
  return row ? readyMade(n === null ? row : { ...row, n }, numbers()) : null;
}

/** An effect the rules put on, by its name and picture alone: for one whose number the rules values do not hold. */
export function notedAs(/** @type {string} */ id) {
  const row = rowOf(id);
  return row ? readyMade({ ...row, stat: "note" }, numbers()) : null;
}

/**
 * A ready-made effect by its key.
 * @param {string} id
 */
export const readyOf = (id) => readyMades().find((r) => r.id === id) ?? null;

/** @typedef {{ability?: string, from?: string, item?: string, difficulty?: number, before?: Record<string, any>, by?: string, wakes?: number, ends?: string, goes?: import("./harm.mjs").Goes}} Paid ends: the key of the ability whose test ends it; goes: what a round of it costs; by: the uuid of who put it on with a maneuver; the key of the ability whose point bought an effect, and the uuid of who spent it, when it is not who has it; the item that put it on, and the Difficulty to be rid of it; the effect it took the place of, where its buyer could not say */
/** @typedef {{made: string[], ended: import("./undo.mjs").Ended[]}} Swap the effects put on and the ones that ended for them, for an Undo */

/** The colour of what paid for an effect: its ability's group's, or none. */
const colorOf = (/** @type {string|undefined} */ key) => groupColor(placeOf(key ?? "")?.group ?? "");

/** How far a colour goes towards white. */
const WHITE = 0xFF_FF_FF;
const LIGHTER = 0.25;

/** A colour light enough to read on Foundry's dark token icons. */
const lightened = (/** @type {string} */ color) => foundry.utils.Color.from(color).mix(foundry.utils.Color.from(WHITE), LIGHTER).css;

/** How an effect shows on a token: one the GM keeps to themself, a foe's special in use and what its ability is boosted by do not. */
const iconOf = (/** @type {boolean} */ kept) => /** @type {any} */ (CONST).ACTIVE_EFFECT_SHOW_ICON[kept ? "NEVER" : "ALWAYS"];

/** Whether the GM alone knows of an effect: Foundry's own setting that no token shows it. */
export const isQuiet = (/** @type {any} */ effect) => effect?.showIcon === iconOf(true);

/** Shows the players an effect, or keeps it to the GM. */
export const setQuiet = (/** @type {any} */ effect, /** @type {boolean} */ quiet) => effect.update({ showIcon: iconOf(quiet) });

/** The statuses an effect marks: its own, and Foundry's where it is one too. */
function statusesOf(/** @type {Ready} */ { id, special, stat }) {
  if (special || stat === "boost") return [];
  return id === BLEEDS ? [BLEEDS] : [STATUS + id, ...(ALSO[id] ? [ALSO[id]] : [])];
}

/**
 * An effect's data, for an actor or for Foundry's status icons.
 * @param {Ready} ready
 * @param {Paid} [paid]
 * @returns {Record<string, any>}
 */
const dataOf = (ready, paid = {}) => ({
  _id: fixedId(ready.id),
  name: ready.n === null ? ready.name : `${ready.name} ${ready.how === "add" && ready.n > 0 ? "+" : ""}${ready.n}`,
  img: ready.icon || "icons/svg/aura.svg",
  // a foe's special in use, and what its ability is boosted by, are the GM's to tell: its card shows them, its token does not
  statuses: statusesOf(ready),
  showIcon: iconOf(Boolean(ready.special) || ready.stat === "boost" || Boolean(ready.quiet)),
  duration: { expiry: ENDS[ready.lasts] ?? null },
  system: { changes: ready.changes ?? changesOf(ready) },
  ...(colorOf(paid.ability) ? { tint: lightened(colorOf(paid.ability)) } : {}),
  // what hurts each round does so until it is ended, where nobody said for how many
  flags: { [MODULE_ID]: { effect: ready.id, ...(ready.special ? { special: ready.special } : {}), ...(ready.stat === "hurts" ? { goes: { formula: String(ready.n), left: null, track: "health", bare: true } } : {}), ...paid } },
});

/** The module's effects on an actor. */
export const effectsOn = (/** @type {any} */ actor) => /** @type {any[]} */ ([...(actor?.effects ?? [])]).filter((e) => e.active && e.getFlag(MODULE_ID, "effect"));

/**
 * What shows on an actor as in effect: the module's effects, and any other that marks a status. That someone
 * is secretly a spirit is the GM's alone to read, on the actor's own sheet too.
 * @param {any} actor
 * @returns {{id: string, name: string, img: string, color: string, ends: string, n: number|null}[]}
 */
export const shownOn = (actor) => /** @type {any[]} */ ([...(actor?.effects ?? [])]).filter((e) => e.active && (e.getFlag(MODULE_ID, "effect") || e.statuses.size) && (game.user?.isGM || e.id !== fixedId("aSpirit") || !isQuiet(e)) && (seesFoe(actor, "malus") || !e.system.changes.some((/** @type {any} */ c) => c.key.startsWith(`${NOW}.boost.`)))).map((e) => {
  // a bond says whose it is in its name
  const from = e.system.changes.some((/** @type {any} */ c) => c.key === `${NOW}.bond`) ? "" : e.getFlag(MODULE_ID, "from");
  const who = from ? /** @type {any} */ (foundry.utils.fromUuidSync(from, { strict: false }))?.name : "";
  const every = Number(e.system.changes.find((/** @type {any} */ c) => c.key === EVERY)?.value) || 0;
  const ends = every ? (game.i18n?.format("SOTS-EXTRAS.Effects.Every", { time: minutesSaid(every), ends: endOf(e) }) ?? "") : endOf(e);
  return { id: e.id, name: e.name, img: e.img, color: colorOf(e.getFlag(MODULE_ID, "ability")), ends: who ? (game.i18n?.format("SOTS-EXTRAS.Effects.From", { ends, name: who }) ?? "") : ends, n: numberOf(e) };
});

/** What the effects on an actor come to, with what a foe's specials always do: each stat's number, or true. */
export function nowOf(/** @type {any} */ actor) {
  const now = actor?.flags?.[MODULE_ID]?.now ?? {};
  const always = standingOn(actor);
  return always.length ? withStanding(now, always.flatMap((x) => x.rows)) : now;
}

/**
 * Puts an effect on an actor, in place of the same one from before.
 * @param {any} actor
 * @param {Ready} ready
 * @param {Paid} [paid]
 * @returns {Promise<any>} the effect
 */
export const putOn = (actor, ready, paid) =>
  inTurn(actor, async () => {
    const data = dataOf(ready, paid);
    await actor.effects.get(data._id)?.delete({ sotsReplaced: true });
    return (await actor.createEmbeddedDocuments("ActiveEffect", [data], { keepId: true, animate: !ready.quiet }))[0];
  });

/**
 * Notes what something that writes to an actor's effects does to them: each that was changed is kept as it was, whole.
 * @param {any} actor
 * @param {() => unknown} write
 * @returns {Promise<Swap>}
 */
export async function notedEffects(actor, write) {
  const all = () => new Map(actor.effects.map((/** @type {any} */ e) => [String(e.id), e.toObject()]));
  const was = all();
  await write();
  const now = all();
  const other = (/** @type {Map<any, any>} */ a, /** @type {Map<any, any>} */ b) => [...a].filter(([id, data]) => !b.has(id) || !same(data, b.get(id)));
  return { made: other(now, was).map(([id]) => String(actor.effects.get(id).uuid)), ended: other(was, now).map(([, data]) => ({ on: String(actor.uuid), data })) };
}

/**
 * Ends some of the module's effects on an actor and puts one on in their place.
 * @param {any} actor
 * @param {string[]} ids the ones to end, by key
 * @param {Ready|null} [ready]
 * @param {Paid} [paid]
 * @returns {Promise<Swap>}
 */
export const swap = (actor, ids, ready = null, paid = {}) =>
  notedEffects(actor, async () => {
    const old = ids.map((id) => onNow(actor, id)?.id).filter(Boolean);
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
    if (ready) await putOn(actor, ready, paid);
  });

/** Ends whatever of the module's changes a stat on an actor. */
export const endStat = (/** @type {any} */ actor, /** @type {string} */ stat) => swap(actor, effectsOn(actor).filter((e) => e.system.changes.some((/** @type {any} */ c) => c.key === `${NOW}.${stat}`)).map((e) => e.getFlag(MODULE_ID, "effect")));

/** One of the module's effects on an actor, by its key. */
export const onNow = (/** @type {any} */ actor, /** @type {string} */ id) => actor?.effects?.get(fixedId(id)) ?? null;

/**
 * An effect's one number, or null where it has none.
 * @param {any} effect
 * @returns {number|null}
 */
export const numberOf = (effect) => {
  const n = effect.system.changes.find((/** @type {any} */ c) => c.key.startsWith(`${NOW}.`))?.value;
  return n === undefined || n === true || n === "true" ? null : Number(n);
};

/** How long an effect lasts, in words; empty for one Foundry counts itself. */
export const endOf = (/** @type {any} */ effect) => {
  const lasts = Object.keys(ENDS).find((k) => ENDS[k] === (effect.duration.expiry ?? null));
  return lasts ? (game.i18n?.localize(`SOTS-EXTRAS.Effects.Lasts.${lasts}`) ?? lasts) : "";
};

/** The same for one not on yet, by its key in the effects table; "" for one the table lacks. */
export const willLast = (/** @type {string} */ key) => {
  const lasts = kindOf(key)?.lasts;
  return lasts ? (game.i18n?.localize(`SOTS-EXTRAS.Effects.Lasts.${lasts}`) ?? lasts) : "";
};

/**
 * Types over an effect's number, its name following; 0 ends it.
 * @param {any} actor
 * @param {string} id
 * @param {number} n
 */
export async function changeEffect(actor, id, n) {
  const effect = actor.effects.get(id);
  if (!effect || !n) {
    await effect?.delete();
    return;
  }
  const was = numberOf(effect);
  if (was === null) return;
  await effect.update({ name: `${bareName(effect)} ${/ [+]\d+$/u.test(effect.name) && n > 0 ? "+" : ""}${n}`, system: { changes: effect.system.toObject().changes.map((/** @type {any} */ c) => (c.key.startsWith(`${NOW}.`) && c.key !== EVERY && Number(c.value) === was ? { ...c, value: n } : c)) } });
}

/**
 * Ends the effects on an actor that last one attack and change this stat.
 * @param {any} actor
 * @param {string} stat
 */
export async function attacked(actor, stat) {
  await end(actor, (e) => e.duration.expiry === ENDS.attack && e.system.changes.some((/** @type {any} */ c) => c.key === `${NOW}.${stat}`));
}

/** Every effect on an actor that has an end: a new adventure begins without them. */
export const endingAnew = (/** @type {any} */ actor) => effectsOn(actor).filter((e) => Boolean(e.duration.expiry) && Object.values(ENDS).includes(e.duration.expiry));

/**
 * @param {any} actor
 * @param {(effect: any) => boolean} which
 */
async function end(actor, which) {
  const ids = effectsOn(actor).filter(which).map((e) => e.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
}

/**
 * Lays the ready-made effects among Foundry's status icons, shown before its own by their order. Each is set
 * and taken out by its id: moving an entry of the list loses the id Foundry finds it by.
 */
function listStatuses() {
  const list = /** @type {any} */ (CONFIG).statusEffects;
  // one that is for a single ability, foe or hero asks which: an icon cannot
  // what a maneuver leaves is Foundry's own to show, or on the card
  const left = new Set(boughtFor("maneuver").map((r) => r.id));
  const made = readyMades().filter((r) => !left.has(r.id) && r.id !== BLEEDS && r.stat !== "bond" && !spiritSide(r.stat) && !onAbility(r.stat) && !onFoe(r.stat) && !onPerson(r.stat)).map((r, i, all) => ({ ...dataOf(r), id: STATUS + r.id, order: i - all.length, hud: { actorTypes: ["pc", "npc"] } }));
  for (const { id } of [...list]) if (String(id).startsWith(STATUS) && made.every((e) => e.id !== id)) Reflect.deleteProperty(list, id);
  for (const e of made) list[e.id] = e;
  bare ??= [...list].find((/** @type {any} */ e) => e.id === BLEEDS);
  const bleeds = kindOf(BLEEDS);
  // under one id with the numbers or without, so a click takes off what an earlier one put on
  if (bare) list[BLEEDS] = { ...bare, ...(bleeds ? dataOf(bleeds) : { _id: fixedId(BLEEDS) }) };
}

/**
 * Tells Foundry a moment has come, for everyone or for a fight's.
 * @param {string[]} lasts
 * @param {any} [combat]
 */
async function over(lasts, combat) {
  if (!game.users?.activeGM?.isSelf) return;
  Hooks.callAll(/** @type {any} */ (OVER), lasts, combat);
  const actors = combat ? new Set(combat.combatants.map((/** @type {any} */ c) => c.actor).filter(Boolean)) : undefined;
  for (const x of lasts) await waiting().refresh(String(ENDS[x]), { combat, actors });
}

/**
 * What was to last until the next round ends has that round now.
 * @param {any} combat
 */
async function comeUp(combat) {
  if (!game.users?.activeGM?.isSelf) return;
  for (const actor of new Set(combat.combatants.map((/** @type {any} */ c) => c.actor).filter(Boolean))) {
    const updates = effectsOn(actor).filter((e) => e.duration.expiry === ENDS.next).map((e) => ({ "_id": e.id, "duration.expiry": ENDS.round }));
    if (updates.length) await /** @type {any} */ (actor).updateEmbeddedDocuments("ActiveEffect", updates);
  }
}

export function registerEffects() {
  Hooks.once("init", () => {
    const config = /** @type {any} */ (CONFIG).ActiveEffect;
    for (const [lasts, event] of Object.entries(ENDS)) if (event?.startsWith("sotsextras.")) config.expiryEvents[event] = `SOTS-EXTRAS.Effects.Ends.${lasts}`;
    config.changeTypes[LEAST] = {
      label: "SOTS-EXTRAS.Effects.Least",
      defaultPriority: 40,
      handler: (/** @type {any} */ actor, /** @type {any} */ changes) => {
        const { getProperty, setProperty } = foundry.utils;
        setProperty(actor, changes.key, Math.max(Number(getProperty(actor, changes.key)) || 0, Number(changes.value) || 0));
      },
    };
  });
  Hooks.once("setup", listStatuses);
  onRules(listStatuses);
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changed) => {
    if (changed.round > 1 && changed.round > (combat.previous?.round ?? 0)) void over(["attack", "round"], combat).then(() => comeUp(combat));
  });
  // Foundry ends what lasts the fight itself
  Hooks.on("deleteCombat", (/** @type {any} */ combat) => {
    void over(["attack", "round", "next"], combat);
    if (game.users?.activeGM?.isSelf) Hooks.callAll(/** @type {any} */ (OVER), ["fight"], combat);
  });
  let scene = "";
  const moved = () => {
    const now = sceneInPlay();
    if (now === scene) return;
    scene = now;
    // with no fight on, nothing else ends what was to last a part of one
    void over(game.combat?.started ? ["scene"] : ["attack", "round", "next", "fight", "scene"]);
    Hooks.callAll(/** @type {any} */ (MOVED));
    // what else a new scene brings (diseases.mjs)
    if (now) Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.scene`));
  };
  Hooks.once("ready", () => {
    scene = sceneInPlay();
  });
  Hooks.on("updateScene", (/** @type {any} */ _scene, /** @type {any} */ changed) => {
    if (changed.active === true) moved();
  });
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if ([DASHBOARD, STAGE].some((k) => setting.key === `${MODULE_ID}.${k}`)) moved();
    });
  }
  // Foundry's list keeps the effects of a token that went with its scene, and would write to them at the next moment
  const forget = (/** @type {(token: any) => boolean} */ gone) => {
    for (const effect of [...waiting()]) if (effect.actor?.token && gone(effect.actor.token)) waiting().delete(effect);
  };
  Hooks.on("deleteScene", (/** @type {any} */ gone) => {
    forget((token) => token.parent?.id === gone.id);
  });
  Hooks.on("deleteToken", (/** @type {any} */ token) => {
    forget((x) => x.uuid === token.uuid);
  });
  // the same for a token linked to its sheet again, with the copies it had of what the sheet has in effect: on the seat that
  // links it while its own actor still stands, and on every other, whose list counts once its GM is the active one
  for (const hook of ["preUpdateToken", "updateToken"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ token, /** @type {any} */ changed) => {
      if (changed.actorLink === true) forget((x) => x.uuid === token.uuid);
    });
  }
  // Foundry leaves an effect that is over on the actor, turned off
  Hooks.on("updateActiveEffect", (/** @type {any} */ effect, /** @type {any} */ changed) => {
    if (changed.duration?.expired && effect.getFlag(MODULE_ID, "effect") && game.users?.activeGM?.isSelf) void effect.delete().then(() => Hooks.callAll(/** @type {any} */ (RAN_OUT), effect));
  });
}
