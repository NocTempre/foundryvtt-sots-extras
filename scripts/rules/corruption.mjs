/**
 * Corruption in play. Every point spent must be addressed: a card offers the
 * sorcerer the two ways, inward (a Health test whose Difficulty grows with
 * the points) or outward (allies nearby test Morale, and lose some on a
 * failure). Spent on damage, each point also adds a die and a bonus
 * (rolls.mjs). Off while the Corruption values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { rulesValues } from "./rules.mjs";
import { rollTest } from "../sheet/rolls.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Corruption.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/** The values addressing Corruption reads; null while any is unset. */
function values() {
  const r = rulesValues();
  const keys = ["internalBase", "internalStep", "externalBase", "externalLoss"];
  return keys.every((k) => k in r) ? r : null;
}

/** @param {any} item */
export const isCorruption = (item) => roleOf(item, MODULE_ID).corruption;

/**
 * A hero's track ability.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
const trackItem = (actor, track) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);

/** Tests whose failure costs a track, by ability uuid, until their card is posted. */
const losses = new Map();

/**
 * Posts the choice that spending Corruption calls for.
 * @param {any} actor the sorcerer
 * @param {number} n points spent
 */
export async function addressCorruption(actor, n) {
  const r = values();
  if (!r || n < 1) return;
  const inward = r.internalBase + r.internalStep * n;
  const outward = r.externalBase + n;
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-corruption-card"><p>${esc(t("Spent", { name: actor.name, n }))}</p>
<button type="button" data-sots-corruption="inward" data-difficulty="${inward}">${esc(t("Inward", { n: inward }))}</button>
<button type="button" data-sots-corruption="outward" data-difficulty="${outward}" data-loss="${r.externalLoss}">${esc(t("Outward", { n: outward, loss: r.externalLoss }))}</button></div>`,
    flags: { [MODULE_ID]: { corruption: { actor: actor.uuid, n } } },
  }));
}

/**
 * The hero a user tests with: their own character, else the token they control.
 * @returns {any}
 */
export function myHero() {
  const own = /** @type {any} */ (game.user)?.character;
  if (own) return own;
  const token = /** @type {any} */ (globalThis).canvas?.tokens?.controlled?.[0];
  return token?.actor?.isOwner ? token.actor : null;
}

/** @param {MouseEvent} event */
function onClick(event) {
  const target = /** @type {HTMLElement} */ (event.target);
  const choice = target?.closest?.("[data-sots-corruption]");
  if (choice instanceof HTMLButtonElement && !choice.disabled) {
    const id = choice.closest("[data-message-id]")?.getAttribute("data-message-id");
    const message = /** @type {any} */ (id ? game.messages?.get(id) : null);
    const flag = message?.getFlag(MODULE_ID, "corruption");
    const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
    if (!actor?.isOwner || flag.chose) return;
    const difficulty = Number(choice.dataset.difficulty);
    if (choice.dataset.sotsCorruption === "inward") {
      void message.setFlag(MODULE_ID, "corruption", { ...flag, chose: "inward" });
      const health = trackItem(actor, "health");
      if (health) void rollTest(health, { difficulty });
    } else {
      void message.setFlag(MODULE_ID, "corruption", { ...flag, chose: "outward" });
      void foundry.documents.ChatMessage.create(/** @type {any} */ ({
        speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
        content: `<div class="sots-extras sots-corruption-card"><p>${esc(t("Allies", { name: actor.name }))}</p><button type="button" data-sots-ally-test="${difficulty}" data-loss="${Number(choice.dataset.loss)}">${esc(t("AllyTest", { n: difficulty, loss: Number(choice.dataset.loss) }))}</button></div>`,
      }));
    }
    return;
  }
  const ally = target?.closest?.("[data-sots-ally-test]");
  if (ally instanceof HTMLButtonElement) {
    const hero = myHero();
    const morale = trackItem(hero, "morale");
    if (!morale) {
      ui.notifications?.warn(t("NoHero"));
      return;
    }
    losses.set(morale.uuid, { n: Number(ally.dataset.loss) });
    void rollTest(morale, { difficulty: Number(ally.dataset.sotsAllyTest) });
  }
}

/**
 * A test that costs a track on failure: once its card is posted with a
 * result, a failure takes the loss.
 * @param {any} message
 */
async function onTest(message) {
  const uuid = String(message.system?.abilityUuid ?? "");
  const loss = losses.get(uuid);
  if (!loss || !message.rolls?.length) return;
  losses.delete(uuid);
  const base = message.system?.difficulty?.base;
  const item = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  if (typeof base !== "number" || !item || Number(message.rolls[0].total) >= base) return;
  await item.update({ "system.pool": Number(item.system.pool ?? 0) - loss.n });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.parent }),
    content: `<div class="sots-extras sots-corruption-card"><p>${esc(t("Lost", { name: item.parent?.name ?? "", n: loss.n, track: item.name }))}</p></div>`,
  }));
}

export function registerCorruption() {
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id && message.type === "abilityTest") void onTest(message);
  });
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    // once the sorcerer has chosen, the choice stays and the other way closes
    const chose = message.getFlag(MODULE_ID, "corruption")?.chose;
    if (chose) for (const b of html.querySelectorAll("[data-sots-corruption]")) /** @type {HTMLButtonElement} */ (b).disabled = true;
  });
  Hooks.once("ready", () => document.body.addEventListener("click", onClick));
}
