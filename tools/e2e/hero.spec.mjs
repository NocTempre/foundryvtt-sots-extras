/**
 * The hero sheet: a new hero opens on the module's sheet with every ability
 * the blank sheet prints, circles and tracks write the system's data, and
 * nothing is logged. Takes a screenshot for comparison with the blank sheet.
 */
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras hero check";

test("a new hero opens on the hero sheet with the sheet's abilities", async ({ gm }) => {
  await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    // sheets other specs left open would match this spec's locators
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc" });
    // the system's new-character hook adds the pack's abilities one by one
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 1160 } });
  }, NAME);
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await expect(sheet.locator(".is-missing")).toHaveCount(0);
  const state = await gm.evaluate((name) => {
    const pc = /** @type {any} */ (game).actors.getName(name);
    return { types: pc.items.map((/** @type {any} */ i) => `${i.type}:${i.name}`).filter((/** @type {string} */ t) => !t.includes("Ability:")), items: pc.items.size, keyed: pc.items.filter((/** @type {any} */ i) => i.getFlag("sots-extras", "key")).length, health: pc.system.resources?.health, threshold: pc.system.stats.hitThreshold };
  }, NAME);
  // the system's occupation is the sheet's Profession
  expect(state.types, "items besides abilities").toEqual(["personalDetail:Profession"]);
  expect(state.items).toBe(35);
  expect(state.keyed).toBe(34);
  expect(state.health).toBeTruthy();
  // the printed Threshold arrives by import; the module's preset starts it at 0
  expect(state.threshold).toBe(0);

  // the most is typed and a right-click refills to it: Charm at 3, Health's maximum at 10; a click marks Health at 7
  const rated = (/** @type {string} */ item) => () => gm.evaluate(([name, i]) => /** @type {any} */ (game).actors.getName(name).items.getName(i).system.rating, /** @type {const} */ ([NAME, item]));
  for (const [row, n, item] of /** @type {const} */ ([[".sots-row", 3, "Charm"], [".sots-track", 10, "Health"]])) {
    const line = sheet.locator(row, { hasText: item });
    await line.locator("[data-field=rating]").fill(String(n));
    await line.locator("[data-field=rating]").press("Tab");
    await expect.poll(rated(item)).toBe(n);
    await line.locator(".sots-pip, .sots-tpip").first().click({ button: "right" });
  }
  await sheet.locator(".sots-track", { hasText: "Health" }).locator(".sots-tpip", { hasText: /^7$/u }).click();
  await expect
    .poll(() => gm.evaluate((name) => {
      const pc = /** @type {any} */ (game).actors.getName(name);
      const charm = pc.items.find((/** @type {any} */ i) => i.name === "Charm");
      return [charm.system.rating, charm.system.pool, pc.system.resources.health.value, pc.system.resources.health.max];
    }, NAME))
    .toEqual([3, 3, 7, 10]);
  await gm.evaluate(() => document.fonts.ready);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-sheet.png" });
  await gm.evaluate(async (name) => {
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    await /** @type {any} */ (game).actors.getName(name)?.delete();
  }, NAME);
});
