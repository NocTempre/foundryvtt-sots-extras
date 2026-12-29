/**
 * What an Investigative point buys: a ready-made effect, or one of the
 * spender's own, for themselves or for another hero, with its number and how
 * long it lasts to change first. The point and the effect are one line in the
 * chat, and one Undo takes both back. An effect on someone else's hero is put
 * on by the GM's client.
 */
import { heroes } from "../dashboard/table-heroes.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { boughtWith, effectColumns, effectsOn, numberOf, kindOf, onNow, putOn, swap } from "../rules/effects.mjs";
import { bondedTo, customFields, followStat, forOne, readCustom } from "../rules/effect-form.mjs";
import { fixedId, grows, isTold, onFoe, reaches, spiritSide, takesFoe } from "../rules/effect-math.mjs";
import { foesHere, ignoredBy, isFrailty } from "../rules/frailty.mjs";
import { animals } from "../rules/bond.mjs";
import { actAgain, blowsFor, guard } from "../rules/bodyguard.mjs";
import { CUSTOM, OFF } from "../pick-math.mjs";
import { wakeUp } from "../rules/last-band.mjs";
import { harmId } from "../rules/harm-effect.mjs";
import { postHarm } from "../rules/harm.mjs";
import { change, tell } from "../rules/undo.mjs";
import { wealthOf } from "./homes.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { askButton, gmBlank, toldOf } from "./told.mjs";
import { groupColor, itemColor, placeOf } from "./ability-groups.mjs";
import { waysOf } from "../rules/ranks.mjs";
import { coin } from "./bought.mjs";
import { MODULE_ID } from "./pack.mjs";
import { esc, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { actorWith } from "../find.mjs";
import { followBuy } from "./buy-picks.mjs";

/** @typedef {import("../rules/effects.mjs").Ready} Ready */
/** @typedef {import("../rules/ranks.mjs").Way} Way */
/** @typedef {{made: string[], ended: import("../rules/undo.mjs").Ended[], bought: Bought, asks: boolean, changes?: import("../rules/undo.mjs").Change[]}} Buy changes: what else it changed; asks: whether the GM may refuse it */
/** @typedef {{name: string, img: string, color: string, on: string, ends: string}} Bought what the card shows of it; on: whose it is, when it is not the spender */

const t = words("Buy");

/** The other heroes at the table; a player's point reaches someone else's only while a GM is here to write it. */
const others = (/** @type {any} */ actor) => heroes().filter((h) => h.id !== actor?.id && (gmHere() || actorWith(h.id)?.isOwner));

/** What goes on hurting this hero or another, which an antidote may end. */
const harmed = (/** @type {any} */ actor) => [actor, ...others(actor).map((h) => game.actors?.get(h.id))].filter(Boolean).flatMap((a) => effectsOn(a).filter((e) => e.getFlag(MODULE_ID, "goes") && String(e.getFlag(MODULE_ID, "effect")) !== harmId("burns")).map((e) => ({ actor: a, id: String(e.getFlag(MODULE_ID, "effect")), name: `${a.name}: ${e.name}` })));

/** Who is unconscious and may be woken: another hero, or a foe while a GM is here to do it. */
const asleep = (/** @type {any} */ actor) => /** @type {any[]} */ ([...others(actor).map((h) => game.actors?.get(h.id)), ...(gmHere() ? foesHere().map((f) => foundry.utils.fromUuidSync(f.uuid)) : [])]).filter((/** @type {any} */ a) => a && a !== actor && a.statuses.has("unconscious"));

/** The colour of the group of what a point is spent as. */
const colorFor = (/** @type {any} */ item, /** @type {Way} */ way) => groupColor(placeOf(way.key)?.group ?? "") || itemColor(item);

/**
 * What a point of an ability buys here: what is lent against a foe only while
 * there is one, and only on the tracks the spender's own ranks ignore; a bond while an animal is in sight.
 * @param {any} item
 * @param {Way} way what the point is spent as
 */
function offered(item, way) {
  const [foes, own] = [foesHere().length > 0, isFrailty(way.key) ? ignoredBy(item.parent) : null];
  const stat = (/** @type {string} */ now) => {
    if (now !== "ignoresSoak" || !own || (own.health && own.morale)) return now;
    return own.morale ? "ignoresGrit" : "ignoresArmor";
  };
  const may = (/** @type {string} */ now) => {
    if (now === "bond") return gmHere() && animals().length > 0;
    if (reaches(now) === "foes") return foes && gmHere();
    return takesFoe(now) ? foes && gmHere() : foes || !onFoe(now);
  };
  return boughtWith(way).filter((r) => may(r.stat) && (!r.foe || (foes && gmHere()))).map((r) => ({ ...r, stat: stat(r.stat) }));
}

/**
 * The part of the spend window that says what the point buys.
 * @param {any} item the ability it comes from, or the item that gives it
 * @param {Way} [way] what it is spent as
 */
export function buyFields(item, way = waysOf(item)[0]) {
  const chip = (/** @type {string} */ value, /** @type {string} */ name, /** @type {(Ready & {points: number, open: boolean, foe: boolean})|null} */ r = null) =>
    `<label><input type="radio" name="boost" value="${esc(value)}" ${value === OFF ? "checked" : ""} ${r ? `data-stat="${r.stat}" data-how="${r.how}" data-n="${r.n ?? ""}" data-lasts="${r.lasts}" data-points="${r.points}" ${r.open ? "data-open" : ""} ${r.foe ? "data-foe" : ""}` : ""}><span class="sots-buys-name">${esc(name)}</span></label>`;
  const pick = words("Pick");
  const ally = others(item.parent);
  const near = animals();
  const buys = offered(item, way);
  const blows = buys.some((r) => r.stat === "guard") ? blowsFor(item.parent) : [];
  const guards = words("Guard");
  const { gazeLow = null, gazeHigh = null } = rulesValues();
  const track = (/** @type {string} */ id) => `<option value="${id}">${esc(game.i18n?.localize(`SOTS-EXTRAS.Heal.${id}`))}</option>`;
  return `<fieldset class="sots-sum sots-buys" ${coin("dot", colorFor(item, way))}><legend>${esc(t("Title"))}</legend>
<div class="sots-buys-list">${chip(OFF, pick("Off"))}${buys.map((r) => chip(r.id, r.name, r)).join("")}${chip(CUSTOM, pick("Custom"))}</div>
<p class="sots-buys-open" hidden>${esc(t("Open"))} ${askButton("spend", t("OpenAsk"))}</p>
<div class="form-group" data-cures hidden><label>${esc(t("Cures"))}</label><div class="form-fields"><select name="cures">${harmed(item.parent).map((h) => `<option value="${esc(h.actor.id)}|${esc(h.id)}">${esc(h.name)}</option>`).join("") || `<option value="">${esc(t("NoneToCure"))}</option>`}</select></div></div>
<div class="form-group" data-wakes hidden><label>${esc(t("Wakes"))}</label><div class="form-fields"><select name="wakes">${asleep(item.parent).map((a) => `<option value="${esc(a.uuid)}">${esc(a.name)}</option>`).join("") || `<option value="">${esc(t("NoneToWake"))}</option>`}</select></div></div>
<div class="form-group" data-each-round hidden><label>${esc(t("Rounds"))}</label><div class="form-fields"><input type="number" name="rounds" min="1" step="1" placeholder="${esc(t("UntilEnded"))}"><select name="hurtTrack" aria-label="${esc(t("HurtTrack"))}">${track("health")}${track("morale")}</select></div></div>
<div data-gaze hidden>${gmBlank({ label: t("Gaze"), name: "gaze", low: gazeLow, high: gazeHigh })}</div>
<div class="form-group" data-stage hidden><label>${esc(t("Stage"))}</label><div class="form-fields"><input type="checkbox" name="stage" checked></div></div>
${customFields(item.parent)}
${blows.length ? `<div class="form-group" hidden><label>${esc(guards("Attack"))}</label><div class="form-fields"><select name="blow">${blows.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}${b.far ? ` (${esc(guards("Far"))})` : ""}</option>`).join("")}</select></div></div>` : ""}
${buys.some((r) => r.stat === "bond") ? `<div class="form-group" hidden><label>${esc(game.i18n?.localize("SOTS-EXTRAS.Bond.Animal") ?? "")}</label><div class="form-fields"><select name="animal">${near.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div></div>` : ""}
${ally.length ? `<div class="form-group"><label>${esc(t("For"))}</label><div class="form-fields"><select name="for"><option value="">${esc(t("Self"))}</option>${ally.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join("")}</select></div></div>` : ""}</fieldset>`;
}

/** @typedef {{changes?: import("../rules/undo.mjs").Change[], made?: string[], ended?: import("../rules/undo.mjs").Ended[], name?: string, on?: string}} Done what a purchase did: name: as its card says it; on: whom, in words */
/** @typedef {{ready: Ready, actor: any, got: Record<string, any>}} Deal what is bought, by whom, and the window's values */

/** Ends what goes on hurting someone; another player's hero is the GM's to write to, and its card has the Undo. */
async function cure(/** @type {Deal} */ { actor, got }) {
  const [who, id] = String(got.cures ?? "").split("|", 2);
  const sick = harmed(actor).find((h) => h.actor.id === who && h.id === id);
  if (!sick) return {};
  if (sick.actor.isOwner) return { ...(await swap(sick.actor, [id])), on: sick.name };
  await relay("cured", { on: sick.actor.uuid, id, from: actor.uuid });
  return { on: sick.name };
}

/** Wakes someone; the tracker is the GM's to write to, and its card has the Undo. */
async function wake(/** @type {Deal} */ { actor, got }) {
  const who = asleep(actor).find((/** @type {any} */ a) => a.uuid === got.wakes);
  if (!who) return {};
  if (game.user?.isGM) return { ...(await wakeUp(who)), on: who.name };
  await relay("woken", { on: who.uuid, from: actor.uuid });
  return { on: who.name };
}

/**
 * What is done at once, and leaves no effect on anyone.
 * @type {Partial<Record<string, (deal: Deal) => Promise<Done>>>}
 */
const AT_ONCE = {
  wealth: async ({ ready, actor }) => ({ changes: await change(actor, { [`flags.${MODULE_ID}.sheet.wealth`]: wealthOf(actor.getFlag(MODULE_ID, "sheet")?.wealth) + Math.max(0, Number(ready.n) || 0) }), name: titled(ready) }),
  guard: async ({ actor, got }) => {
    const { changes, whom } = await guard(actor, String(got.blow ?? ""));
    return { changes, on: whom };
  },
  again: async ({ actor }) => ({ changes: await actAgain(actor) }),
  cures: cure,
  wakes: wake,
};

/** What is picked, as the window has it; null for nothing. */
function pickedBuy(/** @type {ReturnType<typeof offered>[number]|null|undefined} */ row, /** @type {Record<string, any>} */ got) {
  if (got.boost === CUSTOM) return readCustom(got);
  return row ? { ...row, n: row.n === null ? null : int(got.n), lasts: String(got.lasts) } : null;
}

/** Whom an effect goes on. */
function reached(/** @type {Deal} */ { ready, actor, got }, /** @type {boolean} */ onOne) {
  const foes = (/** @type {{uuid: string}[]} */ list) => list.map((f) => foundry.utils.fromUuidSync(f.uuid));
  const reach = reaches(ready.stat);
  if (ready.stat === "bond") return animals().filter((a) => a.id === got.animal);
  if (reach === "foes") return foes(foesHere());
  if (takesFoe(ready.stat) || onOne) return foes(foesHere().filter((f) => f.id === got.foe));
  return reach === "party" ? [actor, ...others(actor).map((h) => game.actors?.get(h.id))] : [got.for ? game.actors?.get(String(got.for)) : actor];
}

/** What hurts someone each round, as the window has it; nothing for any other effect. */
const goesOn = (/** @type {{stat: string, n: unknown}} */ { stat, n }, /** @type {unknown} */ rounds, /** @type {unknown} */ track) => (stat === "hurts" ? { goes: { formula: String(whole(n)), left: whole(rounds) || null, track: /** @type {"health"|"morale"} */ (track === "morale" ? "morale" : "health"), bare: true } } : {});

/** Puts an effect on each of these, by the GM's client on those that are not this user's; what stood there before is for the Undo. */
async function putOnEach(/** @type {any[]} */ targets, /** @type {Ready} */ puts, /** @type {any} */ actor, /** @type {Record<string, any>} */ how) {
  const ended = [];
  for (const target of targets) {
    const paid = /** @type {any} */ ({ ...how, ...(target === actor ? {} : { from: String(actor.uuid) }) });
    if (!target.isOwner) {
      await relay("effect", { on: target.uuid, ready: puts, paid });
      continue;
    }
    const before = onNow(target, puts.id);
    if (before) ended.push({ on: String(target.uuid), data: before.toObject() });
    await putOn(target, grown(puts, before), paid);
  }
  return ended;
}

/** What is put on whoever it is for: the stage follows the effect of being in the spirit world, or of seeing it, for as long as this says. */
function effectFor(/** @type {Ready} */ ready, /** @type {boolean} */ stage) {
  if (isTold(ready.stat)) return null;
  const side = spiritSide(ready.stat);
  if (!side) return ready;
  const spirit = stage ? kindOf(side) : null;
  return spirit ? { ...spirit, lasts: ready.lasts } : null;
}

/**
 * Puts on what the window says the point buys.
 * @param {any} item the ability it comes from, or the item that gives it
 * @param {Record<string, any>} got the window's values
 * @param {Way} [way] what it is spent as
 * @returns {Promise<Buy|null>} null when it buys nothing
 */
export async function buy(item, got, way = waysOf(item)[0]) {
  if (!got.boost) return null;
  const row = got.boost === CUSTOM ? null : offered(item, way).find((r) => r.id === got.boost);
  const picked = pickedBuy(row, got);
  if (!picked) return null;
  const [actor, onOne] = [item.parent, Boolean(row?.foe)];
  const made = picked.stat === "bond" ? bondedTo(picked, actor) : forOne(picked, actor, got);
  if (!made) return null;
  // solid for the one who paid alone
  const ready = made.stat === "solid" ? { ...made, id: `${made.id}-${actor.id}`, of: String(actor.id) } : made;
  const deal = { ready, actor, got };
  const bought = { name: ready.name, img: ready.icon || "icons/svg/aura.svg", color: colorFor(item, way), on: "", ends: "" };
  /** a purchase nothing of which stays on anyone */
  const done = (/** @type {Done} */ { name = ready.name, on = "", ...what }) => ({ made: [], ended: [], asks: row?.asks === true, bought: { ...bought, name, on }, ...what });
  const atOnce = AT_ONCE[ready.stat];
  if (atOnce) return done(await atOnce(deal));
  const loss = ready.stat === "gaze" && whole(got.gaze);
  if (loss) await postHarm({ name: ready.name, formula: String(loss), on: actor, track: "morale" });
  const puts = effectFor(ready, Boolean(got.stage));
  // the table tells the rest: nothing goes on anyone
  if (!puts) return done({});
  /** @type {any[]} */
  const targets = [...new Set(reached(deal, onOne))].filter(Boolean);
  if (!targets.length) return null;
  // what it does, where only the table says: its name on the target tells
  if (onOne && ready.stat === "note" && toldOf(got)) ready.name = `${ready.name}: ${toldOf(got)}`;
  const ended = await putOnEach(targets, puts, actor, { ability: way.key, ...goesOn(ready, got.rounds, got.hurtTrack) });
  return {
    made: targets.map((x) => `${x.uuid}.ActiveEffect.${fixedId(puts.id)}`),
    ended,
    asks: row?.asks === true,
    bought: { ...bought, name: titled(ready), on: whomSays(ready.stat, targets[0], actor), ends: ready.lasts },
  };
}

/** Whom it went on, in words; "" for the one who paid. */
function whomSays(/** @type {string} */ stat, /** @type {any} */ first, /** @type {any} */ actor) {
  const reach = reaches(stat);
  if (reach) return t(`All.${reach}`);
  return first === actor ? "" : String(first.name);
}

/** An effect as it goes on: one whose points add up has what was there already on top. */
const grown = (/** @type {Ready} */ ready, /** @type {any} */ before) => (before && grows(ready.stat) ? { ...ready, n: (ready.n ?? 0) + (numberOf(before) ?? 0) } : ready);

const titled = (/** @type {Ready} */ { name, n, how }) => (n === null ? name : `${name} ${how === "add" && n > 0 ? "+" : ""}${n}`);

/** Whether the table has this effect put on a foe. */
const forFoe = (/** @type {string} */ id) => getTable("effects").some((r) => r.foe === true && String(r.key ?? r.name) === id);

/** Whether an effect asked for is one for such a target: an animal the user sees for a bond, else a foe or a hero. */
function isFor(/** @type {any} */ { stat, id }, /** @type {any} */ target, /** @type {any} */ user) {
  if (stat === "bond") return target?.type === "npc" && target.testUserPermission(user, "LIMITED");
  return target?.type === (reaches(stat) === "foes" || takesFoe(stat) || forFoe(String(id)) ? "npc" : "pc");
}

/** Whether the window could have said this of an effect. */
function couldSay(/** @type {any} */ ready) {
  const { stat, how, lasts } = /** @type {Partial<ReturnType<typeof effectColumns>>} */ (effectColumns());
  if (!stat?.includes(ready.stat) || !how?.includes(ready.how) || !lasts?.includes(ready.lasts)) return false;
  return (ready.n === null || Number.isInteger(ready.n)) && (ready.of === undefined || /^[\w-]+$/u.test(ready.of));
}

export function registerBuy() {
  // another hero's poison ended: by the GM, for whoever paid from a hero of their own
  onRelay("cured", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const [target, from] = [data?.on, data?.from].map((uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(String(uuid ?? ""), { strict: false })));
    const user = game.users?.get(userId);
    const effect = target && effectsOn(target).find((e) => e.getFlag(MODULE_ID, "effect") === data.id && e.getFlag(MODULE_ID, "goes"));
    if (!user || !effect || !from?.testUserPermission(user, "OWNER")) return;
    const name = effect.name;
    await tell(target, `<p>${esc(t("Cured", { name: target.name, what: name }))}</p>`, await swap(target, [String(data.id)]));
  });
  // someone woken by a point of a hero's: the GM's client clears the mark and the tracker
  onRelay("woken", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const [target, from] = [data?.on, data?.from].map((uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(String(uuid ?? ""), { strict: false })));
    const user = game.users?.get(userId);
    if (!user || !target?.statuses?.has("unconscious") || !from?.testUserPermission(user, "OWNER")) return;
    await tell(target, `<p>${esc(t("Woken", { name: target.name, by: from.name }))}</p>`, await wakeUp(target));
  });
  onRelay("effect", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const [target, from] = [data?.on, data?.paid?.from].map((uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(String(uuid ?? ""), { strict: false })));
    const user = game.users?.get(userId);
    const ready = data?.ready ?? {};
    // a player buys for another hero, or an animal they see, from a hero of their own, and only what the window could have said
    if (!user || !isFor(ready, target, user) || !from?.testUserPermission(user, "OWNER") || !couldSay(ready)) return;
    // what it stands in for comes back with the buyer's Undo
    const had = onNow(target, String(ready.id));
    const before = had?.toObject();
    const said = data.paid.goes;
    await putOn(target, { id: String(ready.id), name: String(ready.name), icon: String(ready.icon ?? ""), stat: ready.stat, how: ready.how, n: grown(ready, had).n, lasts: ready.lasts, ...(ready.of ? { of: ready.of } : {}) }, { ability: String(data.paid.ability ?? ""), ...(said ? goesOn(ready, said.left, said.track) : {}), from: String(from.uuid), ...(before ? { before } : {}) });
  });
  // the points spent, where each adds as much again
  document.addEventListener("input", (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    const picked = /** @type {HTMLInputElement|null} */ (el.name === "spend" ? (el.form?.querySelector(".sots-buys [name=boost]:checked") ?? null) : null);
    const n = /** @type {HTMLInputElement|null} */ (picked?.form?.elements.namedItem("n") ?? null);
    if (n && grows(picked?.dataset.stat ?? "")) n.value = String((Number(picked?.dataset.n) || 1) * Math.max(1, Number(el.value) || 0));
  });
  document.addEventListener("change", (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    if (!el.form?.elements.namedItem("of") || !["boost", "stat"].includes(el.name)) return;
    if (el.form.querySelector(".sots-buys")) followBuy(el.form, el.name === "boost");
    else followStat(el.form);
  });
}
