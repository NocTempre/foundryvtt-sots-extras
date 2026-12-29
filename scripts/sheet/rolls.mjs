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
 * a hero's test is in test-roll.mjs, the other rolls and the parts of its window in
 * the files beside it.
 */
import { MODULE_ID } from "./pack.mjs";
import { roleOf } from "./abilities.mjs";
import { boardAsked } from "./board.mjs";
import { targetsNow } from "./card-store.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { bandNames, bandTo, fight } from "../rules/field.mjs";
import { words } from "../text.mjs";
import { spendInvestigative } from "./spend-board.mjs";
import { rollTest } from "./test-roll.mjs";

export { ask } from "./ask.mjs";
export { levelPicks, thanUsual, usualDifficulty } from "./board-says.mjs";
export { buyDice, hitDamage, rollDamage, rollOf } from "./damage-roll.mjs";
export { post } from "./roll-card.mjs";
export { rollFoeAttack, rollFoeTest } from "./foe-rolls.mjs";
export { isRolling } from "./rolling.mjs";
export { spendInvestigative, usePoints } from "./spend-board.mjs";
export { alertOf } from "./test-facts.mjs";
export { rollTest } from "./test-roll.mjs";

const t = words("Roll");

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
