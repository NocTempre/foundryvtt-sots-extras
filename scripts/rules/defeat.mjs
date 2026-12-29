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
import { ask, field } from "../sheet/ask.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { isBout } from "./bout.mjs";
import { BLEEDS, nowOf } from "./effects.mjs";
import { combatantOf, fight } from "./field.mjs";
import { isOut } from "./fight-math.mjs";
import { myHero } from "./corruption.mjs";
import { endsOf } from "./foe-ends.mjs";
import { answersFor, followTest, onFollowed } from "./follow.mjs";
import { rulesValues } from "./rules.mjs";
import { change as changeOn, noted, tell } from "./undo.mjs";
import { onCard, onPress, postCard, redrawCards } from "../chat.mjs";
import { esc, minutesSaid, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { seenName } from "./sides.mjs";

/** @typedef {"health"|"morale"} Track */

/** @type {((actor: any) => Promise<void>)[]} */
const risen = [];
/** Says what else is taken back when a foe stands up again, each before the next look at it. */
export const onRisen = (/** @type {(actor: any) => Promise<void>} */ then) => risen.push(then);

const t = words("Defeat");
/** The combatant's flag for a mark this module made: the track that made it. */
const FELL = "fell";
/** The actor's flag for whoever turned traitor when their Morale last broke. */
const TRAITOR = "traitor";
/** The effects of a failed Health test, as Foundry names them. */
const OUT = "unconscious";

/** What bleeding costs someone, and the minutes between two losses, 0 where nobody said: their own effect's numbers, or the rules' while they have none. */
export function bleedOf(/** @type {any} */ actor) {
  const now = nowOf(actor);
  if (now.bleeds !== undefined) return { n: int(now.bleeds), every: int(now.bleedEvery) };
  const { bleedLoss, bleedEvery } = rulesValues();
  return { n: int(bleedLoss), every: int(bleedEvery) };
}

/** One of the lines on bleeding, which leaves the time out where nobody said it. */
const bleedSays = (/** @type {string} */ key, /** @type {{n: number, every: number}} */ { n, every }, name = "") => t(every ? `${key}Every` : key, { n, name, time: every ? minutesSaid(every) : "" });

/**
 * Sets or clears one of Foundry's own status effects.
 * @param {any} actor
 * @param {string} id
 * @param {boolean} active
 */
export async function mark(actor, id, active) {
  if (CONFIG.statusEffects.some((/** @type {any} */ e) => e.id === id) && actor.statuses.has(id) !== active) await actor.toggleStatusEffect(id, { active, overlay: id === /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED });
}

/**
 * Strikes a combatant through, or puts it back, as the tracker's own button does.
 * @param {any} c
 * @param {Track|""} track what took it down; none puts it back
 */
async function strike(c, track) {
  if (!c || Boolean(track) === Boolean(c.getFlag(MODULE_ID, FELL)) || (track && isBout(c.parent))) return;
  await c.update({ defeated: Boolean(track), [`flags.${MODULE_ID}.${FELL}`]: track || removal() });
  if (c.actor) await mark(c.actor, /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED, Boolean(track));
}

/**
 * A foe's tracks, looked at again: out of Health or Morale, it is defeated; one that lingers, out of both.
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
  const has = /** @type {Track[]} */ (["health", "morale"]).filter((k) => !lacksTrack(actor, k) && int(actor.system.resources?.[k]?.max) > 0);
  const gone = has.map((k) => int(actor.system.resources[k].value) <= Math.min(0, int(actor.system.resources[k].min)));
  // or what binds it is broken, whatever it has left
  const spent = isOut(gone, nowOf(actor).linger === true) ? has[gone.indexOf(true)] : undefined;
  const out = endsOf(actor)?.broken ? "health" : spent;
  if (out && !c.defeated) await strike(c, out);
  else if (!out && c.getFlag(MODULE_ID, FELL)) {
    await strike(c, "");
    for (const then of risen) await then(c.actor);
  }
}

/**
 * Posts a line about a hero, with what may be done about it.
 * @param {any} actor
 * @param {string} body
 * @param {any} [flag]
 */
const say = (actor, body, flag) =>
  postCard(actor, body, { flags: flag ? { defeat: { actor: actor.uuid, ...flag } } : {} });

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
  const loss = bleedOf(actor);
  const buttons = bleeds
    ? `<button type="button" data-sots-stable data-board>${esc(t(typeof rules.stabilizeTest === "number" ? "Stabilize" : "StabilizeOpen", { n: int(rules.stabilizeTest) }))}</button>`
    : "";
  // a broken nerve is the player's to tell: fainted, fled or gave up (core p. 82)
  await say(actor, `<p>${esc(t(track === "health" ? "Unconscious" : "OutOfScene", { name: seenName(actor) }))}${bleeds ? ` <span data-sots-bleeds>${esc(bleedSays("Bleeds", loss))}</span>` : ""}</p>${buttons}`, { track, why: track === "morale" });
}

/**
 * A hero fell past a track's last band.
 * @param {any} actor
 * @param {Track} track
 */
export async function pastLast(actor, track) {
  await relay("out", { actor: actor.uuid, track, bleeds: false });
  if (track !== "morale") return;
  // what was chosen of an earlier break says nothing of this one
  if (isTraitor(actor)) await actor.unsetFlag(MODULE_ID, TRAITOR);
  const buttons = int(rulesValues().brokenBonus) > 0 ? `<button type="button" data-sots-broken="yes">${esc(t("Broken"))}</button><button type="button" data-sots-broken="no">${esc(t("Traitor"))}</button>` : "";
  await say(actor, `<p>${esc(t("Choose", { name: seenName(actor) }))}</p>${buttons}`, { track, why: true });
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

/**
 * Wakes someone without healing them (core p. 27): no longer unconscious, and back in the fight.
 * @param {any} actor
 * @returns {Promise<{changes: import("./undo.mjs").Change[], ended: import("./undo.mjs").Ended[]}>} for the Undo
 */
export async function wakeUp(actor) {
  const c = combatantOf(actor);
  const struck = c?.getFlag(MODULE_ID, FELL) === "health";
  const ids = [OUT, ...(struck ? [/** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED] : [])];
  const ended = [...actor.effects].filter((/** @type {any} */ e) => ids.some((id) => e.statuses.has(id))).map((/** @type {any} */ e) => ({ on: String(actor.uuid), data: e.toObject() }));
  const changes = struck ? await changeOn(c, { defeated: false, [`flags.${MODULE_ID}.${FELL}`]: "" }) : [];
  if (ended.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ended.map((e) => e.data._id));
  return { changes, ended };
}

/** Whether a hero turned traitor in place of breaking, and so is not out of the scene for it (core p. 82). */
export const isTraitor = (/** @type {any} */ actor) => actor?.getFlag?.(MODULE_ID, TRAITOR) === true;

/** How often a hero's Morale has been broken: what an attacker who would possess them gains. */
export const possessionBonus = (/** @type {any} */ actor) => int(rulesValues().brokenBonus) * int(actor?.getFlag?.(MODULE_ID, "sheet")?.broken);

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
function onClick(button, message) {
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(message?.getFlag(MODULE_ID, "defeat")?.actor ?? "")));
  if (!actor) return;
  if ("sotsStable" in button.dataset) {
    const item = myHero()?.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).heals === "health");
    if (!item) {
      void ui.notifications?.warn(t("NoHealer"), { console: false });
      return;
    }
    void followTest(item, rulesValues().stabilizeTest ?? null, { kind: "stable", actor: actor.uuid });
    return;
  }
  if (!actor.isOwner) return;
  button.disabled = true;
  void relay("broken", { message: message.id, broken: button.dataset.sotsBroken === "yes" });
}

/**
 * Time passes without help: the bleeding hero loses what their effect says, or
 * what the GM types on the board, which opens by itself where nobody said.
 * @param {any} actor
 * @param {boolean} asked whether to open the board
 */
export async function loseBlood(actor, asked) {
  const item = actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "health");
  if (!actor.statuses.has(BLEEDS) || !item) {
    void ui.notifications?.info(t("NotBleeding", { name: seenName(actor) }));
    return;
  }
  const { n: usual } = bleedOf(actor);
  const got = await ask(t("Loss"), `${boardHead({ name: t("Loss"), who: seenName(actor), track: "health" })}${field(t("Loss"), "n", usual || "", { type: "number", min: 0, step: 1 })}`, t("Lose"), {}, { board: asked || !usual });
  const n = whole(got?.n);
  if (!n) return;
  const changes = await changeOn(item, { "system.pool": int(item.system.pool) - n });
  await tell(actor, `<p>${esc(bleedSays("Bled", { ...bleedOf(actor), n }, seenName(actor)))}</p>`, { changes });
}

/**
 * Keeps a card in step with its hero, and the choice of a broken Morale to its player.
 * @param {any} message
 * @param {HTMLElement} html
 */
function liven(message, html) {
  const flag = message.getFlag(MODULE_ID, "defeat");
  if (!flag) return;
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor));
  // the GM may have changed the numbers for this hero since the card was posted
  if (actor?.statuses.has(BLEEDS)) html.querySelector("[data-sots-bleeds]")?.replaceChildren(bleedSays("Bleeds", bleedOf(actor)));
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (html.querySelectorAll("[data-sots-broken]"))) b.disabled = !actor?.isOwner;
  if (!flag.why || !actor?.isOwner || message.getFlag(MODULE_ID, "told")?.text) return;
  // the card may be the GM's own, so what the player types goes by the GM's client
  const blank = document.createElement("input");
  Object.assign(blank, { type: "text", placeholder: t("Why"), ariaLabel: t("Why") });
  blank.dataset.sotsWhy = "";
  blank.addEventListener("change", () => {
    if (blank.value.trim()) void relay("why", { message: message.id, text: blank.value.trim() });
  });
  html.querySelector(".sots-band-card")?.append(blank);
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
  // nobody ends a friendly bout defeated
  if (isBout(combatantOf(actor)?.parent)) return;
  if (fight()) await strike(combatantOf(actor), track);
  if (track === "health") await mark(actor, OUT, true);
  if (data.bleeds) await mark(actor, BLEEDS, true);
}

/** A defeated hero who comes round: in the fight again, conscious, and no longer bleeding; on the GM's client. */
export const backUp = (/** @type {any} */ actor, /** @type {Track} */ track) => inTurn(actor, async () => {
  await change(actor, track, { stops: track === "health", back: true });
  // the fight they fell in may be over, and its mark still on them
  await mark(actor, /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED, false);
});

/**
 * What a hero whose Morale broke chose, on the GM's client: broken, which is counted, or a traitor, who is still in the fight.
 * @param {any} message
 * @param {any} data
 * @param {string} userId
 */
async function settleBreak(message, data, userId) {
  const flag = message.getFlag(MODULE_ID, "defeat");
  const actor = /** @type {any} */ (flag ? foundry.utils.fromUuidSync(flag.actor) : null);
  const user = game.users?.get(userId);
  if (!user || flag.chose || !actor?.testUserPermission(user, "OWNER")) return;
  const times = () => int(actor.getFlag(MODULE_ID, "sheet")?.broken);
  const changes = data.broken ? await noted(actor, [`flags.${MODULE_ID}.sheet.broken`], () => actor.setFlag(MODULE_ID, "sheet", { broken: times() + 1 })) : [];
  if (!data.broken) {
    await actor.setFlag(MODULE_ID, TRAITOR, true);
    // one down with their wounds as well stays down
    if (combatantOf(actor)?.getFlag(MODULE_ID, FELL) === "morale") await inTurn(actor, () => change(actor, "morale", { back: true }));
  }
  await message.update({
    content: `<div class="sots-extras sots-band-card"><p>${esc(t(data.broken ? "IsBroken" : "IsTraitor", { name: seenName(actor), n: times() }))}</p></div>`,
    [`flags.${MODULE_ID}.defeat.chose`]: data.broken ? "broken" : "traitor",
    ...(changes.length ? { [`flags.${MODULE_ID}.undo`]: { changes, made: [], tokens: null } } : {}),
  });
}

export function registerDefeat() {
  onFollowed("stable", ({ actor }, { passed, message }) => (passed ? relay("stable", { actor, test: message.id }) : null));
  Hooks.on("updateActor", (/** @type {any} */ actor, /** @type {any} */ changes) => {
    if (changes.system?.resources ?? changes.flags?.[MODULE_ID]?.foe?.ends) judge(actor);
  });
  // a token's own actor keeps its changes on the token
  Hooks.on(/** @type {any} */ ("updateActorDelta"), (/** @type {any} */ delta, /** @type {any} */ changes) => {
    if (changes.system?.resources ?? changes.flags?.[MODULE_ID]?.foe?.ends) judge(delta.syntheticActor);
  });
  // whether it lingers may change with its tracks as they are, by an effect or by a special of its own
  for (const on of ["ActiveEffect", "Item"]) {
    for (const hook of ["create", "update", "delete"]) {
      Hooks.on(/** @type {any} */ (`${hook}${on}`), (/** @type {any} */ doc) => {
        if (doc.parent) judge(doc.parent);
      });
    }
  }
  Hooks.on("updateActiveEffect", (/** @type {any} */ effect) => {
    if (effect.statuses.has(BLEEDS)) redrawCards((message) => message.getFlag(MODULE_ID, "defeat")?.actor === effect.parent?.uuid);
  });
  onCard(liven);
  onPress("[data-sots-stable], [data-sots-broken]", onClick);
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
    if (!actor?.statuses.has(BLEEDS) || !answersFor(game.users?.get(userId), test) || Number(test.rolls?.[0]?.total) < int(test.system?.difficulty?.base)) return;
    await inTurn(actor, () => mark(actor, BLEEDS, false));
    await say(actor, `<p>${esc(t("Stable", { name: seenName(actor) }))}</p>`);
  });
  onRelay("broken", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    return message ? inTurn(message, () => settleBreak(message, data, userId)) : undefined;
  });
  onRelay("why", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const flag = message?.getFlag(MODULE_ID, "defeat");
    const actor = /** @type {any} */ (flag ? foundry.utils.fromUuidSync(flag.actor) : null);
    const user = game.users?.get(userId);
    const text = String(data?.text ?? "").trim();
    if (user && text && flag.why && actor?.testUserPermission(user, "OWNER")) await message.setFlag(MODULE_ID, "told", { text });
  });
  // a foe marked by hand gives its tokens too (refresh.mjs); one its own client marks is the same update
  Hooks.on("createCombatant", (/** @type {any} */ c) => {
    if (c.actor) judge(c.actor);
  });
}
