/**
 * The party's sanctum, an online article's optional rule: a place of their own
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
import { claimed, earned, moved, putIn, putSoFar, renewed, sanctumFrom, sanctumRules, stepped, weigh, without } from "./sanctum-math.mjs";
import { getTable, paletteColor } from "./table-store.mjs";
import { change, rowChange, tell } from "./undo.mjs";

/** @typedef {import("./sanctum-math.mjs").Entry} Entry */
/** @typedef {import("./undo.mjs").Change} Change */

const t = words("Sanctum");
const SANCTUM = "sanctum";
const AT = `flags.${MODULE_ID}.${SANCTUM}`;
const ABILITIES = `${AT}.abilities`;

/** The sanctum of a Party; null while the rule is off or it has none. */
export const sanctumOf = (/** @type {any} */ party = partyActor()) => (optionOn("sanctum") ? sanctumFrom(party?.getFlag(MODULE_ID, SANCTUM)) : null);

/** The numbers of the rule. */
export const rulesNow = () => sanctumRules(rulesValues());

/** What an ability goes by in a sanctum: its key, or its name where it has none. */
export const sanctumKey = (/** @type {any} */ item) => abilityKey(item, MODULE_ID) || `name:${String(item.name).trim().toLowerCase()}`;

/** The abilities an actor has at hand by being in the sanctum. */
const at = (/** @type {any} */ actor) => {
  const s = sanctumOf();
  return s && actor?.id && s.here.includes(String(actor.id)) ? s : null;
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
export const isHallChange = (/** @type {any} */ c) => c?.path === ABILITIES && c.field === "pool" && c.uuid === partyActor()?.uuid && Boolean(sanctumOf()?.abilities.some((e) => e.id === c.row));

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
  const s = sanctumOf();
  return s ? change(partyActor(), { [`${AT}.points`]: s.points + n }) : [];
};

/** The Party's changes for a new adventure. */
export const renewHall = () => {
  const s = sanctumOf();
  return s ? change(partyActor(), { [ABILITIES]: renewed(s) }) : [];
};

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

/** @type {Record<string, (ask: Ask) => Promise<unknown>|unknown>} what whoever owns the party may do, on the GM's client */
const ACTS = {
  /** A first sanctum, or a new one in place of the old. */
  async claim({ party, data }) {
    const old = sanctumOf(party);
    const name = String(data.name ?? "").trim();
    if (!name) return;
    const paid = await pay(party, whole(data.wealth));
    if (!paid) return;
    const back = old ? putSoFar(old) : 0;
    const made = await change(party, { [AT]: old ? moved(old, name) : claimed(name) });
    await say(party, old ? "Moved" : "Claimed", { party: party.name, name, n: back, wealth: whole(data.wealth) }, [...paid, ...made]);
  },
  async put({ party, data, isGM }) {
    const s = sanctumOf(party);
    const kind = ["investigative", "ally"].includes(data.kind) ? data.kind : "general";
    const put = { key: String(data.key), name: String(data.name), kind, uuid: String(data.uuid ?? ""), ranks: Math.max(1, int(data.ranks)), place: String(data.place ?? ""), person: Boolean(data.person), sphere: String(data.sphere ?? "") };
    if (!s) return;
    const w = weigh(s, put, rulesNow());
    // the limits are the rules' for the players, and the GM's to pass
    if (!isGM && (w.over || w.fast || w.short)) return;
    const next = putIn(s, put, rulesNow(), () => foundry.utils.randomID());
    const changes = await change(party, { [`${AT}.points`]: next.points, [`${AT}.free`]: next.free, [ABILITIES]: next.abilities });
    const kept = put.person ? "PutPerson" : "PutRoom";
    await say(party, kind === "general" ? "PutGeneral" : kept, { ability: put.name, rank: w.to, place: put.place, n: s.points - next.points, name: s.name }, changes);
  },
  async drop({ party, data }) {
    const s = sanctumOf(party);
    const e = s?.abilities.find((x) => x.places.some((p) => p.id === data.place));
    if (!s || !e) return;
    const name = e.places.find((p) => p.id === data.place)?.name ?? "";
    await say(party, "Lost", { name, ability: e.name }, await change(party, { [ABILITIES]: without(s, String(data.place)).abilities }));
  },
  /** A point of one ability spent from the tab, which the chat says, or put back by hand. */
  async step({ party, data }) {
    const s = sanctumOf(party);
    const to = s ? stepped(s, String(data.entry), data.by > 0 ? 1 : -1) : null;
    if (!s || !to) return;
    await party.update({ [ABILITIES]: to.abilities });
    if (to.now > to.was) return;
    const e = /** @type {Entry} */ (s.abilities.find((x) => x.id === data.entry));
    await tell(party, `<p>${esc(t("Spent", { ability: e.name, name: s.name }))}</p>`, { changes: [rowChange(party, ABILITIES, e.id, "pool", to)], told: { blank: true } });
  },
  /** The name, the floor plan, who is in it, and for the GM its points. */
  set({ party, data, isGM }) {
    const s = sanctumOf(party);
    const may = ["name", "scene", "here", "guests", ...(isGM ? ["points"] : [])];
    const next = sanctumFrom({ ...s, ...Object.fromEntries(Object.entries(data.set ?? {}).filter(([k]) => may.includes(k))) });
    return s && next ? party.update({ [AT]: next }) : undefined;
  },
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
        const s = sanctumOf(party);
        const to = s ? stepped(s, String(data.entry), -whole(data.n)) : null;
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
