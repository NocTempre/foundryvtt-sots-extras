/**
 * Others in on a hero's test. Going along: each pays a point of the ability
 * so one test serves them all, and each who cannot pay makes it harder.
 * Helping: an ally adds points of their own, all but one of them counted. The
 * one who leads asks from the roll window, which posts a card; each player
 * answers on it for their own hero, and pays themself; the leader then rolls
 * with what came of it. Offered once the rules say what one who cannot pay adds.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { rollTest } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { myHero } from "./corruption.mjs";
import { rulesValues } from "./rules.mjs";

/** @typedef {{name: string, how: "along"|"cannot"|"help", n: number}} Answer */
/** @typedef {{leader: string, name: string, item: string, key: string, ability: string, difficulty: number, answers: Record<string, Answer>, rolled?: boolean}} Call */

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Assist.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * Whether a hero may ask the others in on a test.
 * @param {any} actor
 */
export const mayAsk = (actor) => int(rulesValues().piggyback) > 0 && actor?.type === "pc" && /** @type {any[]} */ (game.actors?.contents ?? []).some((a) => a.type === "pc" && a.id !== actor.id && a.hasPlayerOwner);

/**
 * What the answers do to the test.
 * @param {Call} call
 */
const sum = (call) => {
  const all = Object.values(call.answers ?? {});
  return { bonus: all.reduce((n, a) => n + (a.how === "help" ? Math.max(0, a.n - 1) : 0), 0), raise: all.filter((a) => a.how === "cannot").length * int(rulesValues().piggyback) };
};

/** @param {Call} call */
function content(call) {
  const says = Object.values(call.answers ?? {}).map((a) => `<li>${esc(t(`Said.${a.how}`, { name: a.name, n: a.n, add: Math.max(0, a.n - 1), raise: int(rulesValues().piggyback) }))}</li>`).join("");
  const open = call.rolled ? "" : `<button type="button" data-sots-assist="along">${esc(t("Along"))}</button>
<div class="sots-assist-help"><input type="number" min="2" step="1" value="2" aria-label="${esc(t("Points"))}"><button type="button" data-sots-assist="help">${esc(t("Help"))}</button></div>
<button type="button" data-sots-assist="roll">${esc(t("Roll", { name: call.name }))}</button>`;
  return `<div class="sots-extras sots-band-card sots-assist-card"><p>${esc(t("Asks", { name: call.name, ability: call.ability, n: call.difficulty }))}</p>${says ? `<ul>${says}</ul>` : ""}${open}</div>`;
}

/**
 * Posts the call for help.
 * @param {any} item the leader's ability
 * @param {number} difficulty
 */
export async function askForHelp(item, difficulty) {
  /** @type {Call} */
  const call = { leader: item.parent.uuid, name: item.parent.name, item: item.uuid, key: abilityKey(item, MODULE_ID) ?? "", ability: item.name, difficulty, answers: {} };
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.parent }), content: content(call), flags: { [MODULE_ID]: { assist: call } } }));
}

/**
 * @param {any} message
 * @param {(call: Call) => Partial<Call>} change
 */
const save = (message, change) =>
  inTurn(message, () => {
    const call = { ...message.getFlag(MODULE_ID, "assist") };
    const next = /** @type {Call} */ ({ ...call, ...change(call) });
    return message.update({ content: content(next), [`flags.${MODULE_ID}.assist`]: next });
  });

/** @param {MouseEvent} event */
async function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-assist]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const message = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))));
  const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
  if (!call || call.rolled) return;
  const how = button.dataset.sotsAssist;
  if (how === "roll") {
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(call.item));
    if (item?.parent?.isOwner && (await rollTest(item, { difficulty: call.difficulty, help: sum(call) }))) await relay("assist", { message: message.id, how: "rolled" });
    return;
  }
  const hero = myHero();
  if (!hero || hero.type !== "pc" || hero.uuid === call.leader) return void ui.notifications?.warn(t("NoHero"), { console: false });
  if (call.answers?.[hero.id]) return void ui.notifications?.info(t("Answered", { name: hero.name }));
  const item = hero.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === call.key);
  const pool = Math.max(0, int(item?.system.pool));
  const typed = int(/** @type {HTMLInputElement|null} */ (button.parentElement?.querySelector("input"))?.value);
  const n = how === "along" ? Math.min(1, pool) : Math.min(pool, typed);
  if (how === "help" && n < 2) return void ui.notifications?.warn(t("TooFew"), { console: false });
  button.disabled = true;
  if (n) await item.update({ "system.pool": pool - n });
  await relay("assist", { message: message.id, how: how === "help" ? "help" : n ? "along" : "cannot", hero: hero.uuid, n });
}

export function registerAssist() {
  Hooks.once("ready", () => document.body.addEventListener("click", (event) => void onClick(event)));
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    const call = /** @type {Call|undefined} */ (message.getFlag(MODULE_ID, "assist"));
    if (call && !actorOf(call.leader)?.isOwner) html.querySelector("[data-sots-assist=roll]")?.remove();
  });
  const actorOf = (/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  onRelay("assist", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
    const user = game.users?.get(userId);
    const actor = actorOf(String(data?.how === "rolled" ? call?.leader : data?.hero));
    if (!call || !user || !actor?.testUserPermission(user, "OWNER")) return;
    if (data.how === "rolled") return void (await save(message, () => ({ rolled: true })));
    if (!["along", "cannot", "help"].includes(data.how)) return;
    await save(message, (now) => (now.answers?.[actor.id] ? {} : { answers: { ...now.answers, [actor.id]: { name: String(actor.name), how: data.how, n: Math.max(0, int(data.n)) } } }));
  });
}
