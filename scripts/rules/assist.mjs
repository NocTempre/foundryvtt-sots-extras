/**
 * Others in on a hero's test. Going along: each pays a point of the ability
 * so one test serves them all, and each who cannot pay makes it harder.
 * Helping: an ally adds points of their own, fewer of them counted. The
 * one who leads asks from the roll window, which posts a card; each player
 * answers on it for their own hero, and pays themself; the leader then rolls
 * with what came of it. Points that go into no roll go back: an Undo beside
 * each answer until the roll, and by themselves for one that came too late
 * to count. Offered once the rules say what one who cannot pay adds.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { rollTest } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { myHero } from "./corruption.mjs";
import { rulesValues } from "./rules.mjs";
import { mayUndo } from "./undo.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { actorWith } from "../find.mjs";

/** @typedef {{name: string, how: "along"|"cannot"|"help"|"late", n: number, item?: string}} Answer item: the ability that paid; late: it came once the leader was rolling, and cost nothing */
/** @typedef {{leader: string, name: string, item: string, key: string, ability: string, difficulty: number, words?: string, answers: Record<string, Answer|null>, rolled?: boolean}} Call words: all the players are told of the Difficulty, where the GM keeps the number; answers: by the hero's id, null for one taken back */

const t = words("Assist");

/**
 * Whether a hero may ask the others in on a test.
 * @param {any} actor
 */
export const mayAsk = (actor) => int(rulesValues().piggyback) > 0 && actor?.type === "pc" && /** @type {any[]} */ (game.actors?.contents ?? []).some((a) => a.type === "pc" && a.id !== actor.id && a.hasPlayerOwner);

/** @returns {[string, Answer][]} the answers that stand */
const standing = (/** @type {Call} */ call) => /** @type {[string, Answer][]} */ (Object.entries(call.answers).filter(([, a]) => a));

/** Of an ally's points, those that count. */
const counted = (/** @type {number} */ n) => Math.max(0, n - int(rulesValues().helpLost));

/**
 * What the answers do to the test.
 * @param {Call} call
 */
const sum = (call) => {
  const all = standing(call).map(([, a]) => a);
  return { bonus: all.reduce((n, a) => n + (a.how === "help" ? counted(a.n) : 0), 0), raise: all.filter((a) => a.how === "cannot").length * int(rulesValues().piggyback), paid: all.filter((a) => a.item && a.n).map((a) => ({ uuid: String(a.item), path: "system.pool", was: a.n, now: 0 })) };
};

/** The fewest points that help at all: one more than are lost. */
const least = () => {
  let n = 1;
  while (!counted(n)) n += 1;
  return n;
};

/** @param {Call} call */
function content(call) {
  const says = standing(call).map(([id, a]) => `<li>${esc(t(`Said.${a.how}`, { name: a.name, n: a.n, add: counted(a.n), raise: int(rulesValues().piggyback) }))}${call.rolled ? "" : ` <button type="button" data-sots-assist="undo" data-hero="${esc(id)}">${esc(game.i18n?.localize("SOTS-EXTRAS.Undo.Undo") ?? "")}</button>`}</li>`).join("");
  const open = call.rolled ? "" : `<button type="button" data-sots-assist="along">${esc(t("Along"))}</button>
<div class="sots-assist-help"><input type="number" min="${least()}" step="1" value="${least()}" aria-label="${esc(t("Points"))}"><button type="button" data-sots-assist="help">${esc(t("Help"))}</button></div>
<button type="button" data-sots-assist="roll" data-board>${esc(t("Roll", { name: call.name }))}</button>`;
  return `<div class="sots-extras sots-band-card sots-assist-card"><p>${esc(t(call.words ? "AsksWords" : "Asks", { name: call.name, ability: call.ability, n: call.words ?? call.difficulty }))}</p>${says ? `<ul>${says}</ul>` : ""}${open}</div>`;
}

/**
 * Posts the call for help.
 * @param {any} item the leader's ability
 * @param {number} difficulty
 * @param {string} [label] what the players are told in place of the number
 */
export async function askForHelp(item, difficulty, label = "") {
  /** @type {Call} */
  const call = { leader: item.parent.uuid, name: item.parent.name, item: item.uuid, key: abilityKey(item, MODULE_ID), ability: item.name, difficulty, ...(label ? { words: label } : {}), answers: {} };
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

/**
 * Takes answers off a card and gives their points back; runs on the GM's client.
 * @param {any} message
 * @param {(call: Call) => Partial<Call>} change
 */
async function giveBack(message, change) {
  /** @type {[string, number][]} */
  let back = [];
  let key = "";
  await save(message, (call) => {
    const next = change(call);
    key = call.key;
    back = standing(call).filter(([id, a]) => next.answers && next.answers[id]?.how !== a.how && a.how !== "late").map(([id, a]) => [id, a.n]);
    return next;
  });
  for (const [id, n] of back) await refund(game.actors?.get(id), key, n);
}

/** Puts points back in the ability they came from. */
async function refund(/** @type {any} */ actor, /** @type {string} */ key, /** @type {number} */ n) {
  const item = abilityOf(actor, key);
  if (item && n) await item.update({ "system.pool": int(item.system.pool) + n });
}

/** A hero's own of the ability the test is of. */
const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => actor?.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === key);

/** The leader's roll, with what was given: it counts those who answered in time. */
async function rollWithHelp(/** @type {Call} */ call, /** @type {any} */ message) {
  const item = /** @type {any} */ (foundry.utils.fromUuidSync(call.item));
  if (!item?.parent?.isOwner) return;
  if (await rollTest(item, { difficulty: call.difficulty, words: call.words, help: sum(call) })) await relay("assist", { message: message.id, how: "rolled", counted: standing(call).map(([id]) => id) });
}

/**
 * A hero's own answer: they come along for a point, or help with more.
 * @param {HTMLButtonElement} button
 * @param {any} message
 * @param {Call} call
 */
async function answer(button, message, call) {
  const how = button.dataset.sotsAssist;
  const hero = myHero();
  if (hero?.type !== "pc" || hero.uuid === call.leader) {
    void ui.notifications?.warn(t("NoHero"), { console: false });
    return;
  }
  if (call.answers[hero.id]) {
    void ui.notifications?.info(t("Answered", { name: hero.name }));
    return;
  }
  const item = abilityOf(hero, call.key);
  const pool = Math.max(0, int(item?.system.pool));
  const typed = int(/** @type {HTMLInputElement|null} */ (button.parentElement?.querySelector("input"))?.value);
  const n = Math.min(pool, how === "along" ? 1 : typed);
  if (how === "help" && n < least()) {
    void ui.notifications?.warn(t("TooFew", { n: least(), lost: least() - 1 }), { console: false });
    return;
  }
  button.disabled = true;
  if (n) await item.update({ "system.pool": pool - n });
  const said = () => {
    if (how === "help") return "help";
    return n ? "along" : "cannot";
  };
  await relay("assist", { message: message.id, how: said(), hero: hero.uuid, n });
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
  if (!call || call.rolled) return;
  const how = button.dataset.sotsAssist;
  if (how === "roll") await rollWithHelp(call, message);
  else if (how === "undo") {
    button.disabled = true;
    await relay("assist", { message: message.id, how, hero: actorWith(button.dataset.hero)?.uuid });
  } else await answer(button, message, call);
}

export function registerAssist() {
  onPress("[data-sots-assist]", onClick);
  onCard((message, html) => {
    const call = /** @type {Call|undefined} */ (message.getFlag(MODULE_ID, "assist"));
    if (call && !(/** @type {any} */ (foundry.utils.fromUuidSync(call.leader))?.isOwner)) html.querySelector("[data-sots-assist=roll]")?.remove();
    if (call?.words && game.user?.isGM) html.querySelector(".sots-assist-card > p")?.append(` ${t("Number", { n: call.difficulty })}`);
    if (!mayUndo(game.user)) for (const undo of html.querySelectorAll("[data-sots-assist=undo]")) undo.remove();
  });
  onRelay("assist", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
    const user = game.users?.get(userId);
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.how === "rolled" ? call?.leader : data?.hero)));
    if (!call || !user || !actor?.testUserPermission(user, "OWNER")) return;
    if (data.how === "rolled") {
      const ids = /** @type {string[]} */ (Array.isArray(data.counted) ? data.counted : []);
      await giveBack(message, (now) => ({ rolled: true, answers: Object.fromEntries(standing(now).map(([id, a]) => [id, ids.includes(id) ? a : { ...a, how: "late" }])) }));
      return;
    }
    if (data.how === "undo") {
      if (mayUndo(user)) await giveBack(message, (now) => (now.rolled || !now.answers[actor.id] ? {} : { answers: { ...now.answers, [actor.id]: null } }));
      return;
    }
    if (!["along", "cannot", "help"].includes(data.how)) return;
    const n = Math.max(0, int(data.n));
    // paid already on the player's side: a second answer, or one after the roll, gets its points back
    let spare = /** @type {boolean} */ (false);
    await save(message, (now) => {
      spare = Boolean(now.rolled || now.answers[actor.id]);
      if (now.answers[actor.id]) return {};
      return { answers: { ...now.answers, [actor.id]: { name: String(actor.name), how: now.rolled ? "late" : data.how, n, ...(n ? { item: String(abilityOf(actor, call.key)?.uuid ?? "") } : {}) } } };
    });
    if (spare) await refund(actor, call.key, n);
  });
}
