/**
 * Who the party is: the members of a GUMSHOE Party actor, which the GM fills
 * on its sheet or from the heroes' row of the scene screen. With several
 * Parties a module setting says which one plays, else the first does; while
 * it has nobody in it, or the world has none, it is the heroes who have a
 * player, or every hero. A scene notes which of them are not in it, for a party that splits up.
 */
import { slotted } from "./adventure/who-math.mjs";
import { MODULE_ID } from "./sheet/pack.mjs";

const PARTY = /** @type {any} */ ("party");

/** The Party that plays, or null while the world has none. */
export function partyActor() {
  const parties = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "party");
  return parties.find((a) => a.id === game.settings?.get(MODULE_ID, PARTY)) ?? parties[0] ?? null;
}

/** Every hero of the world, and those among them who have a player. */
const everyHero = () => /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc");
const played = () => everyHero().filter((a) => a.hasPlayerOwner);

/**
 * The party's heroes, in its order.
 * @returns {any[]}
 */
export function partyHeroes() {
  const party = partyActor();
  if (party?.system.actorIds.length) return party.system.actorIds.map((/** @type {string} */ id) => game.actors?.get(id)).filter((/** @type {any} */ a) => a?.type === "pc");
  const own = played();
  return own.length ? own : everyHero();
}

/** Where a scene keeps the heroes taken out of it, and those in it the players do not see, by id. */
const AWAY = "away";
const UNSEEN = "unseen";
const listOn = (/** @type {any} */ scene, /** @type {string} */ what) => /** @type {string[]} */ (scene?.getFlag(MODULE_ID, what) ?? []);

/**
 * The party's heroes who are in a scene: all but those taken out of it.
 * @param {any} [scene] the one the table is on, unless told another
 * @returns {any[]}
 */
export const heroesHere = (scene = game.scenes?.active) => partyHeroes().filter((a) => !listOn(scene, AWAY).includes(a.id));

/** Whether the players do not see a hero in a scene. */
export const isUnseen = (/** @type {any} */ scene, /** @type {string} */ id) => listOn(scene, UNSEEN).includes(id);

/**
 * @param {any} scene
 * @param {string} what
 * @param {string} id
 * @param {boolean} on
 */
const setOn = (scene, what, id, on) => scene.setFlag(MODULE_ID, what, [...listOn(scene, what).filter((x) => x !== id), ...(on ? [id] : [])]);

/** Takes a hero out of a scene, or back in; they stay in the party. */
export const setAway = (/** @type {any} */ scene, /** @type {string} */ id, /** @type {boolean} */ on) => setOn(scene, AWAY, id, on);

/** Hides a hero of a scene from the players, or shows them. */
export const setUnseen = (/** @type {any} */ scene, /** @type {string} */ id, /** @type {boolean} */ on) => setOn(scene, UNSEEN, id, on);

/** The party's heroes by id, as it stores them. */
const idsNow = () => /** @type {string[]} */ (partyActor()?.system.actorIds.length ? partyActor().system.actorIds : partyHeroes().map((a) => a.id));

/**
 * Saves who is in the party, in order; the first such change makes the world's Party.
 * @param {string[]} ids
 */
async function saveIds(ids) {
  const party = partyActor();
  if (party) await party.update({ system: { actorIds: ids } });
  else await makeParty(ids);
}

/**
 * Makes the world's Party, which every player may look at.
 * @param {string[]} [actorIds] the heroes in it: those who have a player, unless told others; never every hero a book brought
 * @returns {Promise<any>}
 */
export const makeParty = (actorIds = played().map((a) => String(a.id))) => foundry.documents.Actor.create(/** @type {any} */ ({ name: game.i18n?.localize("SOTS-EXTRAS.Party.Name"), type: "party", ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, system: { actorIds } }));

/**
 * Brings a hero into the party or takes one out.
 * @param {string} id
 * @param {boolean} on
 */
export const setMember = (id, on) => saveIds([...idsNow().filter((x) => x !== id), ...(on ? [id] : [])]);

/**
 * Puts some of the party's heroes in a new order.
 * @param {string[]} order
 */
export const setOrder = (order) => saveIds(slotted([...idsNow()], order));

export function registerParty() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, PARTY, /** @type {any} */ ({
      name: "SOTS-EXTRAS.Party.Setting",
      hint: "SOTS-EXTRAS.Party.Hint",
      scope: "world",
      config: true,
      // a Foundry setting with a field of its own can't go back to nothing, so none picked is a blank text
      type: new foundry.data.fields.StringField({ required: true, blank: true, initial: "", choices: () => ({ "": game.i18n?.localize("SOTS-EXTRAS.Party.First") ?? "", ...Object.fromEntries((game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.type === "party").map((a) => [a.id, a.name])) }) }),
      default: "",
      onChange: () => Hooks.callAll(/** @type {any} */ ("sotsExtrasParty")),
    }));
  });
}
