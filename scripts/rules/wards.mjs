/**
 * Protective wards: points of Forgotten Lore weave one over whoever the hero
 * chooses, near enough for the points spent, with a number of uses they
 * share. A use divides one hit, after Armor or Grit; the hurt one draws on it
 * from the damage's own card, once they have seen what it does. Where no ward
 * covers them, a hero with the Flashback Talent, or one Prophecy point for it,
 * may test Preparedness to have had one woven before. A ward lasts until its
 * uses run out or the scene ends (core p. 76), in a fight or out of one, so it
 * is kept on whoever wove it. Offered once the wards table and the divisor are
 * set.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { payerOf } from "./ranks.mjs";
import { gmHere, onRelay } from "../relay.mjs";
import { fight } from "./field.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { ask } from "../sheet/ask.mjs";
import { spendInvestigative } from "../sheet/spend-board.mjs";
import { OVER, putOn } from "./effects.mjs";
import { heroesHere } from "../party.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { sync, tell } from "./undo.mjs";
import { rulesValues } from "./rules.mjs";
import { onCard, onPress, redrawCards } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { abilityOf } from "../sheet/ability-groups.mjs";
import { FLAG, kept, wovers, nameNow, loreOf, weaveWard, write } from "./weave.mjs";

const t = words("Ward");
/** The effect a point of Prophecy puts on: the Talent, for a scene. */
const FLASHBACK = "flashback";

/** @typedef {{by: string, left: number, who?: string[]}} Ward by: the name of who wove it; who: the uuids of the actors it covers */
/** @typedef {{points: number, uses: number, band: number, most: number}} Weave what so many points give: the farthest band, 0 for any, and the most people, 0 for everyone */

/**
 * The wards with uses left that cover someone.
 * @param {any} actor
 * @returns {(Ward & {id: string})[]}
 */
export const wardsOf = (actor) =>
  [...wovers()].flatMap((by) => Object.entries(kept(by)).flatMap(([id, w]) => (w && int(w.left) > 0 && w.who?.includes(String(actor?.uuid)) ? [{ id, ...w }] : [])));

/** The wards a target may draw on now. */
export const wardsOver = (/** @type {any} */ actor) => (int(rulesValues().wardDivisor) > 1 ? wardsOf(actor) : []);

/** Whether a hero has the Flashback Talent: by rank, or for a scene. */
export const hasFlashback = (/** @type {any} */ actor) => {
  const rank = rulesValues().talentRank;
  return (typeof rank === "number" && int(abilityOf(actor, "preparedness")?.system.rating) >= rank) || Boolean(actor?.statuses.has(`sots-${FLASHBACK}`));
};

/** The heroes who are here: in the fight that is on, or else in the scene. */
const heroesNow = () => /** @type {any[]} */ (fight() ? fight().combatants.filter((/** @type {any} */ c) => c.actor?.type === "pc" && !c.isDefeated).map((/** @type {any} */ c) => c.actor) : heroesHere());

/** The heroes here who could weave a ward now. */
const weavers = () => heroesNow().filter((a) => loreOf(a));

/**
 * The heroes this seat plays who can say a ward was up already: by their
 * Talent, by a point spent for it this scene, or for a point of Prophecy.
 * @returns {{actor: any, test: any, pays: any}[]} pays: the ability whose point it takes, null for none
 */
function foreseers() {
  if (typeof rulesValues().talentRank !== "number" || !weavers().length) return [];
  return heroesNow().filter((a) => a.isOwner).map((actor) => {
    const test = abilityOf(actor, "preparedness");
    const has = hasFlashback(actor);
    const prophecy = payerOf(actor, "prophecy");
    return { actor, test, pays: has ? null : prophecy, may: Boolean(test) && (has || int(prophecy?.system.pool) > 0) };
  }).filter((x) => x.may);
}

/** The button on a hit that no ward covers, for a seat that could have had one woven. */
export const flashbackButton = () => (gmHere() && foreseers().length ? ` <button type="button" data-sots-foresaw data-board>${esc(t("Foresaw"))}</button>` : "");

/** Asks who saw it coming and who wove the ward, and rolls the Preparedness test. */
async function foresee() {
  const who = foreseers();
  const lore = weavers();
  if (!who.length || !lore.length) return;
  const pick = (/** @type {string} */ label, /** @type {string} */ name, /** @type {{id: string, label: string}[]} */ all) => `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${all.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join("")}</select></div>`;
  const got = await ask(t("Foresaw"), `${boardHead({ name: t("Foresaw") })}${pick(t("ForesawBy"), "by", who.map(({ actor, pays }) => ({ id: String(actor.uuid), label: pays ? t("ForPoint", { name: nameNow(actor), ability: pays.name }) : nameNow(actor) })))}${pick(t("WovenBy"), "lore", lore.map((a) => ({ id: String(a.uuid), label: nameNow(a) })))}<div class="form-group"><label>${esc(t("Difficulty"))}</label><input type="number" name="n" min="0" step="1" required></div><p class="hint">${esc(t("DifficultyHint"))}</p>`, t("ForesawTest"));
  const by = who.find(({ actor }) => actor.uuid === got?.by);
  if (!got || !by || got.n === "") return;
  if (by.pays) {
    const had = int(by.pays.system.pool);
    await spendInvestigative(by.pays, { board: false, as: "prophecy", does: t("Flashback") });
    if (int(by.pays.system.pool) >= had) return;
    await putOn(by.actor, { id: FLASHBACK, name: t("Flashback"), icon: "icons/svg/clockwork.svg", stat: "note", how: "add", n: null, lasts: "scene" }, { ability: "prophecy" });
  }
  await followTest(by.test, int(got.n), { kind: "foresaw", lore: got.lore, by: by.actor.uuid });
}

/** @typedef {{id: string, name: string, img: string, at: number, ours: boolean}} Near someone a ward could cover: id: their actor's uuid; at: the band they stand in from who weaves it, 0 where nobody set one */

/**
 * Draws on a ward once, or gives a use back; on the GM's client.
 * @param {string} id
 * @param {number} by how many uses it gains, -1 for one drawn
 * @returns {Promise<boolean>} whether it had one to give
 */
export async function drawOn(id, by) {
  const holder = [...wovers()].find((a) => kept(a)[id]);
  if (!holder) return false;
  // two hits at once draw one after the other
  return inTurn(holder, async () => {
    const left = int(kept(holder)[id]?.left) + by;
    if (left < 0) return false;
    await write({ kind: "left", id, n: left });
    return true;
  });
}

/** The scene is over, and every ward with it; on the GM's client. */
async function endWards() {
  for (const actor of wovers()) await actor.update({ [`flags.${MODULE_ID}.${FLAG}`]: removal() });
}

/** A ward was woven, drawn on or ended: the hits still to apply offer it or no longer do, and the open sheets say so. */
function wardsChanged(/** @type {any} */ _doc, /** @type {any} */ changes) {
  const flags = changes.flags?.[MODULE_ID];
  if (!flags || !Object.keys(flags).some((k) => k.replace(/^-=/u, "") === FLAG)) return;
  redrawCards();
  for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (["pc", "npc"].includes(app.document?.type)) void app.render();
}

export function registerWards() {
  Hooks.on(/** @type {any} */ (OVER), (/** @type {string[]} */ lasts) => {
    if (lasts.includes("scene")) void endWards();
  });
  for (const hook of /** @type {any[]} */ (["updateActor", "updateActorDelta"])) Hooks.on(hook, wardsChanged);
  // the ward is whoever's Forgotten Lore pays for it to weave, who may be another player's hero
  onFollowed("foresaw", ({ lore, by }, { passed }) => {
    const [weaver, seer] = [sync(String(lore)), sync(String(by))];
    if (!passed || !weaver) return undefined;
    return tell(seer, `<p>${esc(t("Was", { seer: nameNow(seer), name: nameNow(weaver) }))}</p>`, { flags: { foresaw: { lore: weaver.uuid } } });
  });
  onCard((message, html) => {
    const weaver = sync(String(message.getFlag(MODULE_ID, "foresaw")?.lore ?? ""));
    if (weaver?.isOwner) html.querySelector(".sots-band-card")?.insertAdjacentHTML("beforeend", `<button type="button" data-sots-weave="${esc(weaver.uuid)}" data-board>${esc(t("Button"))}</button>`);
  });
  onPress("[data-sots-foresaw], [data-sots-weave]", (pressed) => {
    const button = /** @type {HTMLElement|null} */ (pressed.closest("[data-sots-foresaw], [data-sots-weave]"));
    if (!button) return;
    if (button.dataset.sotsWeave) void weaveWard(sync(button.dataset.sotsWeave));
    else void foresee();
  });
  onRelay("ward", (/** @type {any} */ data, /** @type {string} */ userId) => {
    // a player weaves with their own hero; the uses left are the GM's to set
    const user = game.users?.get(userId);
    if (!user || data?.kind !== "weave" || !sync(String(data.by))?.testUserPermission(user, "OWNER")) return undefined;
    return write({ ...data, far: [] });
  });
}
