/**
 * The party's sanctums, read: which one someone is in, and the ranks it gives
 * them. What the points there do, and every change, is in sanctum.mjs.
 */
import { partyActor } from "../party.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { optionOn } from "./option-on.mjs";
import { holdFrom, sanctumIn } from "./sanctum-math.mjs";

/** The Party's flag for them. */
export const SANCTUM = "sanctum";

/** All a Party holds, its sanctums in their order; none while the rule is off. */
export const holdOf = (/** @type {any} */ party = partyActor()) => holdFrom(optionOn("sanctum") ? party?.getFlag(MODULE_ID, SANCTUM) : null);

/** The sanctum an actor is in. */
export const hallAt = (/** @type {any} */ actor) => {
  const hold = holdOf();
  const site = actor?.id ? hold.sites.find((x) => x.here.includes(String(actor.id))) : null;
  return site ? sanctumIn(hold, site.id) : null;
};

/**
 * The ranks the sanctum gives whoever is in it, by ability key or an Ally's page, and where each works.
 * @param {any} actor
 * @returns {{key: string, uuid: string, rank: number, where: string}[]}
 */
export const hallRanks = (actor) => hallAt(actor)?.abilities.filter((e) => e.kind !== "general").map((e) => ({ key: e.key, uuid: e.uuid, rank: e.ranks, where: `${e.name} (${e.places.map((p) => p.name).join(", ")})` })) ?? [];
