/**
 * The party's sanctums, an online article's optional rule: places of their own
 * whose shared abilities whoever is in it may use beside theirs. The Party
 * actor keeps it (sanctum-math.mjs), its tab on the Party sheet shapes it, and
 * the boards that spend points ask here what it adds. Every change is made by
 * the GM's client, for whoever owns the party, or the hero who spends.
 */
import { partyActor, partyHeroes } from "../party.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { groupColor, groupOf, itemColor, placeOf } from "../sheet/ability-groups.mjs";
import { pointsRow } from "../sheet/board-parts.mjs";
import { wealthOf } from "../sheet/homes.mjs";
import { levelsOf, paidOf } from "../sheet/life-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { esc, listOf, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { optionOn } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { claimed, earned, givenUp, holdFrom, holdWith, putIn, putSoFar, renewed, reordered, sanctumIn, sanctumRules, stepped, takenOut, weigh, without } from "./sanctum-math.mjs";
import { getTable, paletteColor } from "./table-store.mjs";
import { change, rowChange, tell } from "./undo.mjs";

/** @typedef {import("./sanctum-math.mjs").Entry} Entry */
/** @typedef {import("./sanctum-math.mjs").Hold} Hold */
/** @typedef {import("./sanctum-math.mjs").Sanctum} Sanctum */
/** @typedef {import("./undo.mjs").Change} Change */

const t = words("Sanctum");
const SANCTUM = "sanctum";
const AT = `flags.${MODULE_ID}.${SANCTUM}`;
const ABILITIES = `${AT}.abilities`;

/** All a Party holds, its sanctums in their order; none while the rule is off. */
export const holdOf = (/** @type {any} */ party = partyActor()) => holdFrom(optionOn("sanctum") ? party?.getFlag(MODULE_ID, SANCTUM) : null);

/** One sanctum of a Party, the first unless told another; null while the rule is off or it has none. */
export const sanctumOf = (/** @type {any} */ party = partyActor(), id = "") => sanctumIn(holdOf(party), id);

/** The numbers of the rule. */
export const rulesNow = () => sanctumRules(rulesValues());

/** What an ability goes by in a sanctum: its key, or its name where it has none. */
export const sanctumKey = (/** @type {any} */ item) => abilityKey(item, MODULE_ID) || `name:${String(item.name).trim().toLowerCase()}`;

/** The sanctum an actor is in. */
const at = (/** @type {any} */ actor) => {
  const hold = holdOf();
  const site = actor?.id ? hold.sites.find((x) => x.here.includes(String(actor.id))) : null;
  return site ? sanctumIn(hold, site.id) : null;
};

/** The colour of an entry's points. */
export function entryColor(/** @type {{key: string, kind: string}} */ { key, kind }) {
  if (kind === "ally") return paletteColor("ally");
  return key === "corruption" ? paletteColor("corruption") : groupColor(kind === "general" ? "General" : (placeOf(key)?.group ?? ""));
}

/** Where an entry's points work, in words. */
export const whereOf = (/** @type {Entry} */ e, /** @type {string} */ name) => {
  if (e.kind === "general") return t("Anywhere", { name });
  const list = e.places.map((p) => t(p.person ? "With" : "In", { name: p.name }));
  return t("Only", { places: listOf(list, "disjunction") });
};

/** @typedef {{entry: string, key: string, name: string, n: number, where: string}} Hall what the sanctum adds to one ability: its points there, and where they work */

/**
 * What the sanctum adds to an ability of someone in it; null for nothing, or with no GM here to take the points.
 * @param {any} item
 * @returns {Hall|null}
 */
export function hallFor(item) {
  const s = item?.system?.linkToResource || !gmHere() ? null : at(item?.parent);
  const e = s?.abilities.find((x) => x.kind !== "ally" && x.pool > 0 && x.key === sanctumKey(item));
  return s && e ? { entry: e.id, key: e.key, name: s.name, n: e.pool, where: whereOf(e, s.name) } : null;
}

/**
 * The Investigative points of the sanctum someone in it may put behind an attack.
 * @param {any} actor
 * @returns {(Hall & {ability: string})[]}
 */
export function hallPoints(actor) {
  const s = gmHere() ? at(actor) : null;
  return s ? s.abilities.filter((e) => e.kind === "investigative" && e.pool > 0).map((e) => ({ entry: e.id, key: e.key, name: s.name, ability: e.name, n: e.pool, where: whereOf(e, s.name) })) : [];
}

/** The Spheres the sanctum's Corruption opens to someone in it. */
export const hallSpheres = (/** @type {any} */ actor) => at(actor)?.abilities.flatMap((e) => e.places.filter((p) => p.sphere).map((p) => ({ id: p.id, name: t("SphereAt", { sphere: p.sphere, place: p.name }), uuid: "", health: false, morale: false }))) ?? [];

/**
 * The ranks the sanctum gives whoever is in it, by ability key or an Ally's page, and where each works.
 * @param {any} actor
 * @returns {{key: string, uuid: string, rank: number, where: string}[]}
 */
export const hallRanks = (actor) => at(actor)?.abilities.filter((e) => e.kind !== "general").map((e) => ({ key: e.key, uuid: e.uuid, rank: e.ranks, where: `${e.name} (${e.places.map((p) => p.name).join(", ")})` })) ?? [];

/**
 * The second row of points on a board: the sanctum's, ringed, and where they work.
 * @param {any} item
 * @param {Hall|null} hall
 * @param {{start?: number, total?: boolean}} [how] start: how many are down when it opens; total: whether the board says what both rows come to
 */
export const hallRow = (item, hall, { start = 0, total = false } = {}) => (hall ? `${pointsRow({ name: "sanctum", label: t("Row"), value: start, min: 0, max: hall.n, category: groupOf(item), color: itemColor(item), ring: paletteColor("sanctum") })}<p class="hint sots-hall">${esc(hall.where)}</p>${total ? `<p class="sots-hall-sum" hidden></p>` : ""}` : "");

/** How many of the sanctum's points a board was left with. */
export const hallAsked = (/** @type {Hall|null} */ hall, /** @type {unknown} */ typed) => (hall ? Math.min(whole(typed), hall.n) : 0);

/**
 * Takes points out of the sanctum.
 * @param {any} actor who spends them
 * @param {Pick<Hall, "entry"|"n">|null} hall
 * @param {number} n
 * @returns {Promise<Change[]>} for the Undo
 */
export async function hallPays(actor, hall, n) {
  const party = partyActor();
  if (!hall || !n || !party) return [];
  await relay(SANCTUM, { act: "spend", party: party.uuid, actor: actor.uuid, entry: hall.entry, n });
  return [hallChange(party, hall, n)];
}

/** The points someone has of an ability, the sanctum's among them. */
export const poolWith = (/** @type {any} */ item) => Math.max(0, int(item?.system?.pool)) + (hallFor(item)?.n ?? 0);

/**
 * Pays points out of an ability, and what it is short of out of the sanctum.
 * @param {any} item
 * @param {number} n
 * @returns {Promise<Change[]>}
 */
export async function payWith(item, n) {
  const [own, hall] = [Math.min(n, Math.max(0, int(item.system.pool))), hallFor(item)];
  return [...(own ? await change(item, { "system.pool": int(item.system.pool) - own }) : []), ...(await hallPays(item.parent, hall, Math.min(n - own, hall?.n ?? 0)))];
}

/** The line on a board with one pile that says how many of its points are the sanctum's. */
export const hallNote = (/** @type {any} */ item) => {
  const hall = hallFor(item);
  return hall ? `<p class="hint sots-hall">${esc(t("Among", { n: hall.n, name: hall.name, where: hall.where }))}</p>` : "";
};

/** The change points taken out of the sanctum make. */
export const hallChange = (/** @type {any} */ party, /** @type {Pick<Hall, "entry"|"n">} */ hall, /** @type {number} */ n) => rowChange(party, ABILITIES, hall.entry, "pool", { was: hall.n, now: hall.n - n });

/** Whether a change an Undo is to take back is points of the sanctum that plays. */
export const isHallChange = (/** @type {any} */ c) => c?.path === ABILITIES && c.field === "pool" && c.uuid === partyActor()?.uuid && holdOf().abilities.some((e) => e.id === c.row);

/** What a hero's Lifestyle costs: the level led, or what was paid for a life of their own. */
function lifeCost(/** @type {any} */ actor) {
  const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
  const level = levelsOf(getTable("lifestyle")).find((l) => l.n === int(sheet.lifestyleLevel));
  return Math.max(whole(level?.cost), paidOf(sheet.lifestylePaid).reduce((sum, p) => sum + p.n, 0));
}

/** The name of the life that earns the sanctum more: the cheapest the table has at that cost. */
export function richLife() {
  const { wealth } = rulesNow();
  const of = levelsOf(getTable("lifestyle")).filter((l) => l.cost !== null && l.cost >= wealth).sort((a, b) => whole(a.cost) - whole(b.cost)).at(0);
  return of ? t("Life", { name: of.name }) : t("LifeOf", { n: wealth });
}

/** What the end of an adventure gives the sanctum. */
export const gain = (/** @type {any[]} */ heroes = partyHeroes()) => earned(heroes.map((a) => ({ name: String(a.name), cost: lifeCost(a) })), rulesNow());

/** The Party's changes for points given at an adventure's end. */
export const givePoints = (/** @type {number} */ n) => {
  const hold = holdOf();
  return hold.sites.length ? change(partyActor(), { [`${AT}.points`]: hold.points + n }) : [];
};

/** The Party's changes for a new adventure. */
export const renewHall = () => {
  const hold = holdOf();
  return hold.sites.length ? change(partyActor(), { [ABILITIES]: renewed(hold) }) : [];
};

/** The names of the party's sanctums. */
export const sanctumNames = () => holdOf().sites.map((s) => s.name);

/**
 * What the rule says of claiming another sanctum, and of the points that would come back.
 * @param {number} count the sanctums there would be
 * @param {number} back the points a sanctum gives back
 */
export function claimLimits(count, back) {
  const { most, wealth } = rulesNow();
  const { rich } = gain();
  return { count, most, rich, many: most > 0 && count > most, poor: back > 0 && wealth > 0 && !rich.length };
}

/** Asks the GM's client for a change to the sanctum. */
export const askSanctum = (/** @type {any} */ party, /** @type {string} */ act, /** @type {Record<string, unknown>} */ data = {}) => relay(SANCTUM, { ...data, act, party: party.uuid });

const say = (/** @type {any} */ party, /** @type {string} */ key, /** @type {Record<string, any>} */ data, /** @type {Change[]} */ changes) => tell(party, `<p>${esc(t(key, data))}</p>`, { changes, whole: true });

/**
 * What each hero pays towards a sanctum; null, with a word to whoever asks, where one of them has too little.
 * @param {any} party
 * @param {number} n
 */
async function pay(party, n) {
  const heroes = /** @type {any[]} */ (n ? party.system.getActors() : []);
  const has = (/** @type {any} */ a) => wealthOf(a.getFlag(MODULE_ID, "sheet")?.wealth);
  const poor = heroes.filter((a) => has(a) < n).map((a) => a.name);
  if (poor.length) {
    await tell(party, `<p>${esc(t("TooPoor", { names: poor.join(", "), n }))}</p>`);
    return null;
  }
  /** @type {Change[]} */
  const changes = [];
  for (const a of heroes) changes.push(...(await change(a, { [`flags.${MODULE_ID}.sheet.wealth`]: has(a) - n })));
  return changes;
}

/** @typedef {{party: any, data: any, isGM: boolean}} Ask */

const outOf = (/** @type {any} */ said) => ({ ranks: /** @type {Record<string, number>} */ (said?.ranks ?? {}), places: [said?.places ?? []].flat().map(String) });

/**
 * What a claim leaves of the sanctum it is made from: nothing where the party moves out of it, else all but what is taken out.
 * @param {Hold} hold
 * @param {Sanctum|null} old
 * @param {any} data
 * @returns {{hold: Hold, back: number}}
 */
function leaving(hold, old, data) {
  if (!old) return { hold, back: 0 };
  if (!data.keep) return { hold: givenUp(hold, old), back: putSoFar(old) };
  const { back, sanctum } = takenOut(old, outOf(data.out));
  return { hold: holdWith(hold, sanctum), back };
}

/** The very sanctum a change is for: one that is gone by then is no other. */
const theOne = (/** @type {Hold} */ hold, /** @type {unknown} */ id) => (hold.sites.some((s) => s.id === id) ? sanctumIn(hold, String(id)) : null);

/** Which words say that a sanctum was claimed. */
const claimSaid = (/** @type {boolean} */ moved, /** @type {boolean} */ more) => {
  if (moved) return "Moved";
  return more ? "ClaimedToo" : "Claimed";
};

/** @type {Record<string, (ask: Ask) => Promise<unknown>|unknown>} what whoever owns the party may do, on the GM's client */
const ACTS = {
  /** A first sanctum, a new one in place of an old, or one beside it. */
  async claim({ party, data, isGM }) {
    const was = holdOf(party);
    const old = theOne(was, data.id);
    // the page it was asked from is out of date: the sanctum is gone, or another was the first
    if (!old && (data.id || was.sites.length)) return;
    const [name, made] = [String(data.name ?? "").trim(), String(data.made ?? "")];
    if (!name || !made || was.sites.some((s) => s.id === made)) return;
    const { hold, back } = leaving(was, old, data);
    const { many, poor } = claimLimits(hold.sites.length + 1, back);
    // the limits are the rules' for the players, and the GM's to pass
    if (!isGM && (many || poor)) return;
    const paid = await pay(party, whole(data.wealth));
    if (!paid) return;
    const changes = await change(party, { [AT]: claimed(hold, made, name, old?.guests) });
    await say(party, claimSaid(Boolean(old && !data.keep), Boolean(old)), { party: party.name, name, n: back, wealth: whole(data.wealth) }, [...paid, ...changes]);
  },
  /** One given up, its points back. */
  async giveUp({ party, data, isGM }) {
    const hold = holdOf(party);
    const s = theOne(hold, data.id);
    if (!s || (!isGM && claimLimits(0, putSoFar(s)).poor)) return;
    await say(party, "GivenUp", { party: party.name, name: s.name, n: putSoFar(s) }, await change(party, { [AT]: givenUp(hold, s) }));
  },
  async put({ party, data, isGM }) {
    const hold = holdOf(party);
    const s = theOne(hold, data.id);
    const kind = ["investigative", "ally"].includes(data.kind) ? data.kind : "general";
    const put = { key: String(data.key), name: String(data.name), kind, uuid: String(data.uuid ?? ""), ranks: Math.max(1, int(data.ranks)), place: String(data.place ?? ""), person: Boolean(data.person), sphere: String(data.sphere ?? "") };
    if (!s) return;
    const w = weigh(s, put, rulesNow());
    if (!isGM && (w.over || w.fast || w.short)) return;
    const next = putIn(s, put, rulesNow(), () => foundry.utils.randomID());
    const changes = await change(party, { [`${AT}.points`]: next.points, [`${AT}.free`]: next.free, [ABILITIES]: holdWith(hold, next).abilities });
    const kept = put.person ? "PutPerson" : "PutRoom";
    await say(party, kind === "general" ? "PutGeneral" : kept, { ability: put.name, rank: w.to, place: put.place, n: s.points - next.points, name: s.name }, changes);
  },
  async drop({ party, data }) {
    const hold = holdOf(party);
    const e = hold.abilities.find((x) => x.places.some((p) => p.id === data.place));
    const s = e ? sanctumIn(hold, e.at) : null;
    if (!s || !e) return;
    const name = e.places.find((p) => p.id === data.place)?.name ?? "";
    await say(party, "Lost", { sanctum: s.name, name, ability: e.name }, await change(party, { [ABILITIES]: holdWith(hold, without(s, String(data.place))).abilities }));
  },
  /** A point of one ability spent from the tab, which the chat says, or put back by hand. */
  async step({ party, data }) {
    const hold = holdOf(party);
    const e = hold.abilities.find((x) => x.id === data.entry);
    const to = stepped(hold, String(data.entry), data.by > 0 ? 1 : -1);
    if (!e || !to) return;
    await party.update({ [ABILITIES]: to.abilities });
    if (to.now > to.was) return;
    await tell(party, `<p>${esc(t("Spent", { ability: e.name, name: sanctumIn(hold, e.at)?.name ?? "" }))}</p>`, { changes: [rowChange(party, ABILITIES, e.id, "pool", to)], told: { blank: true } });
  },
  /** The name, the floor plan, who is in it, and for the GM the party's points. */
  set({ party, data, isGM }) {
    const hold = holdOf(party);
    const s = theOne(hold, data.id);
    const may = ["name", "scene", "here", "guests", ...(isGM ? ["points"] : [])];
    return s ? party.update({ [AT]: holdFrom(holdWith(hold, { ...s, ...Object.fromEntries(Object.entries(data.set ?? {}).filter(([k]) => may.includes(k))) })) }) : undefined;
  },
  /** Their order, as the tab shows them. */
  sort: ({ party, data }) => party.update({ [`${AT}.sites`]: reordered(holdOf(party), String(data.id), String(data.onto)).sites }),
};

/** Lets the GM's client make the changes the others ask for. */
export function registerSanctum() {
  onRelay(SANCTUM, (/** @type {any} */ data, /** @type {string} */ userId) => {
    const user = /** @type {any} */ (game.users?.get(userId));
    const party = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.party ?? ""), { strict: false }));
    if (!user || party?.type !== "party" || !optionOn("sanctum")) return undefined;
    if (data.act === "spend") {
      const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(data.actor ?? ""), { strict: false }));
      if (!actor?.testUserPermission(user, "OWNER") || !at(actor)) return undefined;
      return inTurn(party, async () => {
        const to = stepped(holdOf(party), String(data.entry), -whole(data.n));
        if (to) await party.update({ [ABILITIES]: to.abilities });
      });
    }
    const act = Object.hasOwn(ACTS, String(data.act)) ? ACTS[data.act] : null;
    if (!act || !party.testUserPermission(user, "OWNER")) return undefined;
    return inTurn(party, async () => {
      await act({ party, data, isGM: user.isGM });
    });
  });
}

/** The line on a spend's board that says what both rows of points come to. */
const sumSaid = (/** @type {HTMLFormElement} */ form) => {
  const line = /** @type {HTMLElement|null} */ (form.querySelector(".sots-hall-sum"));
  const of = (/** @type {string} */ name) => whole(/** @type {HTMLInputElement|null} */ (form.elements.namedItem(name))?.value);
  if (!line) return;
  line.hidden = !of("sanctum");
  line.textContent = t("InAll", { n: of("spend") + of("sanctum") });
};

document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (["spend", "sanctum"].includes(input.name) && input.form && input.closest(".sots-roll-dialog")) sumSaid(input.form);
});
