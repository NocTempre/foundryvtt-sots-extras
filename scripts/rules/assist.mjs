/**
 * Others in on a hero's test. Going along: each pays a point of the ability
 * so one test serves them all, and each who cannot pay makes it harder.
 * Helping: an ally adds points of their own, fewer of them counted. The
 * one who leads asks from the roll window, which posts a card; each player
 * answers on it for their own hero, and the GM's client takes the points; the
 * leader then rolls with what came of it. Points that go into no roll go back:
 * an Undo beside each answer until the roll, and by themselves for one that
 * came while the leader's window was open. Offered once the rules say what one
 * who cannot pay adds.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { myHero } from "../sheet/my-hero.mjs";
import { rulesValues } from "./rules.mjs";
import { change, mayUndo, revert } from "./undo.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { actorWith, docAt, messageAt } from "../find.mjs";

/** @typedef {{name: string, how: "along"|"cannot"|"help"|"late", n: number, item?: string, was?: number}} Answer item: the ability that paid, and was: what it held before; late: it came once the leader was rolling, and cost nothing */
/** @typedef {{leader: string, name: string, item: string, key: string, ability: string, difficulty: number, words?: string, answers: Record<string, Answer|null>, rolled?: boolean}} Call words: all the players are told of the Difficulty, where the GM keeps the number; answers: by the hero's id, null for one taken back */

const t = words("Assist");

/**
 * Whether a hero may ask the others in on a test.
 * @param {any} actor
 */
export const mayAsk = (actor) => int(rulesValues().piggyback) > 0 && actor?.type === "pc" && /** @type {any[]} */ (game.actors?.contents ?? []).some((a) => a.type === "pc" && a.id !== actor.id && a.hasPlayerOwner);

/** @returns {[string, Answer][]} the answers that stand */
export const standing = (/** @type {Call} */ call) => /** @type {[string, Answer][]} */ (Object.entries(call.answers).filter(([, a]) => a));

/** Of an ally's points, those that count. */
const counted = (/** @type {number} */ n) => Math.max(0, n - int(rulesValues().helpLost));

/** What an answer paid, for an Undo; none by one from an earlier version, which did not say. */
const paidBy = (/** @type {Answer|null|undefined} */ a) => (a?.item && a.n && a.was !== undefined ? [{ uuid: a.item, path: "system.pool", was: a.was, now: a.was - a.n }] : []);

/**
 * What the answers do to the test.
 * @param {Call} call
 */
export const sum = (call) => {
  const all = standing(call).map(([, a]) => a);
  return { bonus: all.reduce((n, a) => n + (a.how === "help" ? counted(a.n) : 0), 0), raise: all.filter((a) => a.how === "cannot").length * int(rulesValues().piggyback), paid: all.flatMap(paidBy) };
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
 * @param {(call: Call) => Partial<Call>|Promise<Partial<Call>>} next
 */
const save = (message, next) =>
  inTurn(message, async () => {
    const call = { ...message.getFlag(MODULE_ID, "assist") };
    const now = /** @type {Call} */ ({ ...call, ...(await next(call)) });
    return message.update({ content: content(now), [`flags.${MODULE_ID}.assist`]: now });
  });

/**
 * Takes answers off a card and gives their points back; runs on the GM's client.
 * @param {any} message
 * @param {(call: Call) => Partial<Call>} after
 */
async function giveBack(message, after) {
  /** @type {[string, number][]} */
  let back = [];
  let key = "";
  await save(message, (call) => {
    const next = after(call);
    key = call.key;
    back = standing(call).filter(([id, a]) => next.answers && next.answers[id]?.how !== a.how && a.how !== "late").map(([id, a]) => [id, a.n]);
    return next;
  });
  for (const [id, n] of back) await refund(game.actors?.get(id), key, n);
}

/** Puts points back in the ability they came from: added, for nobody asked for an Undo, and what else was spent while the leader's window was open stays spent. */
async function refund(/** @type {any} */ actor, /** @type {string} */ key, /** @type {number} */ n) {
  const item = abilityOf(actor, key);
  if (item && n) await item.update({ "system.pool": int(item.system.pool) + n });
}

/** A hero's own of the ability the test is of. */
const abilityOf = (/** @type {any} */ actor, /** @type {string} */ key) => actor?.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === key);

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
  const said = () => {
    if (how === "help") return "help";
    return n ? "along" : "cannot";
  };
  await relay("assist", { message: message.id, how: said(), hero: hero.uuid, n });
  button.disabled = false;
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
  if (!call || call.rolled) return;
  const how = button.dataset.sotsAssist;
  if (how === "undo") {
    button.disabled = true;
    await relay("assist", { message: message.id, how, hero: actorWith(button.dataset.hero)?.uuid });
  } else await answer(button, message, call);
}

export function registerAssist() {
  // the roll itself is assist-roll.mjs's
  onPress("[data-sots-assist]:not([data-sots-assist=roll])", onClick);
  onCard((message, html) => {
    const call = /** @type {Call|undefined} */ (message.getFlag(MODULE_ID, "assist"));
    if (call && !(/** @type {any} */ (foundry.utils.fromUuidSync(call.leader))?.isOwner)) html.querySelector("[data-sots-assist=roll]")?.remove();
    if (call?.words && game.user?.isGM) html.querySelector(".sots-assist-card > p")?.append(` ${t("Number", { n: call.difficulty })}`);
    if (!mayUndo(game.user)) for (const undo of html.querySelectorAll("[data-sots-assist=undo]")) undo.remove();
  });
  onRelay("assist", (data) => docAt(data?.how === "rolled" ? messageAt(data.message)?.getFlag(MODULE_ID, "assist")?.leader : data?.hero), async (data, user, actor) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const call = /** @type {Call|undefined} */ (message?.getFlag(MODULE_ID, "assist"));
    if (!call) return;
    if (data.how === "rolled") {
      const ids = /** @type {string[]} */ (Array.isArray(data.counted) ? data.counted : []);
      await giveBack(message, (now) => ({ rolled: true, answers: Object.fromEntries(standing(now).map(([id, a]) => [id, ids.includes(id) ? a : { ...a, how: "late" }])) }));
      return;
    }
    if (data.how === "undo") {
      if (!mayUndo(user)) return;
      let gone = /** @type {Answer|null|undefined} */ (null);
      await save(message, (now) => {
        gone = now.rolled ? null : now.answers[actor.id];
        return gone ? { answers: { ...now.answers, [actor.id]: null } } : {};
      });
      await revert({ changes: paidBy(gone) });
      return;
    }
    if (!["along", "cannot", "help"].includes(data.how)) return;
    const n = Math.max(0, int(data.n));
    await save(message, async (now) => {
      // a second answer, one after the roll, or with more than is left: it costs nothing
      const item = n ? abilityOf(actor, now.key) : null;
      if (now.rolled || now.answers[actor.id] || n > int(item?.system.pool)) return {};
      const paid = item ? (await change(item, { "system.pool": int(item.system.pool) - n }))[0] : null;
      return { answers: { ...now.answers, [actor.id]: { name: String(actor.name), how: data.how, n, ...(paid ? { item: paid.uuid, was: Number(paid.was) } : {}) } } };
    });
  });
}
