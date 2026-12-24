/**
 * What ends a foe besides its Health and Morale, such as the thing that binds
 * it: its name, and whether one big hit or a Maneuver breaks it. The heroes
 * find it first, and read of it from then on; once it is broken the foe is out
 * of the fight (defeat.mjs). It is kept on the foe (`flags.sots-extras.foe.ends`).
 */
import { addButton, onCard, onPress, redrawCards } from "../chat.mjs";
import { whole } from "../numbers.mjs";
import { actorOf } from "../sheet/cards.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { esc, listOf, trimmed, words } from "../text.mjs";
import { change, tell } from "./undo.mjs";

/** @typedef {{name: string, hit: number, maneuver: boolean, found: boolean, broken: boolean}} Ends hit: the damage one hit has to do; 0 where no hit does */

const t = words("Ends");
const AT = `flags.${MODULE_ID}.foe.ends`;

/**
 * What ends a foe; null for one nothing else does.
 * @param {any} actor
 * @returns {Ends|null}
 */
export function endsOf(actor) {
  const ends = actor?.getFlag(MODULE_ID, "foe")?.ends;
  const name = trimmed(ends?.name);
  return name ? { name, hit: whole(ends.hit), maneuver: Boolean(ends.maneuver), found: Boolean(ends.found), broken: Boolean(ends.broken) } : null;
}

/** How it is broken, as the card says it. */
const how = (/** @type {Ends} */ { hit, maneuver }) => {
  const ways = [...(hit ? [t("Hit", { n: hit })] : []), ...(maneuver ? [t("Maneuver")] : [])];
  return ways.length ? listOf(ways, "disjunction") : "";
};

/**
 * What the foe's card draws of it: the GM's always, a player's once it is found.
 * @param {any} actor
 * @param {boolean} edit
 */
export function endsView(actor, edit) {
  const gm = Boolean(game.user?.isGM);
  const ends = endsOf(actor);
  if (!ends) return edit && gm ? { name: "", hit: "", maneuver: false } : null;
  return gm || ends.found ? { ...ends, hit: ends.hit || "", says: how(ends), gm } : null;
}

/** The GM's two marks on it: found, and broken. */
export async function markEnds(/** @type {any} */ actor, /** @type {string} */ what) {
  const ends = endsOf(actor);
  if (!game.user?.isGM || !ends) return;
  if (what === "found") await actor.update({ [`${AT}.found`]: !ends.found });
  else if (ends.broken) await actor.update({ [`${AT}.broken`]: false });
  else {
    const changes = await change(actor, { [`${AT}.found`]: true, [`${AT}.broken`]: true });
    await tell(actor, `<p>${esc(t("Breaks", { what: ends.name, name: actor.name }))}</p>`, { changes });
  }
}

/** The foes a damage card did enough to, for the thing that ends them to break if that is what was struck. */
function breakable(/** @type {any} */ message) {
  const card = message.getFlag(MODULE_ID, "card");
  if (!card || card.maneuver) return [];
  return /** @type {{uuid: string}[]} */ (card.targets ?? []).flatMap(({ uuid }, at) => {
    const actor = actorOf(uuid);
    const ends = endsOf(actor);
    const total = whole((card.own?.[at] ?? card.damage)?.total ?? (card.kind === "damage" ? message.rolls[0]?.total : 0));
    return ends?.found && !ends.broken && ends.hit && total >= ends.hit ? [{ uuid, ends }] : [];
  });
}

/** The GM's button on a card of damage that did enough. */
export function registerEnds() {
  onCard((message, html) => {
    if (!game.user?.isGM) return;
    for (const { uuid, ends } of breakable(message)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.sotsEnds = uuid;
      button.textContent = t("Break", { what: ends.name });
      addButton(html, button);
    }
  });
  onPress("[data-sots-ends]", (button) => {
    const actor = actorOf(String(button.dataset.sotsEnds));
    if (!endsOf(actor)?.broken) void markEnds(actor, "broken");
  });
  // found, broken or taken back: the cards that offer the button are drawn again
  for (const hook of /** @type {any[]} */ (["updateActor", "updateActorDelta"])) {
    Hooks.on(hook, (/** @type {any} */ _doc, /** @type {any} */ changes) => {
      if (changes.flags?.[MODULE_ID]?.foe?.ends) redrawCards();
    });
  }
}
