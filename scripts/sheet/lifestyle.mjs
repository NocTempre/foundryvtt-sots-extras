/**
 * The hero sheet's Lifestyle tab: the life the hero leads for an adventure and
 * who pays for it, their Wealth, and the Repute that life gives. What is picked
 * and not yet paid belongs to the open window; everything else is on the hero.
 */
import { allegianceKey } from "../importer/allegiance.mjs";
import { reputeWorn, waysOf } from "../rules/ranks.mjs";
import { rulesNames, rulesValues } from "../rules/rules.mjs";
import { askWealth, payGrudge, wealthLeft } from "../rules/spending.mjs";
import { optionOn } from "../rules/options.mjs";
import { getTable, paletteColor } from "../rules/table-store.mjs";
import { change, tell } from "../rules/undo.mjs";
import { roleOf } from "./abilities.mjs";
import { abilityOf, itemColor } from "./ability-groups.mjs";
import { sheetOf, wealthOf } from "./homes.mjs";
import { LOW_KEY, OWN, levelsOf, paidOf, prefill, reached, reputeFrom, reputeOf, sumOf } from "./life-math.mjs";
import { owe, read, update } from "./lists.mjs";
import { MODULE_ID } from "./pack.mjs";
import { pipsHtml, ringedPips } from "./pips.mjs";
import { stackHtml } from "./stack.mjs";
import { inTurn } from "./writes.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";

const SHEET = `flags.${MODULE_ID}.sheet`;
const t = words("Life");

/** @typedef {{level: number, free: number, wealth: number, ally: string, items: Record<string, number>, lived: string}} Pick a life being picked: its level, and what pays for it */
/** @typedef {{pick: Pick|null, wealth: number, on: string, price: number|null, what: string, by: string, repute: number, does: string}} Draft what is picked in one open sheet and not yet paid; on: the Grudge the Wealth goes to, "" for something to buy; by: the Allegiance whose Favor or point buys the right to it, "" for none */

/** @type {WeakMap<object, Draft>} by open sheet */
const drafts = new WeakMap();
const none = () => ({ pick: null, wealth: 0, on: "", price: null, what: "", by: "", repute: 0, does: "" });

/** @param {any} app */
function draftOf(app) {
  const draft = drafts.get(app) ?? none();
  drafts.set(app, draft);
  return draft;
}

const levels = () => levelsOf(getTable("lifestyle"));

/** The Repute a hero's life gave them. */
export const ownRepute = (/** @type {any} */ actor) => reputeOf(sheetOf(actor), levels());

/**
 * The Repute a hero has now: what an item they have on says, whatever their Lifestyle, else their own.
 * What is spent of an item's is kept on the item, so theirs is as it was once it is off.
 * @param {any} actor
 * @returns {import("./life-math.mjs").Repute & {item?: any}}
 */
export function heroRepute(actor) {
  const worn = reputeWorn(actor);
  if (!worn) return ownRepute(actor);
  const all = reputeFrom(worn.n);
  return { ...all, now: Math.max(0, all.most - whole(worn.item.getFlag(MODULE_ID, "reputeUsed"))), item: worn.item };
}

/**
 * Writes how much of a hero's Repute is left, where it is kept.
 * @param {any} actor
 * @param {number} now
 */
export function keepRepute(actor, now) {
  const { item, ...repute } = heroRepute(actor);
  return item ? change(item, { [`flags.${MODULE_ID}.reputeUsed`]: repute.most - now }) : change(actor, { [`${SHEET}.repute`]: { ...repute, now } });
}

/** Low Repute, as one of the things that may find a clue. */
export const lowChoice = () => ({ value: LOW_KEY, label: reputeName("low") });

/** The points of low Repute a hero has, to find a clue with. */
export function lowRepute(/** @type {any} */ actor) {
  const { kind, now } = heroRepute(actor);
  return kind === "low" ? now : 0;
}

/** What the GM's price list names, and what each costs. */
const fees = () => getTable("fees").map((/** @type {any} */ r) => ({ name: String(r.name ?? "").trim(), cost: whole(r.cost) })).filter((r) => r.name);

/** The ability a point counts as while an item says so, whose part in the rules it then plays. */
const paidAs = (/** @type {any} */ item) => (waysOf(item)[0].by ? (abilityOf(item.parent, waysOf(item)[0].key) ?? item) : item);

/** The abilities whose points may pay for a life, with points in them. */
const payers = (/** @type {any} */ actor) => actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && roleOf(paidAs(i), MODULE_ID).lives && whole(i.system.pool) > 0);

/** The Allies a hero could ask to pay. */
const allies = (/** @type {any} */ actor) => read("allegiances", sheetOf(actor).allegiances).filter((a) => a.side === "for" && a.rating > 0 && a.name);

/** The factions a hero owes for a Grudge with no rank. */
const grudges = (/** @type {any} */ actor) => read("allegiances", sheetOf(actor).allegiances).filter((a) => a.side === "against" && a.unranked > 0);

/** The Allegiances a Favor or a point of which can buy the right to a rare thing, while an optional rule asks for one. */
const rights = (/** @type {any} */ actor) => (optionOn("rareGoods") ? read("allegiances", sheetOf(actor).allegiances).filter((a) => a.side === "for" && a.name && (a.unranked > 0 || a.pool > 0)) : []);

/** What one of them gives up: a Favor where it has one, else a point. */
const rightName = (/** @type {{name: string, unranked: number}} */ a) => t(a.unranked > 0 ? "RightFavor" : "RightPoint", { name: a.name });

/** What an Ally's support is worth: the cost of the level the rules say it keeps a hero at. */
const allyWorth = () => whole(levels().find((l) => l.name.toLowerCase() === (rulesNames().allyLifestyle ?? "").trim().toLowerCase())?.cost);

/**
 * What pays for a pick, no more of anything than there is.
 * @param {any} actor
 * @param {Pick} pick
 * @returns {import("./life-math.mjs").Paid[]}
 */
function paying(actor, pick) {
  const sheet = sheetOf(actor);
  return paidOf([
    { by: "free", n: Math.min(pick.free, whole(sheet.lifestyleFree)) },
    ...payers(actor).map((/** @type {any} */ i) => ({ by: i.id, n: Math.min(whole(pick.items[i.id]), whole(i.system.pool)) })),
    { by: "wealth", n: Math.min(pick.wealth, wealthOf(sheet.wealth)) },
    { by: "ally", n: allies(actor).some((a) => a.id === pick.ally) ? allyWorth() : 0 },
  ]);
}

/** What pays besides free points and Wealth. */
const others = (/** @type {any} */ actor, /** @type {Pick} */ pick) => sumOf(paying(actor, pick).filter((p) => p.by !== "free" && p.by !== "wealth"));

/**
 * The colour of what pays: Wealth's own, an Ally's, or the ability's.
 * @param {any} actor
 * @param {string} by
 */
const payColor = (actor, by) => {
  if (by === "ally") return paletteColor("ally");
  const item = actor.items.get(by);
  return item ? itemColor(item) : paletteColor("wealth");
};
const payName = (/** @type {any} */ actor, /** @type {string} */ by) => (["free", "wealth", "ally"].includes(by) ? t(`Pays.${by}`) : (actor.items.get(by)?.name ?? t("Pays.gone")));

const reputeColor = (/** @type {string} */ kind) => paletteColor(kind === "low" ? "enemy" : "ally");
const reputeName = (/** @type {string} */ kind) => t(`Repute.${kind || "none"}`);

/**
 * A pool that is spent from: its points, and the pile for those put down now.
 * @param {{has: number, most?: number, n: number, color: string, name: string, field: string, open: boolean, id?: string}} pool
 */
const poolRow = ({ has, most = has, n, color, name, field, open, id = "" }) => ({
  name,
  color,
  pips: pipsHtml({ rating: most, pool: has, picked: open ? n : 0, color, label: t("Has", { name, n: has }) }),
  stack: open ? stackHtml({ name, value: Math.min(n, has), max: has, input: `data-life="${field}" ${id ? `data-id="${esc(id)}"` : ""}`, pile: 'data-action="lifePile"' }) : "",
});

/**
 * What a life costs: a ringed place for each point, full while its payer holds it back, spent once it is paid, empty where nothing pays.
 * @param {any} actor
 * @param {number} cost
 * @param {import("./life-math.mjs").Paid[]} paid
 * @param {boolean} spent
 */
const costRow = (actor, cost, paid, spent) => {
  const n = sumOf(paid);
  if (!n && (spent || !cost)) return null;
  const count = cost ? `${n} / ${cost}` : String(n);
  const says = paid.map((p) => `${payName(actor, p.by)} ${p.n}`).join(", ");
  return { count, says, pips: ringedPips({ places: cost, parts: paid.map((p) => ({ n: p.n, color: payColor(actor, p.by) })), spent, label: `${t("Cost")} ${count}${says ? `: ${says}` : ""}` }) };
};

/** Whether the sheet is open to its typed numbers. */
const isTyped = (/** @type {any} */ app) => app.editing === "character";

/**
 * The life being picked, and what may pay for it.
 * @param {any} actor
 * @param {Pick} pick
 * @param {boolean} open
 */
function pickContext(actor, pick, open) {
  const sheet = sheetOf(actor);
  const free = whole(sheet.lifestyleFree);
  const gold = paletteColor("wealth");
  const support = allyWorth();
  const grudge = whole(rulesValues().allyGrudge);
  return {
    rows: [
      ...(free ? [poolRow({ has: free, n: pick.free, color: gold, name: t("Pays.free"), field: "free", open })] : []),
      ...payers(actor).map((/** @type {any} */ i) => poolRow({ has: whole(i.system.pool), n: whole(pick.items[i.id]), color: itemColor(i), name: String(i.name), field: "item", id: i.id, open })),
      poolRow({ has: wealthOf(sheet.wealth), n: pick.wealth, color: gold, name: t("Pays.wealth"), field: "wealth", open }),
    ],
    allies: support ? allies(actor).map((a) => ({ id: a.id, name: a.name, on: a.id === pick.ally })) : [],
    ally: allies(actor).some((a) => a.id === pick.ally) ? pipsHtml({ rating: support, pool: support, color: paletteColor("ally"), label: `${t("Pays.ally")} ${support}` }) : "",
    grudge: grudge ? t("AddsGrudge", { n: grudge }) : "",
    short: reached(levels(), sumOf(paying(actor, pick))) !== pick.level,
  };
}

/**
 * The hero's Wealth, and what of it is being spent on what.
 * @param {any} actor
 * @param {Draft} draft
 * @param {boolean} open
 */
function wealthContext(actor, draft, open) {
  const wealth = wealthOf(sheetOf(actor).wealth);
  const staged = Math.min(draft.wealth, wealth);
  const owes = grudges(actor);
  const on = owes.find((a) => a.id === draft.on);
  return {
    n: wealth,
    ...poolRow({ has: wealth, n: staged, color: paletteColor("wealth"), name: t("Pays.wealth"), field: "spend", open }),
    spending: open && staged > 0,
    owes: owes.map((a) => ({ id: a.id, name: t("GrudgeOf", { name: a.name, n: a.unranked }), on: a === on })),
    grudge: Boolean(on),
    what: draft.what,
    rights: rights(actor).map((a) => ({ id: a.id, name: rightName(a), on: a.id === draft.by })),
    fees: fees(),
    price: Math.max(staged, draft.price ?? 0),
    least: staged,
  };
}

/**
 * The hero's Repute, and what of it is being spent on what.
 * @param {any} app
 * @param {Draft} draft
 * @param {boolean} open
 */
function reputeContext(app, draft, open) {
  const actor = app.document;
  // typed over, it is the hero's own
  const { item: worn, ...repute } = isTyped(app) ? { ...ownRepute(actor), item: null } : heroRepute(actor);
  const high = open && repute.kind === "high";
  return {
    ...repute,
    kinds: ["", "high", "low"].map((k) => ({ id: k, name: reputeName(k), on: k === repute.kind })),
    title: repute.kind ? reputeName(repute.kind) : t("Repute.title"),
    by: worn ? t("Repute.By", { item: worn.name }) : "",
    road: optionOn("roadWealth") && repute.kind ? t(`Repute.Road.${repute.kind}`) : "",
    ...poolRow({ has: repute.now, most: repute.most, n: draft.repute, color: reputeColor(repute.kind), name: reputeName(repute.kind), field: "repute", open: high }),
    spending: high && Math.min(draft.repute, repute.now) > 0,
    does: draft.does,
  };
}

/**
 * What the tab shows.
 * @param {any} app the hero sheet
 */
export function lifeContext(app) {
  const actor = app.document;
  const sheet = sheetOf(actor);
  const draft = draftOf(app);
  const open = app.isEditable && !app.editing;
  const all = levels();
  const free = whole(sheet.lifestyleFree);
  const pick = open ? draft.pick : null;
  const own = sheet.lifestyleLevel === OWN;
  const led = own ? 0 : whole(sheet.lifestyleLevel);
  const at = pick ? pick.level : led;
  return {
    typed: isTyped(app),
    open,
    levels: all.map((l) => {
      const gives = reputeFrom(l.repute);
      return { ...l, on: l.n === at, says: reputeName(gives.kind), pips: gives.most ? pipsHtml({ rating: gives.most, pool: gives.most, color: reputeColor(gives.kind), label: `${reputeName(gives.kind)} ${gives.most}` }) : "" };
    }),
    own: own && !pick ? String(sheet.lifestyleOwn ?? "") : "",
    ownPicked: own,
    ownKey: OWN,
    lived: pick ? pick.lived : String(sheet.lifestyle ?? ""),
    cost: costRow(actor, all.find((l) => l.n === at)?.cost ?? 0, pick ? paying(actor, pick) : paidOf(sheet.lifestylePaid), !pick),
    free: { n: free, pips: free ? pipsHtml({ rating: free, pool: free, color: paletteColor("wealth"), label: t("Has", { name: t("Pays.free"), n: free }) }) : "" },
    pick: pick && pickContext(actor, pick, open),
    wealth: wealthContext(actor, draft, open),
    repute: reputeContext(app, draft, open),
  };
}

const redraw = (/** @type {any} */ app) => app.render({ parts: ["lifestyle"] });

/**
 * Pays for a life and leads it, on one card with one Undo.
 * @param {any} actor
 * @param {Pick} pick
 * @param {number} level the level it comes to
 */
const lead = (actor, pick, level) =>
  inTurn(actor, async () => {
    const sheet = sheetOf(actor);
    const paid = paying(actor, pick);
    const by = (/** @type {string} */ key) => paid.find((p) => p.by === key)?.n ?? 0;
    const ally = by("ally") ? allies(actor).find((a) => a.id === pick.ally) : null;
    const grudge = ally ? whole(rulesValues().allyGrudge) : 0;
    const row = levels().find((l) => l.n === level);
    const repute = reputeFrom(row?.repute ?? 0);
    const changes = await change(actor, {
      [`${SHEET}.lifestyleLevel`]: level,
      [`${SHEET}.lifestylePaid`]: paid,
      [`${SHEET}.lifestyle`]: pick.lived.trim(),
      [`${SHEET}.repute`]: repute,
      ...(by("wealth") ? { [`${SHEET}.wealth`]: wealthOf(sheet.wealth) - by("wealth") } : {}),
      ...(ally && grudge ? { [`${SHEET}.allegiances`]: owe(sheet.allegiances, foundry.utils.randomID(), { name: ally.name, side: "against", points: grudge, uuid: ally.uuid }, allegianceKey) } : {}),
    });
    for (const item of payers(actor)) if (by(item.id)) changes.push(...(await change(item, { "system.pool": whole(item.system.pool) - by(item.id) })));
    const line = (/** @type {string} */ name, /** @type {number} */ n, /** @type {string} */ color) => `<p class="sots-life-line"><span>${esc(name)}</span>${pipsHtml({ rating: n, pool: n, color, label: `${name} ${n}` })}</p>`;
    await tell(
      actor,
      `<p><b>${esc(t("Lives", { name: actor.name, level: row?.name ?? "" }))}</b></p>${paid.map((p) => line(p.by === "ally" ? (ally?.name ?? "") : payName(actor, p.by), p.n, payColor(actor, p.by))).join("")}${repute.most ? line(reputeName(repute.kind), repute.most, reputeColor(repute.kind)) : ""}${ally && grudge ? `<p>${esc(t("Owes", { name: ally.name, n: grudge }))}</p>` : ""}${pick.lived.trim() ? `<p><i>${esc(pick.lived.trim())}</i></p>` : ""}`,
      // another life since, or Repute spent, is undone first
      { changes, whole: [`${SHEET}.lifestylePaid`, `${SHEET}.repute`] },
    );
  });

/**
 * Picks a level, and fills in what pays for it.
 * @param {any} app
 * @param {number} n
 */
function pickLevel(app, n) {
  const draft = draftOf(app);
  const level = levels().find((l) => l.n === n);
  if (!level || app.editing) return undefined;
  // the level being picked, clicked again, puts it away
  if (draft.pick?.level === n) draft.pick = null;
  else {
    const kept = draft.pick ?? { level: n, free: 0, wealth: 0, ally: "", items: {}, lived: "" };
    draft.pick = { ...kept, level: n, ...fill(app.document, kept, level.cost) };
  }
  return redraw(app);
}

/**
 * Free points and Wealth for what nothing else pays.
 * @param {any} actor
 * @param {Pick} pick
 * @param {number|null|undefined} cost
 */
const fill = (actor, pick, cost) => prefill(cost ?? 0, { free: whole(sheetOf(actor).lifestyleFree), wealth: wealthOf(sheetOf(actor).wealth), others: others(actor, pick) });

/**
 * What there is to buy was named. True when it stands on the price list, whose price it brings.
 * @param {any} actor
 * @param {Draft} draft
 * @param {string} what
 */
function named(actor, draft, what) {
  if (draft.what === what) return false;
  draft.what = what;
  const fee = fees().find((r) => r.name === what);
  if (!fee?.cost) return false;
  draft.price = fee.cost;
  draft.wealth = Math.min(fee.cost, wealthLeft(actor));
  return true;
}

/** What each field of the tab but a pick's own sets; false where nothing on the tab follows it. */
const SETS = /** @type {Partial<Record<string, (draft: Draft, value: string, actor: any) => unknown>>} */ ({
  spend: (draft, value) => { draft.wealth = whole(value); },
  on: (draft, value) => { draft.on = value; },
  by: (draft, value) => { draft.by = value; },
  price: (draft, value) => { draft.price = whole(value); },
  what: (draft, value, actor) => named(actor, draft, value),
  repute: (draft, value) => { draft.repute = whole(value); },
  does: (draft, value) => {
    draft.does = value;
    return false;
  },
});

/**
 * What pays for a pick changed: it comes to the life its points reach.
 * @param {any} actor
 * @param {Pick} pick
 * @param {HTMLElement & {value: string}} field
 */
function payWith(actor, pick, field) {
  const kind = field.dataset.life;
  const cost = levels().find((l) => l.n === pick.level)?.cost;
  if (kind === "ally") pick.ally = field.value;
  else if (kind === "item") pick.items[field.dataset.id ?? ""] = whole(field.value);
  else if (kind === "free" || kind === "wealth") pick[kind] = whole(field.value);
  else return;
  // an Ally's support and an ability's points stand in for Wealth
  if (kind === "ally" || kind === "item") Object.assign(pick, fill(actor, pick, cost));
  pick.level = reached(levels(), sumOf(paying(actor, pick))) || pick.level;
}

/**
 * A field of the tab changed.
 * @param {any} app
 * @param {HTMLInputElement|HTMLSelectElement} field
 */
function follow(app, field) {
  const draft = draftOf(app);
  const set = SETS[field.dataset.life ?? ""];
  if (set) {
    if (set(draft, field.value, app.document) === false) return;
  } else if (!draft.pick) return;
  else if (field.dataset.life === "lived") {
    draft.pick.lived = field.value;
    return;
  } else payWith(app.document, draft.pick, field);
  void redraw(app);
}

/**
 * Follows the tab's own fields: they are the window's, and the sheet's form never sees them.
 * @param {any} app the hero sheet, once its window is there
 */
export function listenLife(app) {
  const heard = (/** @type {Event} */ event) => {
    const field = /** @type {HTMLInputElement} */ (event.target);
    const life = /** @type {Partial<HTMLElement>} */ (field).dataset?.life;
    if (life) {
      event.stopPropagation();
      // text is kept as it is typed, and redraws nothing; the rest once it is set
      if (event.type === "change" || ["what", "does", "lived"].includes(life)) follow(app, field);
      return;
    }
    // a level picked by hand brings its Repute, which can be typed over
    if (event.type !== "change" || field.name !== `${SHEET}.lifestyleLevel`) return;
    const gives = reputeFrom(levels().find((l) => l.n === Number(field.value))?.repute ?? 0);
    for (const key of /** @type {const} */ (["kind", "most", "now"])) {
      const box = /** @type {HTMLInputElement|null} */ (field.form?.elements.namedItem(`${SHEET}.repute.${key}`));
      if (box) box.value = String(gives[key]);
    }
  };
  for (const type of ["input", "change"]) app.element.addEventListener(type, heard, { capture: true });
}

/** @param {any} app */
async function live(app) {
  const draft = draftOf(app);
  if (!draft.pick) return;
  const level = reached(levels(), sumOf(paying(app.document, draft.pick)));
  if (!level || level !== draft.pick.level) return;
  const { pick } = draft;
  draft.pick = null;
  await lead(app.document, pick, level);
}

/** Asks the GM for a life the hero can't pay for, or not all of it. */
async function askLife(/** @type {any} */ app) {
  const draft = draftOf(app);
  const { pick } = draft;
  if (!pick) return;
  draft.pick = null;
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: app.document }),
    content: '<div class="sots-extras sots-band-card sots-life-ask"></div>',
    flags: { [MODULE_ID]: { lifeAsk: { actor: app.document.uuid, pick } } },
  }));
  void redraw(app);
}

/**
 * Takes the Favor, or the point where there is none, that buys the right to a rare thing.
 * @param {any} actor
 * @param {{id: string, unranked: number, pool: number}} right
 */
const useRight = (actor, right) => change(actor, { [`${SHEET}.allegiances`]: update("allegiances", sheetOf(actor).allegiances, right.id, right.unranked > 0 ? { unranked: right.unranked - 1 } : { pool: right.pool - 1 }) });

/** Wealth for a thing, or to pay off a Grudge; what the hero does not cover is asked of the others. */
async function spend(/** @type {any} */ app) {
  const draft = draftOf(app);
  const actor = app.document;
  const n = Math.min(draft.wealth, wealthLeft(actor));
  const on = grudges(actor).find((a) => a.id === draft.on);
  const price = Math.max(n, draft.price ?? 0);
  if (!n) return;
  const right = on ? undefined : rights(actor).find((a) => a.id === draft.by);
  const what = on ? t("GrudgeWith", { name: on.name }) : draft.what.trim();
  const then = on ? { kind: "grudge", actor: actor.uuid, entry: on.id } : undefined;
  drafts.set(app, { ...none(), pick: draft.pick });
  if (price > n) {
    // the right to it is the hero's own to give up, whoever pays the rest
    if (right) await inTurn(actor, async () => tell(actor, `<p>${esc(t("Rights", { name: actor.name, right: rightName(right), what }))}</p>`, { changes: await useRight(actor, right) }));
    await askWealth({ actor, what, need: price, then, n });
    return;
  }
  await inTurn(actor, async () => {
    const changes = await change(actor, { [`${SHEET}.wealth`]: wealthLeft(actor) - n });
    if (right) changes.push(...(await useRight(actor, right)));
    const paid = then ? await payGrudge(then) : null;
    changes.push(...(paid?.changes ?? []));
    await tell(actor, `<p>${esc(t(what ? "SpendsOn" : "Spends", { name: actor.name, n, what }))}</p>${right ? `<p>${esc(rightName(right))}</p>` : ""}${paid ? `<p>${esc(paid.says)}</p>` : ""}`, { changes });
  });
}

/** The GM sets what paying off a Grudge costs. */
async function askPrice(/** @type {any} */ app) {
  const draft = draftOf(app);
  const on = grudges(app.document).find((a) => a.id === draft.on);
  if (!on) return;
  drafts.set(app, { ...none(), pick: draft.pick });
  await askWealth({ actor: app.document, what: t("GrudgeWith", { name: on.name }), need: 0, then: { kind: "grudge", actor: app.document.uuid, entry: on.id } });
  void redraw(app);
}

/** High Repute, spent to sway someone. */
async function spendRepute(/** @type {any} */ app) {
  const draft = draftOf(app);
  const actor = app.document;
  const does = draft.does.trim();
  const asked = draft.repute;
  Object.assign(draft, { repute: 0, does: "" });
  await inTurn(actor, async () => {
    const now = heroRepute(actor);
    const n = Math.min(asked, now.now);
    if (!n) return;
    await tell(actor, `<p>${esc(t("Repute.Spends", { name: actor.name, n, kind: reputeName(now.kind) }))}${does ? ` ${esc(does)}` : ""}</p>`, { changes: await useRepute(actor, n) });
  });
}

/**
 * One point of a hero's Repute spent from the party's grid, with its line in the chat, or given back.
 * @param {any} actor
 * @param {1|-1} step -1 spends
 */
export async function stepRepute(actor, step) {
  const now = heroRepute(actor);
  const changes = await useRepute(actor, -step);
  if (step < 0 && changes.length) await tell(actor, `<p>${esc(t("Repute.Spends", { name: actor.name, n: 1, kind: reputeName(now.kind) }))}</p>`, { changes, told: { blank: true } });
}

/**
 * Takes points off a hero's Repute.
 * @param {any} actor
 * @param {number} n below 0 gives them back
 */
function useRepute(actor, n) {
  const now = heroRepute(actor);
  return keepRepute(actor, Math.max(0, Math.min(now.most, now.now - n)));
}

/** The tab's buttons, for the sheet to keep from whoever may only look. */
export const LIFE_ACTIONS = {
  lifeLevel: (/** @type {any} */ app, /** @type {HTMLElement} */ target) => pickLevel(app, Number(target.dataset.n)),
  lifeLive: live,
  lifeAsk: askLife,
  lifeSpend: spend,
  lifePrice: askPrice,
  lifeRepute: spendRepute,
  // the pile does what the button under it does
  lifePile: (/** @type {any} */ app, /** @type {HTMLElement} */ target) => {
    const kind = /** @type {HTMLElement|null} */ (target.parentElement?.querySelector("[data-life]"))?.dataset.life;
    if (kind === "spend") return spend(app);
    return kind === "repute" ? spendRepute(app) : live(app);
  },
};

/** The card that asks the GM for a life, drawn for who sees it. */
function drawAsk(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const asks = message.getFlag(MODULE_ID, "lifeAsk");
  const card = html.querySelector(".sots-life-ask");
  if (!asks || !card) return;
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(asks.actor, { strict: false }));
  const level = levels().find((l) => l.n === asks.pick.level);
  const paid = actor ? paying(actor, asks.pick) : [];
  card.innerHTML = `<p><b>${esc(t("Asks", { name: actor?.name ?? "", level: level?.name ?? "" }))}</b></p>${asks.done ? "" : paid.map((p) => `<p class="sots-life-line"><span>${esc(payName(actor, p.by))}</span>${pipsHtml({ rating: p.n, pool: p.n, color: payColor(actor, p.by), label: `${payName(actor, p.by)} ${p.n}` })}</p>`).join("")}${game.user?.isGM || asks.done ? `<button type="button" data-sots-life-yes ${asks.done || !actor ? "disabled" : ""}>${esc(t(asks.done ? "Allowed" : "Allow"))}</button>` : ""}`;
}

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onAllow(button, message) {
  if (!game.user?.isGM) return;
  const asks = message?.getFlag(MODULE_ID, "lifeAsk");
  const actor = asks && !asks.done ? foundry.utils.fromUuidSync(asks.actor, { strict: false }) : null;
  if (!actor) return;
  button.disabled = true;
  await message.setFlag(MODULE_ID, "lifeAsk", { done: true });
  await lead(actor, asks.pick, asks.pick.level);
}

export function registerLifestyle() {
  onPress("[data-sots-life-yes]", onAllow);
  onCard(drawAsk);
}
