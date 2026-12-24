/**
 * What a defeat leaves behind (core p. 79, 82, 83): a hero out of the scene
 * for lost Morale has a blank on the card that their player fills in, whoever
 * brought it about; as the next scene starts, whoever is past the last band is
 * back in the one above, conscious, and the dead are not. The GM's Undo takes
 * it back. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/next-scene";
const bands = (/** @type {string} */ a) => [{}, { name: `${a} one`, edge: 2, penalty: 1 }, { name: `${a} two`, edge: 5, penalty: 2 }, { name: `${a} three`, edge: 8 }];

test("the defeated are back as the next scene starts, and the dead are not", { tag: ["@core.79.5", "@core.82.3"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const abilities = { Health: 10, Morale: 10 };
  const ids = await stageFight(gm, player, "sots-extras next check", [
    { key: "hurt", name: "Hurt", type: "pc", own: true, abilities },
    { key: "slain", name: "Slain", type: "pc", own: true, abilities },
    { key: "afraid", name: "Afraid", type: "pc", own: true, abilities },
    { key: "boss", name: "Boss", type: "npc" },
  ]);
  const drop = (/** @type {string} */ who, /** @type {string} */ name) => gm.evaluate(([id, name]) => /** @type {any} */ (game).actors.get(id).items.getName(name).update({ "system.pool": -9 }), [ids.actors[who], name]);
  const now = (/** @type {string} */ who, /** @type {string} */ name) => gm.evaluate(([id, name]) => {
    const a = /** @type {any} */ (game).actors.get(id);
    return [a.items.getName(name).system.pool, [...a.statuses].sort((x, y) => (x < y ? -1 : Number(x > y)))];
  }, [ids.actors[who], name]);
  const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
  let next = "";
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), { tables: { healthBands: bands("Health"), moraleBands: bands("Morale") } });
    await drop("hurt", "Health");
    await expect.poll(() => now("hurt", "Health")).toEqual([-9, ["dead", "unconscious"]]);
    await drop("slain", "Health");
    await card(gm, "check slain is defeated").getByRole("button", { name: "Dead", exact: true }).click();
    await expect(card(gm, "check slain is dead")).toBeVisible();

    // the GM brought the fall about, and the player says why the hero is gone
    await drop("afraid", "Morale");
    const why = card(player, "check afraid is out of the scene");
    await why.locator("[data-sots-why]").fill("Ran for the <b>boat</b>");
    await why.locator("[data-sots-why]").press("Enter");
    await expect(card(gm, "check afraid is out of the scene")).toContainText("Ran for the <b>boat</b>");
    await expect(why.locator("[data-sots-why]")).toHaveCount(0);
    await why.screenshot({ path: `${SHOTS}/why.png` });

    next = await gm.evaluate(async ([combat, from]) => {
      const g = /** @type {any} */ (game);
      await g.combats.get(combat).delete();
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      const adventure = g.scenes.get(from).toObject().flags["sots-extras"].adventure;
      const scene = await /** @type {any} */ (foundry).documents.Scene.create({ name: "sots-extras next check two", tokenVision: false, flags: { "sots-extras": { adventure: { ...adventure, n: 2 } } } });
      await scene.activate();
      return scene.id;
    }, [ids.combat, ids.scene]);
    await expect.poll(() => now("hurt", "Health")).toEqual([-8, []]);
    await expect.poll(() => now("afraid", "Morale")).toEqual([-8, []]);
    expect((await now("slain", "Health"))[0]).toBe(-9);
    const back = card(gm, "check hurt comes round as the scene starts, but still Health two: Health -8.");
    await back.screenshot({ path: `${SHOTS}/back.png` });
    await back.locator("button", { hasText: "Undo" }).click();
    await expect.poll(async () => (await now("hurt", "Health"))[0]).toBe(-9);
  } finally {
    await gm.evaluate(async ([id, back]) => {
      await /** @type {any} */ (game).scenes.get(back)?.activate();
      await new Promise((r) => {
        setTimeout(r, 1500);
      });
      await /** @type {any} */ (game).scenes.get(id)?.delete();
    }, [next, ids.scene]);
    await strikeFight(gm, player, ids);
  }
});
