/**
 * The optional rules, each a switch that is off until the GM turns it on in
 * their one window (options-app.mjs), opened from the module settings. The books': a maneuver resisted by a test, General
 * points added once the die is seen, a villain hard to hurt while the
 * Mooks stand, heroes who cannot hurt Health, and heroes without Corruption. The
 * online articles': a best thing in life rolls a die again, an attack's points
 * raise the lowest damage die, no test on entering a band, healing oneself as
 * well as others, more Refresh tokens a foe, more dice for heroes and named
 * foes, and Warfare and Sway in Sorcery's place.
 */
import { HOUSE_ABILITIES } from "./option-items.mjs";
import { payersOf, wealthRow } from "./wealth-test.mjs";
import { change, paidMore } from "./undo.mjs";
import { wealthLeft } from "./spending.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey, limitRoles, storedRole } from "../sheet/abilities.mjs";
import { withTerm } from "../sheet/best-thing.mjs";
import { boardHead, pointsRow } from "../sheet/board-parts.mjs";
import { groupOf } from "../sheet/ability-groups.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { redrawCards } from "../chat.mjs";

/** @typedef {"maneuverTest"|"pointsAfter"|"mooksGuard"|"noMelee"|"lowMagic"|"firearms"|"ancestries"|"sanctum"|"moreDice"|"ownProfessions"|"divineMagic"|"noSorcery"|"sightSpheres"|"dangerSense"|"otherTalents"|"bestReroll"|"raiseLowest"|"noBandTest"|"healSame"|"moreTokens"|"roadWealth"|"rareGoods"} Option */
/** @typedef {{key: string, book: string, article?: string, options: Option[]}} From where rules come from: the book or the site an import is noted under, and the article there */

/** Every optional rule, under the book or the online article that brings it. */
export const FROM = /** @type {From[]} */ ([
  { key: "core", book: "core", options: ["maneuverTest", "pointsAfter", "mooksGuard", "noMelee", "lowMagic", "firearms"] },
  { key: "ancestries", book: "web-pelgrane", article: "article29", options: ["ancestries"] },
  { key: "sanctum", book: "web-pelgrane", article: "article30", options: ["sanctum"] },
  { key: "bigger", book: "web-pelgrane", article: "article32", options: ["moreDice"] },
  { key: "fantasy", book: "web-pelgrane", article: "article31", options: ["ownProfessions", "divineMagic", "noSorcery", "sightSpheres", "dangerSense", "otherTalents", "bestReroll", "raiseLowest", "noBandTest", "healSame", "moreTokens", "roadWealth", "rareGoods"] },
]);
/**
 * The journal an article came in as.
 * @param {From} from
 */
export const journalOf = ({ book, article }) => (article ? game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${book}.${article}`) : null);
/** Called with a switch's key once it is turned, on every seat. */
export const OPTION_HOOK = `${MODULE_ID}.option`;

const t = words("Options");

/** Whether the GM has turned an optional rule on. */
export const optionOn = (/** @type {Option} */ key) => Boolean(game.settings?.get(MODULE_ID, /** @type {any} */ (key)));

/**
 * What a hero may do with an ability under the optional rules; a foe keeps all of its own.
 * @param {any} item
 * @param {import("../sheet/layout.mjs").Role} role
 */
const limited = (item, role) => (item?.parent?.type !== "pc" ? role : { ...role, hurts: optionOn("noMelee") ? role.hurts.filter((k) => k !== "health") : role.hurts, corruption: role.corruption && !optionOn("lowMagic") });

/**
 * Whether an optional rule takes an ability off a hero's sheet: a General one that only hurts Health, Sorcery, or Corruption.
 * It stays on the hero, and is back when the rule is turned off.
 * @param {any} item
 */
export function outOfPlay(item) {
  if (item?.parent?.type !== "pc") return false;
  const role = storedRole(item, MODULE_ID);
  if (!optionOn("divineMagic") && HOUSE_ABILITIES.includes(abilityKey(item, MODULE_ID))) return true;
  if (optionOn("noSorcery") && abilityKey(item, MODULE_ID) === "sorcery") return true;
  return (optionOn("noMelee") && item.type === "generalAbility" && role.hurts.length > 0 && role.hurts.every((k) => k === "health")) || (optionOn("lowMagic") && role.corruption);
}

/** The most a foe's two tracks hold: 1 for those a single hit fells. */
const most = (/** @type {any} */ actor) => Math.max(...["health", "morale"].map((k) => int(actor?.system?.resources?.[k]?.max)));

/** Whether a foe is one a single hit fells. */
export const isMook = (/** @type {any} */ actor) => actor?.type === "npc" && most(actor) === 1;

/**
 * Whether Mooks still stand between the heroes and this foe: one the GM marked
 * on its sheet as the villain they guard (core p. 154), and no other.
 * @param {any} actor
 */
export function guarded(actor) {
  if (!optionOn("mooksGuard") || actor?.type !== "npc" || !actor.getFlag(MODULE_ID, "foe")?.villain) return false;
  const people = /** @type {any[]} */ (/** @type {any} */ (game).combat?.combatants?.contents ?? []);
  return people.some((c) => c.actor === actor) && people.some((c) => !c.isDefeated && isMook(c.actor));
}

/** @type {Map<string, Promise<void>>} the tests whose roller is asked what they add, by message */
const asking = new Map();

/** Whether a test's roller is still being asked what they add. */
export const settling = (/** @type {string} */ id) => asking.has(id);

/**
 * Resolves once a test stands as rolled: at once, or when its roller has said
 * what they add to a die they have seen. Asked once, however many wait on it.
 * @param {any} message a test this user rolled
 * @returns {Promise<void>}
 */
export function settled(message) {
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")));
  if (message.type !== "abilityTest" || !message.isAuthor || !optionOn("pointsAfter") || ability?.type !== "generalAbility" || !ability.isOwner || (int(ability.system.pool) < 1 && !wealthRow(ability)) || message.getFlag(MODULE_ID, "added") !== undefined) return Promise.resolve();
  let wait = asking.get(message.id);
  if (!wait) {
    wait = addPoints(message, ability).finally(() => asking.delete(message.id));
    asking.set(message.id, wait);
  }
  return wait;
}

/**
 * @param {any} message
 * @param {any} ability
 */
async function addPoints(message, ability) {
  const pool = int(ability.system.pool);
  const { base, hidden } = message.system.difficulty ?? {};
  const roll = message.rolls[0];
  // another try at a failed test spends more than the one before it
  const least = Math.min(pool, int(message.getFlag(MODULE_ID, "retry")?.least));
  const said = typeof base === "number" && !(hidden && !game.user?.isGM) ? t("RolledAgainst", { n: roll.total, base }) : t("Rolled", { n: roll.total });
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("AddTitle", { name: ability.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-add-dialog"],
    content: `${boardHead({ name: ability.name, who: ability.parent?.name ?? "", category: groupOf(ability) })}<p>${esc(said)}</p>${pointsRow({ name: "n", label: t("Add", { pool }), value: least, min: least, max: pool, category: groupOf(ability) })}${wealthRow(ability)}`,
    ok: { label: t("AddOk"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => ({ n: button.form.elements.n.value, wealth: button.form.elements.wealth?.value }) },
    rejectClose: false,
  }));
  const { spend: n, own, wealth, row } = payersOf(ability, got?.wealth, got?.n, { pool, least });
  const hero = ability.parent;
  const paid = [
    ...(own ? await change(ability, { "system.pool": pool - own }) : []),
    ...(wealth ? await change(hero, { [`flags.${MODULE_ID}.sheet.wealth`]: wealthLeft(hero) - wealth }) : []),
  ];
  // the card names what Wealth paid; a best thing in life may have changed the roll while this was asked
  const how = message.getFlag(MODULE_ID, "how");
  await message.update({
    [`flags.${MODULE_ID}.added`]: n,
    ...(row ? { [`flags.${MODULE_ID}.how`]: { ...how, line: how?.line ?? row.text, rows: [...(how?.rows ?? []), row] } } : {}),
    ...(n ? { "rolls": [withTerm(message.rolls[0], n)], "system.spend": int(message.system.spend) + n, ...paidMore(message, paid) } : {}),
  });
}

export function registerOptions() {
  limitRoles(limited);
  Hooks.once("init", () => {
    for (const key of FROM.flatMap((f) => f.options)) {
      game.settings?.register(MODULE_ID, /** @type {any} */ (key), /** @type {any} */ ({
        name: `SOTS-EXTRAS.Options.${key}.Name`,
        scope: "world",
        // turned in the window of the optional rules (options-app.mjs)
        config: false,
        type: Boolean,
        default: false,
        // the cards in the log offer what the rule now says
        onChange: () => {
          Hooks.callAll(/** @type {any} */ (OPTION_HOOK), key);
          redrawCards();
          // and the open sheets, and the walk through making a hero, show the abilities it leaves; a foe's, the villain's mark
          for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (["pc", "npc", "party"].includes((app.document ?? app.hero)?.type)) void app.render();
        },
      }));
    }
  });
  // a test the GM rolled for its asker, who adds to it now
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ changes, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (changes.rolls && userId !== game.user?.id) void settled(message);
  });
}
