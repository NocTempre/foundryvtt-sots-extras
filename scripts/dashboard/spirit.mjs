/**
 * The spirit world on the scene screen: who is there, and which heroes only
 * see it. Each is a temporary effect on the actor (rules/effects.mjs), so its
 * length is the GM's to change and either ends with it. Whoever is there
 * shows it by their card's frame, never by a token beside it as well; one the
 * GM keeps secret has the effect without its icon, and looks to the players
 * like anyone else.
 */
import { partyHeroes } from "../party.mjs";
import { fixedId } from "../rules/effect-math.mjs";
import { endOf, isQuiet, kindOf, onNow, putOn, setQuiet, swap } from "../rules/effects.mjs";
import { words } from "../text.mjs";

const t = words("Screen.Spirit");

/** The effect of being in the spirit world, and the one of seeing it from outside, by their keys in the effects table. */
const THERE = "spirit";
const SEES = "spiritSeen";

/** The id the effect of being there has on everyone. */
export const THERE_ID = fixedId(THERE);

const on = (/** @type {any} */ actor, /** @type {string} */ key) => Boolean(onNow(actor, key)?.active);

/** Whether someone is in the spirit world. */
const isThere = (/** @type {any} */ actor) => on(actor, THERE);

/** Whether someone is there and the GM alone knows. */
const isSecret = (/** @type {any} */ actor) => isThere(actor) && isQuiet(onNow(actor, THERE));

/** Whether someone is there, as far as this seat knows. */
const seemsThere = (/** @type {any} */ actor) => isThere(actor) && (Boolean(game.user?.isGM) || !isSecret(actor));

/**
 * What someone's card says of the spirit world to this seat.
 * @param {any} actor
 * @returns {{spirit: boolean, secret: boolean, side: string, ghost: string}} side: the words for being there; ghost: what the GM's button says
 */
export function sideOf(actor) {
  const [spirit, secret] = [seemsThere(actor), isSecret(actor)];
  const said = { name: String(actor?.name ?? ""), ends: spirit ? endOf(onNow(actor, THERE)) : "" };
  const there = secret ? "Secret" : "Back";
  return { spirit, secret: spirit && secret, side: spirit ? t("There", said) : "", ghost: t(spirit ? there : "In", said) };
}

/** Whether every hero at the table is. */
export const allThere = () => partyHeroes().length > 0 && partyHeroes().every(isThere);

/**
 * How a seat looks at the scene: through a hero, or for a GM who looks through none, as the whole table.
 * @param {any} hero
 * @returns {{seen: boolean, across: boolean}} seen: the scene takes the spirit world's look; across: the seat's own side is the spirit world's
 */
export function lookOf(hero) {
  const across = hero ? seemsThere(hero) : Boolean(game.user?.isGM) && allThere();
  return { seen: across || on(hero, SEES), across };
}

/**
 * Takes heroes into the spirit world, or brings them back.
 * @param {any[]} heroes
 * @param {boolean} go
 */
export async function crossOver(heroes, go) {
  const ready = kindOf(THERE);
  if (go && !ready) return;
  await Promise.all(heroes.filter((a) => isThere(a) !== go).map(async (a) => { await (go && ready ? putOn(a, ready) : swap(a, [THERE])); }));
}

/**
 * The ghost on someone's card. Pressed, it takes them over for all to see, or
 * back; quietly, the same with only the GM knowing. For one already there the
 * other way, it changes who knows. A hero stays as long as the table of
 * effects says; anyone else until they are brought back. A secret one floats no
 * words over a token as it starts or ends.
 * @param {any} actor
 * @param {boolean} quiet
 */
export async function haunt(actor, quiet) {
  const ready = kindOf(THERE);
  if (!isThere(actor)) {
    if (ready) await putOn(actor, { ...ready, quiet, ...(actor.type === "pc" ? {} : { lasts: "removed" }) });
  } else if (isSecret(actor) === quiet) await onNow(actor, THERE).delete({ animate: !quiet });
  else await setQuiet(onNow(actor, THERE), quiet);
}
