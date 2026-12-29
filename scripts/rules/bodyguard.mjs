/**
 * Two things a point buys in a fight that change whose turn or whose wound it
 * is: a hero takes an attack meant for someone beside them, which is worked
 * out again against the hero (core p. 24), and a hero acts a second time in
 * the round (core p. 30 and 32). Both are bought in the spend window. What a
 * player may not write, the GM's client does, with an Undo of its own.
 */
import { cardOf } from "../sheet/card-store.mjs";
import { actorOf } from "../sheet/tracks.mjs";
import { mayStandIn } from "../sheet/card-hits.mjs";
import { standIn } from "../sheet/card-acts.mjs";
import { onRelay, relay } from "../relay.mjs";
import { bandNames, combatantOf, fight } from "./field.mjs";
import { secondTurn } from "./initiative.mjs";
import { within } from "./range-math.mjs";
import { aroundOf, rangesOf } from "./range-moves.mjs";
import { rulesValues } from "./rules.mjs";
import { isFoe, seenName } from "./sides.mjs";
import { tell } from "./undo.mjs";
import { esc, words } from "../text.mjs";

/** @typedef {import("./undo.mjs").Change} Change */
/** @typedef {{id: string, message: any, at: number, name: string, whom: string, far: boolean}} Blow id: the card and the target's place on it; whom: who was hit; far: whether the maps say they stand too far off */

const t = words("Guard");
/** How far back in the chat a hit may still be taken for someone. */
const LATELY = 20;

/** Whether the maps rule out that two in the fight stand close enough; nothing does while the rules hold no number. */
function tooFar(/** @type {any} */ us, /** @type {any} */ them) {
  const { guardRange } = rulesValues();
  if (!us || !them || typeof guardRange !== "number" || !bandNames().length) return false;
  return within(rangesOf(fight()), aroundOf(fight()), String(us.id), String(them.id), guardRange) === "no";
}

/**
 * The hits a hero may still take for someone, the latest first: anyone on
 * their side, and a bystander someone against the heroes has struck.
 * @param {any} actor
 * @returns {Blow[]}
 */
export function blowsFor(actor) {
  const us = combatantOf(actor);
  if (!us) return [];
  return /** @type {any[]} */ (game.messages?.contents ?? []).slice(-LATELY).reverse().flatMap((message) => {
    const targets = /** @type {{uuid: string, name: string}[]} */ (message.visible ? (cardOf(message)?.targets ?? []) : []);
    if (targets.some((x) => actorOf(x.uuid)?.uuid === actor.uuid)) return [];
    const by = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
    const theirs = Boolean(by) && isFoe(combatantOf(by) ?? by) !== isFoe(us);
    return targets.flatMap((x, at) => {
      const actorHit = actorOf(x.uuid);
      const them = combatantOf(actorHit);
      if (!actorHit || (isFoe(them ?? actorHit) !== isFoe(us) && !theirs) || !mayStandIn(message, at)) return [];
      return [{ id: `${message.id}-${at}`, message, at, name: t("Blow", { name: x.name, by: message.speaker?.alias ?? "" }), whom: x.name, far: tooFar(us, them) }];
    });
  });
}

/** @returns {Promise<Change[]>} */
const take = (/** @type {any} */ actor, /** @type {Blow} */ blow) => {
  const us = combatantOf(actor);
  return standIn(blow.message, blow.at, { uuid: String(us?.token?.uuid ?? actor.uuid), name: String(us?.name ?? actor.name) }, true);
};

/**
 * Has a hero take a hit for someone.
 * @param {any} actor
 * @param {string} id the blow's
 * @returns {Promise<{changes: Change[], whom: string}>} changes: for the spend's own Undo; none where the GM's client does it
 */
export async function guard(actor, id) {
  const blow = blowsFor(actor).find((b) => b.id === id);
  if (!blow) return { changes: [], whom: "" };
  if (blow.message.canUserModify(game.user, "update")) return { changes: await take(actor, blow), whom: blow.whom };
  await relay("guard", { from: actor.uuid, blow: id });
  return { changes: [], whom: blow.whom };
}

/** Whether a combatant is in a fight whose turns are passed on. */
const passes = (/** @type {any} */ c) => typeof c?.system?.addPassingTurn === "function";

/**
 * Gives a hero another turn this round; outside a fight there is none to give.
 * @param {any} actor
 * @returns {Promise<Change[]>} for the spend's own Undo; none where the GM's client does it
 */
export async function actAgain(actor) {
  const us = combatantOf(actor);
  if (!passes(us)) return [];
  if (game.user?.isGM) return secondTurn(us);
  await relay("again", { from: actor.uuid });
  return [];
}

export function registerBodyguard() {
  const mine = (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.from ?? ""), { strict: false }));
    const user = game.users?.get(userId);
    return user && actor?.testUserPermission(user, "OWNER") ? actor : null;
  };
  onRelay("guard", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = mine(data, userId);
    const blow = actor ? blowsFor(actor).find((b) => b.id === data.blow) : null;
    const changes = blow ? await take(actor, blow) : [];
    if (blow && changes.length) await tell(actor, `<p>${esc(t("Took", { name: seenName(actor), whom: blow.whom }))}</p>`, { changes });
  });
  onRelay("again", async (/** @type {any} */ data, /** @type {string} */ userId) => {
    const actor = mine(data, userId);
    const us = actor ? combatantOf(actor) : null;
    if (passes(us)) await tell(actor, `<p>${esc(t("Again", { name: seenName(actor) }))}</p>`, { changes: await secondTurn(us) });
  });
}
