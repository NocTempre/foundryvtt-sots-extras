/**
 * Foe pools in play. Refresh tokens: the GM marks a foe defeated in the combat tracker and its
 * tokens go to the party's pool, once; a player claims tokens from the pool
 * to refill a General ability, through the GM. What the spec made is deleted
 * and the party's pools put back after. A foe's special pays its cost from its pool.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const FOE = "sots-extras refresh foe";
const HERO = "sots-extras refresh hero";

test("a defeated foe's tokens reach the party, and a player claims them", async ({ gm, player }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools"));
  const rulesWas = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  /** @type {string|null} */
  let combat = null;
  try {
    combat = await gm.evaluate(async ([foe, hero, playerId]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => [foe, hero].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "partyPools", [{ id: "p1", name: "Tokens", value: 0, max: 0 }]);
      // a made-up rate: each token restores one point
      await g.settings.set("sots-extras", "rules", { refreshRate: 1 });
      const npc = await F.documents.Actor.create({ name: foe, type: "npc", flags: { "sots-extras": { foe: { refresh: 3 } } } });
      const pc = await F.documents.Actor.create({ name: hero, type: "pc", ownership: { [playerId]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.items.find((/** @type {any} */ i) => i.name === "Athletics").update({ "system.rating": 4, "system.pool": 1 });
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      const [one] = await c.createEmbeddedDocuments("Combatant", [{ actorId: npc.id }]);
      await one.update({ defeated: true });
      await one.update({ defeated: false });
      await one.update({ defeated: true });
      return c.id;
    }, /** @type {const} */ ([FOE, HERO, await player.evaluate(() => String(/** @type {any} */ (game).user.id))]));
    const pool = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value);
    await expect.poll(pool).toBe(3);

    // the player refills Athletics by two
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), HERO);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await sheet.locator("[data-pool=p1] [data-action=claimPool]").click();
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=item]").selectOption({ label: "Athletics (1/4)" });
    await dialog.locator("[name=n]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(pool).toBe(1);
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Athletics").system.pool, HERO)).toBe(3);
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
    });
    await gm.evaluate(async ([foe, hero, pools, id, rules]) => {
      const g = /** @type {any} */ (game);
      if (id) await g.combats.get(id)?.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === foe)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [foe, hero].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "partyPools", pools);
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([FOE, HERO, was, combat, rulesWas]));
  }
});

test("a foe's special pays its cost from the foe's pool", async ({ gm }) => {
  try {
    await gm.evaluate(async (foe) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
      const npc = await /** @type {any} */ (foundry).documents.Actor.create({ name: foe, type: "npc", flags: { "sots-extras": { foe: { abilities: "Glow (cost 2), Hover", pools: [{ id: "p", name: "Reserve", value: 3, max: 3 }] } } } });
      await npc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 700 } });
    }, FOE);
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    const sheet = gm.locator(".sots-foe");
    await expect(sheet.locator("[data-action=special]")).toHaveCount(1);
    await sheet.locator("[data-action=special]").click();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "foe").pools[0].value, FOE)).toBe(1);
    await expect(gm.locator("#chat .sots-special-card, #sidebar .sots-special-card").last()).toContainText("Glow: 2 from Reserve");
    // the GM sets how low the foe's Health can fall
    await sheet.locator(".sots-track[data-what=health] .sots-track-floor input").fill("-5");
    await sheet.locator(".sots-track[data-what=health] .sots-track-floor input").press("Tab");
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).system.resources?.health?.min, FOE)).toBe(-5);
    await sheet.locator(".sots-tracks").screenshot({ path: "aia-tmp/shots/foe-floor.png" });
  } finally {
    await gm.evaluate(async (foe) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === foe)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
    }, FOE);
  }
});
