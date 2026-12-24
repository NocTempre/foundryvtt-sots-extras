/**
 * Who the party is: the members of a GUMSHOE Party actor, which the GM fills
 * on its sheet or from the heroes' row of the scene screen. With several
 * Parties a module setting says which one plays, else the first does; while
 * the world has none, it is the heroes who have a player, or every hero.
 */
import { MODULE_ID } from "./sheet/pack.mjs";

const PARTY = /** @type {any} */ ("party");

/** The Party that plays, or null while the world has none. */
export function partyActor() {
  const parties = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "party");
  return parties.find((a) => a.id === game.settings?.get(MODULE_ID, PARTY)) ?? parties[0] ?? null;
}

/**
 * The party's heroes, in its order.
 * @returns {any[]}
 */
export function partyHeroes() {
  const party = partyActor();
  if (party) return party.system.actorIds.map((/** @type {string} */ id) => game.actors?.get(id)).filter((/** @type {any} */ a) => a?.type === "pc");
  const pcs = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc");
  const played = pcs.filter((a) => a.hasPlayerOwner);
  return played.length ? played : pcs;
}

/**
 * Brings a hero into the party or takes one out; the first such change makes the world's Party.
 * @param {string} id
 * @param {boolean} on
 */
export async function setMember(id, on) {
  const party = partyActor();
  const ids = [...(party ? party.system.actorIds : partyHeroes().map((a) => a.id)).filter((/** @type {string} */ x) => x !== id), ...(on ? [id] : [])];
  if (party) await party.update({ system: { actorIds: ids } });
  else await makeParty(ids);
}

/**
 * Makes the world's Party.
 * @param {string[]} [actorIds] the heroes in it
 * @returns {Promise<any>}
 */
export const makeParty = (actorIds = partyHeroes().map((a) => a.id)) => foundry.documents.Actor.create(/** @type {any} */ ({ name: game.i18n?.localize("SOTS-EXTRAS.Party.Name"), type: "party", system: { actorIds } }));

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
