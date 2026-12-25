/**
 * The tools on the web: the list the module starts with, on both seats, changed
 * by the GM with addresses of web pages alone; and lines copied off a page
 * brought into a Rollable Table, which is the same as one typed in Foundry.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";
import { hands } from "./hand/hands.mjs";
import { differences, look } from "./hand/look.mjs";
import { MADE_FOE } from "./made-foe.mjs";
import { paste } from "./paste.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras lines";
const PANEL = "#sots-extras-reference-webTools";

const shot = async (/** @type {import("@playwright/test").Locator} */ where, /** @type {string} */ name) => {
  if (process.env.SOTS_SHOTS) await where.screenshot({ path: `aia-tmp/shots/web-tools-${name}.png` });
};
const clear = (/** @type {Page} */ gm) => gm.evaluate(async (prefix) => {
  for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  const ours = (/** @type {any} */ d) => (d.getFlag("sots-extras", "table") === "webTools" ? true : d.name.startsWith(prefix));
  const g = /** @type {any} */ (game);
  for (const x of [...g.tables.filter(ours), ...g.journal.filter(ours), ...g.actors.filter(ours)]) await x.delete();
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
  return { formula: x.formula, rows: x.results.contents.toSorted((/** @type {any} */ a, /** @type {any} */ b) => a.range[0] - b.range[0]).map((/** @type {any} */ r) => [r.type, r.description, r.weight, r.range]) };
}, name);

test("the tools on the web are links on both seats, and the GM's list to change", async ({ gm, player }) => {
  await clear(gm);
  try {
    // before the GM has opened it, a player has the module's own list, and no table is made
    const theirs = await open(player);
    await expect(theirs.locator("tbody tr")).toHaveCount(7);
    await expect(theirs.locator("[data-brings=lines], [data-brings=foe]")).toHaveCount(0);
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
    await expect(mine.locator("[data-brings=foe]")).toHaveCount(1);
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
    await paste(app.locator("[name=pasted]"), "The Example Inn\n\nA role\tA player\nNot this one\nThe <b>Second</b> Inn");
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

    // the new table's own sheet opened over the list: shut it, as a GM does
    const sheet = gm.locator(".roll-table-sheet");
    await sheet.locator(".window-header [data-action=close]").click();
    await expect(sheet).toHaveCount(0);
    // more lines go on at the end of it
    await list.locator("[data-brings=lines]").first().click();
    await paste(app.locator("[name=pasted]"), "A fourth");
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

test("lines are kept in a journal instead, a paragraph each", async ({ gm }) => {
  await clear(gm);
  try {
    const list = await open(gm);
    await list.locator("[data-brings=lines]").last().click();
    const app = gm.locator(".sots-lines");
    await paste(app.locator("[name=pasted]"), "The Example Card\nIt <i>rules</i> a spoon");
    await app.locator("[name=table]").selectOption("journal");
    await app.locator("input[name=name]").fill(NAME);
    await shot(app, "journal");
    await app.locator("[data-action=add]").click();
    await expect(app).toHaveCount(0);
    expect(await gm.evaluate((name) => /** @type {any} */ (game).journal.getName(name).pages.contents.map((/** @type {any} */ p) => p.text.content), NAME)).toEqual(["<p>The Example Card</p><p>It &lt;i&gt;rules&lt;/i&gt; a spoon</p>"]);
  } finally {
    await clear(gm);
  }
});

test("a foe pasted from the foe builder is the same as one typed on a foe sheet", async ({ gm }) => {
  const { create, open: openSheet, type } = hands(gm);
  await clear(gm);
  const uuidOf = (/** @type {string} */ name) => gm.evaluate((n) => String(/** @type {any} */ (game).actors.getName(n)?.uuid ?? ""), name);
  try {
    const list = await open(gm);
    await list.locator("[data-brings=foe]").click();
    const app = gm.locator(".sots-foe-text");
    await shot(app, "foe-ask");
    await paste(app.locator("[name=pasted]"), "A shopping list");
    await expect(app.locator("[role=status]")).toContainText("No foe was made");
    await paste(app.locator("[name=pasted]"), MADE_FOE.replace("Jam Golem", NAME));
    await expect(app).toHaveCount(0);
    await expect.poll(() => uuidOf(NAME)).not.toBe("");
    const read = await uuidOf(NAME);
    await shot(await openSheet(read), "foe");
    const want = await look(gm, read);

    const uuid = await create("actors", `${NAME} by hand`, "npc");
    const win = await openSheet(uuid);
    const field = (/** @type {string} */ name) => win.locator(`[name="${name}"]`);
    const fields = { "flags.sots-extras.foe.tagline": want.own.foe.tagline, "flags.sots-extras.foe.refresh": 5, "system.notes": want.system.notes, "system.resources.health.max": 10, "system.resources.health.value": 10, "system.resources.morale.max": 6, "system.resources.morale.value": 6, "flags.sots-extras.foe.perHero.health": true };
    for (const [name, value] of Object.entries(fields)) await type(field(name), value);
    for (const [stat, value] of Object.entries(want.system.stats)) if (value) await type(field(`system.stats.${stat}`), value);
    for (const [stat, alt] of Object.entries(want.own.foe.alt)) {
      await win.locator("[data-add-alt]").selectOption(stat);
      const row = win.locator(`.sots-foe-alt[data-entry="${stat}"]`);
      await type(row.locator("[data-alt-field=n]"), alt.n);
      await type(row.locator("[data-alt-field=when]"), alt.when);
    }
    await win.locator("[data-action=addPool]").click();
    await type(win.locator("[data-pool-field=name]"), "Malus");
    await type(win.locator("[data-pool-field=max]"), 12);
    // what only an item's own window holds, such as an open cost, is by-hand.spec's to prove
    for (const item of want.items.filter((/** @type {any} */ i) => i.system.kind === "attack")) {
      const rows = win.locator(".sots-foe-attack");
      const n = await rows.count();
      await toPageOf(win.locator("[data-add-attack]"));
      await win.locator("[data-add-attack]").selectOption(item.system.ability);
      await expect(rows).toHaveCount(n + 1);
      const cell = (/** @type {string} */ name) => rows.nth(n).locator(`[data-item-field="${name}"]`);
      await type(cell("bonus"), item.system.bonus);
      await type(cell("damage.modifier"), item.system.damage.modifier);
      if (item.system.damage.fixed) await type(cell("damage.fixed"), item.system.damage.fixed);
      if (item.system.note) await type(cell("note"), item.system.note);
    }
    // the token is named after its foe, and the two foes' names differ
    const plain = (/** @type {any} */ x) => ({ ...x, prototypeToken: { ...x.prototypeToken, name: "" }, items: x.items.filter((/** @type {any} */ i) => i.system.kind === "attack").map((/** @type {any} */ i) => ({ ...i, system: { ...i.system, tracks: [] } })) });
    // the last values typed are still on their way to the server
    await expect.poll(async () => differences(plain(want), plain(await look(gm, uuid)))).toEqual([]);
    expect(want.items.filter((/** @type {any} */ i) => i.system.kind === "special").map((/** @type {any} */ i) => [i.name, i.system.cost, i.system.asks ?? false])).toEqual(expect.arrayContaining([["Spill", 3, false], ["Boil Over", 0, true]]));
  } finally {
    // the specials' own definitions, made with the foe
    await gm.evaluate(async (names) => {
      for (const i of /** @type {any} */ (game).items.filter((/** @type {any} */ x) => names.includes(x.name))) await i.delete();
    }, ["Spill", "Set", "Boil Over", "Stick"]);
    await clear(gm);
  }
});
