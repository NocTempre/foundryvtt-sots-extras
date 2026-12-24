/**
 * The GM's quick reference of who stands against the heroes: each Enemy and
 * Grudge by faction and hero, and low Repute from the Lifestyle picked, read
 * off the hero sheets and following them. A player's seat does not have it.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras enemies check";

test("the GM sees every hero's Enemies, Grudges and low Repute side by side", { tag: ["@core.54.12", "@core.210.8", "@btl.10.1"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/enemies", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const open = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => {
    const tool = /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools.enemies;
    tool?.onChange(new Event("x"), true);
    return Boolean(tool);
  });
  const panel = gm.locator("#sots-extras-reference-enemies");
  try {
    const id = await gm.evaluate(async ([name, user, rules]) => {
      const Actor = /** @type {any} */ (foundry).documents.Actor;
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", { .../** @type {any} */ (rules), tables: { lifestyle: [{ name: "Grim", repute: -2 }, { name: "Fair", repute: 0 }] } });
      const hero = (/** @type {string} */ who, /** @type {object} */ sheet) => Actor.create({ name: `${name} ${who}`, type: "pc", ownership: { default: 0, [String(user)]: 3 }, flags: { "sots-extras": { sheet } } });
      await hero("one", { lifestyleLevel: 1, allegiances: [{ id: "a", name: "Rope makers", side: "against", rating: 2, pool: 1 }] });
      return (await hero("two", { lifestyleLevel: 2, allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 1, pool: 1 }] })).id;
    }, /** @type {const} */ ([NAME, playerId, was]));
    expect(await open(gm)).toBe(true);
    expect(await open(player)).toBe(false);
    const row = (/** @type {string} */ name) => panel.locator("tbody tr", { hasText: name });
    // other heroes may be in the world: this one's column is the one under its name
    const at = async (/** @type {string} */ who) => (await panel.locator("th").allTextContents()).indexOf(`${NAME} ${who}`);
    const cell = async (/** @type {string} */ name, /** @type {string} */ who) => row(name).locator("td").nth(await at(who)).textContent();
    await expect(row("Rope makers")).toHaveCount(1);
    expect(await cell("Rope makers", "one")).toBe("1 / 2");
    expect(await cell("Rope makers", "two")).toBe("");
    expect(await cell("Low Repute", "one")).toBe("2 / 2");
    // the last column adds up what the whole party faces
    const all = (/** @type {string} */ name) => row(name).locator("td").last();
    await expect(panel.locator("th").last()).toHaveText("All");
    await expect(all("Rope makers")).toHaveText("1 / 2");
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "Rope makers", side: "against", rating: 3, pool: 3 }] }), id);
    await expect(all("Rope makers")).toHaveText("4 / 5");
    await panel.screenshot({ path: "aia-tmp/shots/enemies/totals.png" });
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 1, pool: 1 }] }), id);
    await expect(all("Rope makers")).toHaveText("1 / 2");
    // a click spends a point against the hero, a right-click gives it back, and an empty cell is no button
    const spend = async (/** @type {string} */ name, /** @type {string} */ who) => row(name).locator("td").nth(await at(who)).locator("button");
    await (await spend("Rope makers", "one")).click();
    await expect.poll(() => cell("Rope makers", "one")).toBe("0 / 2");
    await (await spend("Rope makers", "one")).click();
    await (await spend("Low Repute", "one")).click();
    await expect.poll(() => cell("Low Repute", "one")).toBe("1 / 2");
    expect(await cell("Rope makers", "one"), "no point left to spend").toBe("0 / 2");
    await (await spend("Rope makers", "one")).click({ button: "right" });
    await expect.poll(() => cell("Rope makers", "one")).toBe("1 / 2");
    await expect(await spend("Rope makers", "two")).toHaveCount(0);
    // a Grudge typed on a sheet shows in the open panel
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "Bell ringers", side: "against", rating: 0, pool: 0, unranked: 3 }] }), id);
    await expect(row("Bell ringers")).toHaveCount(1);
    expect(await cell("Bell ringers", "two")).toBe("3");
    await (await spend("Bell ringers", "two")).click();
    await expect.poll(() => cell("Bell ringers", "two")).toBe("2");
    await panel.screenshot({ path: "aia-tmp/shots/enemies/panel.png" });
  } finally {
    await gm.evaluate(async ([name, rules]) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-enemies")?.close();
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([NAME, was]));
  }
});
