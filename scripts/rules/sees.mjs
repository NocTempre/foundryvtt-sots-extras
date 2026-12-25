/**
 * What this user may see of a foe. The GM picks it for the whole table: nothing,
 * its Health and Morale, or everything. The core book has the GM keep exact
 * numbers back as a rule (p. 56), so Health and Morale alone is what a world
 * starts with.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { words } from "../text.mjs";
import { redrawCards } from "../chat.mjs";

export const FOE_SEEN = "foeSeen";

/** @typedef {"health"|"morale"|"malus"|"threshold"|"armor"|"grit"|"rest"} FoeStat rest: what it does, what holds on it and what is noted of it */

const TRACKS = new Set(["health", "morale"]);

/**
 * Whether the GM lets players see this of a foe.
 * @param {FoeStat} key
 */
export function playersSee(key) {
  const seen = /** @type {any} */ (game.settings)?.get(MODULE_ID, FOE_SEEN);
  return seen === "all" || (seen === "tracks" && TRACKS.has(key));
}

/**
 * Whether this user may see a stat of an actor: always the GM's, one's own, and any that is no foe's.
 * Asked each time something is drawn; the setting's change draws what is open again.
 * @param {any} actor
 * @param {FoeStat} key
 */
export function seesFoe(actor, key) {
  if (actor?.type !== "npc" || game.user?.isGM || actor.isOwner) return true;
  return playersSee(key);
}

/** The setting's choices, in the order the card's eye goes through them. */
const CHOICES = { tracks: { say: "Tracks", icon: "fa-eye-low-vision" }, all: { say: "All", icon: "fa-eye" }, none: { say: "None", icon: "fa-eye-slash" } };

const say = words("Sees");

/** The choice after the setting's own. */
const nextOf = () => {
  const keys = Object.keys(CHOICES);
  return keys[(keys.indexOf(String(/** @type {any} */ (game.settings).get(MODULE_ID, FOE_SEEN))) + 1) % keys.length];
};

/** What the GM's eye on a foe's card shows: the setting as it stands, and what a click makes it. */
export function seenNow() {
  if (!game.user?.isGM) return null;
  const now = Object.entries(CHOICES).find(([key]) => key === /** @type {any} */ (game.settings).get(MODULE_ID, FOE_SEEN))?.[1] ?? CHOICES.tracks;
  return { icon: now.icon, word: say(now.say), label: say("Tip", { now: say(now.say), next: say(/** @type {Record<string, {say: string}>} */ (CHOICES)[nextOf()].say) }) };
}

/** The eye pressed: the setting's next choice, for every foe. */
export async function seenNext() {
  if (!game.user?.isGM) return;
  await /** @type {any} */ (game.settings).set(MODULE_ID, FOE_SEEN, nextOf());
}

export function registerSees() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, /** @type {any} */ (FOE_SEEN), /** @type {any} */ ({
      name: "SOTS-EXTRAS.Sees.Name",
      hint: "SOTS-EXTRAS.Sees.Hint",
      scope: "world",
      config: true,
      type: String,
      choices: { none: "SOTS-EXTRAS.Sees.None", tracks: "SOTS-EXTRAS.Sees.Tracks", all: "SOTS-EXTRAS.Sees.All" },
      default: "tracks",
      onChange: () => {
        void ui.combat?.render();
        for (const actor of /** @type {any[]} */ (game.actors?.contents ?? [])) if (actor.type === "npc" && actor.sheet?.rendered) void actor.sheet.render();
        redrawCards();
      },
    }));
  });
}
