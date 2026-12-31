/**
 * What the antagonist found on the hero sheet and its small view: a copy on
 * the official sheet read back whole, blank rows that take nothing away,
 * numbers past the printed circles, two people editing one hero, and the
 * keyboard's place kept as a point changes. Made-up names and values; all it
 * made is deleted.
 */
import path from "node:path";
import { each, expect, test, toTab } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { makeSheet } from "./made-sheet.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {{name: string, ranks?: Record<string, [number, number]>, sheet?: any, items?: any[]}} Made ranks: each ability's rating and pool */

const NAME = "sots-extras antagonist hero";
const DIR = path.resolve("aia-tmp", "antagonist-herosheet");
const BLANK = path.join(DIR, "Made-up book.pdf");

const HERO = ".sots-hero:not(.sots-foe)";

const shut = (/** @type {Page} */ page) => page.evaluate(async () => {
  for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
});

/** Makes the heroes, anyone's to change, under rules that say nothing; gives their ids and what the settings were. */
const start = (/** @type {Page} */ gm, /** @type {Made[]} */ heroes) => gm.evaluate(async ([prefix, all]) => {
  const g = /** @type {any} */ (game);
  for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(prefix))) await a.delete();
  const was = Object.fromEntries(["rules", "officialSheets"].map((k) => [k, foundry.utils.deepClone(g.settings.get("sots-extras", k))]));
  await g.settings.set("sots-extras", "rules", {});
  await g.settings.set("sots-extras", "officialSheets", { shared: false, list: [] });
  const ids = [];
  for (const { name, ranks = {}, sheet, items } of all) {
    const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: `${prefix} ${name}`, type: "pc", ownership: { default: 3 } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.updateEmbeddedDocuments("Item", Object.entries(ranks).map(([k, [rating, pool]]) => ({ "_id": pc.items.getName(k).id, "system.rating": rating, "system.pool": pool, "system.max": Math.max(15, rating) })));
    if (sheet) await pc.setFlag("sots-extras", "sheet", sheet);
    if (items) await pc.createEmbeddedDocuments("Item", items);
    ids.push(String(pc.id));
  }
  return { ids, was };
}, /** @type {const} */ ([NAME, heroes]));

const finish = async (/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {Record<string, any>} */ was) => {
  await Promise.all([shut(gm), shut(player)]);
  await gm.evaluate(async ([prefix, before]) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(prefix))) await a.delete();
    for (const [k, v] of Object.entries(before)) await g.settings.set("sots-extras", k, v);
  }, /** @type {const} */ ([NAME, was]));
};

/** Opens a hero's sheet for one kind of editing, or to play. */
async function openSheet(/** @type {Page} */ page, /** @type {string} */ id, /** @type {"character"|"sheet"|""} */ what) {
  await page.evaluate(async ([a, mode]) => {
    const { sheet } = /** @type {any} */ (game).actors.get(a);
    await sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 740 } });
    await sheet.edit(mode);
  }, /** @type {const} */ ([id, what]));
  const sheet = page.locator(HERO);
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Opens one of the official sheet's windows from a hero's menu. */
async function official(/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ entry) {
  await shut(page);
  const sheet = await openSheet(page, id, "");
  await sheet.locator("[data-action=toggleControls]").click();
  await page.locator("#context-menu .context-item, .controls-dropdown li").filter({ hasText: entry }).click();
  const app = page.locator(".sots-official");
  await expect(app).toBeVisible();
  return app;
}

/** Saves a hero with the points as they stand, on the sheet kept or the one given. */
async function save(/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ to, blank = "") {
  const app = await official(page, id, "Save on an official sheet");
  if (blank) await app.locator("input[name=blank]").setInputFiles(blank);
  const button = app.locator("[data-action=save]");
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await app.locator("[data-action=points][data-now=now]").click();
  await expect(app.locator("[data-action=points][data-now=now]")).toHaveAttribute("aria-pressed", "true");
  await expect(button).toBeEnabled({ timeout: 60_000 });
  const more = await app.locator(".sots-official-more").allTextContents();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const file = path.join(DIR, to);
  await download.saveAs(file);
  return { file, more };
}

test("an official sheet read back changes nothing, and a nearly blank one takes nothing away", { tag: ["@antagonist.herosheet.1", "@antagonist.herosheet.2", "@antagonist.herosheet.3", "@antagonist.herosheet.12"] }, async ({ gm, player }) => {
  await makeSheet(BLANK);
  const coat = { type: "equipment", name: "A made-up coat", system: { categoryId: "protective", fields: { location: "Body", armor: 3 } }, flags: { "sots-extras": { worn: true } } };
  const { ids: [full, bare], was } = await start(gm, [
    {
      name: "full",
      ranks: { "Charm": [3, 1], "Taunt": [6, 4], "Athletics": [8, 3], "Warfare": [16, 9], "Health": [17, 4], "Morale": [9, -2], "Spot Frailty": [1, 1] },
      sheet: { adjectives: "Loud, kind", trueName: true, wealth: 3, best: ["Plum brandy", "Old maps"].map((text, i) => ({ id: `b${i}`, text, mark: false })), allegiances: [{ id: "a1", name: "Example guild", side: "for", rating: 6, pool: 2 }, { id: "a2", name: "Example club", side: "against", rating: 1, pool: 1 }] },
      items: [coat, { type: "equipment", name: "A made-up lamp", system: { categoryId: "general" } }],
    },
    { name: "bare", ranks: { Command: [1, 1] } },
  ]);
  try {
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.armor": 1 }), full);
    const numbers = () => gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      const s = a.getFlag("sots-extras", "sheet");
      return {
        ranks: Object.fromEntries(a.items.filter((/** @type {any} */ i) => i.type.endsWith("Ability") && i.system.rating).map((/** @type {any} */ i) => [i.name, [i.system.rating, i.system.pool]])),
        gear: a.items.filter((/** @type {any} */ i) => i.type === "equipment").map((/** @type {any} */ i) => i.name).sort(),
        armor: Number(a.system.stats.armor?.value ?? a.system.stats.armor),
        said: [s.adjectives, s.trueName, s.wealth, s.best.length, s.allegiances.map((/** @type {any} */ e) => [e.name, e.rating, e.pool])],
      };
    }, full);
    const before = await numbers();

    // the hero's own copy: no line to tick, whatever is spent, worn, or past the circles
    const own = await save(gm, full, "full.pdf", BLANK);
    const past = own.more.find((line) => line.includes("Warfare 16"));
    expect(past).toContain("Taunt 6");
    expect(past).toContain("Example guild 6");
    const same = await official(gm, full, "Read a sheet or a code");
    await same.locator("input[name=sheet]").setInputFiles(own.file);
    await expect(same.getByText("This and the hero say the same.")).toBeVisible({ timeout: 60_000 });
    await expect(same.locator("[data-row]")).toHaveCount(0);

    // a sheet with one circle filled
    const other = await save(gm, bare, "bare.pdf");
    const read = await official(gm, full, "Read a sheet or a code");
    await read.locator("input[name=sheet]").setInputFiles(other.file);
    await expect(read.locator("[data-key='ranks.charm']")).toBeVisible({ timeout: 60_000 });
    await expect(read.locator("[data-key='ranks.charm'] input[type=checkbox]")).not.toBeChecked();
    // the name, the points of Health and the like are the other hero's own
    for (const row of await each(read.locator("[data-row]:is([data-key^='said.']:not([data-key='said.trueName']), [data-key$='.health'], [data-key$='.morale']) input[type=checkbox]"))) await row.uncheck();
    await read.locator("[data-action=change]").click();
    await expect(read).toHaveCount(0);
    await expect.poll(async () => (await numbers()).ranks.Command?.[0]).toBe(1);
    const after = await numbers();
    expect({ ...after, ranks: { ...after.ranks, Command: undefined } }).toEqual({ ...before, ranks: { ...before.ranks, Command: undefined } });
  } finally {
    await finish(gm, player, was);
  }
});

test("Health past the printed circles still shows where it stands, and so does an Ally", { tag: ["@antagonist.herosheet.12", "@antagonist.herosheet.13"] }, async ({ gm, player }) => {
  const { ids: [id], was } = await start(gm, [{ name: "big", ranks: { Health: [15, 15], Athletics: [2, 2] }, sheet: { allegiances: [{ id: "a1", name: "Example guild", side: "for", rating: 6, pool: 6 }] } }]);
  try {
    const sheet = await openSheet(gm, id, "character");
    const track = sheet.locator(".sots-track[data-shades=health]");
    const type = async (/** @type {string} */ field, /** @type {string} */ n) => {
      const box = track.locator(`[data-field=${field}]`);
      await box.fill(n);
      await box.press("Tab");
    };
    const pool = () => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).items.getName("Health").system.pool, id);
    /** How far the row runs out of its box. */
    const out = () => track.evaluate((el) => {
      const box = /** @type {HTMLElement} */ (el.closest(".sots-trackbox")).getBoundingClientRect();
      return Math.max(0, ...[...el.querySelectorAll("*")].map((x) => x.getBoundingClientRect().right - box.right));
    });
    await type("rating", "18");
    await type("pool", "18");
    await expect.poll(pool).toBe(18);
    await expect(track.locator(".sots-tpip.current")).toHaveText("18");
    await expect(track.locator(".sots-tpip.max")).toHaveText("18");
    expect(await out()).toBeLessThanOrEqual(1);
    await type("min", "-20");
    await expect(track.locator(".sots-tpip").first()).toHaveText("-20");
    expect(await out()).toBeLessThanOrEqual(1);
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.edit(""), id);
    await expect(track.locator(".sots-track-floor")).toBeHidden();
    // there is no number beside the row while playing: the circle is all there is
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).items.getName("Health").update({ "system.pool": -14 }), id);
    await expect(track.locator(".sots-tpip.current")).toHaveText("-14");
    await track.locator(".sots-tpip").first().click({ button: "right" });
    await expect.poll(pool).toBe(18);
    await expect(track.locator(".sots-tpip.current")).toHaveText("18");

    await toTab(sheet, "abilities");
    await expect(sheet.locator(".sots-allegiances [data-action=allegiance].filled")).toHaveCount(6);
  } finally {
    await finish(gm, player, was);
  }
});

test("one renames and moves an ability while another types its rank, and both stand", { tag: ["@antagonist.herosheet.10"] }, async ({ gm, player }) => {
  const { ids: [id], was } = await start(gm, [{ name: "shared", ranks: { Athletics: [2, 2] } }]);
  try {
    await player.waitForFunction((a) => /** @type {any} */ (game).actors.get(a)?.items.size >= 35, id);
    const item = await gm.evaluate((a) => String(/** @type {any} */ (game).actors.get(a).items.getName("Charm").id), id);
    const [theirs, mine] = [await openSheet(player, id, "character"), await openSheet(gm, id, "sheet")];
    const row = `[data-item-id="${item}"]`;
    const name = mine.locator(`${row} [data-field=name]`);
    await name.fill("Made-up gleam");
    const rank = theirs.locator(`${row} [data-field=rating]`);
    await rank.fill("3");
    await name.press("Tab");
    await expect(theirs.locator(`${row} .sots-name`)).toContainText("Made-up gleam");
    await expect(rank).toHaveValue("3");
    // what dropping it on another group writes
    await gm.evaluate(([a, i]) => /** @type {any} */ (game).actors.get(a).items.get(i).update({ "system.categoryId": "Thief", "sort": 50 }), /** @type {const} */ ([id, item]));
    await expect(theirs.locator(`[data-category=Thief] ${row}`)).toHaveCount(1);
    await expect(rank).toHaveValue("3");
    await expect(rank).toBeFocused();
    await rank.press("Tab");
    await expect.poll(() => gm.evaluate(([a, i]) => {
      const x = /** @type {any} */ (game).actors.get(a).items.get(i);
      return [x.name, x.system.categoryId, x.system.rating];
    }, /** @type {const} */ ([id, item]))).toEqual(["Made-up gleam", "Thief", 3]);
  } finally {
    await finish(gm, player, was);
  }
});

test("the small view over the hotbar is all on the screen, and its keys stay where they are pressed", { tag: ["@antagonist.herosheet.20"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras small view keys", [{ key: "hero", name: "Mira", type: "pc", own: true, abilities: { Health: 10, Morale: 10, Athletics: 8, Burglary: 8, Preparedness: 8, Stealth: 8, Sorcery: 8, Sway: 8, Warfare: 8 } }]);
  const { hero } = ids.actors;
  const mini = player.locator("#sots-extras-mini");
  try {
    await gm.evaluate(async (id) => {
      const pc = /** @type {any} */ (game).actors.get(id);
      await pc.updateEmbeddedDocuments("Item", pc.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility").slice(0, 15).map((/** @type {any} */ i) => ({ "_id": i.id, "system.rating": 2, "system.pool": 2 })));
    }, hero);
    await player.waitForFunction((uuid) => Boolean(/** @type {any} */ (foundry).utils.fromUuidSync(uuid)?.object), ids.tokens.hero);
    await player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).object.control({ releaseOthers: true }), ids.tokens.hero);
    await expect(mini.locator(".is-investigative .sots-mini-row")).toHaveCount(15);
    await expect(mini).toBeInViewport({ ratio: 1 });

    // a card that slides in beside the closed sidebar is not under it
    await player.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
    const said = await gm.evaluate(async () => (await /** @type {any} */ (foundry).documents.ChatMessage.create({ content: "A made-up card" })).id);
    const card = player.locator("#chat-notifications .chat-message", { hasText: "A made-up card" });
    await expect(card).toBeVisible();
    await expect.poll(async () => {
      const [a, b] = [await mini.boundingBox(), await card.boundingBox()];
      return Boolean(a && b && a.x + a.width <= b.x);
    }).toBe(true);
    await expect(mini).toBeInViewport({ ratio: 1 });
    await gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).delete(), said);

    const less = mini.locator(".sots-mini-track.is-health [data-step='-1']");
    await less.focus();
    for (const n of ["9", "8"]) {
      await player.keyboard.press("Enter");
      await expect(mini.locator(".sots-mini-track.is-health .sots-bubble.is-last")).toHaveText(n);
      await expect(less).toBeFocused();
    }
    const athletics = mini.locator(".sots-mini-row", { hasText: "Athletics" });
    const more = athletics.locator("[data-stack='1']");
    await more.focus();
    for (const n of ["1", "2"]) {
      await player.keyboard.press("Enter");
      // the points still in the pool are drawn less what is on the stack once it is saved
      await expect(athletics.locator(".sots-pip.staged")).toHaveCount(Number(n));
      await expect(athletics.locator(".sots-stack-n")).toHaveValue(n);
      await expect(more).toBeFocused();
    }
    // set for the next roll, and not spent
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, hero)).toBe(8);
  } finally {
    await player.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens?.releaseAll());
    await strikeFight(gm, player, ids);
  }
});

test("the keys stay where they are pressed on the sheet and in the view it shrinks to", { tag: ["@antagonist.herosheet.15", "@antagonist.herosheet.20"] }, async ({ gm, player }) => {
  const { ids: [id], was } = await start(gm, [{ name: "keys", ranks: { Health: [10, 10] }, items: [{ type: "equipment", name: "A made-up coat", system: { categoryId: "protective", fields: { location: "Body", armor: 3 } }, flags: { "sots-extras": { ranks: [{ kind: "repute", n: 2 }] } } }] }]);
  try {
    const sheet = await openSheet(gm, id, "");
    await toTab(sheet, "inventory");
    const wear = sheet.locator("[data-action=turnOn]");
    await wear.focus();
    await gm.keyboard.press("Enter");
    await expect(wear).toHaveAttribute("aria-pressed", "true");
    await expect(sheet.getByLabel("Armor", { exact: true })).toHaveValue("3");
    await expect(wear).toBeFocused();
    await sheet.locator(".sots-tabbar [data-action=toggleMini]").click();
    await expect(sheet).toHaveClass(/is-mini/u);
    const less = sheet.locator(".sots-mini-track.is-health [data-step='-1']");
    await less.focus();
    await gm.keyboard.press("Enter");
    await expect(sheet.locator(".sots-mini-track.is-health .sots-bubble.is-last")).toHaveText("9");
    await expect(less).toBeFocused();
    await sheet.locator("[data-action=openFull]").click();
    await expect(sheet).not.toHaveClass(/is-mini/u);
  } finally {
    await finish(gm, player, was);
  }
});
