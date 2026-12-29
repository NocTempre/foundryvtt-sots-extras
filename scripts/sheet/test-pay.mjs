/**
 * What a test's window was left with, paid for and put into words: every point
 * taken, every value that moves the Difficulty, and what the card says of both.
 */
import { readPuts } from "./maneuver-fields.mjs";
import { hallPays } from "../rules/sanctum.mjs";
import { MODULE_ID } from "./pack.mjs";
import { targetsNow } from "./card-store.mjs";
import { readPieces } from "./pieces.mjs";
import { finalOf, signed, split, sumLine } from "./how-math.mjs";
import { spendLent, usesOf } from "../rules/worn.mjs";
import { sayUse, useUp } from "../rules/uses.mjs";
import { goBerserk, opened } from "../rules/berserk.mjs";
import { addressCorruption, isCorruption } from "../rules/corruption-cost.mjs";
import { change, noted } from "../rules/undo.mjs";
import { blindPick } from "../rules/blind.mjs";
import { endStat } from "../rules/effects.mjs";
import { WAYS } from "../rules/twice.mjs";
import { setFree } from "../rules/sorcery-track.mjs";
import { alliesOf } from "../rules/teamwork.mjs";
import { words } from "../text.mjs";
import { forcedIn } from "../locks.mjs";
import { int } from "../numbers.mjs";
import { inWords, oneTarget } from "./board-says.mjs";
import { damageExtra, damageRows, diceTyped } from "./damage-roll.mjs";
import { piecesFor, standsIn, weaponDamage } from "./test-facts.mjs";

const t = words("Roll");
const how = words("How");

/** @typedef {import("./test-facts.mjs").Facts} Facts */
/** @typedef {import("./how-math.mjs").Row} Row */
/** @typedef {Partial<Record<string, string>>} Got the window's answers */

/** @typedef {{rows: Row[], paid: import("../rules/undo.mjs").Change[], made: string[], ended: import("../rules/undo.mjs").Ended[], corruption: number}} Tally rows: each value that moves the Difficulty; what is rolled against and what the card says are both made from these; paid: every point this test takes, for the Undo on its card; corruption: the points of it spent, addressed at once */

const harder = (/** @type {Tally} */ tally, /** @type {number} */ n, /** @type {string} */ text, foe = false) => tally.rows.push({ n, text, ...(foe ? { foe } : {}) });
const eases = (/** @type {Tally} */ tally, /** @type {number} */ n, /** @type {string} */ name, /** @type {string} */ uuid = "") => tally.rows.push({ n: -n, text: how("Eases", { n: signed(-n), name }), ...(uuid ? { uuid } : {}) });

/** The words of a box, less the number they end with. */
const bare = (/** @type {string} */ label) => label.replace(/ [+−-]\d+$/u, "");

/** What the GM changed by hand though it was locked, for the card to say. */
const forcedRows = (/** @type {Got} */ got) => forcedIn(got).map((text) => ({ text }));

/**
 * What was picked: with which weapon and Sphere, at which track, helped by whose points.
 * @param {Facts} at
 * @param {Got} got
 */
export function pickedOn(at, got) {
  const [pointId, pointCount] = (got.point ?? "").split(":", 2);
  // points an item lends go with the Spheres it opens
  const sphere = at.spheres.find((_, i) => String(i) === got.sphere) ?? at.spheres.find((s) => s.id === pointId) ?? null;
  // a staff's Sphere hurts what it hurts; else the track picked, if it is one the hero may have
  const track = sphere?.track || (at.may.all.find((x) => x === got.track) ?? at.first);
  const weapon = /** @type {any} */ (at.weapons.find((w) => w.id === got.weapon) ?? at.held);
  const pieces = piecesFor(at, weapon, track);
  return {
    pointId,
    count: Math.max(1, Number(pointCount) || 1),
    sphere,
    ownSphere: sphere ? null : at.ownSpheres.find((s) => `own:${s.id}` === got.sphere),
    track,
    weapon,
    /** the locked points the GM lets pay: the pool stops at 0 */
    forced: Boolean(got["forced.point"]),
    maneuver: (got.maneuver ?? "").trim(),
    aid: at.aids.find((w) => w.id === got.aid),
    /** what the target stands behind and how far off it is */
    over: readPieces(pieces.met, got),
    /** what holds the roller back */
    back: readPieces(pieces.held, got),
  };
}

/** @typedef {ReturnType<typeof pickedOn>} Pick */

/**
 * The track the hero did not pick, bought for the scene.
 * @param {Facts} at
 * @param {Pick} pick
 * @param {Got} got
 * @param {Tally} tally
 */
async function payTrack({ actor, combat, may }, { sphere, track }, got, tally) {
  if (!combat || sphere?.track || may.open.includes(track) || !may.price || !got.freeTrack) return;
  tally.corruption += may.price;
  tally.paid.push(...(await change(may.corruption, { "system.pool": Math.max(0, Number(may.corruption.system.pool) - may.price) })));
  const free = await setFree(actor, true);
  tally.made.push(...free.made);
  tally.ended.push(...free.ended);
}

/**
 * The points put on the roll besides the ability's own: an Investigative ability's, a sanctum's, or those an item lends.
 * @param {Facts} at
 * @param {Pick} pick
 * @param {Tally} tally
 * @returns {Promise<string>} the id of the item that lent them, if one did
 */
async function payPoints({ actor, points, halls, lends, pointBonus }, { pointId, count, sphere, forced }, tally) {
  const each = Number(pointBonus);
  const point = points.find((i) => i.id === pointId && (forced || !(sphere?.own && isCorruption(i))));
  if (point) {
    const n = forced ? count : Math.min(Number(point.system.pool), count);
    eases(tally, n * each, how("Of", { n, name: point.name }), point.uuid);
    tally.paid.push(...(await change(point, { "system.pool": Math.max(0, Number(point.system.pool) - n) })));
    if (isCorruption(point)) tally.corruption += n;
  }
  const shared = halls.find((h) => h.entry === pointId);
  if (shared) {
    const n = Math.max(1, Math.min(shared.n, count));
    eases(tally, n * each, how("Of", { n, name: `${shared.ability}, ${shared.name}` }));
    tally.paid.push(...(await hallPays(actor, shared, n)));
    if (shared.key === "corruption") tally.corruption += n;
  }
  const loan = lends.find((w) => w.id === pointId);
  if (!loan) return "";
  const n = Math.max(1, Math.min(loan.n, count));
  const lender = actor.items.get(loan.id);
  eases(tally, n * each, how("Of", { n, name: loan.name }), lender?.uuid);
  tally.paid.push(...(await noted(lender, [`flags.${MODULE_ID}.lent`], () => spendLent(lender, n))));
  tally.corruption += n;
  return loan.id;
}

/**
 * The points drawn from an item, each paid for with one of Morale.
 * @param {Facts} at
 * @param {Got} got
 * @param {Tally} tally
 * @returns {Promise<number>} how many
 */
async function drawWell({ actor, well, inWell }, got, tally) {
  const drawn = Math.max(0, Math.min(inWell, int(got.well)));
  if (!well || !drawn) return drawn;
  const morale = actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");
  if (morale) tally.paid.push(...(await change(morale, { "system.pool": Number(morale.system.pool) - drawn })));
  tally.paid.push(...(await useUp(actor.items.get(well.id), drawn)));
  eases(tally, drawn, how("Of", { n: drawn, name: well.name }), actor.items.get(well.id)?.uuid);
  return drawn;
}

/**
 * What was ticked that makes this one test easier, used up where it goes with the test.
 * @param {Facts} at
 * @param {Got} got
 * @param {Tally} tally
 */
async function takeHelp({ actor, cure, disguise, next, seer, sensed }, got, tally) {
  if (cure && got.cure) {
    const item = actor.items.get(cure.id);
    eases(tally, cure.n, cure.name, item?.uuid);
    tally.paid.push(...(await useUp(item)));
    await sayUse(item);
  }
  if (disguise && got.disguise) eases(tally, disguise, bare(t("Disguise", { n: signed(disguise) })));
  if (next && got.next) {
    eases(tally, next.n, bare(t(`Next.${next.kind}`, { n: signed(next.n) })));
    await endStat(actor, next.kind);
  }
  if (seer && sensed && got.traps) eases(tally, sensed, seer.name, seer.uuid);
}

/**
 * What was ticked that makes it harder, and the hero's own Alertness.
 * @param {Facts} at
 * @param {Got} got
 * @param {Tally} tally
 */
function takeHindrance({ actor, ills, swim, watched, alert }, got, tally) {
  for (const [i, r] of ills.entries()) if (got[`ill${i}`]) harder(tally, r.n, t("Illness", r));
  if (swim && got.swim) harder(tally, swim.n, t("Swimming", { n: swim.n, name: swim.name }));
  const watch = watched.find((w) => w.id === got.watch);
  // who the GM has the hero up against stays with the GM: a test may be asked for without its reason
  if (watch) tally.rows.push({ n: watch.n, text: watch.label, ...(game.user?.isGM ? { gm: true } : {}) });
  const blind = blindPick(actor, got);
  if (blind) harder(tally, blind.n, blind.why);
  if (alert && got.notice) eases(tally, alert, t("Notice", { n: alert }));
}

/**
 * Takes what the window said to spend, and lists what it does.
 * @param {Facts} at
 * @param {Pick} pick
 * @param {Got} got
 */
export async function payTest(at, pick, got) {
  const { actor, options, help, ambush, rage, well } = at;
  /** @type {Tally} */
  const tally = { rows: [...(options.on?.what ? [options.on.what] : []), ...pick.back], paid: [...(help.paid ?? [])], made: [], ended: [], corruption: 0 };
  if (help.bonus) eases(tally, help.bonus, t("Others"));
  // what the roller typed besides: a bonus, or what makes the test harder
  const typed = int(got.modifier);
  if (typed) eases(tally, typed, t("ByHand"));
  await payTrack(at, pick, got, tally);
  const lender = await payPoints(at, pick, tally);
  // all of it spent on one casting is addressed at once
  if (tally.corruption) {
    const choice = await addressCorruption(actor, tally.corruption);
    if (choice) tally.made.push(choice);
  }
  const drawn = await drawWell(at, got, tally);
  await takeHelp(at, got, tally);
  // whoever strikes from hiding is seen
  const struck = ambush && got.hiding ? ambush : null;
  if (struck) await endStat(actor, "hidden");
  if (rage && got.rage) await goBerserk(actor);
  for (const id of new Set([pick.sphere?.id, lender, drawn ? well?.id : undefined])) if (id) await opened(actor.items.get(id));
  takeHindrance(at, got, tally);
  if (pick.aid && usesOf(actor.items.get(pick.aid.id))) tally.paid.push(...(await useUp(actor.items.get(pick.aid.id))));
  return { ...tally, drawn, struck };
}

/** @typedef {Awaited<ReturnType<typeof payTest>>} Paid */

/**
 * The Difficulty rolled against. The system rolls 1d6 plus the spend against
 * it; a bonus lowers it and the bands raise it, so its verdict and the card's hit lines agree.
 * @param {Facts} at
 * @param {Pick} pick
 * @param {Got} got
 * @param {Paid} paid a final Difficulty typed over adds a row to it
 */
export function meetsNow(at, { weapon, track, over }, got, paid) {
  const typed = (got.difficulty ?? "").trim();
  const startsAt = () => {
    if (at.asked) return Number(at.options.difficulty);
    if (at.unseen) return standsIn(at, weapon, track)?.own ?? null;
    return typed === "" ? null : Math.trunc(Number(typed));
  };
  let base = startsAt();
  // the Threshold as it stands for this attack: what the target has, and what it stands behind and how far off
  const behind = split(over).up - split(over).down;
  // a final Difficulty typed over the one worked out stands: what it differs by is one more modifier
  if (got.finalTyped && (got.final ?? "").trim() !== "") {
    const final = int(got.final);
    const { up, down } = split(paid.rows);
    if (base === null) base = final + down - up - behind;
    else if (final !== finalOf(base + behind, down - up)) harder(paid, final - (base + behind - down + up), how("Typed", { n: final, was: finalOf(base + behind, down - up) }), true);
  }
  const against = base === null ? null : base + behind;
  const { up: penalty, down: bonus } = split(paid.rows);
  // a Difficulty typed over the target's Threshold is the Threshold this attack meets, on the card too
  const stood = at.combat ? standsIn(at, weapon, track) : null;
  return { base, against, penalty, bonus, sent: against === null ? null : finalOf(against, bonus - penalty), stood, moved: stood && against !== null ? against - stood.total : 0 };
}

/** @typedef {ReturnType<typeof meetsNow>} Met */

/** @typedef {{got: Got, pick: Pick, paid: Paid, met: Met, ready: boolean}} Made a window's answers, worked out; ready: whether the drawbacks of no ranks are set aside */

/**
 * What the card of an attack is told of it.
 * @param {Facts} at
 * @param {Made} made
 * @returns {Parameters<typeof import("./card-store.mjs").pendAttack>[1]}
 */
export function attackMade(at, { got, pick, paid, met, ready }) {
  const { weapon, track, sphere, ownSphere, aid } = pick;
  const { bonus, penalty, moved } = met;
  const sphereOf = () => {
    if (sphere) return { sphere: `${sphere.name} (${sphere.from})`, modifier: sphere.modifier };
    return ownSphere ? { sphere: ownSphere.name } : {};
  };
  return {
    ...(weapon ? { weapon: weapon.id } : {}),
    ...(moved ? { moved: { [track]: moved } } : {}),
    ...(penalty ? { penaltyWhy: paid.rows.filter((r) => (r.n ?? 0) > 0).map((r) => r.text).join(", ") } : {}),
    bonus,
    penalty,
    rating: at.rating,
    ...(ready ? { ready } : {}),
    help: alliesOf(at.actor).find((a) => a.id === got.help) ?? null,
    maneuver: pick.maneuver,
    ...readPuts(got),
    ...(aid ? { raised: aid.n } : {}),
    tracks: [track],
    ...(at.options.any ? { any: { dice: diceTyped(got.damageDice), dodgeable: track === "health" } } : {}),
    ...sphereOf(),
    ...(paid.drawn ? { lent: paid.drawn } : {}),
    extra: damageExtra(got, weaponDamage(at, weapon, ready)),
  };
}

/**
 * More dice than one, by what holds now or as the roller picked.
 * @param {Facts} at
 * @param {Got} got
 */
export function dieWay({ dice, many }, got) {
  if (many) return WAYS.find((x) => x === got.dice) ?? "";
  return got.twice ? dice : "";
}

/**
 * Where the Difficulty starts: the target's Threshold and what moved it, what a rule or the roller set, or the usual one.
 * @param {Facts} at
 * @param {Pick} pick
 * @param {Met} met
 * @returns {Row[]}
 */
function startRows(at, { track }, { base, stood }) {
  const target = targetsNow().at(0);
  if (stood && Object.is(base, stood.own)) {
    return [
      { text: how("Threshold", { n: stood.own, name: target?.name ?? "", track: t(`Track.${track}`) }), uuid: /** @type {any} */ (foundry.utils.fromUuidSync(target?.uuid ?? ""))?.actor?.uuid, foe: true },
      ...stood.rows.filter((r) => r.n === undefined).map((r) => ({ ...r, foe: true })),
    ];
  }
  const { options } = at;
  const was = stood?.own ?? at.difficulty;
  const startWord = () => {
    if (options.retry) return "Before";
    return typeof options.difficulty === "number" ? "Asked" : "Usual";
  };
  const says = () => {
    if (!stood && was === "") return how("Set", { n: Number(base) });
    return base === Number(was) ? how(startWord(), { n: base }) : how("Typed", { n: Number(base), was });
  };
  return [{ text: says(), foe: Boolean(stood ?? options.words) }];
}

/**
 * How the roll was made, for its card, so the system's number and the module's line agree.
 * @param {Facts} at
 * @param {Made} made
 * @param {{row: Row|null, dice: Row[]}} points what paid for the die: Wealth, and the points of it, each named for who paid it
 * @returns {import("./how.mjs").How|null}
 */
export function howMade(at, { got, pick, paid, met, ready }, { row, dice }) {
  const { base, against, penalty, bonus, sent, stood, moved } = met;
  if (against === null || sent === null) return row ? { line: row.text, rows: dice } : null;
  const { options, combat, many } = at;
  const { track, weapon, over } = pick;
  const way = dieWay(at, got);
  const dieKind = () => {
    if (many) return [{ text: t(`Many.${way || "usual"}`, { n: many[way] }) }];
    return way ? [{ text: t(way === "best" ? "Twice" : "TwiceWorst") }] : [];
  };
  return {
    sent,
    ...(options.words ? { words: how("InWords", { than: options.words }) } : {}),
    ...(stood ? { foe: { uuid: String(/** @type {any} */ (oneTarget())?.uuid ?? ""), says: inWords(stood.own + moved, track, at.usual) } } : {}),
    line: how(penalty || bonus || over.some((r) => r.n) ? "Difficulty" : "Plain", { n: sent, sum: sumLine(Number(base), [...over, ...paid.rows]) }),
    rows: [
      ...startRows(at, pick, met),
      ...over,
      ...paid.rows,
      ...(against - bonus + penalty < sent ? [{ text: how("Floor"), foe: true }] : []),
      ...dieKind(),
      ...forcedRows(got),
      ...dice,
      ...(combat && !pick.maneuver ? damageRows(weapon, weaponDamage(at, weapon, ready), int(got.damageModifier), paid.struck) : []),
    ],
  };
}
