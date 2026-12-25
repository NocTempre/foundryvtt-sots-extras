/**
 * Points that go with no roll. A task nobody would fail still costs effort:
 * the GM names an ability and a sum, and the heroes pay it between them; so is
 * a corrupted place cleansed (scars.mjs). Heroes
 * put Wealth together the same way, for a thing or to pay off a Grudge.
 */
import { onRelay, gmHere, relay } from "../relay.mjs";
import { wealthOf } from "../sheet/homes.mjs";
import { read, update } from "../sheet/lists.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { myHero } from "./corruption.mjs";
import { ask, number } from "./curses.mjs";
import { abilityKey, generalsByName } from "../sheet/abilities.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { boardHead, pointsRow } from "../sheet/board-parts.mjs";
import { itemColor, groupOf } from "../sheet/ability-groups.mjs";
import { ask as board } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { waysOf } from "./ranks.mjs";
import { change, revert, tell } from "./undo.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { messageOf, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";

const t = words("Spending");

/** @typedef {{ability: string, need: number, least?: number, what: string, only?: boolean, wealth?: boolean, unpriced?: boolean, then?: {kind: string, [key: string]: any}, paid: Record<string, {name: string, n: number}>, did?: {changes: import("./undo.mjs").Change[], made: string[]}|null, back?: boolean}} Charge did: what came of it, while it is paid in full; back: that was undone; least: at a time; only: from no other ability; wealth: with Wealth, from no ability; unpriced: the GM has yet to say what it costs; then: what is done once it is paid, by the name onPaid gave it; paid: each payment by its own id */

/** @type {Map<string, (what: any) => Promise<{changes: import("./undo.mjs").Change[], made?: string[], says: string}|null>>} */
const kinds = new Map();

/**
 * Names what is done once a charge of this kind is paid; it runs on the GM's client.
 * @param {string} kind
 * @param {(what: any) => Promise<{changes: import("./undo.mjs").Change[], made?: string[], says: string}|null>} run
 */
export const onPaid = (kind, run) => {
  void kinds.set(kind, run);
};

const chargeOf = (/** @type {any} */ message) => /** @type {Charge|undefined} */ (message?.getFlag(MODULE_ID, "charge"));
/** The Wealth a hero has. */
export const wealthLeft = (/** @type {any} */ actor) => wealthOf(actor?.getFlag(MODULE_ID, "sheet")?.wealth);
const owed = (/** @type {Charge} */ c) => Math.max(0, c.need - Object.values(c.paid).reduce((sum, p) => sum + p.n, 0));
/** The least one payment may be: what is left, when that is less. */
const leastOf = (/** @type {Charge} */ c) => Math.min(owed(c), Math.max(1, whole(c.least)));
/** Whether an ability is the one a charge names: by its key, whatever the hero calls it, else by its name. */
const isNamed = (/** @type {any} */ item, /** @type {string} */ name) => abilityKey(item, MODULE_ID) === /** @type {any} */ (name).slugify({ strict: true }) || item.name.toLowerCase() === name.toLowerCase();
/** Whether a hero's Investigative ability may be spent as the one a charge names, by an item. */
const standsIn = (/** @type {any} */ item, /** @type {string} */ name) => item.type === "investigativeAbility" && waysOf(item).some((w) => w.key === /** @type {any} */ (name).slugify({ strict: true }));
/** What a hero may pay a charge from, with points in it. */
const paysWith = (/** @type {any} */ hero, /** @type {Charge} */ c) => (c.only ? hero.items.filter((/** @type {any} */ i) => String(i.type).endsWith("Ability") && !i.system.linkToResource && (standsIn(i, c.ability) || (isNamed(i, c.ability) && !(i.type === "investigativeAbility" && waysOf(i)[0].by)))).sort((/** @type {any} */ a, /** @type {any} */ b) => Number(isNamed(b, c.ability)) - Number(isNamed(a, c.ability))) : generalsByName(hero)).filter((/** @type {any} */ i) => whole(i.system.pool) > 0);
const say = (/** @type {any} */ actor, /** @type {string} */ content, flags = {}) =>
  postCard(actor ?? undefined, content, { kind: "corruption", flags });

/** The GM names what a task costs, and the table sees the card. */
export async function openCharge() {
  const names = [...new Set((game.actors?.contents ?? []).filter((a) => a.hasPlayerOwner).flatMap((a) => generalsByName(a).map((/** @type {any} */ i) => String(i.name))))].sort((a, b) => a.localeCompare(b));
  const got = await ask(
    t("ChargeTitle"),
    `<div class="form-group"><label>${esc(t("What"))}</label><input type="text" name="what"></div>
<div class="form-group"><label>${esc(t("Ability"))}</label><input type="text" name="ability" list="sots-charge-abilities"><datalist id="sots-charge-abilities">${names.map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist></div>
${number(t("Need"), "need", 1, 1)}`,
    t("Ask"),
    undefined,
    "General",
  );
  const ability = String(got?.ability ?? "").trim();
  if (!got || !ability) return;
  await say(null, "<p></p>", { charge: { ability, need: Math.max(1, whole(got.need)), what: String(got.what ?? "").trim(), paid: {} } });
}

/**
 * Asks the table for points of one ability, and does something once they are paid.
 * @param {Omit<Charge, "paid"|"only">} charge
 */
export const askFor = (charge) => say(null, "<p></p>", { charge: { ...charge, only: true, paid: {} } });

/**
 * Asks the table for Wealth, from anyone: the hero who asks may put some down at once.
 * @param {{actor: any, what: string, need: number, then?: Charge["then"], n?: number}} ask need: 0 leaves the price to the GM
 */
export async function askWealth({ actor, what, need, then, n = 0 }) {
  if (n && !gmHere()) {
    void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "", { console: false });
    return;
  }
  const message = /** @type {any} */ (await say(actor, "<p></p>", { charge: { ability: "", wealth: true, need, unpriced: !need, what, ...(then ? { then } : {}), paid: {} } }));
  if (n) await relay("charge", { message: message?.id, item: actor.uuid, n });
}

/**
 * Takes a point off a Grudge that has been paid for.
 * @param {any} what the hero, by uuid, and the Allegiance's id
 */
export async function payGrudge({ actor: uuid, entry }) {
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }));
  const list = actor?.getFlag(MODULE_ID, "sheet")?.allegiances;
  const row = read("allegiances", list).find((a) => a.id === entry);
  if (!row?.unranked) return null;
  const changes = await change(actor, { [`flags.${MODULE_ID}.sheet.allegiances`]: update("allegiances", list, entry, { unranked: row.unranked - 1 }) });
  return { changes, says: game.i18n?.format("SOTS-EXTRAS.Life.PaidOff", { name: actor.name, faction: row.name }) ?? "" };
}

/**
 * A charge still to be paid, by what comes of it.
 * @param {(then: any) => boolean} same
 */
export const openFor = (same) => game.messages?.contents.findLast((/** @type {any} */ m) => {
  const c = chargeOf(m);
  return Boolean(c?.then && same(c.then) && owed(c));
});

/**
 * A hero pays part of a charge, up to what is owed.
 * @param {any} message
 */
async function payCharge(message) {
  const charge = chargeOf(message);
  const hero = myHero();
  if (!charge || !owed(charge)) return;
  if (!hero) {
    void ui.notifications?.warn(t("NoHero"), { console: false });
    return;
  }
  if (!gmHere()) {
    void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "", { console: false });
    return;
  }
  const asked = boardAsked();
  if (charge.wealth) {
    await payWealth(message, hero);
    return;
  }
  const items = paysWith(hero, charge);
  if (!items.length) {
    void ui.notifications?.warn(t(charge.only ? "NoneOf" : "NoPoints", { name: hero.name, ability: charge.ability }), { console: false });
    return;
  }
  if (charge.only) await payOnly(message, hero, items[0], asked);
  else await payAny(message, hero, items);
}

/**
 * Pays a charge from any General ability: which, and how much, is asked.
 * @param {any} message
 * @param {any} hero
 * @param {any[]} items what they have points in
 */
async function payAny(message, hero, items) {
  const charge = /** @type {Charge} */ (chargeOf(message));
  const same = items.find((i) => i.name.toLowerCase() === charge.ability.toLowerCase());
  const got = await ask(
    t("PayTitle", { name: hero.name }),
    `<div class="form-group"><label>${esc(t("From"))}</label><select name="item">${items.map((i) => `<option value="${esc(i.id)}" ${i === same ? "selected" : ""}>${esc(i.name)} (${whole(i.system.pool)})</option>`).join("")}</select></div>${number(t("Points"), "n", Math.min(owed(charge), whole((same ?? items[0]).system.pool)), 1)}`,
    t("Pay"),
    undefined,
    "General",
  );
  const item = got ? hero.items.get(got.item) : null;
  const n = Math.min(whole(got?.n), whole(item?.system.pool), owed(chargeOf(message) ?? charge));
  if (item && n) await relay("charge", { message: message.id, item: item.uuid, n });
}

/**
 * Pays a charge that takes one ability: the least it takes at a time, or what the window says.
 * @param {any} message
 * @param {any} hero
 * @param {any} item
 * @param {boolean} asked
 */
async function payOnly(message, hero, item, asked) {
  const charge = /** @type {Charge} */ (chargeOf(message));
  const [pool, least] = [whole(item.system.pool), leastOf(charge)];
  if (pool < least) {
    void ui.notifications?.warn(t("TooFew", { name: hero.name, n: least, ability: item.name }), { console: false });
    return;
  }
  const head = { name: item.name, who: hero.name, category: groupOf(item), color: itemColor(item) };
  const got = await board(
    t("PayTitle", { name: hero.name }),
    `${boardHead(head)}<p>${esc(charge.what)}</p>${pointsRow({ name: "n", value: least, min: least, max: pool, category: head.category, color: head.color })}<p class="hint">${esc(t("Owed", { n: owed(charge), least }))}</p>`,
    t("Pay"),
    {},
    { board: asked },
  );
  if (got) await relay("charge", { message: message.id, item: item.uuid, n: whole(got.n) });
}

/**
 * A hero pays Wealth towards a charge: how much is asked in its window.
 * @param {any} message
 * @param {any} hero
 */
async function payWealth(message, hero) {
  const charge = /** @type {Charge} */ (chargeOf(message));
  const has = wealthLeft(hero);
  if (!has) {
    void ui.notifications?.warn(t("NoWealth", { name: hero.name }), { console: false });
    return;
  }
  const max = Math.min(has, owed(charge));
  const color = paletteColor("wealth");
  const got = await board(t("PayTitle", { name: hero.name }), `${boardHead({ name: t("Wealth"), who: hero.name, color, icon: paletteIcon("wealth") })}<p>${esc(charge.what)}</p>${pointsRow({ name: "n", value: max, min: 1, max, color })}`, t("Pay"), {}, { board: true });
  if (got) await relay("charge", { message: message.id, item: hero.uuid, n: whole(got.n) });
}

/**
 * What a payment comes out of: an ability's pool, or a hero's Wealth.
 * @param {any} from an ability item, or the hero
 */
const purse = (from) => (from.documentName === "Actor" ? { who: from, path: `flags.${MODULE_ID}.sheet.wealth`, has: wealthLeft(from), name: t("Wealth") } : { who: from.parent, path: "system.pool", has: whole(from.system.pool), name: from.name });

/**
 * Takes a payment, on the GM's client: the points, the card, and what comes of it. An Undo gives back the points,
 * and what came of the charge goes with any of them (unpaid).
 * @param {any} message
 * @param {any} from an ability item, or a hero who pays with Wealth
 * @param {number} asked
 */
async function takePayment(message, from, asked) {
  const charge = chargeOf(message);
  const { who, path, has, name } = purse(from);
  const n = charge ? Math.min(whole(asked), owed(charge), has) : 0;
  if (!charge || !n || n < leastOf(charge)) return;
  const changes = [
    ...(await change(from, { [path]: has - n })),
    ...(await change(message, { [`flags.${MODULE_ID}.charge.paid.${foundry.utils.randomID()}`]: { name: who.name, n } })),
  ];
  const left = owed(/** @type {Charge} */ (chargeOf(message)));
  const done = left || !charge.then ? null : await kinds.get(charge.then.kind)?.(charge.then);
  if (done) await message.update({ [`flags.${MODULE_ID}.charge.did`]: { changes: done.changes, made: done.made ?? [] }, [`flags.${MODULE_ID}.charge.back`]: false });
  const what = charge.what ? ` ${esc(charge.what)}` : "";
  await tell(who, `<p>${esc(t("PaysOf", { name: who.name, n, ability: name }))}${what}</p>${done ? `<p>${esc(done.says)}</p>` : ""}`, { changes, needs: message.uuid });
}

/**
 * A charge that isn't paid in full any more takes back what came of it; runs on the GM's client.
 * @param {any} message
 */
async function unpaid(message) {
  const charge = chargeOf(message);
  if (!charge?.did || !owed(charge)) return;
  await revert(charge.did);
  await message.update({ [`flags.${MODULE_ID}.charge.did`]: null, [`flags.${MODULE_ID}.charge.back`]: true });
}

/**
 * The GM says what a thing costs, and it can be paid.
 * @param {any} message
 * @param {number} need
 */
async function setPrice(message, need) {
  if (game.user?.isGM && need && chargeOf(message)?.unpriced) await message.setFlag(MODULE_ID, "charge", { need, unpriced: false });
}

/**
 * @param {HTMLButtonElement} pressed
 */
function onClick(pressed) {
  const pay = pressed.closest("[data-sots-charge]");
  if (pay instanceof HTMLButtonElement && pay.disabled) return;
  if (pay) {
    void payCharge(messageOf(pay));
    return;
  }
  const price = pressed.closest("[data-sots-price]");
  if (price) void setPrice(messageOf(price), whole(/** @type {HTMLInputElement|null} */ (price.parentElement?.querySelector("input"))?.value));
}

export function registerSpending() {
  onPaid("grudge", payGrudge);
  onPress("[data-sots-charge], [data-sots-price]", onClick);
  Hooks.on("getSceneControlButtons", (/** @type {any} */ controls) => {
    const tools = controls.sotsScreen?.tools;
    if (game.user?.isGM && tools) {
      tools.charge = { name: "charge", title: "SOTS-EXTRAS.Spending.ChargeTitle", icon: "fa-solid fa-hand-holding", order: Object.keys(tools).length, button: true, onChange: () => {
        void openCharge();
      } };
    }
  });
  onCard((message, html) => {
    const charge = chargeOf(message);
    const card = charge && html.querySelector(".sots-corruption-card");
    if (!charge || !card) return;
    if (charge.unpriced) {
      card.innerHTML = `<p><b>${esc(charge.what)}</b></p><p>${esc(t("Unpriced"))}</p>${game.user?.isGM ? `<div class="sots-price"><label>${esc(t("WealthNeed"))} <input type="number" min="1" step="1" value="1"></label><button type="button" data-sots-price>${esc(t("SetPrice"))}</button></div>` : ""}`;
      return;
    }
    const left = owed(charge);
    // one that takes a single ability is paid with a click, and a right click opens its window
    const how = charge.only ? "data-board" : "";
    const costWord = () => {
      if (charge.wealth) return "CostsWealth";
      return charge.only ? "CostsOf" : "Costs";
    };
    card.innerHTML = `${charge.what ? `<p><b>${esc(charge.what)}</b></p>` : ""}<p>${esc(t(costWord(), { n: charge.need, ability: charge.ability }))}${whole(charge.least) > 1 ? ` ${esc(t("Least", { n: whole(charge.least) }))}` : ""}</p>${Object.values(charge.paid).map((p) => `<p>${esc(t("Paid", p))}</p>`).join("")}${charge.back ? `<p>${esc(t("Back"))}</p>` : ""}<button type="button" data-sots-charge ${how} ${left ? "" : "disabled"}>${esc(left ? t(charge.only ? "PayOf" : "PayLeft", { n: charge.only ? leastOf(charge) : left, left }) : t("Done"))}</button>`;
  });
  Hooks.on("updateChatMessage", (/** @type {any} */ message) => {
    const charge = chargeOf(message);
    if (charge?.did && owed(charge) && game.users?.activeGM?.isSelf) void inTurn(message, () => unpaid(message));
  });
  onRelay("charge", (data, userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.item ?? ""), { strict: false }));
    const user = game.users?.get(userId);
    const charge = chargeOf(message);
    // from a hero of theirs, and an ability the charge takes
    const fits = charge?.wealth ? item?.documentName === "Actor" && item.testUserPermission(user, "OWNER") : item?.parent?.testUserPermission?.(user, "OWNER") && charge && paysWith(item.parent, charge).includes(item);
    if (!charge || charge.unpriced || !user || !fits) return undefined;
    return inTurn(message, () => takePayment(message, item, whole(data.n)));
  });
}
