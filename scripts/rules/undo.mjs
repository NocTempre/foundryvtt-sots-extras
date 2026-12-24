/**
 * A line in the chat for what the module changed on someone's sheet, with an
 * Undo. A number goes back by what was added or taken, so what play did to it
 * since stays; any other value goes back only while nobody has changed it
 * since. The GM may undo any line, a player one that changed only what is
 * theirs; the GM's client makes the writes (relay.mjs).
 *
 * A roll's own card has one too, for the points the roll took: they go back to
 * what paid them, and the roll stays as it fell. Deleting the roll gives them
 * back as well, unless its damage was applied, which is taken back first.
 */
import { print } from "../importer/keep-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { toldBlank, toldHtml } from "../sheet/told.mjs";
import { boughtHtml } from "../sheet/buy.mjs";
import { ungranted } from "../sheet/hero-journal.mjs";
import { undoTokens } from "../sheet/pools.mjs";
import { inTurn, lending, removal } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { boostOf, setBoost } from "./boost.mjs";
import { gmIds, onCard, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {{uuid: string, path: string, was?: unknown, now?: unknown, row?: string, field?: string, boost?: string, chase?: string}} Change one value of one document, before and after; none for a value that was not there; row and field: for a list, the number in one entry of it; boost: in place of a path, the ability whose boost it is (boost.mjs); chase: the row of a hero whose points for that ability alone, given by the GM, it is (chase.mjs) */
/** @typedef {{pool: string, n: number, held?: boolean}} Tokens what a party pool gained, or lost below 0; held: earned in a chase */
/** @typedef {{text?: string, page?: string, blank?: boolean, asks?: boolean, answer?: "yes"|"no"}} Told what the table says a line does: in whose words, the page that allows it, and whether the GM may refuse it, which undoes the line */
/** @typedef {{on: string, data: Record<string, any>, type?: "Item"}} Ended a temporary effect that was ended, or an item taken off, whole, and the uuid of whose it was */
/** @typedef {{changes: Change[], made: string[], ended?: Ended[], tokens: Tokens|null, lines?: {on: string, id: string}[], done?: boolean, left?: string[], roll?: boolean, whole?: boolean, needs?: string}} Undo roll: the points a roll took; whole: nothing goes back once any of it has been used; made: documents created, by uuid; lines: what was noted in a hero's journal; left: what had changed since, and stayed; needs: a document without which it can't be put back */

const t = words("Undo");
export const sync = (/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }));
const valueOf = (/** @type {any} */ doc, /** @type {string} */ path) => foundry.utils.getProperty(doc.toObject(), path);

/**
 * Updates a document and notes what each value was.
 * @param {any} doc
 * @param {Record<string, unknown>} update by flat paths
 * @returns {Promise<Change[]>}
 */
export async function change(doc, update) {
  const was = Object.keys(update).map((path) => ({ path, was: valueOf(doc, path) }));
  await doc.update(update);
  return was.map((c) => ({ uuid: String(doc.uuid), ...c, now: valueOf(doc, c.path) })).filter((c) => print(c.was) !== print(c.now));
}

/**
 * Updates several of an actor's items at once and notes what each value was.
 * Of two updates for one item in a batch Foundry keeps the last alone, so they are made one first.
 * @param {any} actor
 * @param {({_id: string} & Record<string, unknown>)[]} updates by flat paths
 * @returns {Promise<Change[]>}
 */
export async function changeItems(actor, updates) {
  /** @type {Map<string, {_id: string} & Record<string, unknown>>} */
  const each = new Map();
  for (const u of updates) each.set(u._id, { ...each.get(u._id), ...u });
  const was = [...each.values()].flatMap(({ _id, ...paths }) => {
    const doc = actor.items.get(_id);
    return doc ? Object.keys(paths).map((path) => ({ doc, path, was: valueOf(doc, path) })) : [];
  });
  if (was.length) await actor.updateEmbeddedDocuments("Item", [...each.values()]);
  return was.map(({ doc, ...c }) => ({ uuid: String(doc.uuid), ...c, now: valueOf(doc, c.path) })).filter((c) => print(c.was) !== print(c.now));
}

/**
 * What one number in one entry of a list changed by.
 * @param {any} doc
 * @param {string} path the list's
 * @param {string} row the entry's id
 * @param {string} field
 * @param {{was: number, now: number}} n
 * @returns {Change}
 */
export const rowChange = (doc, path, row, field, { was, now }) => ({ uuid: String(doc.uuid), path, row, field, was, now });

/**
 * Says in the chat what happened to someone, with an Undo for the GM of what it changed.
 * @param {any} actor who speaks
 * @param {string} html
 * @param {{changes?: Change[], made?: string[], ended?: Ended[], tokens?: Tokens|null, told?: Told|null, flags?: Record<string, unknown>, rolls?: any[], gm?: string, by?: string, lines?: {on: string, id: string}[], needs?: string, whole?: boolean}} [what] whole: nothing goes back once any of it has been used; gm: the name it goes by where nobody speaks, for the GMs alone; by: the same, for everyone
 */
export function tell(actor, html, { changes = [], made = [], ended = [], tokens = null, told = null, flags = {}, rolls = [], gm = "", by = "", lines = [], needs = "", whole = false } = {}) {
  const undo = changes.length || made.length || ended.length || tokens ? { undo: { changes, made, ended, tokens, ...(lines.length ? { lines } : {}), ...(needs ? { needs } : {}), ...(whole ? { whole } : {}) } } : {};
  return postCard(actor ?? undefined, html, {
    ...(gm || by ? { speaker: { alias: gm || by } } : {}),
    ...(rolls.length ? { rolls } : {}),
    ...(gm ? { whisper: gmIds() } : {}),
    flags: { ...flags, ...undo, ...(told?.text || told?.asks || told?.blank ? { told } : {}) },
  });
}

/**
 * Notes what something that writes to a document changes on it.
 * @param {any} doc
 * @param {string[]} paths where to look
 * @param {() => unknown} write
 * @returns {Promise<Change[]>}
 */
export async function noted(doc, paths, write) {
  const was = paths.map((path) => valueOf(doc, path));
  await write();
  return paths.map((path, i) => {
    const now = valueOf(doc, path);
    return { uuid: String(doc.uuid), path, was: typeof now === "number" ? (was[i] ?? 0) : was[i], now };
  }).filter((c) => print(c.was) !== print(c.now));
}

/** The flags a roll's own card carries what it was paid with in; none where it cost nothing. */
export const paidFlag = (/** @type {Change[]} */ changes, /** @type {string[]} */ made = [], /** @type {Ended[]} */ ended = []) => (changes.length ? { undo: { changes, made, ended, tokens: null, roll: true } } : {});

/**
 * Adds points a roll took once it had been seen to what its card gives back.
 * @param {any} message
 * @param {Change[]} changes
 */
export function paidMore(message, changes) {
  const undo = /** @type {Undo|undefined} */ (message.getFlag(MODULE_ID, "undo"));
  return { [`flags.${MODULE_ID}.undo`]: undo?.roll ? { changes: [...undo.changes, ...changes] } : paidFlag(changes).undo };
}

/** Whether damage from a roll has been applied: it is taken back before the points are. */
const landed = (/** @type {any} */ message) => Boolean(message.getFlag(MODULE_ID, "undo")?.roll) && Object.keys(message.getFlag(MODULE_ID, "card")?.applied ?? {}).length > 0;

/** Whether a user may take something back: the GM alone. */
export const mayUndo = (/** @type {any} */ user) => Boolean(user?.isGM);

/** Whether what a line needs to be taken back is still there. */
const stands = (/** @type {Undo} */ undo) => !undo.needs || Boolean(sync(undo.needs));

/** Whether the points a roll took were a user's own. */
const own = (/** @type {Undo} */ undo, /** @type {any} */ user) => undo.changes.every((c) => Boolean(sync(c.uuid)?.testUserPermission(user, "OWNER")));

/** A pool given points back holds no more than its rating, or than it held: it may have been refreshed since. A use given back by hand is not given back twice. */
const within = (/** @type {any} */ doc, /** @type {string} */ path, /** @type {number} */ at, /** @type {number} */ was, /** @type {number} */ next) => (path === "system.pool" && next > at ? Math.min(next, Math.max(at, was, Number(doc.system.rating) || 0)) : path.endsWith(".used") ? Math.max(0, next) : next);

/** What a line made that has since been used, so it can't be taken back as if it had not: a curse laid from its card. */
const used = (/** @type {Undo} */ undo) => undo.made.some((uuid) => sync(uuid)?.getFlag?.(MODULE_ID, "curse")?.laid) || undo.changes.some(({ uuid, path, was, now }) => {
  const doc = sync(uuid);
  return doc && !(typeof was === "number" && typeof now === "number") && print(valueOf(doc, path)) !== print(now);
});

/** @type {(row: string, key: string, n: number) => Promise<boolean>} gives a hero in a chase or race those points back; false where it is over */
let chaseGives = () => Promise.resolve(false);
export const onChaseGives = (/** @type {typeof chaseGives} */ give) => {
  chaseGives = give;
};

/**
 * Puts values back, and takes away what was made; runs on the GM's client.
 * @param {{changes: Change[], made: string[]}} undo
 * @returns {Promise<Set<string>>} what had changed since, and stayed
 */
export async function revert(undo) {
  /** @type {Map<any, Record<string, unknown>>} */
  const updates = new Map();
  /** @type {Set<string>} */
  const left = new Set();
  for (const { uuid, path, was, now, row, field, boost, chase } of undo.changes) {
    const doc = sync(uuid);
    if (!doc) continue;
    if (boost && chase) {
      if (!(await chaseGives(chase, boost, Number(was) - Number(now)))) left.add(String(doc.name));
      continue;
    }
    if (boost) {
      await setBoost(doc, boost, boostOf(doc, boost) + Number(was) - Number(now));
      continue;
    }
    const at = updates.get(doc)?.[path] ?? valueOf(doc, path);
    if (row && field) {
      const list = /** @type {any[]} */ (Array.isArray(at) ? at : []);
      if (list.every((e) => e.id !== row)) left.add(String(doc.name ?? t("Card")));
      else updates.set(doc, { ...updates.get(doc), [path]: list.map((e) => (e.id === row ? { ...e, [field]: (Number(e[field]) || 0) + Number(was) - Number(now) } : e)) });
      continue;
    }
    const counted = typeof was === "number" && typeof now === "number" && typeof at === "number";
    if (!counted && print(at) !== print(now)) left.add(String(doc.name ?? t("Card")));
    // points spent since they came are gone: a pool goes no lower than it can
    else updates.set(doc, { ...updates.get(doc), [path]: counted ? within(doc, path, at, was, path === "system.pool" ? Math.max(Math.min(at, Number(doc.system.min) || 0), at - now + was) : at - now + was) : was === undefined ? removal() : was });
  }
  for (const [doc, update] of updates) await doc.update(update);
  for (const uuid of undo.made) {
    const doc = sync(uuid);
    // what Corruption did once its sorcerer chose has an Undo of its own
    if (doc?.getFlag?.(MODULE_ID, "corruption")?.chose) continue;
    const [on, before] = [doc?.parent, doc?.getFlag?.(MODULE_ID, "before")];
    await doc?.delete({ sotsReplaced: true });
    if (before) await on.createEmbeddedDocuments("ActiveEffect", [before], { keepId: true });
  }
  return left;
}

/**
 * Puts back what a line changed; runs on the GM's client.
 * @param {any} message
 * @param {boolean} [deleted] whether the line itself is gone
 */
async function putBack(message, deleted = false) {
  const undo = /** @type {Undo|undefined} */ (message.getFlag(MODULE_ID, "undo"));
  if (!undo || undo.done) return;
  if (undo.whole && used(undo)) {
    void ui.notifications?.info(t("Used"), { console: false });
    return;
  }
  const left = await revert(undo);
  for (const { on, data, type = "ActiveEffect" } of undo.ended ?? []) if (sync(on) && !sync(on).getEmbeddedCollection(type).has(data._id)) await sync(on).createEmbeddedDocuments(type, [data], { keepId: true });
  for (const { on, id } of undo.lines ?? []) if (sync(on) && !left.has(String(sync(on).name))) await ungranted(sync(on), id);
  // tokens go with what they were for: a foe already reset by hand has given its own back
  if (undo.tokens && !left.size) await undoTokens(undo.tokens);
  if (deleted) {
    void ui.notifications?.info(t("Deleted"), { console: false });
    return;
  }
  await message.update({ [`flags.${MODULE_ID}.undo.done`]: true, [`flags.${MODULE_ID}.undo.left`]: [...left] });
}

/**
 * Puts a number to type over before a card's button, on this seat's view of it.
 * @param {Element} button
 * @param {number} n
 * @param {string} label
 */
export function amountBefore(button, n, label) {
  const field = document.createElement("label");
  const input = document.createElement("input");
  Object.assign(input, { type: "number", min: "0", step: "1", value: String(n) });
  input.dataset.sotsAmount = "";
  field.append(`${label} `, input);
  button.before(field);
}

/**
 * The number typed before a card's button.
 * @param {Element} button
 * @param {number} n what it is where none is shown
 */
export function amountOf(button, n) {
  const input = button.previousElementSibling?.querySelector("[data-sots-amount]");
  return input instanceof HTMLInputElement && input.value !== "" ? Math.max(0, int(input.value)) : n;
}

/** @typedef {{changes: Change[], made?: string[], ended?: Ended[], bought?: import("../sheet/buy.mjs").Bought, says?: string, told?: Told, whole?: boolean}} Spend what a spend changes and buys, and what its card says in place of the system's */

/** @type {Map<string, Spend>} what a spend about to be posted changes, by ability */
const pending = new Map();

/**
 * Gives the system's own card for a spend the Undo of a line in the chat.
 * @param {string} uuid the ability
 * @param {Spend|null} spend null once it is posted
 */
export function pendUndo(uuid, spend) {
  if (spend) pending.set(uuid, spend);
  else pending.delete(uuid);
}

/**
 * Spends points on the system's own card, with an Undo for them and for what they paid for.
 * @param {any} item an Investigative ability
 * @param {number} n
 * @param {Partial<Spend> & {lent?: number}} [what] lent: how many of them something else has paid
 */
export async function spendPoints(item, n, { changes = [], lent = 0, ...what } = {}) {
  const pool = Number(item.system.pool) || 0;
  pendUndo(item.uuid, { ...what, changes: [{ uuid: item.uuid, path: "system.pool", was: pool, now: pool - n + lent }, ...changes] });
  try {
    await lending(item, lent, () => item.system.spendAbility(n));
  } finally {
    pendUndo(item.uuid, null);
  }
}

/** @type {Map<string, ReturnType<typeof paidFlag>>} what a test about to be posted was paid with, by ability */
const paid = new Map();

/**
 * Keeps what a test is paid with for the card the system is about to post.
 * @param {string} uuid the ability
 * @param {Change[]} changes
 * @param {string[]} [made]
 * @param {Ended[]} [ended]
 */
export const pendPaid = (uuid, changes, made, ended) => {
  void paid.set(uuid, paidFlag(changes, made, ended));
};

export function registerUndo() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const flag = message.type === "abilityTest" ? paid.get(uuid) : null;
    paid.delete(uuid);
    if (flag?.undo) message.updateSource({ [`flags.${MODULE_ID}.undo`]: flag.undo });
  });
  // the options of a deletion are shared by all it takes, and Foundry does not say in them that the chat was cleared
  Hooks.on("preDeleteChatMessage", (/** @type {any} */ _message, /** @type {any} */ options) => {
    options.sotsTogether = (options.sotsTogether ?? 0) + 1;
  });
  Hooks.on("deleteChatMessage", (/** @type {any} */ message, /** @type {any} */ options) => {
    // many lines cleared at once are not a roll taken back
    if (options?.sotsTogether > 1 || !message.getFlag(MODULE_ID, "undo")?.roll || message.getFlag(MODULE_ID, "undo").done || !game.users?.activeGM?.isSelf) return;
    if (landed(message)) {
      void ui.notifications?.info(t("Stays"), { console: false });
      return;
    }
    void putBack(message, true);
  });
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    // the system's spend card has no type of its own: the ability it is for stands in its content, by id
    const uuid = [...pending.keys()].find((x) => String(message.content).includes(String(x.split(".").at(-1))));
    if (!uuid) return;
    const { changes = [], made = [], ended = [], bought = null, says = "", told = null, whole = false } = pending.get(uuid) ?? {};
    pending.delete(uuid);
    message.updateSource({ ...(says ? { content: `<div class="sots-extras sots-band-card">${says}</div>` } : {}), [`flags.${MODULE_ID}.undo`]: { changes, made, ended, tokens: null, ...(whole ? { whole } : {}) }, ...(bought ? { [`flags.${MODULE_ID}.bought`]: bought } : {}), ...(told?.text || told?.asks ? { [`flags.${MODULE_ID}.told`]: told } : {}) });
  });
  onCard((message, html) => {
    const undo = /** @type {Undo|undefined} */ (message.getFlag(MODULE_ID, "undo"));
    const told = /** @type {Told|undefined} */ (message.getFlag(MODULE_ID, "told"));
    if (!undo && !told) return;
    // what a roll took is the GM's to give back; its player hears that it was, and nobody else hears of a foe's
    const shown = undo && (!undo.roll || mayUndo(game.user) || (undo.done && own(undo, game.user)));
    if (!shown && !told) return;
    // a roll's card has other parts of ours, some folded away: this one stands below them
    let card = undo?.roll ? null : html.querySelector(".sots-extras");
    if (!card) {
      card = document.createElement("div");
      card.className = "sots-extras sots-card-undo";
      (html.querySelector(".message-content") ?? html).append(card);
    }
    const bought = message.getFlag(MODULE_ID, "bought");
    if (bought) card.insertAdjacentHTML("beforeend", boughtHtml(bought));
    if (told?.blank && !told.text && message.isAuthor) card.append(toldBlank(message));
    if (told?.text) card.insertAdjacentHTML("beforeend", toldHtml(told.text, told.page));
    if (!undo || !shown) return;
    const says = (/** @type {string} */ key) => {
      card.insertAdjacentHTML("beforeend", `<p>${esc(t(key))}</p>`);
    };
    if (undo.done && told?.answer === "no") {
      says("Refused");
      return;
    }
    if (undo.done) {
      card.insertAdjacentHTML("beforeend", `<p>${esc(undo.left?.length ? t("Left", { names: undo.left.join(", ") }) : t(undo.roll ? "PointsBack" : "Undone"))}</p>`);
      return;
    }
    if (landed(message)) {
      says("First");
      return;
    }
    if (told?.asks) says(told.answer ? "Accepted" : "Waits");
    if (!mayUndo(game.user) || !stands(undo)) return;
    const asked = Boolean(told?.asks && !told.answer);
    if (asked) {
      const yes = document.createElement("button");
      yes.type = "button";
      yes.textContent = t("Accept");
      yes.addEventListener("click", () => {
        yes.disabled = true;
        void relay("answer", { message: message.id });
      });
      card.append(yes);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t(asked ? "Refuse" : bought ? "Both" : undo.roll ? "Points" : "Undo");
    button.addEventListener("click", () => {
      button.disabled = true;
      void relay("undo", { message: message.id, refused: asked });
    });
    card.append(button);
  });
  onRelay("undo", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const undo = message?.getFlag(MODULE_ID, "undo");
    const user = game.users?.get(userId);
    if (undo && mayUndo(user) && stands(undo) && !landed(message)) {
      return inTurn(message, async () => {
        if (data.refused) await message.update({ [`flags.${MODULE_ID}.told.answer`]: "no" });
        await putBack(message);
      });
    }

    return undefined;
  });
  onRelay("answer", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    if (game.users?.get(userId)?.isGM && message?.getFlag(MODULE_ID, "told")?.asks) return message.update({ [`flags.${MODULE_ID}.told.answer`]: "yes" });

    return undefined;
  });
}
