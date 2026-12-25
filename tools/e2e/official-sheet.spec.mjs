/**
 * The official character sheet in and out, on a made-up blank: a hero typed by
 * hand is saved on a copy of it, and the copy read onto a new hero makes the
 * same one. The blank stays saved, for the GM and for a player; a flat copy
 * gives its circles; an Undo puts the hero back.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures.mjs";
import { keeperTab, keeperText } from "./made-keeper.mjs";
import { makeSheet } from "./made-sheet.mjs";
import { paste } from "./paste.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

const NAME = "sots-extras official";
const TYPED = `${NAME} typed`;
const READ = `${NAME} read`;
const DIR = path.resolve("aia-tmp", "official");
const BLANK = path.join(DIR, "Made-up book.pdf");
const SAVED = path.join(DIR, "saved.pdf");

const shot = async (/** @type {Locator} */ where, /** @type {string} */ name) => {
  if (process.env.SOTS_SHOTS) await where.screenshot({ path: `aia-tmp/shots/official-${name}.png` });
};

/** Clears what an earlier run left, and makes the heroes. */
const start = (/** @type {Page} */ gm, /** @type {string[]} */ names) => gm.evaluate(async ([all, prefix]) => {
  const g = /** @type {any} */ (game);
  for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(prefix))) await a.delete();
  const before = { rules: foundry.utils.deepClone(g.settings.get("sots-extras", "rules")), sheets: g.settings.get("sots-extras", "officialSheets") };
  await g.settings.set("sots-extras", "rules", { ...before.rules, tables: { ...before.rules?.tables, lifestyle: [{ name: "Level one" }, { name: "Level two" }] } });
  await g.settings.set("sots-extras", "officialSheets", { shared: false, list: [] });
  for (const name of all) {
    const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 3 } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
  }
  return before;
}, /** @type {const} */ ([names, NAME]));

const finish = (/** @type {Page} */ gm, /** @type {{rules: any, sheets: any}} */ before) => gm.evaluate(async ([was, prefix]) => {
  const g = /** @type {any} */ (game);
  for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(prefix))) await a.delete();
  await g.settings.set("sots-extras", "rules", was.rules);
  await g.settings.set("sots-extras", "officialSheets", was.sheets);
}, /** @type {const} */ ([before, NAME]));

/** What a hero is made of, without ids and what play has spent. */
const madeOf = (/** @type {Page} */ page, /** @type {string} */ name) => page.evaluate((who) => {
  const a = /** @type {any} */ (game).actors.getName(who).toObject();
  const s = a.flags["sots-extras"]?.sheet ?? {};
  const bare = (/** @type {any[]} */ list) => list.map((e) => ({ ...e, id: "" }));
  return {
    stats: a.system.stats,
    sheet: { ...Object.fromEntries(["adjectives", "trueName", "wealth", "lifestyleLevel", "advanceEarned"].map((k) => [k, s[k]])), ...Object.fromEntries(["best", "allegiances", "spheres", "languages", "changes"].map((k) => [k, bare(s[k] ?? [])])) },
    items: a.items.filter((/** @type {any} */ i) => i.type !== "equipment").map((/** @type {any} */ i) => [i.type, i.name, i.system.rating, i.system.pool, i.flags["sots-extras"]?.role?.track]).toSorted((/** @type {any[]} */ x, /** @type {any[]} */ y) => String(x[1]).localeCompare(y[1])),
    gear: a.items.filter((/** @type {any} */ i) => i.type === "equipment").map((/** @type {any} */ i) => [i.name, i.system.categoryId]),
  };
}, name);

/** Opens a hero's sheet and one of the two windows from its menu. */
async function open(/** @type {Page} */ page, /** @type {string} */ name, /** @type {string} */ entry) {
  await page.evaluate(async (who) => {
    for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    await /** @type {any} */ (game).actors.getName(who).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
  }, name);
  const sheet = page.locator(".sots-hero:not(.sots-foe)");
  await sheet.locator("[data-action=toggleControls]").click();
  await page.locator("#context-menu .context-item, .controls-dropdown li").filter({ hasText: entry }).click();
  const app = page.locator(".sots-official");
  await expect(app).toBeVisible();
  return app;
}

/** Types a hero on its sheet, a thing of every kind. */
async function type(/** @type {Page} */ gm, /** @type {string} */ name) {
  await gm.evaluate((who) => /** @type {any} */ (game).actors.getName(who).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), name);
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet).toBeVisible();
  const tab = (/** @type {string} */ id) => sheet.locator(`.sots-tabs [data-tab=${id}]`).click();
  const fill = async (/** @type {string} */ at, /** @type {string} */ value) => {
    const field = sheet.locator(at).filter({ visible: true }).last();
    await field.fill(value);
    await field.press("Tab");
    await expect.poll(() => field.inputValue()).toBe(value);
  };
  const add = async (/** @type {string} */ list, /** @type {string} */ value) => {
    const rows = sheet.locator(`:is(input, textarea)[data-list=${list}]:not([type=number], [type=checkbox])`);
    const n = await rows.count();
    await sheet.locator(`[data-action=addEntry][data-list=${list}]`).filter({ visible: true }).first().click();
    await expect(rows).toHaveCount(n + 1);
    await rows.last().fill(value);
    await rows.last().press("Tab");
    await expect(rows.last()).toHaveValue(value);
  };
  await tab("hero");
  await fill("[data-list=profession]", "Candle maker");
  await fill("[name='flags.sots-extras.sheet.adjectives']", "Loud, kind");
  await sheet.locator("[name='flags.sots-extras.sheet.trueName']").check();
  await add("best", "A full table");
  await tab("abilities");
  for (const [label, n] of [["Charm rating", "2"], ["Spot Frailty rating", "1"], ["Charm pool", "2"], ["Spot Frailty pool", "1"]]) await fill(`[aria-label="${label}"]`, n);
  await tab("general");
  for (const [label, n] of [["Athletics rating", "8"], ["Sway rating", "9"], ["Athletics pool", "8"], ["Sway pool", "9"]]) await fill(`[aria-label="${label}"]`, n);
  await add("allegiances", "Example guild");
  await fill("input[data-list=allegiances][data-field=rating]", "2");
  await fill("input[data-list=allegiances][data-field=pool]", "2");
  for (const [at, n] of [["Health maximum", "9"], ["Morale maximum", "10"], ["Health", "9"], ["Morale", "10"]]) await fill(`[aria-label="${at}"]`, n);
  await fill("[name='system.stats.armor']", "1");
  await fill("[name='system.stats.grit']", "2");
  return { sheet, tab, fill, add };
}

test("a hero typed by hand, saved on an official sheet and read onto a new hero, is the same hero", async ({ gm }) => {
  await makeSheet(BLANK);
  const before = await start(gm, [TYPED, READ]);
  try {
    const { sheet, tab, fill, add } = await type(gm, TYPED);
    for (const id of ["lifestyle", "inventory", "abilities", "general", "journal"]) {
      if (!await sheet.locator(`.sots-tabs [data-tab=${id}]`).count()) continue;
      await tab(id);
      const seen = async (/** @type {string} */ at) => await sheet.locator(at).filter({ visible: true }).count() > 0;
      if (await seen("[name='flags.sots-extras.sheet.wealth']")) await fill("[name='flags.sots-extras.sheet.wealth']", "3");
      if (await seen("[name='flags.sots-extras.sheet.lifestyleLevel']")) await sheet.locator("[name='flags.sots-extras.sheet.lifestyleLevel']").selectOption({ label: "Level two" });
      if (await seen("[name='flags.sots-extras.sheet.advanceEarned']")) await fill("[name='flags.sots-extras.sheet.advanceEarned']", "4");
      for (const [list, value] of [["spheres", "Example smoke"], ["languages", "Example tongue"], ["changes", "Example tail"]]) if (await seen(`[data-action=addEntry][data-list=${list}]`) && !await sheet.locator(`input[data-list=${list}]`).count()) await add(list, value);
      if (await seen("[data-action=addGear]") && !await sheet.locator("input[data-list=gear]").count()) {
        await sheet.locator("[data-action=addGear]").click();
        await fill("input[data-list=gear]", "Example rope");
      }
    }
    // a rank and what it is for, on one ability: a sheet gives the two together
    await gm.evaluate((who) => /** @type {any} */ (game).actors.getName(who).items.getName("Spot Frailty").update({ "flags.sots-extras.role.track": "health" }), TYPED);
    const typed = await madeOf(gm, TYPED);
    expect(typed.items.find((/** @type {any[]} */ i) => i[1] === "Spot Frailty")).toEqual(["investigativeAbility", "Spot Frailty", 1, 1, "health"]);
    expect(typed.sheet).toMatchObject({ adjectives: "Loud, kind", trueName: true, wealth: 3, best: [{ text: "A full table" }], allegiances: [{ name: "Example guild", rating: 2 }], spheres: [{ name: "Example smoke" }], languages: [{ name: "Example tongue" }], changes: [{ text: "Example tail" }] });
    expect(typed.gear).toEqual([["Example rope", "general"]]);

    // the first time, a blank of one's own is picked; the module finds the sheet in the book
    const save = await open(gm, TYPED, "Save on an official sheet");
    await expect(save.locator("[data-action=save]")).toBeDisabled();
    await save.locator("input[name=blank]").setInputFiles(BLANK);
    await expect(save.locator("[data-action=save]")).toBeEnabled({ timeout: 60_000 });
    await expect(save.locator(".sots-official-sheet.is-on")).toHaveText("Made-up book");
    await expect(save.locator(".sots-official-more")).toContainText(["Languages", "Corruption's changes"]);
    await expect(save.locator(".sots-official-sheet img")).toBeVisible();
    await shot(save, "save");
    const [download] = await Promise.all([gm.waitForEvent("download"), save.locator("[data-action=save]").click()]);
    expect(download.suggestedFilename()).toBe(`${TYPED}.pdf`);
    await download.saveAs(SAVED);

    // it is there the next time, and still blank
    const again = await open(gm, READ, "Save on an official sheet");
    await expect(again.locator(".sots-official-sheet.is-on")).toHaveText("Made-up book");
    await expect(again.locator("[data-action=save]")).toBeEnabled({ timeout: 60_000 });

    // the smallest screen Foundry takes
    await gm.setViewportSize({ width: 1366, height: 768 });
    const read = await open(gm, READ, "Read a sheet or a code");
    await shot(read, "choose");
    await read.locator("input[name=sheet]").setInputFiles(SAVED);
    await expect(read.locator("[data-action=change]")).toBeEnabled({ timeout: 60_000 });
    // the name is this hero's own: left as it is
    await read.locator("[data-key='said.name'] input[type=checkbox]").uncheck();
    const charm = read.locator("[data-key='ranks.charm']");
    await charm.locator("b").first().click();
    await expect(read.locator(".sots-official-spot")).toBeVisible();
    // the window that asked was small; with a sheet in it, it is large and still whole on the screen
    const box = await read.boundingBox();
    expect(box?.width).toBeGreaterThan(1000);
    expect(Math.min(box?.x ?? -1, box?.y ?? -1)).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(768);
    await expect(read.locator("[data-action=change]")).toBeInViewport({ ratio: 1 });
    await shot(read, "read");
    await read.locator("[data-action=change]").click();
    await expect(read).toHaveCount(0);
    expect(await madeOf(gm, READ)).toEqual(typed);

    // the GM can put it all back
    await gm.locator("#sidebar-tabs [data-tab=chat]").click();
    await gm.locator("#sidebar .chat-message").last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => {
      const now = await madeOf(gm, READ);
      return [now.sheet.best, now.gear, now.items.find((/** @type {any[]} */ i) => i[1] === "Charm")?.[2]];
    }).toEqual([[], [], 0]);
  } finally {
    await finish(gm, before);
  }
});

/** A picture of a sheet with two marks made by hand: Command's first circle filled lightly, Liar's Tell's in part. */
const marked = (/** @type {Page} */ page, /** @type {string} */ src) => page.evaluate(async (from) => {
  const { layouts } = await (await fetch("modules/sots-extras/sheets/places.json")).json();
  const { fields } = layouts.find((/** @type {{id: string}} */ l) => l.id === "classic");
  const image = new Image();
  image.src = from;
  await image.decode();
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
  const pen = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  pen.drawImage(image, 0, 0);
  const scale = image.naturalWidth / 612;
  for (const [key, shade, turn, to] of [["ability.command", "#aaa", 0, 2 * Math.PI], ["ability.liars-tell", "#333", 0.17, 2.97]]) {
    const { at: [[x, y]], r } = fields[key].dots;
    pen.beginPath();
    pen.arc(x * scale, y * scale, r * scale, Number(turn), Number(to));
    pen.closePath();
    pen.fillStyle = String(shade);
    pen.fill();
  }
  return canvas.toDataURL("image/jpeg", 0.9);
}, src);

test("a flat picture of a sheet gives its circles, and what differs can be changed before it is taken", async ({ gm }) => {
  await makeSheet(BLANK);
  const before = await start(gm, [TYPED, READ]);
  try {
    await gm.evaluate(async (who) => {
      const a = /** @type {any} */ (game).actors.getName(who);
      await a.updateEmbeddedDocuments("Item", [["Charm", 3], ["Athletics", 8]].map(([n, rating]) => ({ "_id": a.items.getName(n).id, "system.rating": rating, "system.pool": rating })));
    }, TYPED);
    const save = await open(gm, TYPED, "Save on an official sheet");
    await save.locator("input[name=blank]").setInputFiles(BLANK);
    await expect(save.locator("[data-action=save]")).toBeEnabled({ timeout: 60_000 });
    // the page as the window shows it is a picture: no words and no fields in it
    const src = await save.locator(".sots-official-page img").getAttribute("src");
    const scan = await marked(gm, String(src));
    const read = await open(gm, READ, "Read a sheet or a code");
    await read.locator("input[name=sheet]").setInputFiles({ name: "scan.jpg", mimeType: "image/jpeg", buffer: Buffer.from(scan.split(",")[1], "base64") });
    await expect(read.locator("[data-key='ranks.charm'] input[type=number]")).toHaveValue("3", { timeout: 60_000 });
    await expect(read.locator("[data-key='ranks.athletics'] input[type=number]")).toHaveValue("8");
    // a light pencil's fill counts; a circle partly filled is one to look at
    await expect(read.locator("[data-key='ranks.command'] input[type=number]")).toHaveValue("1");
    await expect(read.locator("[data-key^='ranks.']:not(.is-doubt)")).toHaveCount(3);
    await expect(read.locator("[data-key='ranks.liars-tell'].is-doubt select option")).toHaveText(["0", "1"]);
    await shot(read, "scan");
    await read.locator("[data-key='ranks.charm'] input[type=number]").fill("4");
    // the click that ends the typing is the one that takes it
    await read.locator("[data-action=change]").click();
    await expect(read).toHaveCount(0);
    const now = await madeOf(gm, READ);
    expect(["Charm", "Athletics"].map((n) => now.items.find((/** @type {any[]} */ i) => i[1] === n)?.[2])).toEqual([4, 8]);
    // a file that is no sheet says so
    const other = await open(gm, READ, "Read a sheet or a code");
    fs.writeFileSync(path.join(DIR, "none.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
    await other.locator("input[name=sheet]").setInputFiles(path.join(DIR, "none.png"));
    await expect(other.locator(".sots-official-note")).toHaveText("This is not an official sheet the module knows.", { timeout: 60_000 });
    await other.getByRole("button", { name: "Cancel" }).click();
    await expect(other).toHaveCount(0);
  } finally {
    await finish(gm, before);
  }
});

test("a player keeps a blank in the browser, and uses the GM's only when the GM shares them", async ({ gm, player }) => {
  await makeSheet(BLANK);
  const before = await start(gm, [TYPED]);
  try {
    const mine = await open(gm, TYPED, "Save on an official sheet");
    await mine.locator("input[name=blank]").setInputFiles(BLANK);
    await expect(mine.locator("[data-action=save]")).toBeEnabled({ timeout: 60_000 });
    const save = await open(player, TYPED, "Save on an official sheet");
    await expect(save.locator(".sots-official-sheet:not(.sots-official-add)")).toHaveCount(0);
    await mine.locator("input[name=share]").check();
    await expect(save.locator(".sots-official-sheet.is-on")).toHaveText("Made-up book");
    await expect(save.locator("[data-action=save]")).toBeEnabled({ timeout: 60_000 });
    await expect(save.locator("[data-action=forget]")).toHaveCount(0);
    await mine.locator("input[name=share]").uncheck();
    await expect(save.locator(".sots-official-sheet:not(.sots-official-add)")).toHaveCount(0);
    await save.locator("input[name=blank]").setInputFiles(BLANK);
    await expect(save.locator("[data-action=save]")).toBeEnabled({ timeout: 60_000 });
    const next = await open(player, TYPED, "Save on an official sheet");
    await expect(next.locator(".sots-official-sheet.is-on")).toHaveText("Made-up book");
    await next.locator("[data-action=forget]").click();
    await expect(next.locator(".sots-official-sheet:not(.sots-official-add)")).toHaveCount(0);
    await player.evaluate(async () => {
      for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    });
  } finally {
    await finish(gm, before);
  }
});

/** The hero `type` types, as the character keeper and as the hero generator have them. */
const KEEPER = keeperText(keeperTab({ B1: READ, B2: "Candle maker", B3: "Loud, kind", C5: "A full table", D10: "1", D11: "2", A34: "Example guild", B34: "2", C34: "2", J2: "9", K2: "9", J3: "10", K3: "10", J7: "2", K7: "2", J33: "1", K33: "1", J38: "8", K38: "8", J44: "9", K44: "9" }));
const CODE = `2.1|4bui331|${READ}\`Candle maker\`\`A full table\`\`\`0__1_|Loud\`kind|Example guild~Example guild\`|9a\`80000090|20000000\`0000\`0000\`0000\`0100|\`||`;

test("a hero typed by hand is the same as one read from a character keeper or a generator's code", async ({ gm }) => {
  const before = await start(gm, [TYPED, READ]);
  try {
    const { sheet, tab } = await type(gm, TYPED);
    // neither tool has the True Name
    await tab("hero");
    await sheet.locator("[name='flags.sots-extras.sheet.trueName']").uncheck();
    await expect.poll(async () => (await madeOf(gm, TYPED)).sheet.trueName).toBe(false);
    const typed = await madeOf(gm, TYPED);
    await gm.setViewportSize({ width: 1366, height: 768 });
    const read = await open(gm, READ, "Read a sheet or a code");
    await shot(read, "ask");
    await paste(read.locator("[name=code]"), CODE.slice(0, 40));
    await expect(read.locator(".sots-official-note")).toHaveText(/^This is not a whole code/u);
    await expect(read.locator("[name=code]")).toHaveValue(CODE.slice(0, 40));
    await shot(read, "half-code");
    await read.locator("input[name=sheet]").setInputFiles({ name: "hero.csv", mimeType: "text/csv", buffer: Buffer.from(KEEPER) });
    await expect(read.locator("[data-key='ranks.charm'] input[type=number]")).toHaveValue("2");
    await expect(read.locator(".sots-official-page")).toHaveCount(0);
    await shot(read, "keeper");
    await read.locator("[data-action=change]").click();
    await expect(read).toHaveCount(0);
    const got = await madeOf(gm, READ);
    expect({ ...got, sheet: { ...got.sheet, trueName: Boolean(got.sheet.trueName) } }).toEqual(typed);

    // the code onto a hero not made yet, picked in the window itself
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).delete(), READ);
    await gm.evaluate(async () => {
      const { bringIn } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/importer/bring-in.mjs"));
      const button = document.createElement("button");
      button.dataset.brings = "hero";
      bringIn(null, button);
    });
    const fresh = gm.locator(".sots-official");
    await fresh.locator("[name=hero]").selectOption("new");
    await shot(fresh, "onto");
    await paste(fresh.locator("[name=code]"), CODE);
    await expect(fresh).toContainText("the code says", { ignoreCase: true });
    await shot(fresh, "code");
    const box = await fresh.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(768);
    await fresh.locator("[data-action=change]").click();
    await expect(fresh).toHaveCount(0);
    const made = await madeOf(gm, READ);
    // the code has no Grit, so none is kept, which is 0; and it always says which track Spot Frailty is for
    expect(made.stats.grit ?? 0).toBe(0);
    const ranks = (/** @type {any} */ of) => of.items.map((/** @type {any[]} */ i) => i.slice(0, 4));
    expect(ranks(made)).toEqual(ranks(typed));
    expect([made.sheet.best, made.sheet.adjectives, made.sheet.allegiances]).toEqual([typed.sheet.best, typed.sheet.adjectives, typed.sheet.allegiances]);
  } finally {
    await finish(gm, before);
  }
});
