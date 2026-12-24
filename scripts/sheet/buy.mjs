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
import { wakeUp } from "../rules/defeat.mjs";
import { harmId, postHarm } from "../rules/harm.mjs";
import { change, tell } from "../rules/undo.mjs";
import { wealthOf } from "./homes.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable } from "../rules/table-store.mjs";
import { askButton, gmBlank, toldOf } from "./told.mjs";
import { groupColor, itemColor, placeOf } from "./ability-groups.mjs";
import { nameOf, waysOf } from "../rules/ranks.mjs";
import { MODULE_ID } from "./pack.mjs";
import { esc, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { actorWith } from "../find.mjs";

/** @typedef {import("../rules/effects.mjs").Ready} Ready */
/** @typedef {import("../rules/ranks.mjs").Way} Way */
/** @typedef {{made: string[], ended: import("../rules/undo.mjs").Ended[], bought: Bought, asks: boolean, changes?: import("../rules/undo.mjs").Change[]}} Buy changes: what else it changed; asks: whether the GM may refuse it */
/** @typedef {{name: string, img: string, color: string, on: string, ends: string}} Bought what the card shows of it; on: whose it is, when it is not the spender */

const t = words("Buy");

/** The other heroes at the table; a player's point reaches someone else's only while a GM is here to write it. */
const others = (/** @type {any} */ actor) => heroes().filter((h) => h.id !== actor?.id && (gmHere() || actorWith(h.id)?.isOwner));

/**
 * A point spent of an Ally or an Enemy, a Favor or a Grudge: a line that says so, with a blank for what it does.
 * @param {any} actor
 * @param {{name: string, side: "for"|"against"}} entry
 * @param {import("../rules/undo.mjs").Change[]} [changes] what it took, for the Undo
 * @param {{once?: boolean, secret?: boolean}} [how] once: a Favor or a Grudge; secret: told to the GMs alone, as an Enemy's point spent from the sheet is
 */
export const sayFaction = (actor, { name, side }, changes = [], { once = false, secret = false } = {}) => tell(actor, `<p>${esc(t("SpentFaction", { who: actor.name, side: t(`side.${once ? "once" : "rank"}.${side}`), name: name || "…" }))}</p>`, { changes, told: { blank: true }, ...(secret ? { gm: String(actor.name) } : {}) });

/** What goes on hurting this hero or another, which an antidote may end. */
const harmed = (/** @type {any} */ actor) => [actor, ...others(actor).map((h) => game.actors?.get(h.id))].filter(Boolean).flatMap((a) => effectsOn(a).filter((e) => e.getFlag(MODULE_ID, "goes") && String(e.getFlag(MODULE_ID, "effect")) !== harmId("burns")).map((e) => ({ actor: a, id: String(e.getFlag(MODULE_ID, "effect")), name: `${a.name}: ${e.name}` })));

/** Who is unconscious and may be woken: another hero, or a foe while a GM is here to do it. */
const asleep = (/** @type {any} */ actor) => /** @type {any[]} */ ([...others(actor).map((h) => game.actors?.get(h.id)), ...(gmHere() ? foesHere().map((f) => foundry.utils.fromUuidSync(f.uuid)) : [])]).filter((/** @type {any} */ a) => a && a !== actor && a.statuses.has("unconscious"));

/** The colour of the group of what a point is spent as. */
const colorFor = (/** @type {any} */ item, /** @type {Way} */ way) => groupColor(placeOf(way.key)?.group ?? "") || itemColor(item);

/** A colour as a style of its own, where there is one. */
const coin = (/** @type {string} */ name, /** @type {string} */ color) => (/^#[\da-f]{6}$/iu.test(color) ? `style="--sots-extras-${name}: ${color}"` : "");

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

/**
 * Shows the fields what is picked has, filled in from it.
 * @param {HTMLFormElement} form
 * @param {boolean} [fill] a new pick brings its own numbers
 */
export function followBuy(form, fill = false) {
  const picked = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=boost]:checked"));
  if (!picked) return;
  const field = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.elements.namedItem(name));
  const [off, own] = [picked.value === OFF, picked.value === CUSTOM];
  const [stat, how, n, lasts] = ["stat", "how", "n", "lasts"].map(field);
  if (!stat || !how || !n || !lasts) return;
  if (fill && !own && !off) {
    [stat.value, how.value, n.value, lasts.value] = [picked.dataset.stat ?? "", picked.dataset.how ?? "", picked.dataset.n ?? "", picked.dataset.lasts ?? ""];
  }
  const points = field("spend");
  if (fill && points) {
    // what the pick takes, as far as the pool goes
    points.value = String(Math.min(Number(points.max), Number(picked.dataset.points ?? 1)));
    points.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // what is lent against a foe is for someone else
  const whose = /** @type {HTMLSelectElement|null} */ (form.elements.namedItem("for"));
  if (fill && whose && onFoe(stat.value) && !whose.value) whose.value = whose.options.item(1)?.value ?? "";
  if (fill && points && grows(stat.value)) n.value = String((Number(picked.dataset.n) || 1) * Number(points.value));
  followStat(form);
  const onOne = "foe" in picked.dataset;
  if (onOne) field("foe")?.closest(".form-group")?.toggleAttribute("hidden", false);
  // the book's range is a hint beside the number, as for any the GM settles
  const { poisonMoreLow, poisonMoreHigh } = rulesValues();
  for (const [key, edge] of /** @type {const} */ ([["low", poisonMoreLow], ["high", poisonMoreHigh]])) {
    if (stat.value === "more" && typeof edge === "number") n.dataset[key] = String(edge);
    else Reflect.deleteProperty(n.dataset, key);
  }
  n.removeAttribute("data-outside");
  const show = (/** @type {string} */ name, /** @type {boolean} */ on) => field(name)?.closest(".form-group")?.toggleAttribute("hidden", !on);
  for (const name of ["label", "stat"]) show(name, own);
  if (off) for (const name of ["n", "of", "foe"]) show(name, false);
  how.hidden = !own;
  const bond = !own && !off && stat.value === "bond";
  form.querySelector(".sots-buys-open")?.toggleAttribute("hidden", !("open" in picked.dataset));
  form.querySelector("[data-gaze]")?.toggleAttribute("hidden", stat.value !== "gaze" || off);
  form.querySelector("[data-stage]")?.toggleAttribute("hidden", !spiritSide(stat.value) || off);
  form.querySelector("[data-cures]")?.toggleAttribute("hidden", stat.value !== "cures" || off);
  form.querySelector("[data-wakes]")?.toggleAttribute("hidden", stat.value !== "wakes" || off);
  form.querySelector("[data-each-round]")?.toggleAttribute("hidden", stat.value !== "hurts" || off);
  show("lasts", !off && stat.value !== "hurts" && stat.value !== "cures" && !isTold(stat.value));
  show("for", !off && stat.value !== "cures" && !isTold(stat.value) && !reaches(stat.value) && !takesFoe(stat.value) && !spiritSide(stat.value) && !bond && !onOne);
  show("animal", bond);
  show("blow", !own && !off && stat.value === "guard");
  const label = n.closest(".form-group")?.querySelector("label");
  if (label) label.textContent = own ? (game.i18n?.localize("SOTS-EXTRAS.Effects.Form.By") ?? "") : t(how.value === "least" ? "Least" : "Add", { what: game.i18n?.localize(`SOTS-EXTRAS.Rules.Choice.${stat.value}`) ?? "" });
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
  const n = int(got.n);
  const pickedEffect = () => {
    if (got.boost === CUSTOM) return readCustom(got);
    return row ? { ...row, n: row.n === null ? null : n, lasts: String(got.lasts) } : null;
  };
  const picked = pickedEffect();
  if (!picked) return null;
  const actor = item.parent;
  const bond = picked.stat === "bond";
  const made = bond ? bondedTo(picked, actor) : forOne(picked, actor, got);
  if (!made) return null;
  // solid for the one who paid alone
  const ready = made.stat === "solid" ? { ...made, id: `${made.id}-${actor.id}`, of: String(actor.id) } : made;
  const asks = row?.asks === true;
  // the table tells the rest: nothing goes on anyone
  /** a purchase nothing of which stays on anyone */
  const done = (what = {}, name = ready.name, on = "") => ({ made: [], ended: [], asks, bought: { name, img: ready.icon || "icons/svg/aura.svg", color: colorFor(item, way), on, ends: "" }, ...what });
  if (ready.stat === "wealth") return done({ changes: await change(actor, { [`flags.${MODULE_ID}.sheet.wealth`]: wealthOf(actor.getFlag(MODULE_ID, "sheet")?.wealth) + Math.max(0, Number(ready.n) || 0) }) }, titled(ready));
  if (ready.stat === "guard") {
    const { changes, whom } = await guard(actor, String(got.blow ?? ""));
    return done({ changes }, ready.name, whom);
  }
  if (ready.stat === "again") return done({ changes: await actAgain(actor) });
  if (ready.stat === "cures") {
    const [who, id] = String(got.cures ?? "").split("|", 2);
    const sick = harmed(actor).find((h) => h.actor.id === who && h.id === id);
    if (!sick) return done();
    // someone else's hero is the GM's to write to; its card has the Undo
    if (!sick.actor.isOwner) {
      await relay("cured", { on: sick.actor.uuid, id, from: actor.uuid });
      return done({}, ready.name, sick.name);
    }
    return done(await swap(sick.actor, [id]), ready.name, sick.name);
  }
  if (ready.stat === "wakes") {
    const who = asleep(actor).find((/** @type {any} */ a) => a.uuid === got.wakes);
    if (!who) return done();
    // the tracker is the GM's to write to; its card has the Undo
    if (!game.user?.isGM) {
      await relay("woken", { on: who.uuid, from: actor.uuid });
      return done({}, ready.name, who.name);
    }
    return done(await wakeUp(who), ready.name, who.name);
  }
  const loss = ready.stat === "gaze" ? whole(got.gaze) : 0;
  if (loss) await postHarm({ name: ready.name, formula: String(loss), on: actor, track: "morale" });
  const side = spiritSide(ready.stat);
  if (isTold(ready.stat) || (side && !got.stage)) return done();
  // the stage follows the effect of being there, or of seeing it, for as long as this says
  const spirit = side ? kindOf(side) : null;
  if (side && !spirit) return done();
  const puts = spirit ? { ...spirit, lasts: ready.lasts } : ready;
  const reach = reaches(ready.stat);
  const reached = () => {
    if (bond) return animals().filter((a) => a.id === got.animal);
    if (reach === "foes") return foesHere().map((f) => foundry.utils.fromUuidSync(f.uuid));
    if (takesFoe(ready.stat) || row?.foe) return foesHere().filter((f) => f.id === got.foe).map((f) => foundry.utils.fromUuidSync(f.uuid));
    return reach === "party" ? [actor, ...others(actor).map((h) => game.actors?.get(h.id))] : [got.for ? game.actors?.get(String(got.for)) : actor];
  };
  /** @type {any[]} */
  const targets = [...new Set(reached())].filter(Boolean);
  if (!targets.length) return null;
  const ability = way.key;
  const ended = [];
  // what it does, where only the table says: its name on the target tells
  if (row?.foe && ready.stat === "note" && toldOf(got)) ready.name = `${ready.name}: ${toldOf(got)}`;
  const goes = ready.stat === "hurts" ? { goes: { formula: String(Math.max(0, Number(ready.n) || 0)), left: whole(got.rounds) || null, track: /** @type {"health"|"morale"} */ (got.hurtTrack === "morale" ? "morale" : "health"), bare: true } } : {};
  for (const target of targets) {
    const paid = { ability, ...goes, ...(target === actor ? {} : { from: String(actor.uuid) }) };
    if (!target.isOwner) {
      await relay("effect", { on: target.uuid, ready: puts, paid });
      continue;
    }
    const before = onNow(target, puts.id);
    if (before) ended.push({ on: String(target.uuid), data: before.toObject() });
    await putOn(target, grown(puts, before), paid);
  }
  const onWhom = () => {
    if (reach) return t(`All.${reach}`);
    return targets[0] === actor ? "" : String(targets[0].name);
  };
  return {
    made: targets.map((x) => `${x.uuid}.ActiveEffect.${fixedId(puts.id)}`),
    ended,
    asks,
    bought: { name: titled(ready), img: ready.icon || "icons/svg/aura.svg", color: colorFor(item, way), on: onWhom(), ends: ready.lasts },
  };
}

/** An effect as it goes on: one whose points add up has what was there already on top. */
const grown = (/** @type {Ready} */ ready, /** @type {any} */ before) => (before && grows(ready.stat) ? { ...ready, n: (ready.n ?? 0) + (numberOf(before) ?? 0) } : ready);

const titled = (/** @type {Ready} */ { name, n, how }) => (n === null ? name : `${name} ${how === "add" && n > 0 ? "+" : ""}${n}`);

/**
 * Who spent what, in words.
 * @param {any} item
 * @param {number} n
 * @param {Way} [way] what they are spent as, where an item lets them be another's
 * @param {{n: number, name: string}|null} [hall] how many of them are the sanctum's
 */
export const spentHtml = (item, n, way, hall = null) =>
  `<p>${t(`${n === 1 ? "SpentOne" : "Spent"}${way?.by ? "As" : ""}`, { who: `<b>${esc(item.parent?.name)}</b>`, n, ability: `<b>${esc(item.name)}</b>`, ...(way?.by ? { as: `<b>${esc(nameOf(item.parent, way.key))}</b>`, item: esc(way.by) } : {}) })}${hall ? ` ${esc(game.i18n?.format("SOTS-EXTRAS.Sanctum.From", hall))}` : ""}</p>`;

/**
 * What was bought, as a line of the card.
 * @param {Bought} bought
 */
export const boughtHtml = ({ name, img, color, on, ends }) => `<p class="sots-bought"><i class="sots-coin" ${coin("coin", color)}><img src="${esc(img)}" alt=""></i><span><b>${esc(name)}</b>${on ? ` ${esc(t("On", { name: on }))}` : ""}${ends ? `<small>${esc(game.i18n?.localize(`SOTS-EXTRAS.Effects.Until.${ends}`) ?? ends)}</small>` : ""}</span></p>`;

/** Whether the table has this effect put on a foe. */
const forFoe = (/** @type {string} */ id) => getTable("effects").some((r) => r.foe === true && String(r.key ?? r.name) === id);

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
    const { stat, how, lasts } = /** @type {Partial<ReturnType<typeof effectColumns>>} */ (effectColumns());
    const ready = data?.ready ?? {};
    // a player buys for another hero, or an animal they see, from a hero of their own, and only what the window could have said
    const fits = ready.stat === "bond" ? target?.type === "npc" && user && target.testUserPermission(user, "LIMITED") : target?.type === (reaches(ready.stat) === "foes" || takesFoe(ready.stat) || forFoe(String(ready.id)) ? "npc" : "pc");
    if (!user || !fits || !from?.testUserPermission(user, "OWNER")) return;
    if (!stat?.includes(ready.stat) || !how?.includes(ready.how) || !lasts?.includes(ready.lasts) || !(ready.n === null || Number.isInteger(ready.n)) || (ready.of !== undefined && !/^[\w-]+$/u.test(ready.of))) return;
    // what it stands in for comes back with the buyer's Undo
    const had = onNow(target, String(ready.id));
    const before = had?.toObject();
    const said = data.paid.goes;
    const goes = ready.stat === "hurts" && said ? { goes: { formula: String(whole(ready.n)), left: whole(said.left) || null, track: /** @type {"health"|"morale"} */ (said.track === "morale" ? "morale" : "health"), bare: true } } : {};
    await putOn(target, { id: String(ready.id), name: String(ready.name), icon: String(ready.icon ?? ""), stat: ready.stat, how: ready.how, n: grown(ready, had).n, lasts: ready.lasts, ...(ready.of ? { of: ready.of } : {}) }, { ability: String(data.paid.ability ?? ""), ...goes, from: String(from.uuid), ...(before ? { before } : {}) });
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
