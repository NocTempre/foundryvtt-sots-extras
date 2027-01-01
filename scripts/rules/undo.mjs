/**
 * A line in the chat for what the module changed on someone's sheet, with an
 * Undo. It keeps what each value was before and after (undo-math.mjs), and the
 * Undo puts the befores back, whatever came since, on the very documents they
 * were read from. It is the GM's; the GM's client makes the writes (relay.mjs).
 *
 * A roll's own card has one too, for the points the roll took: they go back to
 * what paid them, and the roll stays as it fell. Deleting the roll gives them
 * back as well, unless its damage was applied, which is taken back first.
 */
import { cardOf } from "../sheet/card-store.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { toldBlank, toldHtml } from "../sheet/told-line.mjs";
import { boughtHtml } from "../sheet/bought.mjs";
import { ungranted } from "../sheet/hero-journal.mjs";
import { lending } from "../sheet/lending.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { GM, onRelay, relay } from "../relay.mjs";
import { mark } from "./status-mark.mjs";
import { asNow, before, updateTo, written } from "./undo-math.mjs";
import { gmIds, onCard, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./undo-math.mjs").Part & {uuid: string, status?: string}} Change one value of one document, before and after; status: in place of a path, a mark on an actor, was: whether it had it */
/** @typedef {{text?: string, page?: string, blank?: boolean, asks?: boolean, answer?: "yes"|"no"}} Told what the table says a line does: in whose words, the page that allows it, and whether the GM may refuse it, which undoes the line */
/** @typedef {{on: string, data: Record<string, any>, type?: "Item"}} Ended a temporary effect or an item that went or was changed, whole as it was, and the uuid of whose it was */
/** @typedef {{changes?: Change[], made?: string[], ended?: Ended[], lines?: {on: string, id: string}[], needs?: string}} Did made: documents created, by uuid; lines: what was noted in a hero's journal; needs: a document without which it can't be put back */
/** @typedef {Did & {changes: Change[], exact?: true, done?: boolean, left?: string[], roll?: boolean}} Undo exact: kept as before and after, which an earlier version's lines are not; left: what one of those left as it was; roll: the points a roll took */

const t = words("Undo");
export const sync = (/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }));
/** The document itself: a token that shares its sheet again answers for its own numbers with the sheet, whose they never were. */
const itself = (/** @type {string} */ uuid) => {
  const doc = sync(uuid);
  return doc?.uuid === uuid ? doc : null;
};

/**
 * Notes what something that writes to a document changes on it.
 * @param {any} doc
 * @param {string[]} paths where to look
 * @param {() => unknown} write
 * @returns {Promise<Change[]>}
 */
export async function noted(doc, paths, write) {
  const was = doc.toObject();
  await write();
  return written(was, doc.toObject(), paths).map((c) => ({ uuid: String(doc.uuid), ...c }));
}

/**
 * Updates a document and notes what each value was.
 * @param {any} doc
 * @param {Record<string, unknown>} update by flat paths
 * @returns {Promise<Change[]>}
 */
export const change = (doc, update) => noted(doc, Object.keys(update), () => doc.update(update));

/**
 * What a value is about to become, for a write someone else makes.
 * @param {any} doc
 * @param {string} path
 * @param {unknown} now
 * @returns {Change[]}
 */
export function willBe(doc, path, now) {
  const was = doc.toObject();
  const next = structuredClone(was);
  foundry.utils.setProperty(next, path, now);
  return written(was, next, [path]).map((c) => ({ uuid: String(doc.uuid), ...c }));
}

/**
 * How some values stand before something whose writes nobody can wait for.
 * @param {any} doc
 * @param {string[]} paths
 * @returns {Change[]}
 */
export const valuesNow = (doc, paths) => paths.map((path) => ({ uuid: String(doc.uuid), ...asNow(doc.toObject(), path) }));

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
  for (const u of updates) if (actor.items.has(u._id)) each.set(u._id, { ...each.get(u._id), ...u });
  const was = [...each.values()].map(({ _id, ...paths }) => ({ doc: actor.items.get(_id), was: actor.items.get(_id).toObject(), paths: Object.keys(paths) }));
  if (was.length) await actor.updateEmbeddedDocuments("Item", [...each.values()]);
  return was.flatMap(({ doc, was: had, paths }) => written(had, doc.toObject(), paths).map((c) => ({ uuid: String(doc.uuid), ...c })));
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

/** What several writes did, as one. */
export const together = (/** @type {(Did|null|undefined)[]} */ ...all) => ({ changes: all.flatMap((d) => d?.changes ?? []), made: all.flatMap((d) => d?.made ?? []), ended: all.flatMap((d) => d?.ended ?? []) });

/** The flags that let a line in the chat be undone; none where it changed nothing. */
export const undoFlag = (/** @type {Did} */ { changes = [], made = [], ended = [], lines = [], needs = "" }) =>
  (changes.length || made.length || ended.length ? { undo: { exact: true, changes, made, ended, ...(lines.length ? { lines } : {}), ...(needs ? { needs } : {}) } } : {});

/** The flags that carry what the table says a line does; none where nobody said or is asked. */
const toldFlag = (/** @type {Told|null} */ told) => (told?.text || told?.asks || told?.blank ? { told } : {});

/**
 * Says in the chat what happened to someone, with an Undo for the GM of what it changed.
 * @param {any} actor who speaks
 * @param {string} html
 * @param {Did & {told?: Told|null, flags?: Record<string, unknown>, rolls?: any[], gm?: string, by?: string}} [what] gm: the name it goes by where nobody speaks, for the GMs alone; by: the same, for everyone
 */
export function tell(actor, html, { told = null, flags = {}, rolls = [], gm = "", by = "", ...did } = {}) {
  return postCard(actor ?? undefined, html, {
    ...(gm || by ? { speaker: { alias: gm || by } } : {}),
    ...(rolls.length ? { rolls } : {}),
    ...(gm ? { whisper: gmIds() } : {}),
    flags: { ...flags, ...undoFlag(did), ...toldFlag(told) },
  });
}

/** The flags a roll's own card carries what it was paid with in; none where it cost nothing. */
export const paidFlag = (/** @type {Did} */ paid) => {
  const { undo } = undoFlag(paid);
  return undo ? { undo: { ...undo, roll: true } } : {};
};

/**
 * Adds points a roll took once it had been seen to what its card gives back.
 * @param {any} message
 * @param {Change[]} changes
 */
export function paidMore(message, changes) {
  const undo = /** @type {Undo|undefined} */ (message.getFlag(MODULE_ID, "undo"));
  return { [`flags.${MODULE_ID}.undo`]: undo?.roll ? { changes: [...undo.changes, ...changes] } : paidFlag({ changes }).undo };
}

/** Whether damage from a roll has been applied: it is taken back before the points are. */
const landed = (/** @type {any} */ message) => Boolean(message.getFlag(MODULE_ID, "undo")?.roll) && Object.keys(cardOf(message)?.applied ?? {}).length > 0;

/** Whether a user may take something back: the GM alone. */
export const mayUndo = (/** @type {any} */ user) => Boolean(user?.isGM);

/** Whether what a line needs to be taken back is still there. */
const stands = (/** @type {Undo} */ undo) => !undo.needs || Boolean(sync(undo.needs));

/** Whether the points a roll took were a user's own. */
const own = (/** @type {Undo} */ undo, /** @type {any} */ user) => undo.changes.every((c) => Boolean(sync(c.uuid)?.testUserPermission(user, "OWNER")));

/** Takes away a document a line made. */
async function unmake(/** @type {any} */ doc) {
  // what Corruption did once its sorcerer chose has an Undo of its own
  if (!doc || doc.getFlag?.(MODULE_ID, "corruption")?.chose) return;
  // the effect it took the place of, where its buyer could not say; and a curse laid from its card
  const [on, had, laid] = [doc.parent, doc.getFlag?.(MODULE_ID, "before"), doc.getFlag?.(MODULE_ID, "curse")?.laid];
  await doc.delete({ sotsReplaced: true });
  if (had) await on.createEmbeddedDocuments("ActiveEffect", [had], { keepId: true });
  if (typeof laid === "string") await itself(laid)?.delete();
}

/** Whether an update links a token to its sheet again. */
const relinks = (/** @type {Record<string, unknown>} */ update) => update.actorLink === true;

/** Ends what is in effect on a token of its own, before it is linked to its sheet again: it would be back with the next numbers. What the sheet has in effect stays. */
async function endOwn(/** @type {any} */ token) {
  const { actor } = token;
  const ids = token.delta._source.effects.map((/** @type {any} */ e) => e._id).filter((/** @type {string} */ id) => actor?.effects.has(id));
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids, { sotsReplaced: true });
}

/** Which of a record's documents is written first: a token is linked to its sheet again last, for until then its numbers are its own to put back; a track after the bands its hero stood in. */
const order = (/** @type {any} */ doc, /** @type {Record<string, unknown>} */ update) => (relinks(update) ? 2 : Number(doc.documentName === "Item"));

/**
 * Puts everything a record holds back as it was before; runs on the GM's client.
 * @param {Did} undo
 */
export async function revert({ changes = [], made = [], ended = [] }) {
  const values = changes.filter((c) => !c.status);
  const updates = [...new Set(values.map((c) => c.uuid))].flatMap((uuid) => {
    const doc = itself(uuid);
    const now = doc?.toObject();
    return doc ? [{ doc, update: updateTo(now, before(now, values.filter((c) => c.uuid === uuid)), removal) }] : [];
  });
  // where a wound's marks go back by the record, the fall or rise of its track sets none (band-watch.mjs)
  const sotsUndo = changes.some((c) => c.status);
  for (const { doc, update } of updates.toSorted((a, b) => order(a.doc, a.update) - order(b.doc, b.update))) {
    if (relinks(update)) await endOwn(doc);
    if (Object.keys(update).length) await doc.update(update, { sotsUndo });
  }
  for (const { uuid, status, was } of changes.toReversed()) if (status && itself(uuid)) await mark(itself(uuid), status, Boolean(was));
  for (const uuid of made) await unmake(itself(uuid));
  // of two that had one id, the first is what stood before
  for (const { on, data, type = "ActiveEffect" } of ended) if (itself(on) && !itself(on).getEmbeddedCollection(type).has(data._id)) await itself(on).createEmbeddedDocuments(type, [data], { keepId: true });
}

/**
 * Puts back what a line changed; runs on the GM's client.
 * @param {any} message
 * @param {boolean} [deleted] whether the line itself is gone
 */
async function putBack(message, deleted = false) {
  const undo = /** @type {Undo|undefined} */ (message.getFlag(MODULE_ID, "undo"));
  if (!undo?.exact || undo.done) return;
  await revert(undo);
  for (const { on, id } of undo.lines ?? []) if (sync(on)) await ungranted(sync(on), id);
  if (deleted) void ui.notifications?.info(t("Deleted"), { console: false });
  else await message.update({ [`flags.${MODULE_ID}.undo.done`]: true });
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

/** @typedef {Did & {bought?: import("../sheet/buy.mjs").Bought, says?: string, told?: Told}} Spend what a spend changes and buys, and what its card says in place of the system's */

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

/** What a pool is about to lose. */
export const poolPaid = (/** @type {any} */ item, /** @type {number} */ n) => willBe(item, "system.pool", Number(item.system.pool) - n);

/**
 * Spends points on the system's own card, with an Undo for them and for what they paid for.
 * @param {any} item an Investigative ability
 * @param {number} n
 * @param {Partial<Spend> & {lent?: number}} [what] lent: how many of them something else has paid
 */
export async function spendPoints(item, n, { changes = [], lent = 0, ...what } = {}) {
  pendUndo(item.uuid, { ...what, changes: [...poolPaid(item, n - lent), ...changes] });
  try {
    await lending(item, { spend: n, lent }, (as) => as.system.spendAbility(n));
  } finally {
    pendUndo(item.uuid, null);
  }
}

/** @type {Map<string, ReturnType<typeof paidFlag>>} what a test about to be posted was paid with, by ability */
const paid = new Map();

/**
 * Keeps what a test is paid with for the card the system is about to post.
 * @param {string} uuid the ability
 * @param {Did} what
 */
export const pendPaid = (uuid, what) => {
  void paid.set(uuid, paidFlag(what));
};

/** Keeps nothing of a test that was not made. */
export const forgetPaid = (/** @type {string} */ uuid) => paid.delete(uuid);

/** Puts what a test was paid with on the card the system is about to post for it. */
function stampPaid(/** @type {any} */ message) {
  const uuid = String(message.system?.abilityUuid ?? "");
  const flag = message.type === "abilityTest" ? paid.get(uuid) : null;
  paid.delete(uuid);
  if (flag?.undo) message.updateSource({ [`flags.${MODULE_ID}.undo`]: flag.undo });
}

/** Puts what a spend changes and buys on the card the system is about to post for it. */
function stampSpend(/** @type {any} */ message) {
  // the system's spend card has no type of its own: the ability it is for stands in its content, by id
  const uuid = [...pending.keys()].find((x) => String(message.content).includes(String(x.split(".").at(-1))));
  const spend = uuid && pending.get(uuid);
  if (!spend) return;
  pending.delete(uuid);
  const { bought = null, says = "", told = null, ...did } = spend;
  message.updateSource({
    ...(says ? { content: `<div class="sots-extras sots-band-card">${says}</div>` } : {}),
    ...Object.fromEntries(Object.entries({ ...undoFlag(did), ...(bought ? { bought } : {}), ...toldFlag(told) }).map(([key, value]) => [`flags.${MODULE_ID}.${key}`, value])),
  });
}

/** Gives back the points of a roll the GM deleted. */
function rollDeleted(/** @type {any} */ message, /** @type {any} */ options) {
  const undo = message.getFlag(MODULE_ID, "undo");
  // many lines cleared at once are not a roll taken back
  if (options?.sotsTogether > 1 || !undo?.roll || undo.done || !game.users?.activeGM?.isSelf) return;
  if (landed(message)) {
    void ui.notifications?.info(t("Stays"), { console: false });
    return;
  }
  void putBack(message, true);
}

/** Our part of a card in the chat, made where it has none. A roll's card has other parts of ours, some folded away: this one stands below them. */
function partOf(/** @type {HTMLElement} */ html, /** @type {boolean} */ roll) {
  const had = roll ? null : html.querySelector(".sots-extras");
  if (had) return had;
  const card = document.createElement("div");
  card.className = "sots-extras sots-card-undo";
  (html.querySelector(".message-content") ?? html).append(card);
  return card;
}

/** A button on a card that sends one thing to the GM's client, once. */
function onceButton(/** @type {string} */ label, /** @type {() => unknown} */ send) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sots-card-act";
  button.textContent = t(label);
  button.addEventListener("click", () => {
    button.disabled = true;
    void send();
  });
  return button;
}

/** How a line stands that has been undone, or cannot be yet; nothing while it can. */
function settledWord(/** @type {any} */ message, /** @type {Undo} */ undo, /** @type {Told|undefined} */ told) {
  if (undo.done && told?.answer === "no") return t("Refused");
  if (undo.done && undo.left?.length) return t("Left", { names: undo.left.join(", ") });
  if (undo.done) return t(undo.roll ? "PointsBack" : "Undone");
  return landed(message) ? t("First") : "";
}

/** The buttons that undo a line, or let the GM accept or refuse what a player says it does. */
function undoButtons(/** @type {any} */ message, /** @type {Undo} */ undo, /** @type {Told|undefined} */ told) {
  const asked = Boolean(told?.asks && !told.answer);
  const word = () => {
    if (asked) return "Refuse";
    if (message.getFlag(MODULE_ID, "bought")) return "Both";
    return undo.roll ? "Points" : "Undo";
  };
  const accept = asked ? [onceButton("Accept", () => relay("answer", { message: message.id }))] : [];
  return [...accept, onceButton(word(), () => relay("undo", { message: message.id, refused: asked }))];
}

/** Puts on a card what a spend bought, and what the table says the line does. */
function drawTold(/** @type {any} */ message, /** @type {Element} */ card, /** @type {Told|undefined} */ told) {
  const bought = message.getFlag(MODULE_ID, "bought");
  if (bought) card.insertAdjacentHTML("beforeend", boughtHtml(bought));
  if (told?.blank && !told.text && message.isAuthor) card.append(toldBlank(message));
  if (told?.text) card.insertAdjacentHTML("beforeend", toldHtml(told.text, told.page));
}

/** Puts on a card how its line stands, and its Undo while it has one. */
function drawStanding(/** @type {any} */ message, /** @type {Element} */ card, /** @type {Undo} */ undo, /** @type {Told|undefined} */ told) {
  const says = (/** @type {string} */ text) => {
    card.insertAdjacentHTML("beforeend", `<p>${esc(text)}</p>`);
  };
  const settled = settledWord(message, undo, told);
  if (settled) {
    says(settled);
    return;
  }
  if (told?.asks) says(t(told.answer ? "Accepted" : "Waits"));
  if (undo.exact && mayUndo(game.user) && stands(undo)) card.append(...undoButtons(message, undo, told));
}

/** Whether this seat hears of an Undo: what a roll took is the GM's to give back; its player hears that it was, and nobody else hears of a foe's. */
const hears = (/** @type {Undo} */ undo) => !undo.roll || mayUndo(game.user) || (undo.done && own(undo, game.user));

/** Puts on a card what the module did with it. */
function drawUndo(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const undo = /** @type {Undo|undefined} */ (message.getFlag(MODULE_ID, "undo"));
  const told = /** @type {Told|undefined} */ (message.getFlag(MODULE_ID, "told"));
  const shown = undo && hears(undo);
  if (!shown && !told) return;
  const card = partOf(html, Boolean(undo?.roll));
  drawTold(message, card, told);
  if (shown) drawStanding(message, card, undo, told);
}

/** Whether what a line asks the GM has its answer. */
const answered = (/** @type {any} */ message) => Boolean(message.getFlag(MODULE_ID, "told")?.answer || message.getFlag(MODULE_ID, "undo")?.done);

export function registerUndo() {
  Hooks.on("preCreateChatMessage", stampPaid);
  // the options of a deletion are shared by all it takes, and Foundry does not say in them that the chat was cleared
  Hooks.on("preDeleteChatMessage", (/** @type {any} */ _message, /** @type {any} */ options) => {
    options.sotsTogether = (options.sotsTogether ?? 0) + 1;
  });
  Hooks.on("deleteChatMessage", rollDeleted);
  Hooks.on("preCreateChatMessage", stampSpend);
  onCard(drawUndo);
  onRelay("undo", GM, (data, user) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const undo = message?.getFlag(MODULE_ID, "undo");
    if (undo?.exact && mayUndo(user) && stands(undo) && !landed(message)) {
      return inTurn(message, async () => {
        // another GM may have answered first
        if (data.refused && answered(message)) return;
        if (data.refused) await message.update({ [`flags.${MODULE_ID}.told.answer`]: "no" });
        await putBack(message);
      });
    }

    return undefined;
  });
  onRelay("answer", GM, (data) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    if (message?.getFlag(MODULE_ID, "told")?.asks) return inTurn(message, () => (answered(message) ? undefined : message.update({ [`flags.${MODULE_ID}.told.answer`]: "yes" })));

    return undefined;
  });
}
