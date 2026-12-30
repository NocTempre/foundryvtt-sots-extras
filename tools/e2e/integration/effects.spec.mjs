/**
 * What the module changes on a sheet can be typed over first and undone from
 * its chat line, and the sheets say what is in effect. Made-up values.
 */
import fs from "node:fs";
import { call, expect, test } from "./page.mjs";
import { toPageOf } from "../fixtures.mjs";
import { undoLine } from "../undo-line.mjs";

const HERO = "sots-extras effects hero";
const FOE = "sots-extras effects foe";
const SHOTS = "aia-tmp/shots/effects";

/** @typedef {import("@playwright/test").Page} Page */

/**
 * A hero and a foe of the GM's, the hero open to the player.
 * @param {Page} gm
 */
const people = (gm) => gm.evaluate(async ([hero, foe]) => {
  const F = /** @type {any} */ (foundry);
  const pc = await F.documents.Actor.create({ name: hero, type: "pc", ownership: { default: 3 } });
  const npc = await F.documents.Actor.create({ name: foe, type: "npc" });
  for (let i = 0; i < 100 && pc.items.size < 35; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  const health = pc.items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health");
  await health.update({ "system.rating": 10, "system.pool": 4 });
  await pc.items.getName("Bind Wounds").update({ "system.rating": 4, "system.pool": 4 });
  return { hero: pc.id, foe: npc.id, health: health.id };
}, /** @type {const} */ ([HERO, FOE]));

const clean = (/** @type {Page} */ gm) => gm.evaluate(async (names) => {
  const g = /** @type {any} */ (game);
  for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.options?.classes?.includes("sots-extras")) await app.close();
  await new Promise((r) => {
    setTimeout(r, 600);
  });
  for (const m of g.messages.filter((/** @type {any} */ x) => names.includes(x.speaker?.alias))) await m.delete();
  for (const a of g.actors.filter((/** @type {any} */ x) => names.includes(x.name))) await a.delete();
}, [HERO, FOE]);

/** The chat open, where a line's buttons can be clicked. */
const chat = (/** @type {Page} */ page) => page.evaluate(() => {
  const ui = /** @type {any} */ (globalThis).ui;
  ui.sidebar.expand?.();
  ui.sidebar.changeTab("chat", "primary");
});

const pool = (/** @type {Page} */ page, /** @type {string} */ actor, /** @type {string} */ item) => page.evaluate(([a, i]) => {
  const all = /** @type {any} */ (game).actors.get(a).items;
  return (all.get(i) ?? all.getName(i)).system.pool;
}, /** @type {const} */ ([actor, item]));

test("a heal is typed over, says its working, and is undone", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await people(gm);
  try {
    await call(gm, "rules/rules.mjs", "setRules", { healOther: 3, healSelf: 2 });
    void player.evaluate(async (id) => {
      const { healWith } = await import(new URL("/modules/sots-extras/scripts/rules/healing.mjs", location.href).href);
      void healWith(/** @type {any} */ (game).actors.get(id).items.getName("Bind Wounds"));
    }, ids.hero);
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=points]").fill("2");
    await expect(dialog.locator("[name=amount]")).toHaveValue("4");
    await dialog.locator("[name=amount]").fill("5");
    await dialog.screenshot({ path: `${SHOTS}/heal-dialog.png` });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => pool(gm, ids.hero, ids.health)).toBe(9);
    expect(await pool(gm, ids.hero, "Bind Wounds")).toBe(2);
    await chat(player);
    const line = player.locator("#sidebar .chat-message", { hasText: HERO }).last();
    await expect(line).toContainText("Changed to 5");
    await line.screenshot({ path: `${SHOTS}/heal-line.png` });
    // hurt since: the undo puts Health back to where it was before the heal
    await gm.evaluate(([a, i]) => /** @type {any} */ (game).actors.get(a).items.get(i).update({ "system.pool": 7 }).then(() => undefined), /** @type {const} */ ([ids.hero, ids.health]));
    await undoLine(gm, line);
    await expect.poll(() => pool(gm, ids.hero, ids.health)).toBe(4);
    await expect.poll(() => pool(gm, ids.hero, "Bind Wounds")).toBe(4);
    await expect(line).toContainText("Undone.");
    await expect(line.getByRole("button", { name: "Undo" })).toHaveCount(0);
  } finally {
    await clean(gm);
  }
});

test("an undo puts back what it changed, whatever came since, and nothing else", async ({ gm }) => {
  const ids = await people(gm);
  try {
    await gm.evaluate(async (id) => {
      const { change, tell } = await import(new URL("/modules/sots-extras/scripts/rules/undo.mjs", location.href).href);
      const a = /** @type {any} */ (game).actors.get(id);
      await tell(a, "<p>said</p>", { changes: await change(a, { "flags.sots-extras.foe.tagline": "one", "flags.sots-extras.foe.danger": "two" }) });
      await a.update({ "flags.sots-extras.foe.tagline": "by hand", "flags.sots-extras.foe.habit": "later" });
    }, ids.foe);
    await chat(gm);
    const line = gm.locator("#sidebar .chat-message", { hasText: FOE }).last();
    await line.getByRole("button", { name: "Undo" }).click();
    await expect(line).toContainText("Undone.");
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe"), ids.foe)).toEqual({ habit: "later" });
  } finally {
    await clean(gm);
  }
});

test("the foe sheet lists what is in effect, to change or end", async ({ gm }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await people(gm);
  try {
    await gm.evaluate(async (id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      await a.setFlag("sots-extras", "foe", { reward: 2 });
      await a.sheet.render({ force: true });
    }, ids.foe);
    const row = gm.locator(".sots-foe .sots-in-effect");
    await expect(row.locator("[data-effect]")).toHaveValue("2");
    await gm.locator(".sots-foe").first().screenshot({ path: `${SHOTS}/foe-in-effect.png` });
    const reward = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").reward, ids.foe);
    await row.locator("[data-effect]").fill("3");
    await row.locator("[data-effect]").press("Tab");
    await expect.poll(reward).toBe(3);
    // the way to end it shows under the pointer, as on every line of a sheet
    await row.locator("[data-entry]").hover();
    await row.locator("[data-action=endEffect]").click();
    await expect.poll(reward).toBe(0);
    await expect(row.locator("[data-entry]")).toHaveCount(0);
  } finally {
    await clean(gm);
  }
});

test("the rules form shows the book's word, refuses a part of a number, and a player only reads it", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const open = (/** @type {Page} */ page) => page.evaluate(async () => {
    const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
    await new RulesApp().render({ force: true });
  });
  const shut = (/** @type {Page} */ page) => page.evaluate(async () => {
    await /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
  });
  const kept = () => call(gm, "rules/rules.mjs", "rulesValues");
  try {
    await call(gm, "rules/rules.mjs", "setBookRules", "lf", { values: { critMargin: 9 }, tables: {}, pages: {} });
    await call(gm, "rules/rules.mjs", "setRules", { critMargin: 7 });
    await open(gm);
    const app = gm.locator("#sots-extras-rules");
    await expect(app.locator(".sots-rules-book")).toContainText("The book: 9");
    await expect(app.locator(".sots-rules-off li")).not.toHaveCount(0);
    await app.screenshot({ path: `${SHOTS}/rules-form.png` });
    await toPageOf(app.locator("fieldset[data-table=heroTiers]"));
    await app.screenshot({ path: `${SHOTS}/rules-form-tables.png` });
    await toPageOf(app.locator("[name=critMargin]"));
    await app.locator("[name=critMargin]").fill("7.5");
    // saved from another page, it opens the page of what it refuses
    await toPageOf(app.locator("fieldset[data-table=heroTiers]"));
    await app.locator("button[type=submit]").click();
    await expect(app).toBeVisible();
    expect(await kept()).toEqual({ critMargin: 7 });
    await expect(app.locator("[name=critMargin]")).toBeFocused();
    await app.locator("[name=critMargin]").fill("7");
    await app.locator("[data-action=useBook]").first().click();
    await expect(app.locator("[name=critMargin]")).toHaveValue("9");
    await app.locator("button[type=submit]").click();
    await expect(app).toHaveCount(0);
    expect(await kept()).toEqual({ critMargin: 9 });
    await open(player);
    const read = player.locator("#sots-extras-rules");
    await expect(read.locator("[name=critMargin]")).toBeDisabled();
    await expect(read.locator(".sots-rules-body button")).toHaveCount(0);
  } finally {
    await shut(gm);
    await shut(player);
  }
});
