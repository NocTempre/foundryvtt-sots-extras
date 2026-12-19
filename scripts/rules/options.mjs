/**
 * The books' optional rules, each a switch in Foundry's own module settings
 * and off until the GM turns it on: a maneuver resisted by a test, General
 * points added once the die is seen, and foes hard to hurt while their Mooks
 * stand.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

/** @typedef {"maneuverTest"|"pointsAfter"|"mooksGuard"} Option */
const OPTIONS = /** @type {Option[]} */ (["maneuverTest", "pointsAfter", "mooksGuard"]);

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Options.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/** Whether the GM has turned an optional rule on. */
export const optionOn = (/** @type {Option} */ key) => /** @type {unknown} */ (game.settings?.get(MODULE_ID, /** @type {any} */ (key))) === true;

/** The most a foe's two tracks hold: 1 for those a single hit fells. */
const most = (/** @type {any} */ actor) => Math.max(...["health", "morale"].map((k) => num(actor?.system?.resources?.[k]?.max)));

/** Whether a foe is one a single hit fells. */
export const isMook = (/** @type {any} */ actor) => actor?.type === "npc" && most(actor) === 1;

/**
 * Whether Mooks still stand between the heroes and this foe.
 * @param {any} actor
 */
export function guarded(actor) {
  if (!optionOn("mooksGuard") || actor?.type !== "npc" || isMook(actor)) return false;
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
  if (message.type !== "abilityTest" || !message.isAuthor || !optionOn("pointsAfter") || ability?.type !== "generalAbility" || !ability.isOwner || num(ability.system.pool) < 1 || message.getFlag(MODULE_ID, "added") !== undefined) return Promise.resolve();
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
  const pool = num(ability.system.pool);
  const { base, hidden } = message.system.difficulty ?? {};
  const roll = message.rolls[0];
  // another try at a failed test spends more than the one before it
  const least = Math.min(pool, num(message.getFlag(MODULE_ID, "retry")?.least));
  const said = typeof base === "number" && !(hidden && !game.user?.isGM) ? t("RolledAgainst", { n: roll.total, base }) : t("Rolled", { n: roll.total });
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("AddTitle", { name: ability.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-add-dialog"],
    content: `<p>${esc(said)}</p><div class="form-group"><label>${esc(t("Add", { pool }))}</label><input type="number" name="n" min="${least}" max="${pool}" step="1" value="${least}" autofocus></div>`,
    ok: { label: t("AddOk"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  }));
  const n = Math.max(least, Math.min(pool, num(got)));
  if (n) await ability.update({ "system.pool": pool - n });
  const { OperatorTerm, NumericTerm } = foundry.dice.terms;
  const terms = /** @type {any[]} */ ([new OperatorTerm({ operator: "+" }), new NumericTerm({ number: n })]);
  for (const term of terms) term._evaluated = true;
  await message.update({
    [`flags.${MODULE_ID}.added`]: n,
    ...(n ? { rolls: [foundry.dice.Roll.fromTerms([...roll.terms, ...terms])], "system.spend": num(message.system.spend) + n } : {}),
  });
}

export function registerOptions() {
  Hooks.once("init", () => {
    for (const key of OPTIONS) {
      game.settings?.register(MODULE_ID, /** @type {any} */ (key), /** @type {any} */ ({
        name: `SOTS-EXTRAS.Options.${key}.Name`,
        hint: `SOTS-EXTRAS.Options.${key}.Hint`,
        scope: "world",
        config: true,
        type: Boolean,
        default: false,
        // the cards in the log offer what the rule now says
        onChange: () => {
          for (const message of /** @type {any[]} */ (game.messages?.contents ?? []).slice(-20)) if (message.getFlag(MODULE_ID, "card")) void /** @type {any} */ (ui).chat?.updateMessage(message);
        },
      }));
    }
  });
  // a test the GM rolled for its asker, who adds to it now
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ change, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (change.rolls && userId !== game.user?.id) void settled(message);
  });
}
