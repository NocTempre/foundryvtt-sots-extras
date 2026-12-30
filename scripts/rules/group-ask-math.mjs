/**
 * What a beat asks of the heroes: a test from each, tests that add up,
 * points from everyone, points each may pay for an effect of their own, or a
 * chase as it stands when its board opens; and how far the table has got with it. Pure, so the
 * unit tests check it without Foundry.
 */
import { int, whole } from "../numbers.mjs";
import { rulesFrom } from "./chase-rules.mjs";

/** The kinds of ask, in the order a pick lists them. */
export const ASK_KINDS = /** @type {const} */ (["each", "sum", "points", "buy", "chase"]);
/** What a failed test may leave a hero with besides damage, beside the effects of the rules table. */
/** The entry of a chase that stands for whoever plays. */
export const PARTY = "party";
export const ASK_LEAVES = /** @type {const} */ (["stunned", "hurt"]);

/**
 * @typedef {object} Ask
 * @property {string} id it keeps
 * @property {string} name what the card is headed; empty for the beat's own title
 * @property {typeof ASK_KINDS[number]} kind what is asked for
 * @property {string[]} keys the abilities it may be tested or paid with, by key
 * @property {number} difficulty 0 while nobody has said
 * @property {string} damage what a failure costs: a number or dice; empty for none
 * @property {"health"|"morale"} track what the damage comes off
 * @property {string} leaves what a failure leaves a hero with, or their points buy them: one of ASK_LEAVES, or a ready-made effect's id; empty for nothing
 * @property {string} against the uuid of the foe that effect holds against, for one that is against a single foe
 * @property {string} endsKey the ability whose test ends that; empty for one that lasts until a rest
 * @property {number} endsAt that test's Difficulty
 * @property {number} need how many tests have to pass, or how many points it takes; what each pays who buys an effect
 * @property {number} most how many points a round takes; 0 for any number
 * @property {number} orCount how many points of the other ability count as one
 * @property {string} orKey that ability
 * @property {ChaseAsk} [chase] a chase's own
 */
/** @typedef {{id: string, who: string, side: "a"|"b", ride: string, aboard: string, lit: boolean, skull: boolean, bolt: boolean, key: string, difficulty: number|null}} ChasePerson who: an actor's uuid, or "party" for whoever plays; ride and aboard: the id of the one they go along with, or are aboard of; the rest as a chase keeps them (chase-math.mjs) */
/** @typedef {{one: boolean, rules: import("./chase-rules.mjs").Rule[], people: ChasePerson[]}} ChaseAsk one: whether everyone is on one side; the rules placed on its board, and who stands where */
/** @typedef {{at: number, order: number, name: string, total: number, passed: boolean, hurts?: number, effect?: string}} Try at: the hero's place; name: the ability's; hurts: the damage a failure rolled; effect: the uuid of what it left */
/** @typedef {{at: number, order: number, name: string, n: number, round: string, effect?: string}} Paid n: the points that went; each payment counts for one; effect: the uuid of what it bought */
/** @typedef {{ask: Ask, title: string, heroes: {uuid: string, name: string}[], tries?: Record<string, Try>, paid?: Record<string, Paid>, round?: number}} Call */

const oneOf = (/** @type {readonly string[]} */ list, /** @type {unknown} */ value) => (list.includes(String(value)) ? String(value) : "");
const text = (/** @type {string|number|null|undefined} */ value) => String(value ?? "").trim();
const rows = (/** @type {unknown} */ list) => (Array.isArray(list) ? list : Object.values(/** @type {Record<string, any>} */ (list ?? {})));

/**
 * An ask as stored, with a value for everything it may say.
 * @param {any} x
 * @returns {Ask}
 */
export const askFrom = (x) => (x ? filled(x) : filled({}));

/** @returns {ChaseAsk} */
const chaseFrom = (/** @type {any} */ x) => ({
  // one kept before that was asked is a race where it has a round limit and nobody on a side
  one: Boolean(x?.one ?? (rows(x?.rules).some((r) => r?.rule === "rounds") && new Set(rows(x?.people).map((r) => r?.side)).size < 2)),
  rules: rulesFrom(rows(x?.rules)),
  people: rows(x?.people).filter((r) => r?.who && ["a", "b"].includes(r.side)).map((r) => ({
    id: text(r.id), who: text(r.who), side: r.side, ride: text(r.ride), aboard: text(r.aboard), lit: Boolean(r.lit), skull: Boolean(r.skull), bolt: Boolean(r.bolt), key: text(r.key), difficulty: whole(r.difficulty) || null,
  })),
});

/** @returns {Ask} */
const filled = (/** @type {any} */ x) => ({
  id: text(x.id),
  name: text(x.name),
  kind: /** @type {Ask["kind"]} */ (oneOf(ASK_KINDS, x.kind) || ASK_KINDS[0]),
  keys: rows(x.keys).map(String).filter(Boolean),
  difficulty: whole(x.difficulty),
  damage: text(x.damage),
  track: x.track === "morale" ? "morale" : "health",
  leaves: text(x.leaves),
  against: text(x.against),
  endsKey: text(x.endsKey),
  endsAt: whole(x.endsAt),
  need: Math.max(1, int(x.need)),
  most: whole(x.most),
  orCount: whole(x.orCount),
  orKey: text(x.orKey),
  ...(x.kind === "chase" ? { chase: chaseFrom(x.chase) } : {}),
});

/** @param {unknown} list the asks a beat stores */
export const asksFrom = (list) => rows(list).map(askFrom);

/** The entries of a card's list, in the order they were made. */
const inOrder = (/** @type {Record<string, any>|undefined} */ list) => Object.values(list ?? {}).sort((a, b) => a.order - b.order);

/** @returns {Try[]} */
export const triesOf = (/** @type {Call} */ call) => inOrder(call.tries);
/** @returns {Paid[]} */
export const paidOf = (/** @type {Call} */ call) => inOrder(call.paid);

/** Whether it is paid in points. */
export const isPaid = (/** @type {Ask} */ ask) => ask.kind === "points" || ask.kind === "buy";

/** How far tests that add up, or points, have got. */
export const countOf = (/** @type {Call} */ call) => (isPaid(call.ask) ? paidOf(call).length : triesOf(call).filter((x) => x.passed).length);

/** Whether the table does it together, so that it adds up. */
export const addsUp = (/** @type {Ask} */ ask) => ask.kind === "sum" || ask.kind === "points";

/** Whether nothing more is needed. */
export const isMet = (/** @type {Call} */ call) => addsUp(call.ask) && countOf(call) >= call.ask.need;

/**
 * Whether a hero may roll now. A test from each is rolled once; tests that
 * add up go round the table again until enough have passed, past those with nothing to roll.
 * @param {Call} call
 * @param {number} at the hero's place
 * @param {(at: number) => boolean} [able] whether the hero at a place has an ability to roll
 */
export function mayTry(call, at, able = () => true) {
  const made = call.heroes.map((_, i) => triesOf(call).filter((x) => x.at === i).length);
  if (call.ask.kind === "each") return made[at] === 0;
  return call.ask.kind === "sum" && !isMet(call) && made[at] <= Math.min(...made.filter((_, i) => able(i)));
}

/**
 * How much of what is asked may still be paid this round.
 * @param {Call} call
 * @param {string} round the round it is
 */
export function leftIn(call, round) {
  const owed = Math.max(0, call.ask.need - countOf(call));
  return call.ask.most ? Math.min(owed, Math.max(0, call.ask.most - paidOf(call).filter((x) => x.round === round).length)) : owed;
}

/**
 * Whether a hero may pay now: a part of what the table owes, or once for an effect of their own.
 * @param {Call} call
 * @param {number} at the hero's place
 * @param {string} round the round it is
 */
export function mayPay(call, at, round) {
  if (call.ask.kind === "buy") return paidOf(call).every((x) => x.at !== at);
  return call.ask.kind === "points" && leftIn(call, round) > 0;
}

/**
 * What one part of the price costs, by the ability it is paid with; an effect of their own is paid for whole.
 * @param {Ask} ask
 * @returns {{key: string, n: number}[]}
 */
export const pricesOf = (ask) => ask.kind === "buy" ? ask.keys.map((key) => ({ key, n: ask.need })) : [...ask.keys.map((key) => ({ key, n: 1 })), ...(ask.orKey && ask.orCount ? [{ key: ask.orKey, n: ask.orCount }] : [])];
