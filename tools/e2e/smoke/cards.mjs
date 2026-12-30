/**
 * The chat cards the smoke presses that no window's own turn leads to: a
 * maneuver to answer, a hit to dodge or take back, a round without air, a
 * nerve that broke. The module posts them by its own scripts where one does so
 * alone; the rest are messages with the flags such a card has. All invented.
 */

/**
 * Runs in the page: posts one of each, a player only what their own hero says.
 * @param {{hero: string, foe: string}} ids
 */
export async function postCards(ids) {
  const g = /** @type {any} */ (game);
  const { ChatMessage } = /** @type {any} */ (foundry).documents;
  const { Roll } = /** @type {any} */ (foundry).dice;
  const script = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
  const [hero, foe] = [g.actors.get(ids.hero), g.actors.get(ids.foe)];
  const one = (/** @type {any} */ actor) => ({ uuid: String(actor.uuid), name: String(actor.name) });

  const { say } = await script("rules/berserk.mjs");
  await say(hero, "Example words.", { what: "calm", item: "", n: 4 });
  await say(hero, "Example words.", { what: "possess", item: "Example place", n: 0, loss: 1 });
  const { postCalled } = await script("rules/called-test.mjs");
  await postCalled({ item: "Example trick", id: "exampleTrick", track: "health", n: 4, lasts: "scene" }, [one(hero)], ChatMessage.getSpeaker({ actor: hero }));
  const { addressCorruption } = await script("rules/corruption-cost.mjs");
  await addressCorruption(hero, 1);
  if (!g.user.isGM) return;

  const { postCard } = await script("chat.mjs");
  const { failedBand, pastLast } = await script("rules/last-band.mjs");
  // the band a hero bleeds in
  await failedBand(hero, "health", 2);
  await pastLast(hero, "morale");
  await postCard(hero, `<button type="button" data-sots-curse>Example curse</button>`, { flags: { curse: { name: "Example curse", victim: foe.name, power: 2, effect: "Example words.", escape: "Example words." } } });
  const { postGroupAsk } = await script("rules/group-ask.mjs");
  await postGroupAsk({ id: "ask8", name: "Example price", kind: "points", keys: ["charm"], difficulty: 0, damage: "", track: "health", leaves: "", against: "", endsKey: "", endsAt: 0, need: 4, most: 1, orCount: 0, orKey: "" }, "Example price");

  // bound, with a test that frees them; and a hand at the throat, which takes the air
  const { kindOf, putOn } = await script("rules/effects.mjs");
  const bind = (/** @type {string} */ id) => ({ id, name: `Example ${id}`, icon: "icons/svg/net.svg", stat: "note", how: "least", n: null, lasts: "removed" });
  await putOn(hero, bind("held"), { ends: "athletics", difficulty: 4 });
  await putOn(hero, bind("strangled"));
  await putOn(hero, kindOf("climate", 2));
  await postCard(hero, ["one", "all"].map((who) => `<button type="button" data-sots-spare="${who}">Example shelter for ${who}</button>`).join(""), { flags: { climate: { actor: hero.uuid } } });

  /** An attack that hits, whoever it is on. */
  const attack = async (/** @type {any} */ by, /** @type {any} */ on, /** @type {Record<string, unknown>} */ card) => ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: by }),
    rolls: [await new Roll("20").evaluate()],
    flags: { "sots-extras": { card: { kind: "attack", ability: "warfare", tracks: ["health"], rating: 0, targets: [one(on)], ...card } } },
  });
  const damage = { formula: "1d6+1", total: 5 };
  await attack(foe, hero, { damage, dodgeable: true, route: { tags: ["Morale test 4", "Loss 1"] } });
  await attack(hero, foe, { damage, applied: { "0-health": 3 }, undo: { "0-health": { changes: [] } }, turned: { "0-health": { n: 1, rest: 1, changes: [] } } });
  await attack(hero, foe, { damage, powers: { "test-0": { say: "shaken", name: foe.name, n: 1, undo: { exact: true, changes: [] } } } });
  // answered by the one it is made against, or tested against where the table plays it so
  await attack(foe, hero, { maneuver: "Example shove" });
  await attack(foe, hero, { maneuver: "Example shove", puts: bind("held"), choices: { 0: { accept: true, n: 0 } } });
  await attack(hero, foe, { maneuver: "Example shove" });
}

/**
 * Runs in the page, in a fight: the cards that ask for more than a hero and a
 * foe at rest. An attack strong enough for another foe, a hit someone saw
 * coming, a hold to pay for, a test that left its hero bound, and what
 * Corruption shows.
 * @param {{hero: string, foe: string}} ids
 */
export async function postLateCards(ids) {
  const g = /** @type {any} */ (game);
  const { ChatMessage } = /** @type {any} */ (foundry).documents;
  const script = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
  const hero = g.actors.get(ids.hero);
  const near = g.combat.combatants.find((/** @type {any} */ c) => c.actorId === ids.foe);
  await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), talentRank: 8, cleaveRank: 1, cleaveStep: 1, cleaveFlat: 2 });
  await g.combat.setFlag("sots-extras", "holds", { h0: { by: hero.uuid, who: near.actor.uuid, name: near.name, item: "Example chain", n: 1, strain: 0 } });

  const { postCard } = await script("chat.mjs");
  await postCard(hero, "<button type=\"button\" data-sots-changed>Example change</button>", { flags: { changed: { actor: hero.uuid, shows: true } } });
  await postCard(hero, ["pay", "go"].map((what) => `<button type="button" data-sots-hold="${what}">Example ${what}</button>`).join(""), { flags: { hold: { id: "h0", by: hero.uuid } } });
  await postCard(hero, "<p>Example words.</p>", { flags: { foresaw: { lore: hero.uuid } } });

  const { putOn } = await script("rules/effects.mjs");
  const on = await putOn(hero, { id: "held", name: "Example net", icon: "icons/svg/net.svg", stat: "note", how: "least", n: null, lasts: "removed" }, { ends: "athletics", difficulty: 4 });
  const ask = { id: "ask9", name: "Example net", kind: "each", keys: ["athletics"], difficulty: 4, damage: "", track: "health", leaves: "", against: "", endsKey: "athletics", endsAt: 4, need: 0, most: 0, orCount: 0, orKey: "" };
  await postCard(null, "<p></p>", { kind: "ask", flags: { groupAsk: { ask, title: ask.name, heroes: [{ uuid: hero.uuid, name: hero.name }], tries: { t0: { at: 0, order: 0, name: "Athletics", total: 1, passed: false, effect: String(on.uuid) } } } } });

  /** An attack that hits, whoever it is on. */
  const attack = async (/** @type {any} */ by, /** @type {{uuid: string, name: string}} */ target) => ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: by }),
    rolls: [await new /** @type {any} */ (foundry).dice.Roll("20").evaluate()],
    flags: { "sots-extras": { card: { kind: "attack", ability: "warfare", tracks: ["health"], rating: 8, targets: [target], damage: { formula: "1d6+1", total: 5 } } } },
  });
  await attack(hero, { uuid: near.token.uuid, name: near.name });
  await attack(near.actor, { uuid: hero.uuid, name: hero.name });
}
