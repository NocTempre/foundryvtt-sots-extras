/**
 * The chase and the race under way: what is kept of it, who may change it, and
 * the tests that move it on. chase-math.mjs turns it and chase-app.mjs shows
 * it. One runs at a time, kept in the world; what a foe spends of its own
 * pool boosts the ability it tests until the scene ends (boost.mjs), and what
 * the GM gives a hero ends with it. A hero's player rolls on
 * their own seat, and the GM's writes down what came of it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { ability as registered, abilityKey } from "../sheet/abilities.mjs";
import { read, update } from "../sheet/lists.mjs";
import { isAbilityItem } from "../sheet/ability-item.mjs";
import { rollFoeTest } from "../sheet/rolls.mjs";
import { signed } from "../sheet/how-math.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { heroPenalty } from "./band-watch.mjs";
import { chose, contestFrom, crewOf, givesBack, isPooled, namesOf, partsOf, partyOf, placed, raised, switched, tested } from "./chase-math.mjs";
import { fieldPenalty } from "./field.mjs";
import { answersFor, followTest, isFollowed, onFollowed } from "./follow.mjs";
import { doesOf } from "./does.mjs";
import { malusGives, malusOf, spendMalus } from "./malus.mjs";
import { optionOn } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { playersSee } from "./sees.mjs";
import { getTable } from "./table-store.mjs";
import { boostChange, boostOf, setBoost } from "./boost.mjs";
import { change, onChaseGives, rowChange, tell } from "./undo.mjs";
import { refill } from "./special-use.mjs";
import { useUp } from "./uses.mjs";
import { hasFlashback } from "./wards.mjs";
import { usesOf } from "./worn.mjs";
import { esc, listOf, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { onBest } from "../sheet/best-thing.mjs";
import { postCard } from "../chat.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {{spend: number, point: string, special: string}} Turn what whoever is up means to spend: points of the ability, the Investigative ability a point goes from, and the special used, by their ids */

export const SETTING = "contest";
const KIND = "pursuit";
const t = words("Pursuit");
export const actorOf = (/** @type {Row} */ r) => /** @type {any} */ (foundry.utils.fromUuidSync(r.uuid, { strict: false }));

/** Those in it as a sentence names them: a, b and c. */
export const nameList = (/** @type {{name: string}[]} */ rows) => listOf(rows.map((r) => r.name));

/**
 * The chase or race under way, or null.
 * @returns {Contest|null}
 */
export function pursuit() {
  const kept = /** @type {any} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (SETTING)));
  if (!kept?.rows || kept.kind === "contest") return null;
  const c = contestFrom(kept);
  // a foe's boost is on the foe, whatever was written here with the rest
  return { ...c, rows: c.rows.map((r) => (boosted(r) ? { ...r, extra: boostOf(actorOf(r), r.key) } : r)) };
}

/**
 * Whose pool is a side's: the first of it with one.
 * @param {Contest} c
 * @param {import("./chase-math.mjs").Side} side
 */
export const poolHolder = (c, side) => c.rows.find((r) => r.side === side && !r.out && malusOf(actorOf(r))) ?? null;

/** Whether what someone has only for this is a boost on them: a foe's, or an ally's the GM plays. */
export const boosted = (/** @type {Row} */ r) => actorOf(r)?.type === "npc";

const write = (/** @type {object} */ c) => game.settings?.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ (c));

/** Begins one, or puts it away with null. */
export const keep = (/** @type {Contest|null} */ c) => write(c ?? {});

const say = (/** @type {string} */ html) => postCard(null, `<p>${html}</p>`);

/**
 * How it ended, in a line.
 * @param {Contest} c
 */
export function endingOf(c) {
  const won = c.rows.filter((r) => c.over?.includes(r.id));
  if (c.kind === "race") return won.length ? t(won.length > 1 && new Set(won.map((r) => r.ride || r.id)).size > 1 ? "End.tie" : "End.won", { names: namesOf(won) }) : t("End.nobody");
  if (c.fight) return t("End.fight");
  if (isPooled(c)) return new Set(won.map((r) => r.side)).size === 1 ? t("End.battle", { names: namesOf(won) }) : t("End.stopped");
  const caught = c.rows.filter((r) => r.side === "a" && r.out?.why === "caught");
  const away = c.rows.filter((r) => r.side === "a" && (!r.out || r.out.why === "away"));
  return [caught.length ? t("End.caught", { names: namesOf(caught) }) : "", away.length ? t("End.away", { names: namesOf(away) }) : ""].filter(Boolean).join(" ");
}

/**
 * Changes it, one change at a time; a GM's client only.
 * @param {(now: Contest) => Contest} changes
 */
export const save = (changes) =>
  inTurn(pursuit, async () => {
    const now = pursuit();
    const next = now && changes(now);
    if (!now || !next || next === now) return;
    for (const r of next.rows) {
      const was = now.rows.find((x) => x.id === r.id);
      if (was?.key === r.key && was.extra !== r.extra && boosted(r)) await setBoost(actorOf(r), r.key, r.extra);
    }
    await write(next);
    if (next.over && !now.over) await say(esc(endingOf(next)));
  });

/** Changes one row of it. */
export const row = (/** @type {string} */ id, /** @type {Partial<Row>} */ changes) => save((c) => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, ...changes } : r)) }));

/** The hero's ability it turns on. */
export const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => (actor?.type === "pc" ? actor.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === key) : null) ?? null;

/** The foe's pool that stands for it. */
const poolOf = (/** @type {any} */ actor, /** @type {string} */ key) => read("pools", actor?.getFlag(MODULE_ID, "foe")?.pools).find((p) => p.key === key) ?? null;

export const abilityName = (/** @type {string} */ key, /** @type {any} */ actor = null) => abilityOf(actor, key)?.name ?? registered(key)?.name ?? key;

/** Someone's rank in an ability; null for a foe that lists none. */
export const rankIn = (/** @type {any} */ actor, /** @type {string} */ key) => (actor?.type === "pc" ? int(abilityOf(actor, key)?.system.rating) : (poolOf(actor, key)?.max ?? null));

/**
 * The abilities someone may test with, by key. Preparedness says when the book would not offer it to them.
 * @param {any} actor
 * @returns {Record<string, string>}
 */
export function testsWith(actor) {
  const all = actor?.type === "pc"
    ? /** @type {any[]} */ (actor.items.contents).filter((i) => i.type === "generalAbility" && !i.system.linkToResource).map((i) => [abilityKey(i, MODULE_ID), i.name])
    : getTable("abilityGroups").filter((g) => g.kind === "general").flatMap((g) => /** @type {any[]} */ (g.abilities ?? [])).map((a) => [a.key, a.name]);
  const lacks = actor?.type === "pc" ? !hasFlashback(actor) : !poolOf(actor, "preparedness");
  return Object.fromEntries(all.filter(([key]) => key).map(([key, name]) => [key, key === "preparedness" && lacks ? t(actor?.type === "pc" ? "NeedsFlashback" : "NeedsReady", { name }) : name]));
}

/** What a row says of the ability it tests with. */
export const testing = (/** @type {any} */ actor, /** @type {string} */ key) => ({ key, ability: abilityName(key, actor), rank: rankIn(actor, key) });

/**
 * At the start of a round, someone tests another ability from now on; the GM's client only.
 * @param {string} id "" for everyone who has it
 * @param {string} key
 */
const switchTo = (id, key) => save((c) => switched(c, Object.fromEntries(c.rows.filter((r) => (!id || r.id === id) && key in testsWith(actorOf(r))).map((r) => [r.id, testing(actorOf(r), key)]))));

/** The same, asked by whoever plays them or by the GM. */
export const testWith = (/** @type {string} */ id, /** @type {string} */ key) => (game.user?.isGM ? switchTo(id, key) : relay(KIND, { do: "ability", row: id, key }));

/**
 * What someone has to spend on it.
 * @param {Row} r
 * @returns {{rating: number, pool: number, extra: number, had: number, all: number}} rating and pool: their ability's own; extra: what is left of the boost to it, had: how much that was
 */
export function pointsOf(r) {
  const actor = actorOf(r);
  const item = abilityOf(actor, r.key);
  const own = item ? { rating: int(item.system.rating), pool: Math.max(0, int(item.system.pool)) } : { rating: poolOf(actor, r.key)?.max ?? 0, pool: poolOf(actor, r.key)?.value ?? 0 };
  return { ...own, extra: r.extra, had: Math.max(r.had, r.extra), all: own.pool + r.extra };
}

/** Whether someone has a point to go along with another. */
export const pays = (/** @type {Row} */ r) => pointsOf(r).all > 0;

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

/** Those that say how much they add. */
export const specialsFor = (/** @type {Row} */ r) => specialsOf(r).filter((s) => s.n > 0);

/** Those that do not say yet: the GM may, on the foe's own special. */
export const specialsBlank = (/** @type {Row} */ r) => specialsOf(r).filter((s) => s.n <= 0);

/**
 * What the test of whoever is up adds up to.
 * @param {Contest} c
 * @param {Row} r
 * @param {Turn} turn
 */
export function sumOf(c, r, turn) {
  const actor = actorOf(r);
  const item = abilityOf(actor, r.key);
  const parts = partsOf(c, r.id, pays, int(rulesValues().piggyback)).map((p, i) => ({ part: p.key, key: `pursuit${i}`, n: p.n, text: t(`Part.${p.key}`, { n: signed(p.n), name: p.name ?? "" }) }));
  // what the hero's own state does to it, which the test itself adds
  const held = item ? [...heroPenalty(actor), ...fieldPenalty(actor, [])] : [];
  const special = specialsFor(r).find((s) => s.id === turn.special && s.can) ?? null;
  const point = item ? (actor.items.get(turn.point) ?? null) : null;
  // where points go on once the die is seen, none go on before
  const spend = item && optionOn("pointsAfter") ? 0 : Math.max(0, Math.min(turn.spend, pointsOf(r).all));
  // the boost goes first
  const extra = Math.min(spend, r.extra);
  const meet = r.difficulty + [...parts, ...held].reduce((n, p) => n + int(p.n), 0);
  const adds = spend + (special?.n ?? 0) + (point ? int(rulesValues().generalSpendBonus) : 0);
  return { parts, held, special, point, spend, extra, own: spend - extra, meet, need: meet - adds };
}

/** Whose test it is, on the roll's card. */
const labelFor = (/** @type {Contest} */ c) => t(c.kind === "race" ? "Race" : "Chase");

/** What is left of a boost, as a line of the roll; none where none of it goes. */
const extraLine = (/** @type {number} */ extra) => (extra ? [{ key: "pursuitExtra", n: -extra, text: t("Part.extra", { n: signed(-extra) }) }] : []);

/** A hero's test, on its own card; the player's client tells the GM's how it went. */
async function rollHero(/** @type {any} */ actor, /** @type {Row} */ r, /** @type {ReturnType<typeof sumOf>} */ sum, /** @type {string} */ label, /** @type {boolean} */ pointless) {
  const item = abilityOf(actor, r.key);
  if (!item) {
    void ui.notifications?.warn(t("NoAbility", { name: r.name, ability: abilityName(r.key) }), { console: false });
    return;
  }
  rolled.set(item.uuid, r.id);
  await followTest(item, r.difficulty, { kind: KIND, row: r.id, extra: sum.extra }, { pointless, on: { label, rows: [...sum.parts, ...extraLine(sum.extra)] }, typed: { spend: String(sum.own), ...(sum.point ? { point: `${sum.point.id}:1` } : {}) } });
}

/** A foe's test, with the special picked for it, which is then paid for and used. */
async function rollFoe(/** @type {any} */ actor, /** @type {Row} */ r, /** @type {ReturnType<typeof sumOf>} */ sum, /** @type {string} */ label) {
  const { special } = sum;
  const rows = [...extraLine(sum.extra), ...(special ? [{ key: "pursuitSpecial", n: -special.n, text: `${special.name} ${signed(special.n)}`, uuid: special.uuid }] : [])];
  const total = await rollFoeTest({ actor, name: abilityName(r.key), ability: r.key, difficulty: sum.meet, on: { label, rows }, flags: { [KIND]: r.id }, typed: { pool: poolOf(actor, r.key)?.id ?? "", spend: String(sum.own) } });
  if (total === null) return;
  const paid = special?.cost ? await payPool(actor, special.poolId, special.cost) : [];
  const used = special ? actor.items.get(special.id) : null;
  if (usesOf(used)) await useUp(used);
  await count(r.id, total - sum.meet, { extra: sum.extra }, paid);
}

/**
 * Rolls for whoever is up, with what is meant to be spent.
 * @param {string} id
 * @param {Turn} turn
 */
export async function rollFor(id, turn) {
  const c = pursuit();
  const r = c?.rows.find((x) => x.id === id);
  const actor = r ? actorOf(r) : null;
  if (!c || !r || !actor?.isOwner || c.up !== id) return;
  if (actor.type === "pc") await rollHero(actor, r, sumOf(c, r, turn), labelFor(c), Boolean(c.used[partyOf(c, r.id)]));
  else if (game.user?.isGM) await rollFoe(actor, r, sumOf(c, r, turn), labelFor(c));
}

/** @type {Map<string, string>} the abilities this seat rolls for it, by uuid, each with the row it is for */
const rolled = new Map();

/**
 * Takes points from one of a foe's pools.
 * @param {any} actor
 * @param {string} id
 * @param {number} n
 * @returns {Promise<import("./undo.mjs").Change[]>}
 */
async function payPool(actor, id, n) {
  if (malusOf(actor)?.id === id) return (await spendMalus(actor, n)).changes;
  /** @type {import("./undo.mjs").Change[]} */
  const changes = [];
  await inTurn(actor, async () => {
    const pools = actor.getFlag(MODULE_ID, "foe")?.pools;
    const pool = read("pools", pools).find((p) => p.id === id);
    if (!pool) return;
    const now = Math.max(0, pool.value - n);
    await actor.setFlag(MODULE_ID, "foe", { pools: update("pools", pools, id, { value: now }) });
    if (now !== pool.value) changes.push(rowChange(actor, `flags.${MODULE_ID}.foe.pools`, id, "value", { was: pool.value, now }));
  });
  return changes;
}

/** What a test took of what someone has only for this, for an Undo: a foe's boost, or a hero's points the GM gave. */
const extraChange = (/** @type {Row} */ r, /** @type {number} */ was) => ({ ...boostChange(actorOf(r), r.key, { was, now: 0 }), ...(boosted(r) ? {} : { chase: r.id }) });

/**
 * Gives a hero such points back, where they stand: the row may test another ability by now.
 * @param {string} id
 * @param {string} key
 * @param {number} n
 * @returns {Promise<boolean>} whether they are still in it
 */
async function giveExtra(id, key, n) {
  if (!pursuit()?.rows.some((r) => r.id === id)) return false;
  await save((c) => ({ ...c, rows: c.rows.map((r) => {
    if (r.id !== id) return r;
    if (r.key === key) return { ...r, extra: r.extra + n };
    return key in r.kept ? { ...r, kept: { ...r.kept, [key]: { ...r.kept[key], extra: r.kept[key].extra + n } } } : r;
  }) }));
  return true;
}

/** @typedef {{r: Row, n: number, changes: import("./undo.mjs").Change[]}} Paid what a test took of someone */

/** Between two pools, points come back where a test does not end it; next: what the test makes of it. */
async function comesBack(/** @type {Contest} */ now, /** @type {Contest} */ next) {
  const holder = givesBack(now, next) ? poolHolder(now, now.back.to) : null;
  if (!holder) return;
  const actor = actorOf(holder);
  const { n, changes } = await refill(actor, now.back.n);
  if (n) await tell(actor, `<p>${esc(t("GotBack", { name: holder.name, n, pool: malusOf(actor)?.name ?? "" }))}</p>`, { changes, gm: playersSee("malus") ? "" : holder.name });
}

/** The side whose pool has run dry, or "". */
const dryOf = (/** @type {Contest} */ c) => (isPooled(c) ? (/** @type {const} */ (["a", "b"])).find((side) => {
  const r = poolHolder(c, side);
  return r && int(malusOf(actorOf(r))?.value) <= 0;
}) ?? "" : "");

/** A point from one who goes along: of a boost first, else of their ability or their pool. */
async function pointFrom(/** @type {Row} */ r, /** @type {boolean} */ lent) {
  if (lent) return [extraChange(r, 1)];
  const actor = actorOf(r);
  const item = abilityOf(actor, r.key);
  if (item) return change(item, { "system.pool": int(item.system.pool) - 1 });
  const pool = poolOf(actor, r.key);
  return pool ? payPool(actor, String(pool.id), 1) : [];
}

/** What a test took of the one who rolled it: of a boost, and for a special. */
function leadPaid(/** @type {Row|undefined} */ lead, /** @type {number} */ extra, /** @type {import("./undo.mjs").Change[]} */ special) {
  if (!lead) return [];
  const off = Math.min(extra, lead.extra);
  return [...(off > 0 ? [{ r: lead, n: off, changes: [extraChange(lead, off)] }] : []), ...special.map((c) => ({ r: lead, n: Number(c.was) - Number(c.now), changes: [c] }))];
}

/** Says what a test took: the heroes' line is for everyone, a foe's for those who may see its points. */
async function sayPaid(/** @type {Paid[]} */ paid) {
  for (const foes of [false, true]) {
    const on = paid.filter(({ r }) => boosted(r) === foes);
    if (on.length) await tell(actorOf(on[0].r), `<p>${esc(t("Paid", { names: on.map(({ r, n }) => `${r.name} (${n})`).join(", ") }))}</p>`, { changes: on.flatMap((x) => x.changes), gm: foes && !playersSee("malus") ? on[0].r.name : "" });
  }
}

/**
 * Writes a test down, and takes a point from each who goes along and has one,
 * with an Undo for those and for what the test took of a boost. One at a time:
 * a second test of the same turn, rolled on another seat, finds it over, and
 * the points it took go back.
 * @param {string} id
 * @param {number} by
 * @param {{test?: string, point?: string, extra?: number}} more
 * @param {import("./undo.mjs").Change[]} [special] what a special used on it took
 */
const count = (id, by, more, special = []) => inTurn(count, async () => {
  const now = pursuit();
  if (now?.up !== id) {
    if (more.test) await relay("undo", { message: more.test });
    return;
  }
  const along = crewOf(now, id).filter((r) => r.id !== id && pays(r));
  const fromExtra = new Set(along.filter((r) => r.extra > 0).map((r) => r.id));
  await comesBack(now, tested(now, id, by, { ...more, dry: dryOf(now) }));
  const dry = dryOf(now);
  await save((c) => {
    const next = tested(c, id, by, { ...more, dry });
    return next === c ? c : { ...next, rows: next.rows.map((r) => (fromExtra.has(r.id) ? { ...r, extra: Math.max(0, r.extra - 1) } : r)) };
  });
  /** @type {Paid[]} */
  const paid = leadPaid(now.rows.find((r) => r.id === id), int(more.extra), special);
  for (const r of along) {
    const changes = await pointFrom(r, fromExtra.has(r.id));
    if (changes.length) paid.push({ r, n: 1, changes });
  }
  await sayPaid(paid);
});

/** The fewest of a foe's own points that buy a point of an ability, and how many they buy; null if it has too few. */
export function leastFor(/** @type {number} */ has) {
  for (let cost = 1; cost <= has; cost++) if (malusGives(cost, "general") > 0) return { cost, gives: malusGives(cost, "general") };
  return null;
}

/**
 * Spends points of a foe's own pool on a boost to the ability it tests, and says so, with an Undo.
 * @param {Row} r
 * @param {number} n
 * @returns {Promise<number>} the boost
 */
export async function boost(r, n) {
  const actor = actorOf(r);
  const pool = malusOf(actor)?.name ?? "";
  const { spent, changes } = await spendMalus(actor, n);
  const got = malusGives(spent, "general");
  if (spent) await tell(actor, `<p>${esc(t("Boosts", { name: r.name, cost: spent, pool, ability: r.ability, n: got }))}</p>`, { changes: [...changes, boostChange(actor, r.key, { was: 0, now: got })], whole: true, gm: playersSee("malus") ? "" : r.name });
  return got;
}

/**
 * The same for one who is up in it.
 * @param {string} id
 * @param {number} n
 */
export async function convert(id, n) {
  const r = pursuit()?.rows.find((x) => x.id === id);
  if (!r || !game.user?.isGM) return;
  if ((malusOf(actorOf(r))?.value ?? 0) < n) return;
  const got = await boost(r, n);
  if (got) await save((c) => ({ ...c, rows: c.rows.map((x) => (x.id === id ? { ...x, extra: x.extra + got, had: Math.max(x.had, x.extra) + got } : x)) }));
}

/** Someone who goes along is left behind, or abandoned to those who pursue: by the one they went with. */
export const leaveBehind = (/** @type {string} */ id) => relay(KIND, { do: "leave", row: id });

/** One of those who lost says what they do: their player, or the GM for anyone. */
export const choose = (/** @type {string} */ id, /** @type {string} */ what) => (game.user?.isGM ? save((c) => chose(c, id, what)) : relay(KIND, { do: "choose", row: id, what }));

/** What someone rolled in the chat: with which ability, or as an attack; null where it is not theirs. */
function rolledBy(/** @type {any} */ message, /** @type {any} */ actor) {
  const item = /** @type {any} */ (message.system?.abilityUuid ? foundry.utils.fromUuidSync(message.system.abilityUuid, { strict: false }) : null);
  if (item) return item.parent?.uuid === actor.uuid ? { name: item.name } : null;
  const card = message.getFlag(MODULE_ID, "card");
  if (card?.kind !== "attack" || foundry.documents.ChatMessage.getSpeakerActor(message.speaker)?.uuid !== actor.uuid) return null;
  return { name: card.name ?? registered(card.ability)?.name };
}

/**
 * Anything else whoever is up rolls on their turn, which the board counts.
 * @param {any} message
 */
function otherThing(message) {
  const c = pursuit();
  const r = c?.rows.find((x) => x.id === c.up);
  const actor = r ? actorOf(r) : null;
  if (!r || !actor || message.getFlag(MODULE_ID, KIND) || !message.rolls?.length) return;
  const by = rolledBy(message, actor);
  if (!by) return;
  const base = message.system?.difficulty?.base;
  const act = { id: String(message.id), text: String(by.name ?? r.name), won: typeof base === "number" ? int(message.rolls[0].total) >= base : true, does: /** @type {const} */ ("harder"), by: int(rulesValues().chaseAction) };
  void save((now) => (now.up === r.id && now.acts.every((a) => a.id !== act.id) ? { ...now, acts: [...now.acts, act] } : now));
}

/** @typedef {{c: Contest, r: Row, user: any, data: any}} Asked what a player asks of a row, on the GM's client */

const owns = (/** @type {any} */ user, /** @type {Row|undefined} */ r) => Boolean(r && user && actorOf(r)?.testUserPermission(user, "OWNER"));

/** What becomes of one left behind by those they went with. */
const whyLeft = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  if (c.kind === "race") return "out";
  return r.side === "a" ? "caught" : "left";
};

/** The Investigative point on a test is the side's for the round, whether it was picked here or on the roll's board. */
const pointOn = (/** @type {any} */ test) =>
  /** @type {any[]} */ (test.getFlag(MODULE_ID, "how")?.rows ?? []).map((x) => (x.uuid ? /** @type {any} */ (foundry.utils.fromUuidSync(x.uuid, { strict: false })) : null)).find((x) => x?.type === "investigativeAbility");

/**
 * What the GM's client does for each thing asked.
 * @type {Partial<Record<string, (asked: Asked) => Promise<void>|undefined>>}
 */
const ASKED = {
  leave: ({ c, r, user }) => (r.ride && owns(user, c.rows.find((x) => x.id === r.ride)) ? save((now) => placed(now, r.id, whyLeft(now, r))) : undefined),
  ability: ({ r, user, data }) => (actorOf(r)?.type === "pc" && owns(user, r) ? switchTo(r.id, String(data.key)) : undefined),
  choose: ({ r, user, data }) => (actorOf(r)?.type === "pc" && owns(user, r) ? save((now) => chose(now, r.id, String(data.what))) : undefined),
  // the test is the player's own, rolled for this hero
  test: ({ r, user, data }) => {
    const test = /** @type {any} */ (game.messages?.get(String(data.test)));
    const base = test?.system?.difficulty?.base;
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(String(test?.system?.abilityUuid ?? "")));
    if (!owns(user, r) || !answersFor(user, test) || item?.parent?.uuid !== actorOf(r)?.uuid || typeof base !== "number") return undefined;
    return count(r.id, int(test.rolls[0]?.total) - base, { test: test.id, point: pointOn(test)?.name ?? "", extra: Math.max(0, Math.min(r.extra, int(data.extra))) });
  },
};

export function registerPursuit() {
  onChaseGives(giveExtra);
  onFollowed(KIND, (/** @type {any} */ what, /** @type {{message: any}} */ { message }) => relay(KIND, { do: "test", row: what.row, extra: what.extra, test: message.id }));
  // its own test says so on its card, or the board would count it as something else done
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const id = rolled.get(uuid);
    if (!id || !message.rolls?.length) return;
    rolled.delete(uuid);
    if (isFollowed({ uuid })) message.updateSource({ [`flags.${MODULE_ID}.${KIND}`]: id });
  });
  Hooks.on("createChatMessage", (/** @type {any} */ message) => {
    if (game.users?.activeGM?.isSelf) otherThing(message);
  });
  // a boost undone, its points back in the pool
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ changed) => {
    if (!changed.flags?.[MODULE_ID]?.undo?.done || !game.users?.activeGM?.isSelf) return;
    for (const { uuid, boost: key, was, now } of message.getFlag(MODULE_ID, "undo").changes ?? []) {
      if (key && now > was) {
        void save((c) => ({ ...c, rows: c.rows.map((x) => {
          if (x.uuid !== uuid) return x;
          if (x.key === key) return { ...x, had: Math.max(0, x.had - (now - was)) };
          return key in x.kept ? { ...x, kept: { ...x.kept, [key]: { ...x.kept[key], had: Math.max(0, x.kept[key].had - (now - was)) } } } : x;
        }) }));
      }
    }
  });
  // a best thing in life used on a test that had counted
  onBest((test, n) => {
    void save((now) => raised(now, test, n));
  });
  onRelay(KIND, (/** @type {any} */ data, /** @type {string} */ userId) => {
    const c = pursuit();
    const r = c?.rows.find((x) => x.id === data?.row);
    return c && r ? ASKED[String(data.do)]?.({ c, r, user: game.users?.get(userId), data }) : undefined;
  });
}
