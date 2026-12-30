/**
 * Building a foe by the book: with danger levels in the rules tables the GM's
 * foe sheet offers a level, says what the table says of it, and gives its
 * single figures to take one by one; specials are picked from the world's
 * definitions. With no levels there is no builder. Made-up rows throughout.
 */
import fs from "node:fs";
import { editReference, expect, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras foe build check";
const SHOTS = "aia-tmp/shots/foe-build";
const RULES = {
  thresholdRank: 20, thresholdHigh: 7, thresholdLow: 5, refreshTokens: "2 or 6",
  tables: { dangerLevels: [{ name: "Mild", tracks: 2, defenses: "Barely there." }, { name: "Grim", bonus: 3, defenses: "Anything from 9 up.", attack: "Hits hard.", specials: "One good one." }] },
};

test("a foe is built from the danger levels the world holds, one figure at a time", { tag: ["@core.155.16", "@core.155.19"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const set = (/** @type {unknown} */ rules) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), rules);
  try {
    await set({});
    const id = await gm.evaluate(async (name) => {
      const F = /** @type {any} */ (foundry).documents;
      await F.Item.create({ name: `${name} glow`, type: "sots-extras.ability", system: { kind: "special", cost: 4, note: "in the dark" } });
      const foe = await F.Actor.create({ name, type: "npc", items: [{ name: "Bite", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"] } }] });
      await foe.sheet.render({ force: true, position: { left: 120, top: 10 } });
      return foe.id;
    }, NAME);
    const sheet = gm.locator(".sots-foe");
    const build = sheet.locator(".sots-foe-build");
    const foe = () => gm.evaluate((x) => {
      const a = /** @type {any} */ (game).actors.get(x);
      return { health: a.system.resources?.health?.max ?? 0, threshold: a.system.stats.hitThreshold, bonus: a.items.contents.find((/** @type {any} */ i) => i.name === "Bite").system.bonus };
    }, id);
    const reopen = () => gm.evaluate(async (x) => {
      const s = /** @type {any} */ (game).actors.get(x).sheet;
      await s.close();
      await s.render({ force: true, position: { left: 120, top: 10 } });
    }, id);
    // nothing imported: no builder, and nothing said about it
    await expect(sheet.locator(".sots-foe-top")).toBeVisible();
    await expect(build).toBeHidden();

    await set(RULES);
    await reopen();
    await expect(build).toBeVisible();
    const pick = build.locator("select");
    await pick.selectOption("Mild");
    await expect(build.locator("dd").first()).toHaveText("Barely there.");
    // an empty track is offered the level's number, and once taken the offer goes
    const take = (/** @type {string} */ name) => build.getByRole("button", { name, exact: true });
    await take("Health 2").click();
    await expect.poll(foe).toMatchObject({ health: 2 });
    await expect(take("Health 2")).toHaveCount(0);
    await take("Health Threshold 5").click();
    await expect.poll(foe).toMatchObject({ threshold: 5 });
    // another level changes nothing by itself; its bonus is there to take
    await pick.selectOption("Grim");
    await expect(build.locator("dl")).toContainText("2 or 6");
    expect(await foe()).toMatchObject({ health: 2, threshold: 5, bonus: 0 });
    await take("Bite +3").click();
    await expect.poll(foe).toMatchObject({ bonus: 3 });
    // a special from the world's list lands as the foe's own copy, linked to it
    await toPageOf(sheet.locator("[data-add-special]"));
    await sheet.locator("[data-add-special]").selectOption({ label: `${NAME} glow (4)` });
    await expect(sheet.locator(".sots-special")).toHaveCount(1);
    await expect(sheet.locator(".sots-special [data-item-field=note]")).toHaveValue("in the dark");
    await sheet.screenshot({ path: `${SHOTS}/sheet.png` });
    // a level's picture is typed in its table like any cell, and stands over its name in the quick reference
    await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/references.mjs", location.href).href)).openTable("dangerLevels"));
    const levels = gm.locator("#sots-extras-reference-dangerLevels");
    // a table of many columns opens as wide as they need
    await expect(levels.locator("tbody tr").first()).toBeVisible();
    expect(await levels.evaluate((el) => {
      const edge = /** @type {Element} */ (el.querySelector(".window-content")).getBoundingClientRect().right;
      return [...el.querySelectorAll("th, td")].filter((x) => x.getBoundingClientRect().right > edge + 1).length;
    })).toBe(0);
    await expect(levels.locator("tbody tr")).toHaveCount(2);
    await expect(levels.locator("td img")).toHaveCount(0);
    await editReference(gm, "dangerLevels");
    const cell = levels.locator('file-picker[name="tables.dangerLevels.1.img"] input');
    await cell.fill("icons/svg/mystery-man.svg");
    await cell.blur();
    await editReference(gm, "dangerLevels", false);
    await expect(levels.locator("tbody tr").nth(1).locator("td").first().locator("img")).toHaveAttribute("src", "icons/svg/mystery-man.svg");
    await expect(levels.locator("td img")).toHaveCount(1);
    await levels.screenshot({ path: `${SHOTS}/levels.png` });
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-dangerLevels").close());
    // the levels are the GM's to read: no quick reference of them on a player's seat
    const shown = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/reference-group.mjs", location.href).href)).topics().flatMap((/** @type {any} */ x) => x.pages.flatMap((/** @type {any} */ p) => p.shows)));
    expect(await shown(gm)).toContain("dangerLevels");
    expect(await shown(player)).not.toContain("dangerLevels");
  } finally {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const docs of [g.actors, g.items]) {
        for (const d of docs.filter((/** @type {any} */ x) => x.name.startsWith(name))) {
          await d.sheet?.close();
          await d.delete();
        }
      }
    }, NAME);
    await set(was);
  }
});
