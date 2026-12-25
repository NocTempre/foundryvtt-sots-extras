/** The heroes a user may change, and a new one. */
import { MODULE_ID } from "./pack.mjs";
import { ABILITY_KEYS, abilityKey } from "./abilities.mjs";

/** How often, in milliseconds, and how many times a new hero is looked at for its abilities. */
const LOOK = { every: 50, times: 100 };

/** This user's heroes, by name. */
export const heroes = () => /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.isOwner).sort((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));

/** Whether this user may make a new one. */
export const mayMake = () => Boolean(game.user?.can("ACTOR_CREATE"));

/** What a new hero is until they have a name. */
export const newHeroData = () => {
  const { Actor } = foundry.documents;
  return /** @type {any} */ ({ name: Actor.defaultName(/** @type {any} */ ({ type: "pc" })), type: "pc" });
};

/** Makes a new hero, there once the system has given them the sheet's abilities. */
export async function makeHero() {
  const hero = /** @type {any} */ (await foundry.documents.Actor.create(newHeroData()));
  if (!hero) return null;
  const whole = () => [...ABILITY_KEYS].every((key) => hero.items.some((/** @type {any} */ i) => abilityKey(i, MODULE_ID) === key));
  for (let i = 0; i < LOOK.times && !whole(); i++) {
    await new Promise((done) => {
      setTimeout(done, LOOK.every);
    });
  }
  return hero;
}
