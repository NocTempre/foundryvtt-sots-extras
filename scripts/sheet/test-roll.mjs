/** A hero's test of a General ability: asked for, paid and rolled. */
import { words } from "../text.mjs";
import { pendAttack } from "./card-store.mjs";
import { attackMade, howMade, dieWay, pickedOn, payTest, meetsNow } from "./test-pay.mjs";
import { pendHow } from "./how.mjs";
import { tryWithBest, addBest } from "./best-thing.mjs";
import { readyForRound } from "../rules/round-boost.mjs";
import { pendRetry } from "../rules/retry-note.mjs";
import { pendTold, toldOf } from "./told.mjs";
import { pendDice, diceFor } from "../rules/twice.mjs";
import { MODULE_ID } from "./pack.mjs";
import { wealthLeft } from "../rules/wealth-ask.mjs";
import { hallAsked, hallPays, hallWill } from "../rules/sanctum.mjs";
import { pendPaid, poolPaid, willBe } from "../rules/undo.mjs";
import { testSavers, testTitle, testBoard, otherWays } from "./test-board.mjs";
import { followAny, roleFor } from "./any-ability.mjs";
import { ask } from "./ask.mjs";
import { save } from "./board-save.mjs";
import { healWith } from "../rules/healing.mjs";
import { askForHelp } from "../rules/assist.mjs";
import { whole } from "../numbers.mjs";
import { testFacts, poolNow, waitsForLeave } from "./test-facts.mjs";
import { followLeave } from "./leave.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { payersOf, testPaid } from "../rules/wealth-test.mjs";
import { plan, boardAsked } from "./board.mjs";
import { shoot } from "../rules/loading.mjs";
import { isRolling, whileRolling } from "./rolling.mjs";
import { giveBack, hasCard } from "./unmade.mjs";
import { noTarget } from "./board-says.mjs";
import { isPastLast } from "../rules/hero-bands.mjs";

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
    tryWithBest(actor, item.uuid, String(got.best), ready);
  } else if (got.best) addBest(actor, item.uuid, got.best);
  // a test something else waits on has done what its failure does: only a plain one is tried again
  const again = !at.combat && !at.linked && item.type === "generalAbility" && at.options.difficulty === undefined && !at.options.help;
  pendRetry(item.uuid, again ? { typed: met.base, least: at.least } : null);
  pendTold(item.uuid, toldOf(got));
  await pendDice(item.uuid, diceFor(actor, dieWay(at, got)));
  // what the ability paid itself, and what Wealth paid for it
  if (paying.own) paid.paid.push(...poolPaid(item, paying.own));
  if (paying.wealth) paid.paid.push(...willBe(actor, `flags.${MODULE_ID}.sheet.wealth`, wealthLeft(actor) - paying.wealth));
  if (hall && fromHall) paid.paid.push(...hallWill(hall, fromHall));
  pendPaid(item.uuid, { changes: paid.paid, made: paid.made, ended: paid.ended });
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
    if (at.leave) followLeave(form);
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
  if (!options.board) return rollWith(at, answer.got);
  // a second window of the same ability waits for the first one's points
  return !isRolling(item) && whileRolling(item, () => rollWith(at, answer.got));
}

/**
 * Pays for a test and rolls it.
 * @param {import("./test-facts.mjs").Facts} at
 * @param {import("./test-pay.mjs").Got} got
 * @returns {Promise<boolean>}
 */
async function rollWith(at, got) {
  const { item, options } = at;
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
  // what the window took before the roll, as against what the roll is paid with
  const took = { changes: [...paid.paid], made: [...paid.made], ended: [...paid.ended] };
  await pendTest(at, { got, pick, paid, met, ready }, { paying, fromHall });
  if (!(await testPaid(item, paying, (as) => hasCard(item.uuid, () => as.system.testAbility(paying.spend, undefined, met.sent))))) {
    await giveBack(item, took);
    return false;
  }
  await hallPays(item.parent, at.hall, fromHall);
  if (ready) await readyForRound(item.parent);
  // the points set for this roll are spent
  await plan(item, 0);
  // a weapon that reloads is empty once it is shot
  if (pick.weapon) await shoot(pick.weapon);
  return true;
}

/**
 * A test of an ability: rolled at once, or from the window a right click opens.
 * An attack with nobody to meet, and a test that waits for the GM's leave, open it on either click.
 * @param {any} item a General ability
 * @param {import("./test-facts.mjs").TestOptions} [options]
 * @returns {Promise<boolean>} whether it was rolled, or will be once the others have answered
 */
export async function rollTest(item, options = {}) {
  const asBoard = options.board ?? boardAsked();
  if (isRolling(item)) return false;
  // a GM may have set the system to forbid a test without a rank: said before anything is asked or paid
  if (item.system.getZeroRatedRules?.("test")?.needsRating) {
    void ui.notifications?.warn(game.i18n?.format("investigator.NeedsARatingToTest", { AbilityName: item.name }) ?? "", { console: false });
    return false;
  }
  const missing = typeof options.difficulty !== "number" && roleFor(item, options.any).hurts.length > 0 && noTarget();
  const out = !item.system.linkToResource && isPastLast(item.parent);
  if (asBoard || missing || out || waitsForLeave(item, options)) return testWith(item, { ...options, board: true, missing, out });
  return whileRolling(item, () => testWith(item, { ...options, board: false }));
}
