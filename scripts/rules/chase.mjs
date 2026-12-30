/**
 * The chase under way: what is kept of it, who may change it, and the tests
 * that move it on. chase-math.mjs turns it, chase-people.mjs reads who is in
 * it and chase-app.mjs shows it. One runs at a time, kept in the world; what a
 * foe spends of its own pool before it starts boosts the ability it tests
 * until the scene ends (boost.mjs). A hero's player rolls on their own seat,
 * and the GM's writes down what came of it.
 */
import { cardOf } from "../sheet/card-store.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { ability as registered } from "../sheet/abilities.mjs";
import { read, update } from "../sheet/lists.mjs";
import { rollFoeTest } from "../sheet/foe-rolls.mjs";
import { signed } from "../sheet/how-math.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { heroPenalty } from "./hero-bands.mjs";
import { chose, contestFrom, crewOf, givesBack, inOrder, isFresh, namesOf, partsOf, partyOf, placed, raised, settle, tested, whyOut } from "./chase-math.mjs";
import { closed, opened } from "./chase-edit.mjs";
import { SIDES, ruleFor } from "./chase-rules.mjs";
import { MALUS, abilityName, abilityOf, actorOf, boughtPoint, goingCosts, isHero, pays, pointsOf, poolOf, specialsFor, synced, testsWith, wordsFor } from "./chase-people.mjs";
import { fieldPenalty } from "./field.mjs";
import { answersFor, followTest, isFollowed, onFollowed } from "./follow.mjs";
import { malusGives, malusOf, malusUsed, spendMalus } from "./malus.mjs";
import { optionOn } from "./option-on.mjs";
import { rulesValues } from "./rules.mjs";
import { playersSee } from "./sees.mjs";
import { boostChange, boostOf, setBoost } from "./boost.mjs";
import { change, rowChange, tell } from "./undo.mjs";
import { refill } from "./special-use.mjs";
import { useUp } from "./uses.mjs";
import { usesOf } from "./worn.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { onBest } from "../sheet/best-thing.mjs";
import { postCard } from "../chat.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */
/** @typedef {{spend: number, point: string, special: string}} Turn what whoever is up means to spend: points of the ability; the Investigative ability a point goes from, by its id, or MALUS for a foe that buys one; and the special used */

export const SETTING = "contest";
const KIND = "pursuit";
const t = words("Pursuit");

/**
 * The chase or contest under way, or null.
 * @returns {Contest|null}
 */
export function pursuit() {
  const kept = /** @type {any} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (SETTING)));
  return kept?.rows ? synced(contestFrom(kept)) : null;
}

/** Whether a chase is on: Refresh tokens wait for its end. */
export const chasing = () => {
  const now = /** @type {any} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (SETTING)));
  return now?.kind === "chase" && !now.over;
};

/** Whether the rules hold a Difficulty for a contest or a chase. */
export const contestsOffered = () => int(rulesValues().chaseTest) > 0;

const write = (/** @type {object} */ c) => game.settings?.set(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ (c));

/** Begins one, or puts it away with null. */
export const keep = (/** @type {Contest|null} */ c) => write(c ?? {});

const say = (/** @type {string} */ html) => postCard(null, `<p>${html}</p>`);

/** How it ended, in a line. */
export function endingOf(/** @type {Contest} */ c) {
  const won = c.rows.filter((r) => c.over?.includes(r.id));
  const says = wordsFor(c);
  if (c.fight) return t("End.fight");
  if (!won.length) return says("End.nobody");
  if (new Set(won.map((r) => r.side)).size > 1) return t("End.stopped");
  if (!c.both) return t(new Set(won.map((r) => r.ride || r.aboard || r.id)).size > 1 ? "End.tie" : "End.won", { names: namesOf(won) });
  const caught = c.rows.filter((r) => r.side === "a" && r.out?.why === "caught");
  const away = c.rows.filter((r) => r.side === "a" && r.out?.why === "away");
  return [says(`End.${won[0].side}`, { names: namesOf(won) }), caught.length ? t("End.caught", { names: namesOf(caught) }) : "", away.length ? t("End.away", { names: namesOf(away) }) : ""].filter(Boolean).join(" ");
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
    // what a change made of someone's ability goes before who is next is settled
    const last = next.round && !next.over ? settle(synced(next)) : synced(next);
    await write(last);
    if (last.over && !now.over) await say(esc(endingOf(last)));
  });

/**
 * At the start of a round, someone tests with another ability from now on; the GM's client only.
 * @param {string} id
 * @param {string} key
 */
const switchTo = (id, key) => save((c) => (isFresh(c) && c.rows.some((r) => r.id === id && key in testsWith(c, actorOf(r))) ? { ...c, up: null, rows: c.rows.map((r) => (r.id === id ? { ...r, key } : r)) } : c));

/** The same, asked by whoever plays them or by the GM. */
export const testWith = (/** @type {string} */ id, /** @type {string} */ key) => (game.user?.isGM ? switchTo(id, key) : relay(KIND, { do: "ability", row: id, key }));

/** What an Investigative point costs whoever is up, and what is spent on it: one a side each round (SotS p. 62). */
function pointOf(/** @type {any} */ actor, /** @type {string} */ id) {
  if (!id) return null;
  if (isHero(actor)) return { name: String(actor.items.get(id)?.name ?? ""), item: actor.items.get(id), cost: 0 };
  const bought = boughtPoint(actor);
  return bought ? { name: bought.pool.name, item: null, cost: bought.cost } : null;
}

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
  // what their own state does to it, which the test itself adds
  const held = [...(item ? heroPenalty(actor) : []), ...fieldPenalty(actor, [], r.key).filter((x) => item || x.key === "tactics")];
  const malus = malusOf(actor);
  const special = specialsFor(c, r).find((s) => s.id === turn.special && s.can) ?? null;
  const taken = special && special.poolId === malus?.id ? special.cost : 0;
  const asked = c.used[partyOf(c, r.id)] ? null : pointOf(actor, turn.point);
  const point = asked && taken + asked.cost <= (malus?.value ?? 0) ? asked : null;
  const p = pointsOf(r);
  const most = r.key === MALUS ? Math.max(0, p.all - taken - (point?.cost ?? 0)) : p.all;
  // where points go on once the die is seen, none go on before
  const spend = item && optionOn("pointsAfter") ? 0 : Math.max(0, Math.min(turn.spend, most));
  // the boost goes first
  const extra = Math.min(spend, p.extra);
  const own = spend - extra;
  const meet = int(r.difficulty) + [...parts, ...held].reduce((n, x) => n + int(x.n), 0);
  const adds = extra + (r.key === MALUS ? malusGives(own, "general") : own) + (special?.n ?? 0) + (point ? int(rulesValues().generalSpendBonus) : 0);
  return { parts, held, special, point, spend, most, extra, own, meet, need: meet - adds };
}

/** What is left of a boost, as a line of the roll; none where none of it goes. */
const extraLine = (/** @type {number} */ extra) => (extra ? [{ key: "pursuitExtra", n: -extra, text: t("Part.extra", { n: signed(-extra) }) }] : []);

/** A hero's test, on its own card; the player's client tells the GM's how it went. */
async function rollHero(/** @type {any} */ actor, /** @type {Row} */ r, /** @type {ReturnType<typeof sumOf>} */ sum, /** @type {{pointless: boolean, label: string}} */ { pointless, label }) {
  const item = abilityOf(actor, r.key);
  if (!item) {
    void ui.notifications?.warn(t("NoAbility", { name: r.name, ability: abilityName(r.key) }), { console: false });
    return;
  }
  rolled.set(item.uuid, r.id);
  await followTest(item, int(r.difficulty), { kind: KIND, row: r.id }, { pointless, on: { label, rows: sum.parts }, typed: { spend: String(sum.own), ...(sum.point ? { point: `${sum.point.item.id}:1` } : {}) } });
}

/** A foe's test, with the special and the point picked for it, which are then paid for. */
async function rollFoe(/** @type {any} */ actor, /** @type {Row} */ r, /** @type {ReturnType<typeof sumOf>} */ sum, /** @type {string} */ label) {
  const { special, point } = sum;
  const bonus = int(rulesValues().generalSpendBonus);
  const rows = [
    ...extraLine(sum.extra),
    ...(special ? [{ key: "pursuitSpecial", n: -special.n, text: `${special.name} ${signed(special.n)}`, uuid: special.uuid }] : []),
    ...(point ? [{ key: "pursuitPoint", n: -bonus, text: `${t("PointBought", { pool: point.name })} ${signed(bonus)}` }] : []),
  ];
  // what weighs on them is the roll's own to count
  const meet = sum.meet - sum.held.reduce((n, x) => n + int(x.n), 0);
  const total = await rollFoeTest({ actor, name: abilityName(r.key, actor), ability: r.key, difficulty: meet, on: { label, rows }, flags: { [KIND]: r.id }, typed: { pool: poolOf(actor, r.key)?.id ?? "", spend: String(sum.own) } });
  if (total === null) return;
  const paid = special?.cost ? await payPool(actor, special.poolId, special.cost) : [];
  if (point) paid.push(...(await spendMalus(actor, point.cost)).changes);
  const used = special ? actor.items.get(special.id) : null;
  if (usesOf(used)) await useUp(used);
  await count(r.id, total - meet, { extra: sum.extra, point: point?.name ?? "" }, paid);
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
  if (!c || !r || !actor?.isOwner || c.up !== id || c.open) return;
  const label = wordsFor(c)("Chase");
  if (isHero(actor)) await rollHero(actor, r, sumOf(c, r, turn), { pointless: Boolean(c.used[partyOf(c, r.id)]), label });
  else if (game.user?.isGM) await rollFoe(actor, r, sumOf(c, r, turn), label);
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

/** @typedef {{r: Row, n: number, changes: import("./undo.mjs").Change[]}} Paid what a test took of someone */

/** The points a test gives back to whoever made it: to a foe's own pool, to a hero's ability. */
async function comesBack(/** @type {Row} */ r, /** @type {number} */ n) {
  const actor = actorOf(r);
  const item = abilityOf(actor, r.key);
  const up = item ? Math.min(n, int(item.system.rating) - int(item.system.pool)) : n;
  if (up <= 0) return;
  const got = item ? { n: up, changes: await change(item, { "system.pool": int(item.system.pool) + up }) } : await refill(actor, up);
  if (got.n) await tell(actor, `<p>${esc(t("GotBack", { name: r.name, n: got.n, pool: item?.name ?? malusOf(actor)?.name ?? "" }))}</p>`, { changes: got.changes, gm: item || playersSee("malus") ? "" : r.name });
}

/** The sides nobody of which has a point left to test with, or to go along on; those aboard a vehicle pay nothing, so theirs do not count. */
const dryOf = (/** @type {Contest} */ c) => SIDES.filter((side) => {
  const payers = inOrder(c).filter((r) => r.side === side).flatMap((r) => crewOf(c, r.id));
  return payers.length > 0 && payers.every((r) => pointsOf(r).all <= 0);
});

/** The GM's pen, on or off: turned off, the chase goes on from how it stands. */
export const edit = (/** @type {boolean} */ on) => save((c) => (on ? opened(c) : closed(c, dryOf(c))));

/**
 * The GM's number for what someone has left to test with, or in a foe's own pool: it goes where those points are kept, a boost last.
 * @param {Row} r
 * @param {string} key
 * @param {number} typed
 */
export async function setPoints(r, key, typed) {
  const n = Math.max(0, typed);
  const actor = actorOf(r);
  const item = abilityOf(actor, key);
  if (item) {
    await item.update({ "system.pool": n });
    return;
  }
  const pool = poolOf(actor, key);
  const extra = key === MALUS ? 0 : boostOf(actor, key);
  const kept = pool ? Math.max(0, n - extra) : 0;
  if (pool) await inTurn(actor, () => actor.setFlag(MODULE_ID, "foe", { pools: update("pools", actor.getFlag(MODULE_ID, "foe")?.pools, String(pool.id), { value: kept }) }));
  if (key !== MALUS && n - kept !== extra) await setBoost(actor, key, n - kept);
}

/** What a boost loses, with the change for an Undo. */
async function offBoost(/** @type {any} */ actor, /** @type {string} */ key, /** @type {number} */ n) {
  await setBoost(actor, key, boostOf(actor, key) - n);
  return boostChange(actor, key, { was: n, now: 0 });
}

/** What someone who goes along pays: of a boost first, else of their ability or their pool. */
async function fareOf(/** @type {Row} */ r, /** @type {number} */ n) {
  const actor = actorOf(r);
  const { extra } = pointsOf(r);
  const lent = Math.min(extra, n);
  const changes = lent ? [await offBoost(actor, r.key, lent)] : [];
  const own = n - lent;
  if (!own) return changes;
  const item = abilityOf(actor, r.key);
  if (item) return [...changes, ...(await change(item, { "system.pool": int(item.system.pool) - own }))];
  const pool = poolOf(actor, r.key);
  return pool ? [...changes, ...(await payPool(actor, String(pool.id), own))] : changes;
}

/** Says what a test took: the heroes' line is for everyone, a foe's for those who may see its points. */
async function sayPaid(/** @type {Contest} */ c, /** @type {Paid[]} */ paid) {
  for (const foes of [false, true]) {
    const on = paid.filter(({ r }) => (actorOf(r)?.type === "npc") === foes);
    if (on.length) await tell(actorOf(on[0].r), `<p>${esc(wordsFor(c)("Paid", { names: on.map(({ r, n }) => `${r.name} (${n})`).join(", ") }))}</p>`, { changes: on.flatMap((x) => x.changes), gm: foes && !playersSee("malus") ? on[0].r.name : "" });
  }
}

/**
 * Writes a test down, and takes what each who goes along pays, with an Undo
 * for those and for what the test took of a boost. One at a time: a second
 * test of the same turn, rolled on another seat, finds it over, and the points
 * it took go back.
 * @param {string} id
 * @param {number} by
 * @param {{test?: string, point?: string, extra?: number}} more
 * @param {import("./undo.mjs").Change[]} [special] what a special or a bought point took
 */
const count = (id, by, more, special = []) => inTurn(count, async () => {
  const now = pursuit();
  const lead = now?.rows.find((r) => r.id === id);
  if (now?.up !== id || !lead || lead.done) {
    if (more.test) await relay("undo", { message: more.test });
    return;
  }
  const fare = goingCosts();
  /** @type {Paid[]} */
  const paid = special.map((x) => ({ r: lead, n: Number(x.was) - Number(x.now), changes: [x] }));
  if (more.extra) paid.unshift({ r: lead, n: more.extra, changes: [await offBoost(actorOf(lead), lead.key, more.extra)] });
  for (const r of fare ? crewOf(now, id).filter((x) => x.id !== id && pays(x)) : []) {
    const changes = await fareOf(r, fare);
    if (changes.length) paid.push({ r, n: fare, changes });
  }
  const seen = { test: more.test, point: more.point };
  const back = givesBack(now, tested(now, id, by, { ...seen, dry: dryOf(now) }), id);
  if (back) await comesBack(lead, back);
  const dry = dryOf(now);
  await save((c) => tested(c, id, by, { ...seen, dry }));
  await sayPaid(now, paid);
});

/**
 * A foe turns points of its own pool into the ability it tests, before the chase begins (SotS p. 158), and says so, with an Undo.
 * @param {Row} r
 * @param {number} asked
 */
export async function boost(r, asked) {
  const actor = actorOf(r);
  // no more than buys a whole point
  const n = malusUsed(asked, "general");
  if (!n || r.key === MALUS) return;
  const { spent, changes } = await spendMalus(actor, n);
  const got = malusGives(spent, "general");
  if (!spent) return;
  await setBoost(actor, r.key, boostOf(actor, r.key) + got);
  await tell(actor, `<p>${esc(t("Boosts", { name: r.name, cost: spent, pool: malusOf(actor)?.name ?? "", ability: r.ability, n: got }))}</p>`, { changes: [...changes, boostChange(actor, r.key, { was: 0, now: got })], whole: true, gm: playersSee("malus") ? "" : r.name });
}

/** Someone who goes along is left behind, or abandoned to those who pursue: by the one they went with. */
export const leaveBehind = (/** @type {string} */ id) => relay(KIND, { do: "leave", row: id });

/** One of those who lost says what they do: their player, or the GM for anyone. */
export const choose = (/** @type {string} */ id, /** @type {string} */ what) => (game.user?.isGM ? save((c) => chose(c, id, what)) : relay(KIND, { do: "choose", row: id, what }));

/** What someone rolled in the chat: with which ability, or as an attack; null where it is not theirs. */
function rolledBy(/** @type {any} */ message, /** @type {any} */ actor) {
  const item = /** @type {any} */ (message.system?.abilityUuid ? foundry.utils.fromUuidSync(message.system.abilityUuid, { strict: false }) : null);
  if (item) return item.parent?.uuid === actor.uuid ? { name: item.name } : null;
  const card = cardOf(message);
  if (card?.kind !== "attack" || foundry.documents.ChatMessage.getSpeakerActor(message.speaker)?.uuid !== actor.uuid) return null;
  return { name: card.name ?? registered(card.ability)?.name };
}

/**
 * Anything else whoever is up rolls on their turn, which the board of a chase counts.
 * @param {any} message
 */
function otherThing(message) {
  const c = pursuit();
  const r = c?.rows.find((x) => x.id === c.up);
  const actor = r ? actorOf(r) : null;
  if (c?.kind !== "chase" || !r || !actor || message.getFlag(MODULE_ID, KIND) || !message.rolls?.length) return;
  const by = rolledBy(message, actor);
  if (!by) return;
  const base = message.system?.difficulty?.base;
  const act = { id: String(message.id), text: String(by.name ?? r.name), won: typeof base === "number" ? int(message.rolls[0].total) >= base : true, does: /** @type {const} */ ("harder"), by: int(ruleFor(c.rules, "act", r.side)?.n) };
  void save((now) => (now.up === r.id && now.acts.every((a) => a.id !== act.id) ? { ...now, acts: [...now.acts, act] } : now));
}

/** @typedef {{c: Contest, r: Row, user: any, data: any}} Asked what a player asks of a row, on the GM's client */

const owns = (/** @type {any} */ user, /** @type {Row|undefined} */ r) => Boolean(r && user && actorOf(r)?.testUserPermission(user, "OWNER"));

/** What becomes of one left behind by those they went with. */
const whyLeft = (/** @type {Contest} */ c, /** @type {Row} */ r) => (c.both && r.side === "b" ? "left" : whyOut(c, r));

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
    return count(r.id, int(test.rolls[0]?.total) - base, { test: test.id, point: pointOn(test)?.name ?? "" });
  },
};

export function registerPursuit() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, /** @type {any} */ (SETTING), /** @type {any} */ ({
      scope: "world", config: false, type: Object, default: {},
      // the scene's tools offer the one under way on every seat
      onChange: () => {
        if (ui.controls) void /** @type {any} */ (ui.controls).render({ reset: true });
      },
    }));
  });
  onFollowed(KIND, (/** @type {any} */ what, /** @type {{message: any}} */ { message }) => relay(KIND, { do: "test", row: what.row, test: message.id }));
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
