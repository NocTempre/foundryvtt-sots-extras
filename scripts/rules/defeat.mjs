/**
 * Who is out of a fight. A foe whose Health or Morale runs out is marked
 * defeated in the tracker, and back in it when the hit is taken back. A hero
 * who fails a band's test, or falls past the last band, is marked the same
 * way: failing the Health test leaves them unconscious, in the second band
 * bleeding too until someone stabilizes them, and a broken Morale is counted,
 * since a possession counts it. The marks are Foundry's own, so the GM can
 * set or clear each by hand. A player's marks are made by the GM's client.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { lacksTrack } from "../sheet/layout.mjs";
import { roleOf } from "../sheet/abilities.mjs";
import { rollTest } from "../sheet/rolls.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { combatantOf, fight } from "./field.mjs";
import { takeBackRefresh } from "./refresh.mjs";
import { myHero } from "./corruption.mjs";
import { rulesValues } from "./rules.mjs";

/** @typedef {"health"|"morale"} Track */

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Defeat.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
/** The combatant's flag for a mark this module made: the track that made it. */
const FELL = "fell";
/** The effects of a failed Health test, as Foundry names them. */
const OUT = "unconscious";
const BLEEDS = "bleeding";
const gone = () => new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();

/**
 * Sets or clears one of Foundry's own status effects.
 * @param {any} actor
 * @param {string} id
 * @param {boolean} active
 */
async function mark(actor, id, active) {
  if (CONFIG.statusEffects.some((/** @type {any} */ e) => e.id === id) && actor.statuses.has(id) !== active) await actor.toggleStatusEffect(id, { active, overlay: id === /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED });
}

/**
 * Strikes a combatant through, or puts it back, as the tracker's own button does.
 * @param {any} c
 * @param {Track|""} track what took it down; none puts it back
 */
async function strike(c, track) {
  if (!c || Boolean(track) === Boolean(c.getFlag(MODULE_ID, FELL))) return;
  await c.update({ defeated: Boolean(track), [`flags.${MODULE_ID}.${FELL}`]: track || gone() });
  if (c.actor) await mark(c.actor, /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED, Boolean(track));
}

/**
 * A foe's tracks, looked at again: out of Health or Morale, it is defeated.
 * One look at a time, so quick changes to a foe never set or clear a mark twice.
 * @param {any} actor
 */
function judge(actor) {
  if (actor?.type === "npc" && game.users?.activeGM?.isSelf) void inTurn(actor, () => look(actor));
}

/** @param {any} actor */
async function look(actor) {
  const c = combatantOf(actor);
  if (!c) return;
  // a track with no maximum was never set; a foe whose low end the GM set below 0 goes down to it
  const out = /** @type {Track[]} */ (["health", "morale"]).find((k) => {
    const r = actor.system.resources?.[k];
    return !lacksTrack(actor, k) && int(r?.max) > 0 && int(r.value) <= Math.min(0, int(r.min));
  });
  if (out && !c.defeated) await strike(c, out);
  else if (!out && c.getFlag(MODULE_ID, FELL)) {
    await strike(c, "");
    await takeBackRefresh(c.actor);
  }
}

/**
 * Posts a line about a hero, with what may be done about it.
 * @param {any} actor
 * @param {string} body
 * @param {any} [flag]
 */
const say = (actor, body, flag) =>
  foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card">${body}</div>`,
    ...(flag ? { flags: { [MODULE_ID]: { defeat: { actor: actor.uuid, ...flag } } } } : {}),
  }));

/**
 * A hero failed the test a band calls for.
 * @param {any} actor
 * @param {Track} track
 * @param {number} band
 */
export async function failedBand(actor, track, band) {
  const rules = rulesValues();
  const bleeds = track === "health" && band === 2 && int(rules.bleedLoss) > 0;
  await relay("out", { actor: actor.uuid, track, bleeds });
  const buttons = bleeds
    ? `<button type="button" data-sots-stable>${esc(t("Stabilize", { n: int(rules.stabilizeTest) }))}</button><button type="button" data-sots-bleed>${esc(t("Bleed", { n: int(rules.bleedLoss) }))}</button>`
    : "";
  await say(actor, `<p>${esc(t(track === "health" ? "Unconscious" : "OutOfScene", { name: actor.name }))}${bleeds ? ` ${esc(t("Bleeds", { n: int(rules.bleedLoss) }))}` : ""}</p>${buttons}`, { track });
}

/**
 * A hero fell past a track's last band.
 * @param {any} actor
 * @param {Track} track
 */
export async function pastLast(actor, track) {
  await relay("out", { actor: actor.uuid, track, bleeds: false });
  if (track === "morale" && int(rulesValues().brokenBonus) > 0) await say(actor, `<p>${esc(t("Choose", { name: actor.name }))}</p><button type="button" data-sots-broken="yes">${esc(t("Broken"))}</button><button type="button" data-sots-broken="no">${esc(t("Traitor"))}</button>`, { track });
}

/**
 * A hero's track rose: back above the second band the bleeding stops, and
 * unharmed again they are back in the fight.
 * @param {any} actor
 * @param {Track} track
 * @param {number} band the one it stands in now
 */
export async function recovered(actor, track, band) {
  const bleeding = track === "health" && band < 2 && actor.statuses.has(BLEEDS);
  const back = band === 0 && (combatantOf(actor)?.getFlag(MODULE_ID, FELL) === track || (track === "health" && actor.statuses.has(OUT)));
  if (bleeding || back) await relay("out", { actor: actor.uuid, track, stops: bleeding, back });
}

/** How often a hero's Morale has been broken: what an attacker who would possess them gains. */
export const possessionBonus = (/** @type {any} */ actor) => int(rulesValues().brokenBonus) * int(actor?.getFlag?.(MODULE_ID, "sheet")?.broken);

/** Stabilizing tests under way: the ability's uuid, to the bleeding hero's. */
const stabilizing = new Map();

/** @param {MouseEvent} event */
function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-stable], [data-sots-bleed], [data-sots-broken]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const message = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))));
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(message?.getFlag(MODULE_ID, "defeat")?.actor ?? "")));
  if (!actor) return;
  if ("sotsStable" in button.dataset) {
    const item = myHero()?.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).heals === "health");
    if (!item) return void ui.notifications?.warn(t("NoHealer"), { console: false });
    stabilizing.set(item.uuid, actor.uuid);
    return void rollTest(item, { difficulty: int(rulesValues().stabilizeTest) });
  }
  if ("sotsBleed" in button.dataset) return void (game.user?.isGM && bleed(actor));
  if (!actor.isOwner) return;
  button.disabled = true;
  void relay("broken", { message: message.id, broken: button.dataset.sotsBroken === "yes" });
}

/**
 * Half an hour without help: the bleeding hero loses what the rules say.
 * @param {any} actor
 */
async function bleed(actor) {
  const item = actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "health");
  if (!actor.statuses.has(BLEEDS) || !item) return void ui.notifications?.info(t("NotBleeding", { name: actor.name }));
  await item.update({ "system.pool": int(item.system.pool) - int(rulesValues().bleedLoss) });
}

/**
 * Keeps the buttons to the seats that may use them: the bleeding is the GM's
 * to run, the choice of a broken Morale its player's.
 * @param {any} message
 * @param {HTMLElement} html
 */
function liven(message, html) {
  const flag = message.getFlag(MODULE_ID, "defeat");
  if (!flag) return;
  if (!game.user?.isGM) html.querySelector("[data-sots-bleed]")?.remove();
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor));
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-broken]"))) b.disabled = !actor?.isOwner;
}

/**
 * The marks on a hero, on the GM's client: out of the fight, or back in it.
 * @param {any} actor
 * @param {Track} track
 * @param {{bleeds?: boolean, stops?: boolean, back?: boolean}} data
 */
async function change(actor, track, data) {
  if (data.stops) await mark(actor, BLEEDS, false);
  if (data.back || data.stops) {
    if (data.back) {
      await strike(combatantOf(actor), "");
      if (track === "health") await mark(actor, OUT, false);
    }
    return;
  }
  if (fight()) await strike(combatantOf(actor), track);
  if (track === "health") await mark(actor, OUT, true);
  if (data.bleeds) await mark(actor, BLEEDS, true);
}

export function registerDefeat() {
  Hooks.on("updateActor", (/** @type {any} */ actor, /** @type {any} */ changes) => void (changes.system?.resources && judge(actor)));
  // a token's own actor keeps its changes on the token
  Hooks.on(/** @type {any} */ ("updateActorDelta"), (/** @type {any} */ delta, /** @type {any} */ changes) => void (changes.system?.resources && judge(delta.syntheticActor)));
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => liven(message, html));
  Hooks.once("ready", () => document.body.addEventListener("click", onClick));
  // a test to stabilize someone, once it has a result
  Hooks.on("createChatMessage", (/** @type {any} */ test, /** @type {any} */ _options, /** @type {string} */ userId) => {
    const uuid = String(test.system?.abilityUuid ?? "");
    const patient = stabilizing.get(uuid);
    if (!patient || userId !== game.user?.id || !test.rolls?.length) return;
    stabilizing.delete(uuid);
    const base = test.system?.difficulty?.base;
    if (typeof base === "number" && Number(test.rolls[0].total) >= base) void relay("stable", { actor: patient, test: test.id });
  });
  onRelay("out", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.actor)));
    const user = game.users?.get(userId);
    if (!user || !actor?.testUserPermission(user, "OWNER")) return;
    const track = data.track === "morale" ? "morale" : "health";
    await inTurn(actor, () => change(actor, track, data));
  });
  onRelay("stable", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.actor)));
    const test = /** @type {any} */ (game.messages?.get(String(data?.test)));
    // the GM checks the test was the asker's own, and good enough
    if (!actor?.statuses.has(BLEEDS) || test?.author?.id !== userId || Number(test.rolls?.[0]?.total) < int(test.system?.difficulty?.base)) return;
    await inTurn(actor, () => mark(actor, BLEEDS, false));
    await say(actor, `<p>${esc(t("Stable", { name: actor.name }))}</p>`);
  });
  onRelay("broken", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const flag = message?.getFlag(MODULE_ID, "defeat");
    const actor = /** @type {any} */ (flag ? foundry.utils.fromUuidSync(flag.actor) : null);
    const user = game.users?.get(userId);
    if (!user || flag.chose || !actor?.testUserPermission(user, "OWNER")) return;
    if (data.broken) await actor.setFlag(MODULE_ID, "sheet", { broken: int(actor.getFlag(MODULE_ID, "sheet")?.broken) + 1 });
    await message.update({ content: `<div class="sots-extras sots-band-card"><p>${esc(t(data.broken ? "IsBroken" : "IsTraitor", { name: actor.name, n: int(actor.getFlag(MODULE_ID, "sheet")?.broken) }))}</p></div>`, [`flags.${MODULE_ID}.defeat.chose`]: data.broken ? "broken" : "traitor" });
  });
  // a foe marked by hand gives its tokens too (refresh.mjs); one its own client marks is the same update
  Hooks.on("createCombatant", (/** @type {any} */ c) => void (c.actor && judge(c.actor)));
}
