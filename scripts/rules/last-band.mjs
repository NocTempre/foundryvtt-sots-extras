/** A hero past a track's last band, who failed a band's test, or is back from it. */
import { nowOf, BLEEDS } from "./effects.mjs";
import { int } from "../numbers.mjs";
import { rulesValues } from "./rules.mjs";
import { minutesSaid, esc, words } from "../text.mjs";
import { postCard } from "../chat.mjs";
import { relay } from "../relay.mjs";
import { seenName } from "./sides.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { combatantOf } from "./field.mjs";
import { change as changeOn } from "./undo.mjs";

/** @typedef {import("./defeat.mjs").Track} Track */

const t = words("Defeat");

/** The combatant's flag for a mark this module made: the track that made it. */
export const FELL = "fell";

/** The actor's flag for whoever turned traitor when their Morale last broke. */
export const TRAITOR = "traitor";

/** The effects of a failed Health test, as Foundry names them. */
export const OUT = "unconscious";

/** What bleeding costs someone, and the minutes between two losses, 0 where nobody said: their own effect's numbers, or the rules' while they have none. */
export function bleedOf(/** @type {any} */ actor) {
  const now = nowOf(actor);
  if (now.bleeds !== undefined) return { n: int(now.bleeds), every: int(now.bleedEvery) };
  const { bleedLoss, bleedEvery } = rulesValues();
  return { n: int(bleedLoss), every: int(bleedEvery) };
}

/** One of the lines on bleeding, which leaves the time out where nobody said it. */
export const bleedSays = (/** @type {string} */ key, /** @type {{n: number, every: number}} */ { n, every }, name = "") => t(every ? `${key}Every` : key, { n, name, time: every ? minutesSaid(every) : "" });

/**
 * Posts a line about a hero, with what may be done about it.
 * @param {any} actor
 * @param {string} body
 * @param {any} [flag]
 */
export const say = (actor, body, flag) =>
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

/** Whether a hero turned traitor in place of breaking, and so is not out of the scene for it (core p. 82). */
export const isTraitor = (/** @type {any} */ actor) => actor?.getFlag?.(MODULE_ID, TRAITOR) === true;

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

/** How often a hero's Morale has been broken: what an attacker who would possess them gains. */
export const possessionBonus = (/** @type {any} */ actor) => int(rulesValues().brokenBonus) * int(actor?.getFlag?.(MODULE_ID, "sheet")?.broken);
