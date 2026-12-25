/**
 * A party for the walks of the table's procedures: made-up rules values, one
 * hero with a player and a foe, both on the example scene. page.mjs takes them away
 * with the rest of what is named an example; the cards posted since go here.
 */
import { cardsIn } from "../fixtures.mjs";
import { test as base, tidy } from "./page.mjs";

export { expect, walkGuide } from "./page.mjs";

/** @typedef {import("@playwright/test").Page} Page */

export const HERO = "Example hero";
export const FOE = "Example foe";

/** Made up: the smallest set the procedures walked here ask for. */
const RULES = {
  maneuverLoss: 1, spendSoak: 3, restHeals: 3, restClears: 4, advancePoints: 5, advanceGeneral: 2, advanceTrack: 4, chaseTest: 1, chaseAction: 3,
  // no bare die makes the first test, any makes the second
  healthTest: 12, healthLasting: 2, stabilizeTest: 1, bleedLoss: 2, bleedEvery: 10, ghostRanks: 4, advanceMove: 1, healOther: 3, healSelf: 2, spendHeal: 5, spendHealLow: 2,
  internalBase: 2, internalStep: 2, externalBase: 1, externalStep: 1, externalLoss: 1, glyphSpot: 3, glyphBypass: 6, glyphDisarm: 7,
  buildGeneral: 20, buildTopTimes: 2, buildDrives: 3, buildGear: 5, buildGrit: 1, buildTracks: 16, buildTrackMin: 2, thresholdRank: 9, thresholdHigh: 6, thresholdLow: 5,
  tables: {
    curse: [{ name: "Example grudge", points: 1 }],
    heroTemplates: [{ name: "Example lamplighter", told: "Keeps the wicks trimmed.", tracks: "Health 8, Morale 10", allies: "Ally: Example guild 2", abilities: "Social Abilities: Charm 2\nGeneral Abilities: Athletics 4" }],
    heroSteps: [{ step: "1.", text: "Example step: pick a trade.", check: "profession" }, { step: "2.", text: "Example step: say what the hero is like.", check: "character" }, { step: "3.", text: "Example step: spend the General points.", check: "general" }, { step: "4.", text: "Example step: split Health and Morale.", check: "tracks" }, { step: "5.", text: "Example step: write down the Thresholds.", check: "thresholds" }],
    hazards: [{ kind: "Example fall", each: 4 }],
    burns: [{ name: "Example oil", difficulty: 4, rounds: "3" }],
    healthBands: [{ name: "Example unhurt" }, { name: "Example hurt", edge: 0, penalty: 1 }, { name: "Example badly hurt", edge: 6, penalty: 2 }, { name: "Example defeated", edge: 11 }], lifestyle: [{ name: "Example plain life", cost: 1, repute: 0 }, { name: "Example fine life", cost: 4, repute: 1 }] },
};

export const test = base.extend(/** @type {import("@playwright/test").Fixtures<{party: void}, Record<never, never>, {gm: Page, player: Page}>} */ ({
  party: [async ({ gm, player }, use) => {
    await tidy(player);
    const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
    const cards = await gm.evaluate(async ([hero, foe, owner, rules]) => {
      const g = /** @type {any} */ (game);
      const { Actor } = /** @type {any} */ (foundry).documents;
      await g.settings.set("sots-extras", "rules", rules);
      const pc = await Actor.create({ name: hero, type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
      // the system fills a new hero from its packs after the create returns
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      for (const [ability, rating, pool] of /** @type {[string, number, number][]} */ ([["Health", 8, 1], ["Morale", 8, 4], ["Athletics", 6, 2], ["Bind Wounds", 4, 4], ["Charm", 3, 1], ["Leechcraft", 2, 2], ["Corruption", 3, 3]])) await pc.items.getName(ability).update({ "system.rating": rating, "system.pool": pool });
      await pc.update({ "flags.sots-extras.sheet": { wealth: 5 } });
      const npc = await Actor.create({ name: foe, type: "npc" });
      await g.scenes.active.createEmbeddedDocuments("Token", [{ actorId: npc.id, name: foe, x: 400, y: 300 }, { actorId: pc.id, actorLink: true, name: hero, x: 600, y: 300 }]);
      await /** @type {any} */ (globalThis).ui.controls.render({ reset: true });
      return g.messages.map((/** @type {any} */ m) => m.id);
    }, /** @type {const} */ ([HERO, FOE, user, RULES]));
    try {
      await use();
    } finally {
      const said = await gm.evaluate(() => /** @type {any} */ (game).messages.size);
      await player.waitForFunction((n) => /** @type {any} */ (globalThis).game.messages.size >= n, said);
      for (const page of [gm, player]) await cardsIn(page);
      // Foundry breaks on a state's words still rising from a token when the scene goes
      for (const page of [gm, player]) {
        await page.waitForFunction(() => {
          const g = /** @type {any} */ (globalThis);
          const all = g.foundry.canvas.animation.CanvasAnimation.animations;
          return Reflect.ownKeys(all).every((k) => all[k].context !== g.canvas.interface);
        }, null, { polling: 100 });
      }
      await gm.evaluate(async (/** @type {string[]} */ kept) => {
        const g = /** @type {any} */ (game);
        for (const m of g.messages.filter((/** @type {any} */ x) => !kept.includes(x.id))) await m.delete();
      }, cards);
    }
  }, { auto: true }],
}));

/** What the procedures change on the hero. */
export const hero = (/** @type {Page} */ page) => page.evaluate((name) => {
  const pc = /** @type {any} */ (game).actors.getName(name);
  const sheet = pc.getFlag("sots-extras", "sheet") ?? {};
  const pool = (/** @type {string} */ n) => pc.items.getName(n).system.pool;
  return { health: pool("Health"), morale: pool("Morale"), athletics: pool("Athletics"), charm: pool("Charm"), wealth: Number(sheet.wealth ?? 0), earned: Number(sheet.advanceEarned ?? 0) };
}, HERO);

/** Runs a made-up adventure with a faction of its own, and offers none of the world's: both start as an imported book has them. */
export const ownFactions = (/** @type {Page} */ page, /** @type {string} */ faction) => page.evaluate(async (name) => {
  const g = /** @type {any} */ (game);
  const { JournalEntry, Scene } = /** @type {any} */ (foundry).documents;
  const rules = g.settings.get("sots-extras", "rules");
  await g.settings.set("sots-extras", "rules", { ...rules, tables: { ...rules.tables, factions: [] } });
  const book = await JournalEntry.create({ name: "Example adventure", flags: { "sots-extras": { adventure: true, factions: [{ id: "a", name, uuid: "" }] } } });
  await Scene.create({ name: "Example street", tokenVision: false, flags: { "sots-extras": { adventure: { journal: book.id, book: book.id, n: 1, title: "Example street", kind: "", ins: [], outs: [], clues: [], lines: [], sections: {} } } } });
  await g.settings.set("sots-extras", "stage", { adventure: book.id });
}, faction);

/** Makes the example party of these heroes the one that plays; page.mjs puts the setting back. */
export const playing = (/** @type {Page} */ page, /** @type {string[]} */ names) => page.evaluate(async (all) => {
  const g = /** @type {any} */ (game);
  const party = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example party", type: "party", system: { actorIds: all.map((n) => g.actors.getName(n).id) } });
  await g.settings.set("sots-extras", "party", party.id);
}, names);
