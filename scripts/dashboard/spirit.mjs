/**
 * Spirits on the scene screen, and the spirit world. Two things, either
 * without the other: that someone is a spirit, which lasts and which the GM
 * may keep to themself, and that they are in the spirit world now, until the
 * scene ends. A hero may also only see that world. Each is a temporary effect
 * on the actor (rules/effects.mjs), so the GM can change or end it there too.
 * Someone's card says the first by its frame and the second by its name band,
 * never by a token beside it as well.
 */
import { partyHeroes } from "../party.mjs";
import { fixedId } from "../rules/effect-math.mjs";
import { endOf, isQuiet, kindOf, onNow, putOn, setQuiet, swap, willLast } from "../rules/effects.mjs";
import { inBody } from "../rules/fate.mjs";
import { words } from "../text.mjs";

const t = words("Screen.Spirit");

/** The effects, by their keys in the effects table: being a spirit, being in the spirit world, and seeing it from outside. */
const IS = "aSpirit";
const THERE = "spirit";
const SEES = "spiritSeen";

/** The ids of the effects a card says itself. */
export const ON_CARD = [fixedId(IS), fixedId(THERE)];

const on = (/** @type {any} */ actor, /** @type {string} */ key) => Boolean(onNow(actor, key)?.active);

/** Whether someone is in the spirit world. */
const isThere = (/** @type {any} */ actor) => on(actor, THERE);

/** Whether someone is a spirit, and the GM keeps it to themself. */
const isSecret = (/** @type {any} */ actor) => on(actor, IS) && isQuiet(onNow(actor, IS));

/** Whether this seat is told what the GM keeps: the GM's own, and one whose hero looks into the spirit world (core p. 24) or is in it. */
const isTold = () => Boolean(game.user?.isGM) || [SEES, THERE].some((key) => on(game.user?.character, key));

/**
 * What someone's card says to this seat of spirits and their world.
 * @param {any} actor
 * @returns {{spirit: boolean, secret: boolean, over: boolean, body: string, side: string, ghost: string, cross: string}} over: in the spirit world; body: the words for a ghost in someone's body, for the GM and its player; side: all of it in words; ghost, cross: what the GM's two buttons say
 */
export function sideOf(actor) {
  const [secret, over] = [isSecret(actor), isThere(actor)];
  const spirit = on(actor, IS) && (!secret || isTold());
  const said = { name: String(actor?.name ?? ""), ends: over ? endOf(onNow(actor, THERE)) : willLast(THERE) };
  const is = secret ? "Hidden" : "Is";
  return {
    spirit,
    secret: spirit && secret,
    over,
    body: inBody(actor) && actor.isOwner ? t("Body") : "",
    side: [spirit ? t(is) : "", over ? t("There", said) : ""].filter(Boolean).join(" "),
    ghost: t(spirit ? `${is}Now` : "Not", said),
    cross: t(over ? "Back" : "In", said),
  };
}

/** Whether every hero at the table is in the spirit world. */
export const allThere = () => partyHeroes().length > 0 && partyHeroes().every(isThere);

/**
 * How a seat looks at the scene: through a hero, or for a GM who looks through none, as the whole table.
 * @param {any} hero
 * @returns {{seen: boolean, across: boolean}} seen: the scene takes the spirit world's look; across: the seat's own side is the spirit world's
 */
export function lookOf(hero) {
  const across = hero ? isThere(hero) : Boolean(game.user?.isGM) && allThere();
  return { seen: across || on(hero, SEES), across };
}

/**
 * Takes people into the spirit world, or brings them back.
 * @param {any[]} actors
 * @param {boolean} [go] without it, each goes to the other side
 */
export async function crossOver(actors, go) {
  const ready = kindOf(THERE);
  await Promise.all(actors.filter((a) => isThere(a) !== go).map(async (a) => {
    await (ready && !isThere(a) ? putOn(a, ready) : swap(a, [THERE]));
  }));
}

/**
 * The ghost on someone's card. Pressed, they are a spirit for all to see, or
 * none any more; quietly, the same with only the GM knowing. For one who is a
 * spirit the other way already, it changes who knows. A secret one floats no
 * words over a token as it starts or ends.
 * @param {any} actor
 * @param {boolean} quiet
 */
export async function haunt(actor, quiet) {
  const ready = kindOf(IS);
  if (!on(actor, IS)) {
    if (ready) await putOn(actor, { ...ready, quiet });
  } else if (isSecret(actor) === quiet) await onNow(actor, IS).delete({ animate: !quiet });
  else await setQuiet(onNow(actor, IS), quiet);
}
