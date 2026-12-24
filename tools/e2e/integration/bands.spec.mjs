/**
 * The band keeper between the rules table, the system's ability items and the
 * hero: what it stores follows either, on both seats. Made-up values.
 */
import { call, expect, test } from "./page.mjs";

const NAME = "sots-extras integration hero";
const bands = (/** @type {number} */ penalty) => [{ name: "Whole" }, { name: "Hurt", edge: 2, penalty }, { name: "Worse", edge: 5, penalty: penalty + 1 }, { name: "Out", edge: 8 }];

test("a hero's stored band follows their Health and the band table", async ({ gm, player }) => {
  const id = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 3 } })).id, NAME);
  // the system adds a hero's abilities a moment after the hero
  const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health")?.id ?? null, id);
  const pool = async (/** @type {number} */ n) => gm.evaluate(([id, item, n]) => /** @type {any} */ (game).actors.get(id).items.get(item).update({ "system.pool": n }).then(() => undefined), /** @type {const} */ ([id, await health(), n]));
  const stored = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate((id) => {
    const band = /** @type {any} */ (game).actors.get(id)?.getFlag("sots-extras", "bands")?.find((/** @type {any} */ b) => b.track === "health");
    return band ? { band: band.band, name: band.name, penalty: band.penalty } : null;
  }, id);
  try {
    await expect.poll(health, "a new hero has a Health ability").not.toBeNull();
    // no band table, no band
    await pool(-3);
    expect(await stored(gm)).toBeNull();
    await call(gm, "rules/rules.mjs", "setTable", "healthBands", bands(1));
    await expect.poll(() => stored(gm)).toEqual({ band: 1, name: "Hurt", penalty: 1 });
    await expect.poll(() => stored(player)).toEqual({ band: 1, name: "Hurt", penalty: 1 });
    await pool(-6);
    await expect.poll(() => stored(gm)).toEqual({ band: 2, name: "Worse", penalty: 2 });
    // the GM changes the table: the hero at rest is brought in line
    await call(gm, "rules/rules.mjs", "setTable", "healthBands", bands(3));
    await expect.poll(() => stored(player)).toEqual({ band: 2, name: "Worse", penalty: 4 });
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id)?.delete(), id);
  }
});
