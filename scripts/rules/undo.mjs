/**
 * A line in the chat for what the module changed on someone's sheet, with an
 * Undo. A number goes back by what was added or taken, so what play did to it
 * since stays; one that was set, and any other value, goes back only while
 * nobody has changed it since. The GM may undo any line, a player one that
 * changed only what is theirs; the GM's client makes the writes (relay.mjs).
 *
 * A roll's own card has one too, for the points the roll took: they go back to
 * what paid them, and the roll stays as it fell. Deleting the roll gives them
 * back as well, unless its damage was applied, which is taken back first.
 */
import { print } from "../print.mjs";
import { cardOf } from "../sheet/card-store.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { toldBlank, toldHtml } from "../sheet/told-line.mjs";
import { boughtHtml } from "../sheet/bought.mjs";
import { ungranted } from "../sheet/hero-journal.mjs";
import { undoTokens } from "../sheet/pools.mjs";
import { inTurn, lending, removal } from "../sheet/writes.mjs";
import { GM, onRelay, relay } from "../relay.mjs";
import { boostOf, setBoost } from "./boost.mjs";
import { gmIds, onCard, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {{uuid: string, path: string, was?: unknown, now?: unknown, row?: string, field?: string, set?: boolean, boost?: string, back?: boolean}} Change one value of one document, before and after; none for a value that was not there; row and field: for a list, the number in one entry of it; set: a number typed in place of another, not added to it; back: a hurt, which goes back to what was before it whatever came since; boost: in place of a path, the ability whose boost it is (boost.mjs) */
/** @typedef {{pool: string, n: number, held?: boolean}} Tokens what a party pool gained, or lost below 0; held: earned in a chase */
/** @typedef {{text?: string, page?: string, blank?: boolean, asks?: boolean, answer?: "yes"|"no"}} Told what the table says a line does: in whose words, the page that allows it, and whether the GM may refuse it, which undoes the line */
/** @typedef {{on: string, data: Record<string, any>, type?: "Item"}} Ended a temporary effect that was ended, or an item taken off, whole, and the uuid of whose it was */
/** @typedef {{on: string, form: string}} Turned a foe that turned to another form, by uuid, and the id of the one it left */
/** @typedef {{changes: Change[], made: string[], ended?: Ended[], turned?: Turned, tokens: Tokens|null, lines?: {on: string, id: string}[], done?: boolean, left?: string[], roll?: boolean, whole?: boolean|string[], needs?: string}} Undo roll: the points a roll took; whole: nothing goes back once any of it has been used, or any of these paths alone; made: documents created, by uuid; lines: what was noted in a hero's journal; left: what had changed since, and stayed; needs: a document without which it can't be put back */

const t = words("Undo");
export const sync = (/** @type {string} */ uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }));

/** Whether a uuid is of what a token had to itself, and the token shares its sheet again: that copy is gone, and Foundry gives the sheet's own in its place. */
export const isShed = (/** @type {string} */ uuid) => uuid.startsWith("Scene.") && Boolean(sync(uuid)) && !String(sync(uuid).uuid).startsWith("Scene.");
/** What a line wrote to, or null once it is gone. */
const held = (/** @type {string} */ uuid) => (isShed(uuid) ? null : sync(uuid));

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

/** @typedef {{changes?: Change[], made?: string[], ended?: Ended[], turned?: Turned, tokens?: Tokens|null, lines?: {on: string, id: string}[], needs?: string, whole?: boolean|string[]}} Did whole: nothing goes back once any of it has been used, or any of these paths alone */

/** The flags that let a line in the chat be undone; none where it changed nothing. */
const undoFlag = (/** @type {Did} */ { changes = [], made = [], ended = [], turned, tokens = null, lines = [], needs = "", whole = false }) =>
  (changes.length || made.length || ended.length || turned || tokens ? { undo: { changes, made, ended, tokens, ...(turned ? { turned } : {}), ...(lines.length ? { lines } : {}), ...(needs ? { needs } : {}), ...(whole ? { whole } : {}) } } : {});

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
const landed = (/** @type {any} */ message) => Boolean(message.getFlag(MODULE_ID, "undo")?.roll) && Object.keys(cardOf(message)?.applied ?? {}).length > 0;

/** Whether a user may take something back: the GM alone. */
export const mayUndo = (/** @type {any} */ user) => Boolean(user?.isGM);

/** Whether what a line needs to be taken back is still there. */
const stands = (/** @type {Undo} */ undo) => !undo.needs || Boolean(sync(undo.needs));

/** Whether the points a roll took were a user's own. */
const own = (/** @type {Undo} */ undo, /** @type {any} */ user) => undo.changes.every((c) => Boolean(sync(c.uuid)?.testUserPermission(user, "OWNER")));

/** A pool given points back holds no more than its rating, or than it held: it may have been refreshed since. A use given back by hand is not given back twice. */
const within = (/** @type {any} */ doc, /** @type {string} */ path, /** @type {number} */ at, /** @type {number} */ was, /** @type {number} */ next) => {
  if (path === "system.pool" && next > at) return Math.min(next, Math.max(at, was, Number(doc.system.rating) || 0));
  return path.endsWith(".used") ? Math.max(0, next) : next;
};

/** What a line made that has since been used, so it can't be taken back as if it had not: a curse laid from its card, or points of a boost. */
const used = (/** @type {Undo} */ undo) => undo.made.some((uuid) => sync(uuid)?.getFlag?.(MODULE_ID, "curse")?.laid) || undo.changes.some(({ uuid, path, was, now, boost }) => {
  if (Array.isArray(undo.whole) && !undo.whole.includes(path)) return false;
  const doc = held(uuid);
  if (doc && boost) return boostOf(doc, boost) < Number(now) - Number(was);
  return doc && !(typeof was === "number" && typeof now === "number") && print(valueOf(doc, path)) !== print(now);
});

/** @type {(turned: Turned) => Promise<unknown>} turns a foe back to the form it left */
let turnBack = () => Promise.resolve();
export const onTurnBack = (/** @type {typeof turnBack} */ turn) => {
  turnBack = turn;
};

/**
 * One value put back into what its document is about to be updated with.
 * @param {any} doc
 * @param {Change} change
 * @param {Record<string, unknown>} update what the document is updated with so far, by path
 * @returns {boolean} whether it could be: false where it has changed since
 */
function valueBack(doc, { path, was, now, set, back }, update) {
  if (back) {
    // of two hurts on one line the first says where it stood
    update[path] ??= was;
    return true;
  }
  const at = update[path] ?? valueOf(doc, path);
  if (!set && typeof was === "number" && typeof now === "number" && typeof at === "number") {
    // points spent since they came are gone: a pool goes no lower than it can
    const next = at - now + was;
    update[path] = within(doc, path, at, was, path === "system.pool" ? Math.max(Math.min(at, Number(doc.system.min) || 0), next) : next);
    return true;
  }
  if (print(at) !== print(now)) return false;
  update[path] = was === undefined ? removal() : was;
  return true;
}

/** The same for a number in one entry of a list: false where the entry is gone. */
function rowBack(/** @type {any} */ doc, /** @type {Change} */ { path, was, now, row, field = "" }, /** @type {Record<string, unknown>} */ update) {
  const at = update[path] ?? valueOf(doc, path);
  const list = /** @type {any[]} */ (Array.isArray(at) ? at : []);
  if (list.every((e) => e.id !== row)) return false;
  update[path] = list.map((e) => {
    if (e.id !== row) return e;
    const has = Number(e[field]) || 0;
    const next = has + Number(was) - Number(now);
    // a pool with a most may have been filled since
    return { ...e, [field]: next > has && Number(e.max) > 0 ? Math.min(next, Math.max(has, Number(was), Number(e.max))) : next };
  });
  return true;
}

/** The same for an ability's boost, written at once. */
async function boostBack(/** @type {any} */ doc, /** @type {string} */ boost, /** @type {Change} */ { was, now }) {
  await setBoost(doc, boost, boostOf(doc, boost) + Number(was) - Number(now));
  return true;
}

/** Takes away a document a line made, and puts back the effect it replaced. */
async function unmake(/** @type {any} */ doc) {
  // what Corruption did once its sorcerer chose has an Undo of its own
  if (doc?.getFlag?.(MODULE_ID, "corruption")?.chose) return;
  const [on, before] = [doc?.parent, doc?.getFlag?.(MODULE_ID, "before")];
  await doc?.delete({ sotsReplaced: true });
  if (before) await on.createEmbeddedDocuments("ActiveEffect", [before], { keepId: true });
}

/** Whether an update links a token to its sheet again. */
const relinks = (/** @type {Record<string, unknown>} */ update) => update.actorLink === true;

/** Ends what is in effect on a token of its own, before it is linked to its sheet again: it would be back with the next numbers. What the sheet has in effect stays. */
async function endOwn(/** @type {any} */ token) {
  const { actor } = token;
  const ids = token.delta._source.effects.map((/** @type {any} */ e) => e._id).filter((/** @type {string} */ id) => actor?.effects.has(id));
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids, { sotsReplaced: true });
}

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
  for (const one of undo.changes) {
    const doc = held(one.uuid);
    if (!doc) continue;
    if (one.boost) {
      if (!(await boostBack(doc, one.boost, one))) left.add(String(doc.name));
      continue;
    }
    const update = updates.get(doc) ?? {};
    const back = one.row && one.field ? rowBack : valueBack;
    if (back(doc, one, update)) updates.set(doc, update);
    else left.add(String(doc.name ?? t("Card")));
  }
  // a token is linked to its sheet again last: until then its numbers are its own to put back
  for (const [doc, update] of [...updates].toSorted(([, x], [, y]) => Number(relinks(x)) - Number(relinks(y)))) {
    if (relinks(update)) await endOwn(doc);
    await doc.update(update);
  }
  for (const uuid of undo.made) await unmake(held(uuid));
  return left;
}

/** Puts back the effects a line ended and the items it took off. */
async function resume(/** @type {Ended[]} */ ended = []) {
  for (const { on, data, type = "ActiveEffect" } of ended) if (held(on) && !held(on).getEmbeddedCollection(type).has(data._id)) await held(on).createEmbeddedDocuments(type, [data], { keepId: true });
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
    void ui.notifications?.info(t(Array.isArray(undo.whole) ? "Since" : "Used"), { console: false });
    // its button works again, for when what used it has been undone
    void /** @type {any} */ (ui).chat?.updateMessage(message);
    return;
  }
  // first of all: what else goes back is of the form it left
  if (undo.turned && sync(undo.turned.on)) await turnBack(undo.turned);
  const left = await revert(undo);
  await resume(undo.ended);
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
  const { changes, made = [], ended = [], bought = null, says = "", told = null, whole = false } = spend;
  message.updateSource({
    ...(says ? { content: `<div class="sots-extras sots-band-card">${says}</div>` } : {}),
    ...Object.fromEntries(Object.entries({ ...undoFlag({ changes, made, ended, whole }), ...(bought ? { bought } : {}), ...toldFlag(told) }).map(([key, value]) => [`flags.${MODULE_ID}.${key}`, value])),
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
  if (mayUndo(game.user) && stands(undo)) card.append(...undoButtons(message, undo, told));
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
    if (undo && mayUndo(user) && stands(undo) && !landed(message)) {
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
