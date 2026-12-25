/**
 * Spending Advancement points, and taking the party's temporary ranks: the
 * hero's sheet offers every rise the rules price and the hero can afford,
 * moves ranks from one to another, and writes the spends on the list. What each
 * costs can be typed over, and the line in the chat can be undone.
 * A price the rules do not hold is not offered; the list stays typed by hand.
 */
import { MODULE_ID } from "./pack.mjs";
import { groupColor, groupOf } from "./ability-groups.mjs";
import { askRises } from "./advance-board.mjs";
import { advancement, finishedOf, inGroups } from "./homes.mjs";
import { add, read, update } from "./lists.mjs";
import { groupedPips } from "./pips.mjs";
import { leftOf, takeTemporary, TEMPORARY, temporaries, temporaryOf } from "./temporary.mjs";
import { inTurn } from "./writes.mjs";
import { partyActor } from "../party.mjs";
import { askGm, gmHere, onAskGm } from "../relay.mjs";
import { movedRanks } from "../rules/fate-math.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { change, tell } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Homes.Advance");

const PRICES = { general: "advanceGeneral", track: "advanceTrack", investigative: "advanceInvestigative", ally: "advanceAlly", enemy: "advanceEnemy" };
/** @typedef {keyof typeof PRICES} Rise */
/** What moving ranks costs from the second finished adventure on; nothing while the rules do not say. */
const movePrice = () => {
  const n = /** @type {unknown} */ (rulesValues().advanceMove);
  return typeof n === "number" ? Math.max(0, int(n)) : null;
};

/** Whether there is anything to raise a rank with: a price the rules hold, or ranks the party shares. */
export const spendsOffered = () => temporaries().length > 0 || movePrice() !== null || Object.values(PRICES).some((k) => int(rulesValues()[k]) > 0);

/**
 * The points left as the sheet draws them: grouped by what an Investigative
 * rank costs, and how many of those they buy. Plain pips while the rules hold no price.
 * @param {any} sheet the hero's sheet flags
 */
export function advanceRow(sheet) {
  const { left } = advancement(sheet);
  const size = Math.max(0, int(rulesValues().advanceInvestigative));
  const { groups, short } = inGroups(left, size);
  const whichSays = () => {
    if (!size) return "";
    return groups ? t(groups === 1 ? "Ready" : "ReadyMany", { n: groups }) : t("ToNext", { n: short });
  };
  return {
    pips: groupedPips({ n: left, size, color: paletteColor("advance"), label: t("LeftSays", { n: left }) }),
    says: whichSays(),
  };
}

/**
 * What a hero could take, a line for each: `kind:id`, the id an item's, an Allegiance's or a temporary ability's, or `new` for a new Ally.
 * @param {any} actor
 * @param {number} left
 * @returns {import("./advance-board.mjs").Line[]}
 */
function linesOf(actor, left) {
  const rules = rulesValues();
  const items = [...actor.items].filter((i) => i.type.endsWith("Ability") && !temporaryOf(i)).sort((a, b) => a.name.localeCompare(b.name));
  const of = (/** @type {(i: any) => boolean} */ keep) => items.filter(keep).map((i) => ({ id: i.id, name: i.name, have: int(i.system.rating), color: i.system.linkToResource ? paletteColor(i.system.resourceId) : groupColor(groupOf(i)) }));
  const allies = read("allegiances", actor.getFlag(MODULE_ID, "sheet")?.allegiances).filter((a) => a.name);
  const side = (/** @type {"for"|"against"} */ way, /** @type {string} */ color) => allies.filter((a) => a.side === way && (way === "for" || a.rating > 0)).map((a) => ({ id: a.id, name: a.name, have: a.rating, color: paletteColor(color) }));
  /** @type {Record<Rise, {id: string, name: string, have: number, color: string}[]>} */
  const rises = {
    general: of((i) => i.type === "generalAbility" && !i.system.linkToResource),
    track: of((i) => i.type === "generalAbility" && i.system.linkToResource),
    investigative: of((i) => i.type === "investigativeAbility"),
    ally: [...side("for", "ally"), { id: "new", name: t("NewAlly"), have: 0, color: paletteColor("ally") }],
    enemy: side("against", "enemy"),
  };
  const bought = /** @type {Rise[]} */ (Object.keys(PRICES)).flatMap((kind) => {
    const price = int(rules[PRICES[kind]]);
    if (price < 1 || price > left) return [];
    return rises[kind].map((x) => ({ ...x, key: `${kind}:${x.id}`, step: /** @type {1|-1} */ (kind === "enemy" ? -1 : 1), price, most: kind === "enemy" ? x.have : left, heading: t(`Rises.${kind}`, { n: price }) }));
  });
  const shared = temporaries().filter((e) => e.name && !e.each).map((e) => ({ key: `${TEMPORARY}:${e.id}`, name: e.name, have: int(mine(actor, e.id)?.system.rating), step: /** @type {1} */ (1), price: 0, most: leftOf(e), color: groupColor(e.group), heading: "", temporary: true }));
  return [...bought, ...shared];
}

/**
 * The ability a hero has of a temporary one.
 * @param {any} actor
 * @param {string} id
 */
const mine = (actor, id) => actor.items.find((/** @type {any} */ i) => temporaryOf(i) === id);

/**
 * What a hero may move ranks between: each kind keeps its own.
 * @param {any} actor
 * @returns {import("./advance-board.mjs").Movable[]}
 */
const movable = (actor) =>
  [...actor.items]
    .filter((i) => ["generalAbility", "investigativeAbility"].includes(i.type) && !temporaryOf(i))
    .map((i) => {
      const whichKind = () => {
        if (i.type === "investigativeAbility") return "investigative";
        return i.system.linkToResource ? "track" : "general";
      };
      return ({ id: i.id, name: i.name, color: i.system.linkToResource ? paletteColor(i.system.resourceId) : groupColor(groupOf(i)), rating: int(i.system.rating), kind: whichKind() });
    })
    .sort((a, b) => a.name.localeCompare(b.name));

/**
 * Raises or lowers an ability with its pool; a track's Threshold follows it (threshold.mjs).
 * @param {any} item
 * @param {number} by
 */
function rankBy(item, by) {
  const [pool, max, to] = [int(item.system.pool), int(item.system.max), int(item.system.rating) + by];
  return change(item, { "system.rating": to, "system.pool": by > 0 ? pool + by : Math.min(pool, to), ...(max > 0 && max < to ? { "system.max": to } : {}) });
}

/**
 * @typedef {object} Taken what a hero took
 * @property {import("../rules/undo.mjs").Change[]} changes what it changed on the sheet
 * @property {string[]} made what it added, by uuid
 * @property {{text: string, cost: number}[]} paid each thing paid for with points, and its cost
 * @property {string[]} shared what came off the party's temporary abilities
 * @property {{id: string, n: number}[]} sides the Allegiances that move, and by how many ranks
 */

/**
 * Gives a hero ranks the party shares, one hero after another: of two who ask at once, the second gets what the first left.
 * @param {any} actor
 * @param {string} id the temporary ability's
 * @param {number} asked
 * @returns {Promise<{n: number, changes: import("../rules/undo.mjs").Change[], made: string[]}>} n: 0 where none are left
 */
const shareRanks = (actor, id, asked) =>
  inTurn(partyActor() ?? actor, async () => {
    const entry = temporaries().find((e) => e.id === id);
    const n = entry ? Math.min(asked, leftOf(entry)) : 0;
    if (!entry || !n) return { n: 0, changes: [], made: [] };
    const item = mine(actor, id);
    return { n, changes: item ? await rankBy(item, n) : [], made: item ? [] : await takeTemporary(actor, entry, n) };
  });

/** Takes ranks the party shares, on the GM's client while there is one: it hears of every hero's. */
async function takeShared(/** @type {any} */ actor, /** @type {import("./advance-board.mjs").Line} */ line, /** @type {number} */ asked, /** @type {Taken} */ taken) {
  const id = line.key.slice(TEMPORARY.length + 1);
  const got = await (gmHere() ? askGm("ranks", { actor: actor.uuid, id, n: asked }) : shareRanks(actor, id, asked));
  // no answer: the asking has said why
  if (!got) return;
  if (!got.n) {
    void ui.notifications?.info(t("NoneLeft", { name: line.name }));
    return;
  }
  taken.shared.push(`${line.name} ${line.have} → ${line.have + got.n}`);
  taken.changes.push(...got.changes);
  taken.made.push(...got.made);
}

/**
 * Takes one line of what a hero could.
 * @param {any} actor
 * @param {import("./advance-board.mjs").Line|undefined} line
 * @param {{key: string, n: number, cost: number}} rise
 * @param {Taken} taken
 */
async function takeRise(actor, line, { key, n, cost }, taken) {
  if (!line || !n) return;
  const [kind, id] = key.split(":", 2);
  if (kind === TEMPORARY) {
    await takeShared(actor, line, n, taken);
    return;
  }
  taken.paid.push({ text: `${line.name} ${line.have} → ${line.have + n * line.step}`, cost });
  const item = actor.items.get(id);
  if (item) taken.changes.push(...(await rankBy(item, n)));
  else if (kind === "ally" || kind === "enemy") taken.sides.push({ id, n: n * line.step });
}

/** Moves ranks between a hero's abilities, all for one price. */
async function moveRanks(/** @type {any} */ actor, /** @type {{id: string, by: number}[]} */ changed, /** @type {number} */ cost, /** @type {Taken} */ { paid, changes }) {
  if (!changed.length) return;
  const moves = changed.map(({ id, by }) => ({ item: actor.items.get(id), by }));
  paid.push({ text: moves.map(({ item, by }) => `${item.name} ${int(item.system.rating)} → ${int(item.system.rating) + by}`).join(", "), cost });
  for (const { item, by } of moves) changes.push(...(await rankBy(item, by)));
}

/** The hero's Allegiances once some have moved. */
function alliesAfter(/** @type {any} */ list, /** @type {Taken["sides"]} */ sides) {
  let allies = list;
  for (const { id, n } of sides) {
    const now = read("allegiances", allies).find((a) => a.id === id);
    if (id === "new") allies = add("allegiances", allies, foundry.utils.randomID(), { name: t("NewAllyName"), side: "for", rating: n, pool: n });
    else if (now) allies = update("allegiances", allies, id, { rating: now.rating + n, pool: Math.max(0, now.pool + n) });
  }
  return allies;
}

/** Writes on the hero's sheet what the points went on, and the Allegiances that moved. */
const writeAdvance = (/** @type {any} */ actor, /** @type {Taken} */ { paid, sides, changes }) =>
  inTurn(actor, async () => {
    const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
    const at = `flags.${MODULE_ID}.sheet`;
    const spent = paid.reduce((list, p) => add("advances", list, foundry.utils.randomID(), p), sheet.advances);
    changes.push(...(await change(actor, { ...(sides.length ? { [`${at}.allegiances`]: alliesAfter(sheet.allegiances, sides) } : {}), [`${at}.advances`]: spent })));
  });

/** @param {any} actor the hero */
export async function spendAdvance(actor) {
  const info = (/** @type {string} */ key, /** @type {Record<string, any>} */ data) => {
    void ui.notifications?.info(t(key, data));
  };
  const sheet = actor.getFlag(MODULE_ID, "sheet");
  const { left } = advancement(sheet);
  const lines = linesOf(actor, left);
  const [price, abilities] = [movePrice(), movable(actor)];
  const finished = finishedOf(sheet, int(rulesValues().advancePoints));
  if (!lines.length && price === null) {
    info("TooFew", { n: left });
    return;
  }
  const got = await askRises({ name: actor.name, left, lines, move: price === null ? null : { price, finished, abilities } });
  if (!got) return;
  if (price !== null && got.finished !== finished) await actor.setFlag(MODULE_ID, "sheet", { finished: got.finished });
  const { changed, short } = movedRanks(abilities, got.moves);
  if (short) {
    info("MoveShort", { name: short });
    return;
  }
  if (!got.rises.length && !changed.length) return;
  const total = got.rises.reduce((sum, r) => sum + r.cost, changed.length ? got.moveCost : 0);
  if (total > advancement(actor.getFlag(MODULE_ID, "sheet")).left) {
    info("TooDear", { n: left, cost: total });
    return;
  }
  /** @type {Taken} */
  const taken = { changes: [], made: [], paid: [], shared: [], sides: [] };
  for (const rise of got.rises) await takeRise(actor, lines.find((x) => x.key === rise.key), rise, taken);
  await moveRanks(actor, changed, got.moveCost, taken);
  const { paid, shared, changes, made } = taken;
  if (paid.length) await writeAdvance(actor, taken);
  const said = [
    ...(paid.length ? [t("Did", { name: actor.name, n: total, what: paid.map((p) => p.text).join(", ") })] : []),
    ...(shared.length ? [t("DidShare", { name: actor.name, what: shared.join(", ") })] : []),
  ];
  if (said.length) await tell(actor, said.map((x) => `<p>${esc(x)}</p>`).join(""), { changes, made });
}

export function registerAdvance() {
  onAskGm("ranks", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.actor)));
    const user = game.users?.get(userId);
    return user && actor?.testUserPermission(user, "OWNER") ? shareRanks(actor, String(data.id), Math.max(0, int(data.n))) : Promise.resolve(null);
  });
}
