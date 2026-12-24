/**
 * When a hero is not their own master. A weapon with a Berserk tag drives a
 * wounded hero berserk for the fight unless they keep their calm: every die of
 * damage then counts as a 6, and the difference is lost from Morale. A book
 * that possesses tries it the first time it is used in an adventure: the hero
 * loses Morale or is possessed, and may throw it off when they are hurt; so
 * does a corrupted place whoever comes in, with no way to throw it off. The
 * Difficulties are the item's own; being either is a temporary effect (effects.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { current } from "../sheet/cards.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { tagNumber } from "./fight-math.mjs";
import { kindOf, nowOf, onNow, putOn, swap } from "./effects.mjs";
import { fight } from "./field.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { optionOn } from "./options.mjs";
import { change, tell } from "./undo.mjs";
import { onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Frenzy");
const FLAG = "frenzy";

/** @typedef {{what: "calm"|"leave"|"possess"|"free", item: string, n: number, loss?: number}} Asks what a card asks of a hero: the item's name, the Difficulty, and the Morale that buys it off */

const moraleOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");

/** The weapon that would drive a hero berserk. */
export const rageOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => tagNumber([...(i.system?.tags ?? [])], "berserk") > 0) ?? null;

/** Whether a hero is berserk. */
export const isBerserk = (/** @type {any} */ actor) => nowOf(actor).berserk === true;

/**
 * What has possessed a hero and the Difficulty to throw it off, or null: also when the GM put it on by hand, with no item to throw off.
 * @param {any} actor
 */
function possessedBy(actor) {
  const { item, difficulty } = onNow(actor, "possessed")?.flags[MODULE_ID] ?? {};
  return item && int(difficulty) ? { item: String(item), n: int(difficulty) } : null;
}

/**
 * A card about a hero, with the way out its item gives.
 * @param {any} actor
 * @param {string} line
 * @param {Asks|null} [asks]
 */
async function say(actor, line, asks = null) {
  /** @type {string[]} */
  const buttons = [];
  const add = (/** @type {string} */ what, /** @type {string} */ label) => buttons.push(`<button type="button" data-sots-frenzy="${what}"${what === "test" ? " data-board" : ""}>${esc(label)}</button>`);
  // a Maneuver is resisted with a test only where the table plays it so
  if (asks?.n && moraleOf(actor) && (asks.what !== "possess" || optionOn("maneuverTest"))) add("test", t(`Test.${asks.what}`, { n: asks.n }));
  if (asks?.what === "possess" && asks.loss) add("take", t("Take", { n: asks.loss }));
  if (asks?.what === "calm") add("yield", t("Rage"));
  if (asks?.what === "possess") add("yield", t("Yield"));
  await postCard(actor, `<p>${esc(line)}</p>${buttons.join("")}`, { flags: asks ? { [FLAG]: { actor: actor.uuid, ...asks } } : {} });
}

/**
 * @param {any} actor
 * @param {string} id
 * @param {import("./effects.mjs").Paid} [by]
 */
async function put(actor, id, by) {
  const kind = kindOf(id);
  if (kind) await putOn(actor, by?.item ? { ...kind, name: `${kind.name}: ${by.item}` } : kind, by);
}

/**
 * Drives a hero berserk until the fight ends or they calm down.
 * @param {any} actor
 */
export async function goBerserk(actor) {
  if (!fight() || isBerserk(actor)) return;
  const weapon = rageOf(actor);
  await put(actor, "berserk");
  const n = tagNumber([...(weapon?.system.tags ?? [])], "calms");
  await say(actor, t("Berserk", { name: actor.name }), n ? { what: "leave", item: String(weapon.name), n } : null);
}

/**
 * A hero was hurt: the weapon calls, and whoever is possessed may throw it off.
 * @param {any} actor
 */
export async function injured(actor) {
  if (actor?.type !== "pc") return;
  const weapon = rageOf(actor);
  if (weapon && fight() && !isBerserk(actor)) await say(actor, t("Calls", { name: actor.name, item: weapon.name }), { what: "calm", item: String(weapon.name), n: tagNumber([...weapon.system.tags], "berserk") });
  const held = possessedBy(actor);
  if (held) await say(actor, t("Held", { name: actor.name, item: held.item }), { what: "free", item: String(held.item), n: int(held.n) });
}

/**
 * A book used for the first time this adventure tries to possess its reader.
 * @param {any} item
 */
export async function opened(item) {
  if (item?.type !== "equipment" || item.getFlag(MODULE_ID, "usedNow")) return;
  await item.setFlag(MODULE_ID, "usedNow", true);
  const { possession, possessionLoss } = item.system.fields ?? {};
  const n = int(possession);
  if (n > 0) await say(item.parent, t("Reaches", { name: item.parent.name, item: item.name, n }), { what: "possess", item: String(item.name), n, loss: int(possessionLoss) });
}

/**
 * A corrupted place reaches for whoever comes in: they lose Morale or are possessed.
 * @param {any} actor
 * @param {string} place
 * @param {number} loss
 */
export const reaches = (actor, place, loss) => say(actor, t("Place", { name: actor.name, place }), { what: "possess", item: place, n: 0, loss });

/**
 * What came of a card, on its hero.
 * @param {any} actor
 * @param {Asks} asks
 * @param {boolean} held whether the hero stayed, or got back, their own master
 */
async function settle(actor, asks, held) {
  if (asks.what === "calm" && !held) {
    await goBerserk(actor);
    return;
  }
  if (asks.what === "leave" && held) {
    await swap(actor, ["berserk"]);
    await say(actor, t("Calm", { name: actor.name }));
    return;
  }
  if (asks.what === "possess" && !held) {
    await put(actor, "possessed", { item: asks.item, difficulty: asks.n });
    await say(actor, t("Possessed", { name: actor.name, item: asks.item }));
    return;
  }
  if (asks.what === "free" && held) {
    await swap(actor, ["possessed"]);
    await say(actor, t("Free", { name: actor.name, item: asks.item }));
  }
}

/**
 * Takes Morale off someone, no lower than its least.
 * @param {any} actor
 * @param {number} n
 */
export function loseMorale(actor, n) {
  const { item, value, min } = current(actor, "morale");
  const next = Math.max(min, value - n);
  return item ? change(item, { "system.pool": next }) : change(actor, { "system.resources.morale.value": next });
}

/** Marks a card answered. */
async function close(/** @type {any} */ message) {
  if (message.isOwner) await message.setFlag(MODULE_ID, FLAG, { done: true });
  else if (gmHere()) await relay("frenzy", { message: message.id });
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  const asks = message?.getFlag(MODULE_ID, FLAG);
  const actor = /** @type {any} */ (asks ? foundry.utils.fromUuidSync(asks.actor) : null);
  if (!actor?.isOwner || asks.done) return;
  if (button.dataset.sotsFrenzy === "test") {
    await followTest(moraleOf(actor), asks.n, { kind: "frenzy", card: message.id });
    return;
  }
  await close(message);
  if (button.dataset.sotsFrenzy === "take") {
    const changes = await loseMorale(actor, int(asks.loss));
    await tell(actor, `<p>${esc(t("Took", { name: actor.name, n: int(asks.loss) }))}</p>`, { changes });
  } else await settle(actor, asks, false);
}

export function registerFrenzy() {
  onFollowed("frenzy", async ({ card }, { passed }) => {
    const message = /** @type {any} */ (game.messages?.get(card));
    const asks = message?.getFlag(MODULE_ID, FLAG);
    const actor = /** @type {any} */ (asks && !asks.done ? foundry.utils.fromUuidSync(asks.actor) : null);
    if (!actor) return;
    // the rage may be left by a later test; every other card asks once
    if (asks.what !== "leave" || passed) await close(message);
    await settle(actor, asks, passed);
  });
  onPress("[data-sots-frenzy]", onClick);
  onCard((message, html) => {
    const asks = message.getFlag(MODULE_ID, FLAG);
    if (!asks) return;
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(asks.actor));
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-frenzy]"))) b.disabled = Boolean(asks.done) || !actor?.isOwner;
  });
  onRelay("frenzy", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(message?.getFlag(MODULE_ID, FLAG)?.actor ?? "")));
    const user = game.users?.get(userId);
    if (user && actor?.testUserPermission(user, "OWNER")) await message.setFlag(MODULE_ID, FLAG, { done: true });
  });
}
