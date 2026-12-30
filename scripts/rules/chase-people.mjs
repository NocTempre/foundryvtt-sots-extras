/**
 * Who is in a chase, read off their sheets: what they test with, the points
 * they have for it, and what else of theirs changes a chase test. Nothing here
 * is kept with the chase, so the sheets are the one home of all of it.
 */
import { actorWith } from "../find.mjs";
import { heroesHere } from "../party.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ability as registered, abilityKey } from "../sheet/abilities.mjs";
import { isAbilityItem } from "../sheet/ability-item.mjs";
import { read } from "../sheet/lists.mjs";
import { boostOf } from "./boost.mjs";
import { contestFrom, sided, toldApart } from "./chase-math.mjs";
import { ruleFor, valuesFrom } from "./chase-rules.mjs";
import { doesOf } from "./does.mjs";
import { malusGives, malusOf } from "./malus.mjs";
import { spreadOut } from "./muster.mjs";
import { countFor, MANY } from "./muster-math.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe } from "./sides.mjs";
import { getTable, seedTable } from "./table-store.mjs";
import { hasFlashback } from "./wards.mjs";
import { usesOf } from "./worn.mjs";
import { PARTY } from "./group-ask-math.mjs";
import { listOf, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {import("./group-ask-math.mjs").ChaseAsk} ChaseAsk */
/** @typedef {Row & {give?: number}} Person give: how many points of its own pool a foe turns into the ability it tests, before it starts */

/** The key a test with a foe's own pool goes by; the pool itself has none, and a name of its own. */
export const MALUS = "malus";
/** The flag that marks an actor as a vehicle. */
export const VEHICLE = "vehicle";
export const PREPARED = "preparedness";
const USUAL = "athletics";
const t = words("Pursuit");

/** The words of the board: a contest has its own for some, under InContest. */
export const wordsFor = (/** @type {{kind: string}|null} */ c) => (/** @type {string} */ key, /** @type {Record<string, any>} */ data = {}) => t(c?.kind === "contest" && game.i18n?.has(`SOTS-EXTRAS.Pursuit.InContest.${key}`) ? `InContest.${key}` : key, data);

seedTable("chaseAbilities", () => [USUAL, "burglary", PREPARED, "sorcery"].map((key) => ({ key, name: registered(key)?.name ?? key })));

export const actorOf = (/** @type {{uuid: string}} */ r) => /** @type {any} */ (foundry.utils.fromUuidSync(r.uuid, { strict: false }));
export const isHero = (/** @type {any} */ actor) => actor?.type === "pc";

/** Those in it as a sentence names them: a, b and c. */
export const nameList = (/** @type {{name: string}[]} */ rows) => listOf(rows.map((r) => r.name));

/** The hero's ability it turns on. */
export const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => (isHero(actor) ? actor.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === key) : null) ?? null;

/** The foe's pool that stands for it. */
export const poolOf = (/** @type {any} */ actor, /** @type {string} */ key) => (key === MALUS ? malusOf(actor) : (read("pools", actor?.getFlag(MODULE_ID, "foe")?.pools).find((p) => p.key === key) ?? null));

export const abilityName = (/** @type {string} */ key, /** @type {any} */ actor = null) => (key === MALUS ? (malusOf(actor)?.name ?? t("OwnPool")) : (abilityOf(actor, key)?.name ?? registered(key)?.name ?? key));

/** Someone's rank in an ability; null for a foe that lists none. */
export const rankIn = (/** @type {any} */ actor, /** @type {string} */ key) => {
  if (isHero(actor)) return int(abilityOf(actor, key)?.system.rating);
  return key === MALUS ? null : (poolOf(actor, key)?.max ?? null);
};

/** Whether a foe has points in an ability, its own or a boost. */
const hasIn = (/** @type {any} */ actor, /** @type {string} */ key) => Boolean(poolOf(actor, key)) || boostOf(actor, key) > 0;

/**
 * Every ability someone may test with, by key, their own pool last. A foe turns that pool into an ability before a chase begins; in a
 * contest it pays from it as it tests, so there it has only those with points of their own beside it (SotS p. 158).
 * @param {Contest} c
 * @param {any} actor
 */
export function testsWith(c, actor) {
  const all = isHero(actor)
    ? /** @type {any[]} */ (actor.items.contents).filter((i) => i.type === "generalAbility" && !i.system.linkToResource).map((i) => [abilityKey(i, MODULE_ID), i.name])
    : getTable("abilityGroups").filter((g) => g.kind === "general").flatMap((g) => /** @type {any[]} */ (g.abilities ?? [])).map((a) => [a.key, a.name]).filter(([key]) => !paysAsItGoes(c, actor) || hasIn(actor, key));
  return /** @type {Record<string, string>} */ (Object.fromEntries([...all.filter(([key]) => key), ...(malusOf(actor) ? [[MALUS, abilityName(MALUS, actor)]] : [])]));
}

/** Whether the books list an ability for a chase: the short list the GM keeps in the Rules values. */
export const isListed = (/** @type {string} */ key) => key === MALUS || getTable("chaseAbilities").some((row) => row.key === key);

/** Whether someone is a foe that pays for its tests from its own pool. */
const paysAsItGoes = (/** @type {Contest} */ c, /** @type {any} */ actor) => c.kind === "contest" && !isHero(actor) && Boolean(malusOf(actor));

/** What someone tests with: the one ability for their side, where they have it, else their own pick. */
const keyFor = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  const key = ruleFor(c.rules, "key", r.side)?.key ?? "";
  const actor = actorOf(r);
  const picked = key && (key !== MALUS || malusOf(actor)) ? key : r.key || USUAL;
  return paysAsItGoes(c, actor) && !hasIn(actor, picked) ? MALUS : picked;
};

/**
 * Each of them with what their sheet and the rules say: a common ability or
 * Difficulty is everyone's own too, so that it stays theirs once the rule goes.
 * @template {Contest} T
 * @param {T} c
 * @returns {T}
 */
export const synced = (c) => ({ ...c, rows: c.rows.map((r) => {
  const actor = actorOf(r);
  const key = keyFor(c, r);
  return { ...r, key, ability: abilityName(key, actor), rank: rankIn(actor, key), difficulty: ruleFor(c.rules, "diff", r.side)?.n ?? r.difficulty };
}) });

/**
 * What someone has to spend on a test: their ability's own points, and on a foe what is left of a boost to it.
 * @param {Row} r
 * @returns {{rating: number, pool: number, extra: number, all: number}}
 */
export function pointsOf(r) {
  const actor = actorOf(r);
  const item = abilityOf(actor, r.key);
  const has = item ? { rating: int(item.system.rating), pool: Math.max(0, int(item.system.pool)) } : { rating: int(poolOf(actor, r.key)?.max), pool: int(poolOf(actor, r.key)?.value) };
  const extra = actor?.type === "npc" && r.key !== MALUS ? boostOf(actor, r.key) : 0;
  return { ...has, extra, all: has.pool + extra };
}

/** What each who goes along pays for the test. */
export const goingCosts = () => int(rulesValues().piggybackCost);

/** Whether someone has the points to go along with another. */
export const pays = (/** @type {Row} */ r) => pointsOf(r).all >= Math.max(1, goingCosts());

/** A foe's specials that may add to its test of the ability, or of whichever the chase is run with, each with whether it can be paid. */
const specialsOf = (/** @type {Row} */ r) => {
  const actor = actorOf(r);
  const pools = read("pools", actor?.getFlag?.(MODULE_ID, "foe")?.pools);
  return /** @type {any[]} */ (actor?.type === "npc" ? actor.items.contents : []).filter((i) => isAbilityItem(i, "special")).map((item) => {
    const chase = doesOf(item).filter((d) => d.stat === "chase");
    const adds = chase.find((d) => !d.of || d.of === r.key);
    const pool = pools.find((p) => p.id === item.system.pool);
    return { id: String(item.id), uuid: String(item.uuid), name: String(item.name), n: int(adds?.n), only: !adds && chase.length > 0, cost: int(item.system.cost), pool: pool?.name ?? "", poolId: pool?.id ?? "", can: usesOf(item)?.ready !== false && (!item.system.cost || int(pool?.value) >= int(item.system.cost)) };
  }).filter((s) => !s.only);
};

/** Those that say how much they add: to a chase, so none does in a contest. */
export const specialsFor = (/** @type {Contest} */ c, /** @type {Row} */ r) => (c.kind === "chase" ? specialsOf(r).filter((s) => s.n > 0) : []);

/** Those that do not say yet: the GM may, on the foe's own special. */
export const specialsBlank = (/** @type {Contest} */ c, /** @type {Row} */ r) => (c.kind === "chase" ? specialsOf(r).filter((s) => s.n <= 0) : []);

/** The fewest of a foe's own points that come to one Investigative point; null where it has too few, or none. */
export function boughtPoint(/** @type {any} */ actor) {
  const pool = malusOf(actor);
  if (!pool) return null;
  for (let cost = 1; cost <= pool.value; cost++) if (malusGives(cost, "investigative") >= 1) return { cost, pool };
  return null;
}

/** Whether a hero's talent lets them test with something the rest may not. */
export const flashback = (/** @type {any} */ actor) => (isHero(actor) && hasFlashback(actor) ? abilityOf(actor, PREPARED) : null);

/** How many a token stands for: a fight saved ahead keeps several on one until it begins. */
const manyOf = (/** @type {any} */ token) => countFor(isFoe(token) ? token.getFlag(MODULE_ID, MANY) : null, heroesHere().length);

const tokensHere = () => /** @type {any[]} */ (/** @type {any} */ (globalThis).canvas?.scene?.tokens?.contents ?? []);

/** Someone who is not in it yet, by their sheet. */
const person = (/** @type {any} */ actor, /** @type {string} */ name, /** @type {any} */ who) => /** @type {Person} */ (/** @type {unknown} */ ({ id: foundry.utils.randomID(), name, uuid: String(actor.uuid), foe: isFoe(who), side: "", key: malusOf(actor) ? MALUS : USUAL, difficulty: int(rulesValues().chaseTest) || null, sail: Boolean(actor.getFlag(MODULE_ID, VEHICLE)), give: 0 }));

/** Those who may be in it: the party, and who stands on the scene, as many as each token stands for. */
export function people() {
  const tokens = tokensHere().filter((x) => x.actor?.type === "npc");
  return toldApart([...heroesHere().map((a) => person(a, a.name, a)), ...tokens.flatMap((x) => Array.from({ length: manyOf(x) }, () => person(x.actor, x.name, x)))]);
}

/**
 * Each of those in it gets a token of their own, where one stood for several.
 * @param {Person[]} rows
 */
export async function onTheirOwn(rows) {
  /** @type {Map<string, any[]>} */
  const each = new Map();
  for (const x of tokensHere()) {
    const { uuid } = x.actor ?? {};
    if (manyOf(x) > 1 && rows.some((r) => r.uuid === uuid) && !each.has(uuid)) each.set(uuid, await spreadOut(x, manyOf(x)));
  }
  return toldApart(rows.map((r) => {
    const token = each.get(r.uuid)?.shift();
    return token ? { ...r, uuid: String(token.actor.uuid), name: String(token.name) } : r;
  }));
}

/** The actor of the world someone's token was made of: what a beat keeps. */
const ownOf = (/** @type {Row} */ r) => actorWith(String(actorOf(r)?.id))?.uuid ?? r.uuid;

/** What a rule says where nobody typed it: what every chase of the core book has (SotS p. 59), where the rules of the world say it, and nothing where the GM has to. */
export function usualOf(/** @type {string} */ rule) {
  const { chaseTest, chaseAction } = rulesValues();
  const starts = /** @type {Partial<Record<string, Partial<import("./chase-rules.mjs").Values>>>} */ ({ key: { key: USUAL }, diff: { n: int(chaseTest) || null }, act: { n: int(chaseAction) || null, of: "test" } });
  return starts[rule] ?? {};
}

/** A rule of a beat, with what the page leaves out as every chase has it. */
const wholeRule = (/** @type {import("./chase-rules.mjs").Rule} */ x) => ({ ...x, n: x.n ?? usualOf(x.rule).n ?? null, key: x.key || (usualOf(x.rule).key ?? "") });

/**
 * One being set up as a beat keeps it: its rules, and who stands where.
 * Whoever the beat does not name stays out of it.
 * @param {ChaseAsk} chase
 * @returns {{draft: Contest, gone: number}} gone: how many it names that this world no longer has
 */
export function fromBeat(chase) {
  let rows = people();
  let gone = 0;
  const rules = chase.rules.map(wholeRule).map((x) => ({ ...x, was: valuesFrom(x) }));
  /** @type {Map<string, string>} each entry's first row */
  const firsts = new Map();
  /** @type {Map<string, string>} each row it names, with its entry */
  const named = new Map();
  chase.people.forEach((entry, i) => {
    const free = () => rows.filter((r) => !named.has(r.id) && (entry.who === PARTY ? isHero(actorOf(r)) : ownOf(r) === entry.who));
    if (!free().length && entry.who !== PARTY) {
      const actor = /** @type {any} */ (foundry.utils.fromUuidSync(/** @type {any} */ (entry.who), { strict: false }));
      if (actor) rows = [...rows, person(actor, actor.name, actor)];
    }
    // the last entry of someone is for all of them who are still on the scene
    const last = entry.who === PARTY || chase.people.slice(i + 1).every((x) => x.who !== entry.who);
    const mine = last ? free() : free().slice(0, 1);
    if (!mine.length && entry.who !== PARTY) gone += 1;
    if (mine.length) firsts.set(entry.id, mine[0].id);
    for (const r of mine) named.set(r.id, entry.id);
  });
  const placed = rows.map((r) => {
    const entry = chase.people.find((x) => x.id === named.get(r.id));
    if (!entry) return r;
    const with_ = (/** @type {string} */ id) => (firsts.get(id) === r.id ? "" : (firsts.get(id) ?? ""));
    return { ...r, side: entry.side, ride: with_(entry.ride), aboard: with_(entry.aboard), lit: entry.lit, skull: entry.skull, bolt: entry.bolt, key: entry.key || r.key, difficulty: entry.difficulty ?? r.difficulty };
  });
  // in the order the beat names them
  const order = [...named.keys()];
  const at = (/** @type {Row} */ r) => (order.includes(r.id) ? order.indexOf(r.id) : order.length);
  return { draft: synced(sided(contestFrom({ rules, rows: toldApart(placed).toSorted((x, y) => at(x) - at(y)) }), chase.one)), gone };
}

/**
 * What a beat keeps of one that was set up on the board.
 * @param {Contest} c
 * @returns {ChaseAsk}
 */
export function toBeat(c) {
  const inside = c.rows.filter((r) => r.side);
  const led = new Set(inside.flatMap((r) => [r.ride, r.aboard]));
  const own = (/** @type {Row} */ r) => ({ side: r.side, ride: r.ride, aboard: r.aboard, lit: r.lit, skull: r.skull, bolt: r.bolt, key: ruleFor(c.rules, "key", r.side) ? "" : r.key, difficulty: ruleFor(c.rules, "diff", r.side) ? null : r.difficulty });
  const same = (/** @type {Row} */ x, /** @type {Row} */ y) => JSON.stringify(own(x)) === JSON.stringify(own(y)) && !led.has(x.id) && !led.has(y.id);
  const heroes = inside.filter((r) => isHero(actorOf(r)));
  // the whole party in one place is whoever plays, not the heroes of this world
  const whole = heroes.length > 0 && heroes.length === heroesHere().length && heroes.every((r) => same(r, heroes[0]));
  /** @type {ChaseAsk["people"]} */
  const list = [];
  for (const r of inside) {
    const party = whole && isHero(actorOf(r));
    const alike = inside.filter((x) => ownOf(x) === ownOf(r));
    const at = alike.indexOf(r);
    // the last entry of someone is for all who are left of them, so the like of it before it is enough
    if (party ? r !== heroes[0] : at > 0 && alike.slice(at - 1).every((x) => same(x, r))) continue;
    list.push(/** @type {any} */ ({ id: r.id, who: party ? PARTY : ownOf(r), ...own(r) }));
  }
  return { one: c.one, rules: c.rules.map((x) => ({ ...x, since: 1, was: null })), people: list };
}
