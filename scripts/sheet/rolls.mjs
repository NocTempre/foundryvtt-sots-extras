/**
 * Rolls from the hero and foe sheets: a click rolls with every number as it is
 * filled in, a right click opens the window where the roller types over any of
 * them (board.mjs), and the system's own test and spend post the result. Damage and attack
 * cards name the roller's targets, and damage can be applied (cards.mjs).
 *
 * - A General test: points to spend and a Difficulty (the system's default
 *   Difficulty setting prefilled, a GUMSHOE SRD value); the system's
 *   `testAbility` rolls 1d6 plus the spend and posts its card.
 * - An investigative spend: the system's `spendAbility` posts it.
 * - A damage roll: dice and a modifier, both typed, posted as a plain roll.
 * - A foe's attack: 1d6 plus the bonus its sheet holds, posted as a plain roll.
 *
 * With the rules values imported (rules/rules.mjs), a combat test also offers
 * Investigative points as bonuses, and a hit's damage roll comes prefilled:
 * the spend as the die's floor, a critical's die. Whatever the module works
 * out, a typed modifier adds to it. Once rolled the roll stands: only a best
 * thing in life still adds to it, on its card (best-thing.mjs).
 *
 * This file is the way in to all of them, for the sheets and everyone else:
 * a hero's test is here, the other rolls and the parts of its window are in
 * the files beside it.
 */
import { pendTold, toldOf } from "./told.mjs";
import { hallAsked, hallPays } from "../rules/sanctum.mjs";
import { payersOf, testPaid } from "../rules/wealth-test.mjs";
import { wealthLeft } from "../rules/spending.mjs";
import { MODULE_ID } from "./pack.mjs";
import { roleOf } from "./abilities.mjs";
import { boardAsked, plan } from "./board.mjs";
import { pendAttack, targetsNow } from "./card-store.mjs";
import { pendHow } from "./how.mjs";
import { save } from "./board-save.mjs";
import { addBest, tryWithBest } from "./best-thing.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { isPastLast } from "../rules/band-watch.mjs";
import { pendRetry } from "../rules/retry-note.mjs";
import { pendPaid } from "../rules/undo.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { diceFor, pendDice } from "../rules/twice.mjs";
import { readyForRound } from "../rules/round-boost.mjs";
import { bandNames, bandTo, fight } from "../rules/field.mjs";
import { shoot } from "../rules/loading.mjs";
import { askForHelp } from "../rules/assist.mjs";
import { healWith } from "../rules/healing.mjs";
import { words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { followAny, roleFor } from "./any-ability.mjs";
import { ask } from "./ask.mjs";
import { noTarget } from "./board-says.mjs";
import { isRolling, whileRolling } from "./rolling.mjs";
import { spendInvestigative } from "./spend-board.mjs";
import { otherWays, testBoard, testSavers, testTitle } from "./test-board.mjs";
import { poolNow, testFacts } from "./test-facts.mjs";
import { attackMade, dieWay, howMade, meetsNow, payTest, pickedOn } from "./test-pay.mjs";

export { ask } from "./ask.mjs";
export { levelPicks, thanUsual, usualDifficulty } from "./board-says.mjs";
export { buyDice, hitDamage, post, rollDamage, rollOf } from "./damage-roll.mjs";
export { rollFoeAttack, rollFoeTest } from "./foe-rolls.mjs";
export { isRolling } from "./rolling.mjs";
export { spendInvestigative, usePoints } from "./spend-board.mjs";
export { alertOf } from "./test-facts.mjs";

const t = words("Roll");
const how = words("How");
const board = words("Board");

/**
 * Hands the card what the test was made of: how it was worked out, a best thing in life, and the points it took.
 * @param {import("./test-facts.mjs").Facts} at
 * @param {import("./test-pay.mjs").Made} made
 * @param {{paying: ReturnType<typeof payersOf>, fromHall: number}} by who pays for the die
 */
async function pendTest(at, made, { paying, fromHall }) {
  const { item, actor, hall } = at;
  const { got, paid, met, ready } = made;
  if (at.combat) pendAttack(item.uuid, attackMade(at, made));
  // the points of the die, each named for who paid it
  const dice = [...(paying.row ? [paying.row] : []), ...(paying.own ? [{ text: how("Die", { n: paying.own, name: item.name }), uuid: item.uuid }] : []), ...(hall && fromHall ? [{ text: how("Die", { n: fromHall, name: hall.name }) }] : [])];
  pendHow(item.uuid, howMade(at, made, { row: paying.row, dice }));
  if (at.tries.some((e) => e.id === got.best)) {
    await tryWithBest(actor, item.uuid, String(got.best), ready);
    if (ready) await readyForRound(actor);
  } else if (got.best) addBest(actor, item.uuid, got.best);
  // a test something else waits on has done what its failure does: only a plain one is tried again
  const again = !at.combat && !at.linked && item.type === "generalAbility" && at.options.difficulty === undefined && !at.options.help;
  pendRetry(item.uuid, again ? { typed: met.base, least: at.least } : null);
  pendTold(item.uuid, toldOf(got));
  await pendDice(item.uuid, diceFor(actor, dieWay(at, got)));
  // what the ability paid itself, and what Wealth paid for it
  if (paying.own) paid.paid.push({ uuid: String(item.uuid), path: "system.pool", was: Number(item.system.pool), now: Number(item.system.pool) - paying.own });
  if (paying.wealth) paid.paid.push({ uuid: String(actor.uuid), path: `flags.${MODULE_ID}.sheet.wealth`, was: wealthLeft(actor), now: wealthLeft(actor) - paying.wealth });
  paid.paid.push(...(await hallPays(actor, hall, fromHall)));
  pendPaid(item.uuid, paid.paid, paid.made, paid.ended);
}

/**
 * Asks what a test is made with; null once the window was closed, or left another way.
 * @param {import("./test-facts.mjs").Facts} at
 * @returns {Promise<{got: import("./test-pay.mjs").Got}|{done: boolean}>} the answers, or whether it is rolled some other way
 */
async function askTest(at) {
  const { item, options } = at;
  const { any } = options;
  const savers = (/** @type {Record<string, any>} */ now) => testSavers(at, now);
  const follow = (/** @type {HTMLFormElement} */ form) => {
    if (any) followAny(form, any);
  };
  const got = await ask(testTitle(at), testBoard(at), board("RollOnce"), otherWays(at), { board: options.board, typed: { ...options.typed, ...options.spell }, menu: options.menu, savers, follow });
  if (!got) return { done: false };
  if (got.save) {
    await save(at.actor, savers(got));
    return { done: false };
  }
  if (got.heal) {
    await healWith(item);
    return { done: false };
  }
  if (got.others) {
    await askForHelp(item, whole(got.difficulty));
    return { done: true };
  }
  return { got };
}

/**
 * @param {any} item
 * @param {import("./test-facts.mjs").TestOptions} options
 * @returns {Promise<boolean>}
 */
async function testWith(item, options) {
  const at = testFacts(item, options);
  const answer = await askTest(at);
  if ("done" in answer) return answer.done;
  const { got } = answer;
  // no attack by Sorcery without a rank of Corruption, or something that stands for it (core p. 70)
  if (at.combat && at.key === "sorcery" && !at.gives && typeof at.rules.unratedDamage === "number") {
    void ui.notifications?.warn(t("NoSorcery", { name: item.parent.name }), { console: false });
    return false;
  }
  // what asked for the test may have its answer from another window by now
  if (options.answered?.()) {
    void ui.notifications?.info(t("Answered"), { console: false });
    return false;
  }
  const pick = pickedOn(at, got);
  // the points may have gone while the window was open
  const pool = poolNow(item);
  const paying = optionOn("pointsAfter") ? { spend: 0, own: 0, wealth: 0, row: null } : payersOf(item, got.wealth, got.spend, { pool, least: at.least });
  if (paying.own > pool) {
    void ui.notifications?.warn(t("Fewer", { name: item.name }), { console: false });
    return false;
  }
  const fromHall = hallAsked(at.hall, got.sanctum);
  paying.spend += fromHall;
  const paid = await payTest(at, pick, got);
  const met = meetsNow(at, pick, got, paid);
  const ready = at.combat && at.tries.some((e) => e.id === got.best);
  await pendTest(at, { got, pick, paid, met, ready }, { paying, fromHall });
  await testPaid(item, paying, () => item.system.testAbility(paying.spend, [], met.sent));
  // the points set for this roll are spent
  await plan(item, 0);
  // a weapon that reloads is empty once it is shot
  if (pick.weapon) await shoot(pick.weapon);
  return true;
}

/**
 * A test of an ability: rolled at once, or from the window a right click opens.
 * An attack with nobody to meet opens it on either click.
 * @param {any} item a General ability
 * @param {import("./test-facts.mjs").TestOptions} [options]
 * @returns {Promise<boolean>} whether it was rolled, or will be once the others have answered
 */
export async function rollTest(item, options = {}) {
  const asBoard = options.board ?? boardAsked();
  if (isRolling(item)) return false;
  const missing = typeof options.difficulty !== "number" && roleFor(item, options.any).hurts.length > 0 && noTarget();
  const out = !item.system.linkToResource && isPastLast(item.parent);
  if (asBoard || missing || out) return testWith(item, { ...options, board: true, missing, out });
  return whileRolling(item, () => testWith(item, { ...options, board: false }));
}

/**
 * A window for any of a hero's abilities of one kind: the Investigative spend,
 * or the General test, which in a fight may be the attack. The abilities made
 * for attacks have buttons of their own there, so it offers them for a test alone.
 * @param {any} actor
 * @param {"investigativeAbility"|"generalAbility"} kind
 * @param {string} [id] the ability it opens with; else the first with points left
 * @param {boolean} [attack]
 */
export async function useAny(actor, kind, id = "", attack = Boolean(fight())) {
  const general = kind === "generalAbility";
  /** @type {any[]} */
  const items = actor.items.filter((/** @type {any} */ i) => i.type === kind && !i.system.linkToResource && !(general && attack && roleOf(i, MODULE_ID).hurts.length));
  items.sort((a, b) => String(a.name).localeCompare(String(b.name), game.i18n?.lang));
  const item = items.find((i) => i.id === id) ?? items.find((i) => Number(i.system.pool) > 0) ?? items[0];
  if (!item) return;
  /** @type {import("./any-ability.mjs").Any} */
  const any = { items, ...(general ? { attack } : {}), open: (next, as) => {
    void useAny(actor, kind, next, as);
  } };
  if (general) await rollTest(item, { board: true, any });
  else await spendInvestigative(item, { board: true, any });
}

/**
 * Picks a pocket: a test that takes no action, once a round (core p. 38). A second one in the round opens the window, which says so.
 * @param {any} item
 * @param {string} name the Talent's
 */
export async function pickPocket(item, name) {
  const { pocketTest, pocketSeen, pocketRange } = rulesValues();
  const now = fight()?.started ? `${fight().id}:${fight().round}` : "";
  const again = now !== "" && item.getFlag(MODULE_ID, "pocketAt") === now;
  // whoever is aimed at, where the maps say they stand
  const aim = targetsNow().at(0);
  const at = aim ? bandTo(item.parent, /** @type {any} */ (foundry.utils.fromUuidSync(aim.uuid))?.actor) : 0;
  const far = aim && typeof pocketRange === "number" && at > pocketRange ? t("Pocket.Far", { target: aim.name, name, range: bandNames()[at - 1] ?? "" }) : "";
  const pocketHint = () => {
    if (again) return t("Pocket.Again", { name });
    return far ? "" : t("Pocket.Hint", { name });
  };
  const rolled = await rollTest(item, {
    board: again || Boolean(far) || boardAsked(),
    ...(typeof pocketTest === "number" ? { difficulty: pocketTest } : {}),
    on: {
      label: name,
      rows: [],
      ...(typeof pocketSeen === "number" ? { offers: { seen: { label: t("Pocket.Seen"), entries: [{ id: "seen", name: t("Pocket.Notice"), n: -pocketSeen }] } } } : {}),
      says: [pocketHint(), far].filter(Boolean).join(" "),
    },
  });
  if (rolled && now) await item.setFlag(MODULE_ID, "pocketAt", now);
}

/**
 * Hides a weapon on oneself: a Stealth test whose Difficulty the book leaves to the GM (core p. 132), so its window opens every time.
 * @param {any} item the hero's Stealth
 * @param {any} weapon
 */
export const hideWeapon = (item, weapon) =>
  rollTest(item, { board: true, typed: { difficulty: "" }, on: { label: "", rows: [], what: { text: t("Hide", { name: weapon.name }), uuid: String(weapon.uuid) }, says: t("HideHint") } });
