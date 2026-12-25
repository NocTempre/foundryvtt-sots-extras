/**
 * The player seat: a player marks a track and rolls a test on their own
 * hero, cannot move the party pool, keeps what they are typing when the GM
 * moves it, and can only look at a foe they do not own. Clean console on both.
 */
import { expect, test, toTab, toPageOf } from "./fixtures.mjs";

const HERO = "sots-extras player hero";
const FOE = "sots-extras player foe";

test("a player plays their own hero and only looks at a foe", async ({ gm, player }) => {
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const pool = await gm.evaluate(async ([hero, foe, id]) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero || x.name === foe)) await a.delete();
    const Actor = /** @type {any} */ (foundry.documents.Actor);
    const pc = await Actor.create({ name: hero, type: "pc", ownership: { default: 0, [id]: 3 } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    const health = pc.items.find((/** @type {any} */ x) => x.name === "Health");
    await health.update({ system: { rating: 10, pool: 10 } });
    const athletics = pc.items.find((/** @type {any} */ x) => x.name === "Athletics");
    await athletics.update({ system: { rating: 4, pool: 4 } });
    await Actor.create({ name: foe, type: "npc", ownership: { default: 0, [id]: 2 }, system: { resources: { health: { min: -12, value: 5, max: 5 } } } });
    return g.settings.get("sots-extras", "partyPools");
  }, /** @type {const} */ ([HERO, FOE, playerId]));

  await player.evaluate(async (name) => {
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    await /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } });
  }, HERO);
  const sheet = player.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("[data-action=partyPool]:enabled")).toHaveCount(0);
  await expect(sheet.locator("[data-action=factionNames]")).toHaveCount(0);

  // mark Health at 6, roll Athletics spending 1 against Difficulty 4
  await sheet.locator(".sots-track", { hasText: "Health" }).locator(".sots-tpip", { hasText: /^6$/u }).click();
  await toTab(sheet, "general");
  await sheet.locator(".sots-grow-row", { hasText: "Athletics" }).locator(".sots-name").click({ button: "right" });
  const dialog = player.locator(".sots-roll-dialog");
  await dialog.locator("[name=spend]").fill("1");
  await dialog.locator("[name=difficulty]").fill("4");
  await dialog.locator("button[data-action=ok]").click();
  await expect
    .poll(() => player.evaluate((name) => {
      const pc = /** @type {any} */ (game).actors.getName(name);
      return [pc.system.resources.health.value, pc.items.find((/** @type {any} */ x) => x.name === "Athletics").system.pool];
    }, HERO))
    .toEqual([6, 3]);

  await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.edit("character"), HERO);
  // typing in Adjectives while the GM moves the Refresh tokens: the text stays, the stack follows
  const gear = sheet.locator("textarea[name='flags.sots-extras.sheet.adjectives']");
  await toPageOf(gear);
  await gear.click();
  await gear.pressSequentially("rope, lantern");
  await gm.evaluate((p) => /** @type {any} */ (game).settings.set("sots-extras", "partyPools", p.map((/** @type {any} */ x, /** @type {number} */ i) => (i ? x : { ...x, value: x.value + 1 }))), pool);
  await expect(player.locator("#sots-extras-refresh .is-party .sots-tower:not(:has(.is-held)) i >> nth=-1")).toHaveText(String(pool[0].value + 1));
  await expect(gear).toHaveValue("rope, lantern");
  await gear.blur();

  // a foe the player only observes: Foundry draws its controls disabled
  await player.evaluate(async (name) => {
    await /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 920, top: 10, width: 900, height: 820 } });
  }, FOE);
  const foe = player.locator(".sots-foe");
  await expect(foe).toBeVisible();
  await expect(foe.locator("[data-what=health] [data-track-value]")).toBeDisabled();

  await gm.evaluate(async ([hero, foe, p]) => {
    const g = /** @type {any} */ (game);
    // a card deleted while another seat still slides it in breaks core's notification
    await new Promise((r) => {
      setTimeout(r, 600);
    });
    for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === hero)) await m.delete();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero || x.name === foe)) await a.delete();
    await g.settings.set("sots-extras", "partyPools", p);
  }, /** @type {const} */ ([HERO, FOE, pool]));
});
