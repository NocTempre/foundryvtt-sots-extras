/**
 * The fights page of the guide walked as written. Starting: an example scene with
 * one fight saved on it, three foes for each hero, all hidden, as an import leaves
 * it. The rest: a fight of one hero and one foe on an adventure's scene, begun.
 */
import { expect, test, walkGuide } from "./page.mjs";
import { FOE, HERO, hero, test as party } from "./party.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{combat: string, hero: string, foe: string}} Fight ids of the combat and its two combatants */

/** Made up, and what a fight's opening asks for: any roll surprises the foe. */
const FIGHT = { rangeRaise: 7, surpriseRaise: 6, surpriseTest: 1, surpriseSpend: 5, tables: { ranges: ["Nose", "Room", "Street"].map((name) => ({ name, distance: null })) } };

const inFight = party.extend(/** @type {import("@playwright/test").Fixtures<{fight: Fight}, Record<never, never>, {gm: Page, player: Page, party: void}>} */ ({
  fight: async ({ gm, player, party: _party }, use) => {
    const fight = await gm.evaluate(async ([pc, npc, more]) => {
      const g = /** @type {any} */ (game);
      const { JournalEntry, Scene } = /** @type {any} */ (foundry).documents;
      const rules = g.settings.get("sots-extras", "rules");
      await g.settings.set("sots-extras", "rules", { ...rules, ...more, tables: { ...rules.tables, ...more.tables } });
      const actor = g.actors.getName(pc);
      for (const name of ["Warfare", "Stealth"]) await actor.items.getName(name).update({ "system.rating": 4, "system.pool": 4 });
      await g.actors.getName(npc).update({ system: { resources: { health: { min: -12, value: 9, max: 9 } } } });
      const book = await JournalEntry.create({ name: "Example adventure", flags: { "sots-extras": { adventure: true } } });
      const scene = await Scene.create({ name: "Example street", width: 1000, height: 800, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book.id, book: book.id, n: 1, title: "Example street", kind: "", ins: [], outs: [], clues: [], lines: [], sections: {} } } } });
      await scene.createEmbeddedDocuments("Token", [{ actorId: g.actors.getName(npc).id, name: npc, x: 400, y: 300 }, { actorId: actor.id, actorLink: true, name: pc, x: 600, y: 300 }]);
      await scene.activate();
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ name: "Example fight", scene: scene.id, active: true });
      await combat.createEmbeddedDocuments("Combatant", scene.tokens.map((/** @type {any} */ x) => ({ tokenId: x.id, sceneId: scene.id, actorId: x.actorId })));
      await combat.startCombat();
      const of = (/** @type {string} */ name) => combat.combatants.find((/** @type {any} */ c) => c.name === name).id;
      return { combat: combat.id, hero: of(pc), foe: of(npc) };
    }, /** @type {const} */ ([HERO, FOE, FIGHT]));
    try {
      for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel.is-large .sots-opening")).toBeVisible();
      await use(fight);
    } finally {
      for (const page of [gm, player]) {
        await page.evaluate(() => {
          for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
        });
      }
      await gm.mouse.move(700, 4);
      await gm.evaluate(async (id) => {
        await /** @type {any} */ (game).combats.get(id)?.delete();
        // each seat draws its tokens again without their turn marks before the scene goes
        await new Promise((r) => {
          setTimeout(r, 1000);
        });
      }, fight.combat);
    }
  },
}));

/** Gives the first turn past the steps, for a section that begins in one. */
const begin = async (/** @type {Page} */ gm, /** @type {Fight} */ fight) => {
  await gm.evaluate(async ([id, to]) => {
    const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
    await giveTurn(/** @type {any} */ (game).combats.get(id), to);
  }, [fight.combat, fight.hero]);
  await expect(gm.locator("#sots-extras-carousel .sots-range-map.is-big")).toBeVisible();
};
const up = (/** @type {Page} */ page, /** @type {Fight} */ fight) => page.evaluate((id) => /** @type {any} */ (game).combats.get(id).combatant?.id ?? "", fight.combat);
const surprised = (/** @type {Page} */ page, /** @type {Fight} */ fight) => page.evaluate(([id, c]) => /** @type {any} */ (game).combats.get(id).combatants.get(c).actor.getFlag("sots-extras", "now")?.surprised ?? 0, [fight.combat, fight.foe]);
/** Where the foe stands on the hero's map, on this seat. */
const foeAt = (/** @type {Page} */ page, /** @type {Fight} */ fight) => page.locator(`#sots-extras-carousel [data-map="${fight.hero}"] [data-combatant-id="${fight.foe}"]`);

inFight("fights: take the steps before the first turn", async ({ gm, player, fight }) => {
  await walkGuide(gm, "fights", "take-the-steps-before-the-first-turn");
  await expect.poll(() => up(gm, fight)).toBe(fight.hero);
  await expect.poll(() => surprised(gm, fight)).toBeGreaterThan(0);
  // where the first step put the foe, on the player's seat too
  await expect(foeAt(player, fight)).toHaveAttribute("data-at", "2");
});

inFight("fights: spend a point to go first", async ({ gm, player, fight }) => {
  await gm.locator("#sots-extras-carousel .sots-opening-next").click();
  await walkGuide(player, "fights", "spend-a-point-to-go-first");
  await expect(gm.locator("#sots-extras-carousel .sots-opening")).toContainText(`${HERO} goes first, for a point.`);
  await expect.poll(async () => (await hero(gm)).charm).toBe(0);
  expect(await up(gm, fight)).toBe("");
});

inFight("fights: attack, move and pass the turn", async ({ gm, player, fight }) => {
  await begin(gm, fight);
  const pass = gm.locator("#sidebar .chat-message [data-sots-pass]:enabled", { hasText: FOE });
  await expect(pass).toHaveCount(1);
  await expect(player.locator("#sots-extras-carousel .sots-range-map.is-big")).toBeVisible();
  await walkGuide(player, "fights", "attack-move-and-pass-the-turn");
  // the damage is the GM's to apply
  await gm.locator("#sidebar .chat-message [data-sots-apply=health]").click();
  await expect.poll(() => gm.evaluate(([id, c]) => /** @type {any} */ (game).combats.get(id).combatants.get(c).actor.system.resources.health.value, [fight.combat, fight.foe])).toBeLessThan(9);
  await expect(foeAt(player, fight)).toHaveAttribute("data-at", "3");
  await expect(gm.locator("#sots-extras-carousel [data-range-do=undo]")).toBeVisible();
  await expect(player.locator("#sots-extras-carousel [data-range-do=undo]")).toHaveCount(0);
  // the turn's card is above the attack's by now, where no step's words can point
  await pass.click();
  await expect.poll(() => up(gm, fight)).toBe(fight.foe);
});

inFight("fights: try a Maneuver, and settle it", async ({ gm, player, fight }) => {
  await begin(gm, fight);
  await expect(player.locator("#sots-extras-carousel .sots-range-map.is-big")).toBeVisible();
  await walkGuide(player, "fights", "try-a-maneuver");
  await expect(gm.locator("#sidebar .chat-message [data-sots-maneuver=accept]")).toHaveCount(1);
  await walkGuide(gm, "fights", "settle-a-maneuver");
  await expect.poll(() => gm.evaluate(([id, c]) => /** @type {any} */ (game).combats.get(id).combatants.get(c).actor.effects.map((/** @type {any} */ e) => e.getFlag("sots-extras", "effect")).filter(Boolean), [fight.combat, fight.foe])).toEqual(["prone"]);
});

test("fights: start a fight", async ({ gm, player }) => {
  const pid = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const id = await gm.evaluate(async (user) => {
    const g = /** @type {any} */ (game);
    const d = /** @type {any} */ (foundry).documents;
    const hero = await d.Actor.create({ name: "Example hero", type: "pc", ownership: { [user]: 3 } });
    await g.users.get(user).update({ character: hero.id });
    const foe = await d.Actor.create({ name: "Example thug", type: "npc" });
    const scene = g.scenes.active;
    const data = (await foe.getTokenDocument({ x: 300, y: 300, hidden: true })).toObject();
    const [token] = await scene.createEmbeddedDocuments("Token", [{ ...data, flags: { "sots-extras": { many: { n: 3, perHero: true } } } }]);
    const fight = await d.Combat.implementation.create({ name: "Example fight", scene: scene.id });
    await fight.createEmbeddedDocuments("Combatant", [{ actorId: foe.id, tokenId: token.id, sceneId: scene.id, hidden: true }]);
    return fight.id;
  }, pid);
  try {
    await walkGuide(gm, "fights", "start-a-fight");
    const names = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate((x) => {
      const c = /** @type {any} */ (game).combats.get(x);
      return c.getFlag("sots-extras", "begun") ? c.combatants.filter((/** @type {any} */ y) => y.visible).map((/** @type {any} */ y) => y.name).sort() : [];
    }, id);
    const all = ["Example hero", "Example thug 1", "Example thug 2", "Example thug 3"];
    await expect.poll(() => names(gm)).toEqual(all);
    await expect.poll(() => names(player)).toEqual(all);
  } finally {
    // off the tracker, whose rows go with the fight
    await gm.mouse.move(700, 4);
    await gm.evaluate((x) => /** @type {any} */ (game).combats.get(x)?.delete(), id);
  }
});
