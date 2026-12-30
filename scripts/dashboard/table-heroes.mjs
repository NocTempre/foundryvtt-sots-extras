/**
 * The heroes at the table as the clue tools read them: what each is good at,
 * which factions they know, and what the place they are in lends them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { shownOn } from "../rules/effects.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { nameOf, ranksNow } from "../rules/ranks.mjs";
import { hallRanks } from "../rules/halls.mjs";
import { ABILITIES, abilityKey, generalsOf } from "../sheet/abilities.mjs";
import { LOW_KEY } from "../sheet/life-math.mjs";
import { lowRepute } from "../sheet/lifestyle.mjs";
import { lowChoice } from "../sheet/repute.mjs";
import { read } from "../sheet/lists.mjs";
import { partyHeroes } from "../party.mjs";
import { int } from "../numbers.mjs";
import { art } from "./cast-bar.mjs";
import { ON_CARD, sideOf } from "./spirit.mjs";

/**
 * The factions a hero knows things about, by uuid: a rank as an Ally or as an
 * Enemy finds clues alike, a Favor or a Grudge does not (the online article on
 * politics). One on both sides is held at its higher rank.
 * @param {any} actor
 * @returns {Map<string, {name: string, rank: number}>}
 */
function factionsOf(actor) {
  const held = new Map();
  for (const e of read("allegiances", actor.getFlag(MODULE_ID, "sheet")?.allegiances)) {
    if (e.uuid && e.rating > (held.get(e.uuid)?.rank ?? 0)) held.set(e.uuid, { name: e.name, rank: e.rating });
  }
  return held;
}

/** The rating a General ability needs before it finds a clue. */
const leastGeneral = () => Math.max(1, int(rulesValues().clueGeneral));

/**
 * The heroes at the table, as the clue tools read them.
 * @param {any[]} [actors] the party's, or those of it in a scene
 * @returns {(import("./clue-state.mjs").Hero & {img: string})[]}
 */
export function heroes(actors = partyHeroes()) {
  const general = leastGeneral();
  return actors.map((a) => {
    /** @type {Record<string, number>} */
    const ratings = {};
    /** @type {Record<string, number>} */
    const least = {};
    for (const item of a.items) {
      if (item.type !== "investigativeAbility" && item.type !== "generalAbility") continue;
      const key = abilityKey(item, MODULE_ID);
      // an Investigative ability's ranks are what the items on the hero make them
      if (!key || item.type === "investigativeAbility") continue;
      ratings[key] = Number(item.system.rating ?? 0);
      least[key] = general;
    }
    for (const [key, r] of Object.entries(ranksNow(a))) ratings[key] = r?.n ?? 0;
    ratings[LOW_KEY] = lowRepute(a);
    const held = factionsOf(a);
    /** @type {Record<string, string>} what the sanctum the hero is in finds a clue by, and where in it */
    const halls = {};
    for (const h of hallRanks(a)) {
      const own = h.uuid ? (held.get(h.uuid)?.rank ?? 0) : (ratings[h.key] ?? 0);
      if (h.rank <= own) continue;
      halls[h.uuid || h.key] = h.where;
      if (h.uuid) held.set(h.uuid, { name: h.where, rank: h.rank });
      else ratings[h.key] = h.rank;
    }
    return { id: String(a.id), name: String(a.name), img: art(a.img), ratings, least, allies: [...held.keys()], allyRanks: Object.fromEntries([...held].map(([uuid, { rank }]) => [uuid, rank])), halls };
  });
}

/**
 * What a hero can look with: each Investigative ability with a rank, each General one good enough to find a clue, and each Allegiance with one, for or against them.
 * @param {any} actor
 * @returns {{key: string, name: string}[]}
 */
export function looksOf(actor) {
  const abilities = Object.entries(ranksNow(actor)).filter(([, r]) => (r?.n ?? 0) > 0).map(([key]) => ({ key, name: nameOf(actor, key) }));
  const general = generalsOf(actor).filter((i) => Number(i.system.rating) >= leastGeneral()).map((i) => ({ key: abilityKey(i, MODULE_ID), name: String(i.name) })).filter((g) => g.key);
  const own = new Set(abilities.map((a) => a.key));
  const halls = hallRanks(actor).filter((h) => !h.uuid && !own.has(h.key)).map((h) => ({ key: h.key, name: h.where }));
  const allies = [...factionsOf(actor)].map(([uuid, { name }]) => ({ key: `ally:${uuid}`, name }));
  const low = lowRepute(actor) ? [{ key: LOW_KEY, name: lowChoice().label }] : [];
  return [...abilities, ...general, ...halls, ...low, ...allies].sort((a, b) => a.name.localeCompare(b.name));
}

/** Every ability's name by its sheet key: the printed one, or what a hero's own item calls it. */
export function abilityNames() {
  /** @type {Record<string, string>} */
  const names = { ...Object.fromEntries(ABILITIES.map((a) => [a.key, a.name])), [LOW_KEY]: lowChoice().label };
  for (const a of game.actors?.contents ?? []) {
    for (const item of /** @type {any} */ (a).items) {
      const key = item.type === "investigativeAbility" || item.type === "generalAbility" ? abilityKey(item, MODULE_ID) : "";
      if (key) names[key] = String(item.name);
    }
  }
  return names;
}

/** What is in effect on a hero, as the tokens on their tile; who owns the hero may end it. Spirits and their world are on the card itself instead. */
export const tokensOf = (/** @type {any} */ actor) => ({ effects: shownOn(actor).filter((e) => !ON_CARD.includes(e.id)), mine: Boolean(actor?.isOwner), ...sideOf(actor) });
