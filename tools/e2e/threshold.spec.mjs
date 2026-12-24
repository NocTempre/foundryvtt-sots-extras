/**
 * A hero's Threshold follows the rank typed for its track, and one typed on
 * the sheet stays; the building tally reads the same sheet.
 */
import { expect, test } from "./fixtures.mjs";
import { openWalk, stepRows } from "./walk.mjs";

const NAME = "sots-extras threshold check";
const RULES = { thresholdRank: 9, thresholdHigh: 6, thresholdLow: 5, buildPlayers: 1, buildAllies: 1, buildSolo: 2, buildEnemies: 1, tables: { heroSteps: stepRows("investigative", "allegiances"), buildPoints: [{ players: "1", points: 8 }], heroTiers: [{ name: "Grey", more: 2, enemies: 1, newEnemies: 1 }] } };

test("a Threshold follows the rank typed beside it until one is typed", { tag: ["@core.11.14", "@core.224.13.2", "@core.225.15"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const id = await gm.evaluate(async ([name, rules]) => {
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    return (await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" })).id;
  }, /** @type {const} */ ([NAME, RULES]));
  try {
    await expect.poll(() => gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).items.size, id)).toBeGreaterThan(20);
    await gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).sheet.render({ force: true, position: { left: 20, top: 20, width: 900, height: 900 } }), id);
    const sheet = gm.locator(".sots-hero");
    const rank = async (/** @type {string} */ track, /** @type {number} */ n) => {
      const el = sheet.locator(`.sots-track[data-shades=${track}] [data-field=rating]`);
      await el.fill(String(n));
      await el.blur();
    };
    const met = () => gm.evaluate((i) => {
      const s = /** @type {any} */ (game).actors.get(i).system.stats;
      return [s.hitThreshold, s.moraleThreshold].map((x) => Number(x?.value ?? x ?? 0));
    }, id);
    await rank("health", 8);
    await expect.poll(met).toEqual([5, 0]);
    await rank("morale", 9);
    await expect.poll(met).toEqual([5, 6]);
    await rank("health", 9);
    await expect.poll(met).toEqual([6, 6]);
    // typed over: the next rank leaves it alone, even where the two would meet and part again
    const own = sheet.locator("[name='system.stats.moraleThreshold']");
    await own.fill("5");
    await own.blur();
    await expect.poll(met).toEqual([6, 5]);
    for (const n of [8, 10]) await rank("morale", n);
    await rank("health", 7);
    await expect.poll(met).toEqual([5, 5]);

    // a hero who plays alone, and one of another age: the tally says what each may place
    const { walk, line, close } = await openWalk(gm);
    await expect(await line(2, "allies")).toContainText("0 / 3");
    await expect(await line(1, "investigative")).toContainText("0 / 8");
    await walk.locator("[name=tier]").selectOption("Grey");
    await expect(await line(1, "investigative")).toContainText("0 / 10");
    await expect(await line(2, "enemies")).toContainText("0 / 3");
    await walk.screenshot({ path: "aia-tmp/shots/between/build.png" });
    await close();
  } finally {
    await gm.evaluate(async ([i, rules]) => {
      await /** @type {any} */ (game).actors.get(i)?.delete();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([id, was]));
  }
});
