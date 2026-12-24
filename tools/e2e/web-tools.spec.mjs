/**
 * The tools on the web: the list the module starts with, on both seats, changed
 * by the GM with addresses of web pages alone; and lines copied off a page
 * brought into a Rollable Table, which is the same as one typed in Foundry.
 */
import { expect, test } from "./fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras lines";
const PANEL = "#sots-extras-reference-webTools";

const shot = async (/** @type {import("@playwright/test").Locator} */ where, /** @type {string} */ name) => {
  if (process.env.SOTS_SHOTS) await where.screenshot({ path: `aia-tmp/shots/web-tools-${name}.png` });
};
const clear = (/** @type {Page} */ gm) => gm.evaluate(async (prefix) => {
  for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  const ours = (/** @type {any} */ d) => (d.getFlag("sots-extras", "table") === "webTools" ? true : d.name.startsWith(prefix));
  for (const x of /** @type {any} */ (game).tables.filter(ours)) await x.delete();
}, NAME);
/** Opens the list as its tool in the scene controls does. */
const open = async (/** @type {Page} */ page) => {
  await page.evaluate(() => {
    /** @type {any} */ (ui).controls.controls.sotsReferences.tools.webTools.onChange(null, true);
  });
  await expect(page.locator(PANEL)).toBeVisible();
  return page.locator(PANEL);
};
const rowsOf = (/** @type {Page} */ gm, /** @type {string} */ name) => gm.evaluate((who) => {
  const x = /** @type {any} */ (game).tables.getName(who);
  return { formula: x.formula, rows: x.results.contents.map((/** @type {any} */ r) => [r.type, r.description, r.weight, r.range]) };
}, name);

test("the tools on the web are links on both seats, and the GM's list to change", async ({ gm, player }) => {
  await clear(gm);
  try {
    // before the GM has opened it, a player has the module's own list, and no table is made
    const theirs = await open(player);
    await expect(theirs.locator("tbody tr")).toHaveCount(7);
    await expect(theirs.locator("[data-brings=lines]")).toHaveCount(0);
    expect(await gm.evaluate(() => /** @type {any} */ (game).tables.some((/** @type {any} */ x) => x.getFlag("sots-extras", "table") === "webTools"))).toBe(false);
    await player.evaluate(async (id) => {
      await /** @type {any} */ (foundry.applications.instances.get(id)).close({ animate: false });
    }, PANEL.slice(1));

    const mine = await open(gm);
    await expect(mine.locator("tbody tr")).toHaveCount(7);
    for (const link of await mine.locator("a.sots-reference-web").all()) {
      await expect(link).toHaveAttribute("href", /^https:\/\//u);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/u);
    }
    await expect(mine.locator("[data-brings=hero]")).toHaveCount(2);
    await expect(mine.locator("[data-brings=lines]")).toHaveCount(3);
    await shot(mine, "list");
    await mine.locator("[data-action=editTable]").click();
    await shot(mine, "edit");
    const address = mine.locator("input[type=url]").first();
    // no other kind of link is kept
    await address.fill("file:///example");
    await address.press("Tab");
    await expect(gm.locator("#notifications")).toContainText("Type a whole address");
    await address.fill("https://example.com/tool");
    await address.press("Tab");
    await mine.locator("input[type=text]").first().fill("Example tool");
    await mine.locator("input[type=text]").first().press("Tab");
    await mine.locator("[data-action=editTable]").click();
    await expect(mine.locator("a.sots-reference-web").first()).toHaveAttribute("href", "https://example.com/tool");
    // the player has the GM's list now
    const after = await open(player);
    await expect(after.locator("a.sots-reference-web").first()).toHaveText("Example tool");
  } finally {
    await player.evaluate(async () => {
      for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    });
    await clear(gm);
  }
});

test("lines copied off a page make a table to roll, the same as one typed by hand", async ({ gm }) => {
  await clear(gm);
  try {
    const list = await open(gm);
    await list.locator("[data-brings=lines]").first().click();
    const app = gm.locator(".sots-lines");
    await shot(app, "ask");
    await app.locator("[name=pasted]").fill("The Example Inn\n\nA role\tA player\nNot this one\nThe <b>Second</b> Inn");
    await expect(app.locator(".sots-lines-list li")).toHaveCount(4);
    await expect(app.locator("input[name=name]")).toHaveValue("Name generators");
    await app.locator("input[name=name]").fill(NAME);
    await app.locator("[name='on.2']").uncheck();
    await expect(app.locator("[data-action=add]")).toHaveText("Add 3 lines");
    await shot(app, "check");
    await app.locator("[data-action=add]").click();
    await expect(app).toHaveCount(0);
    await gm.evaluate(async (name) => {
      const said = ["The Example Inn", "A role: A player", "The &lt;b&gt;Second&lt;/b&gt; Inn"];
      await /** @type {any} */ (foundry).documents.RollTable.create({ name: `${name} by hand`, formula: "1d3", results: said.map((description, i) => ({ type: "text", description, range: [i + 1, i + 1] })) });
    }, NAME);
    expect(await rowsOf(gm, NAME)).toEqual(await rowsOf(gm, `${NAME} by hand`));

    // more lines go on at the end of it
    await list.locator("[data-brings=lines]").first().click();
    await app.locator("[name=pasted]").fill("A fourth");
    await app.locator("[name=table]").selectOption({ label: NAME });
    await expect(app.locator("input[name=name]")).toHaveCount(0);
    await app.locator("[data-action=add]").click();
    await expect(app).toHaveCount(0);
    await expect.poll(async () => (await rowsOf(gm, NAME)).formula).toBe("1d4");
    expect((await rowsOf(gm, NAME)).rows.at(-1)).toEqual(["text", "A fourth", 1, [4, 4]]);
  } finally {
    await clear(gm);
  }
});
