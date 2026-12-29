/**
 * The hero sheet's two kinds of editing and its keyboard: playing, nothing is
 * set and points are still spent; an ability past its limit says so and is
 * never held back; the sheet's own abilities are named, limited, moved, added
 * and taken off apart from the hero's ranks. Enter on a line gives the
 * next one with the focus on it, and the players counted for a new hero's
 * points are the GM's rules value. What the spec made is deleted after.
 */
import { expect, test, toTab } from "./fixtures.mjs";
import { openWalk, stepRows } from "./walk.mjs";

const HERO = "sots-extras lock hero";

test("a hero sheet is played, or its character or itself is edited, and takes lines from the keyboard", { tag: ["@core.18.17"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async ([name, heroSteps]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      // made-up numbers: the book's come by import
      await g.settings.set("sots-extras", "rules", { buildPlayers: 7, investigativeCap: 4, tables: { heroSteps, buildPoints: [{ players: "1", points: 3 }, { players: "6", points: 9 }] } });
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Stealth").update({ "system.rating": 2, "system.pool": 2 });
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
      await pc.sheet.edit("character");
    }, /** @type {const} */ ([HERO, stepRows("investigative")]));
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    // the GM's count of players sets the points, and no sheet changes it
    const { line, close } = await openWalk(gm);
    await expect(await line(1, "investigative")).toContainText("/ 9 Investigative for 7 players");
    await close();
    await expect(sheet.locator("[name$=buildPlayers]")).toHaveCount(0);

    // three lines of gear without leaving the keyboard
    await sheet.locator("[data-group=primary][data-tab=inventory]").first().click();
    const gear = sheet.locator("[data-gear] input[data-list=gear]");
    await sheet.locator("[data-action=addGear]").focus();
    await gm.keyboard.press("Enter");
    await expect(gear).toHaveCount(1);
    await expect(gear.first()).toBeFocused();
    for (const [i, name] of ["A made-up hat", "A made-up rope"].entries()) {
      await gm.keyboard.type(name);
      await gm.keyboard.press("Enter");
      await expect(gear).toHaveCount(i + 2);
      await expect(gear.nth(i + 1)).toBeFocused();
    }
    await gm.keyboard.type("A made-up lamp");
    await gm.keyboard.press("Tab");
    const names = () => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.filter((/** @type {any} */ i) => i.type === "equipment").map((/** @type {any} */ i) => i.name).sort(), HERO);
    await expect.poll(names).toEqual(["A made-up hat", "A made-up lamp", "A made-up rope"]);
    const spheres = sheet.locator("input[data-list=spheres]");
    await sheet.locator("[data-action=addEntry][data-list=spheres]").click();
    await expect(spheres.first()).toBeFocused();
    await gm.keyboard.type("Made-up fog");
    await gm.keyboard.press("Enter");
    await expect(spheres).toHaveCount(2);
    await expect(spheres.first()).toHaveValue("Made-up fog");
    await gm.screenshot({ path: "aia-tmp/shots/sheet/keyboard.png" });

    // Done: nothing to add or take off, ratings hold still, points are still spent
    const pen = sheet.locator(".window-header [data-action=editCharacter]");
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await pen.click();
    await expect(pen).toHaveAttribute("aria-pressed", "false");
    await expect(sheet).toHaveClass(/is-locked/u);
    await expect(sheet.locator(".sots-add:visible, .sots-remove:visible, .sots-handle:visible")).toHaveCount(0);
    await expect(gear.first()).toHaveJSProperty("readOnly", true);
    await toTab(sheet, "general");
    // what sets the sheet up shows only while the character is edited
    const setup = sheet.locator(".sots-track-floor");
    await expect(setup).toHaveCount(2);
    await expect(setup.filter({ visible: true })).toHaveCount(0);
    const row = sheet.locator(".sots-grow-row", { hasText: "Stealth" });
    await expect(row.locator("[data-field=rating]")).toHaveJSProperty("readOnly", true);
    // Threshold, Armor and Grit are held too, and still show what play makes of them
    const threshold = sheet.locator("[name='system.stats.hitThreshold']");
    await expect(threshold).toHaveJSProperty("readOnly", true);
    await expect(sheet.locator(".sots-origin")).toBeDisabled();
    const before = await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).system.stats.hitThreshold, HERO);
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).update({ "system.stats.hitThreshold": 6 }), HERO);
    await expect(threshold).toHaveValue("6");
    await gm.evaluate(([n, was]) => /** @type {any} */ (game).actors.getName(n).update({ "system.stats.hitThreshold": was }), /** @type {const} */ ([HERO, before]));
    await expect(threshold).toHaveValue(String(before));
    // the dots alone say what is left: no numbers, and no ring for a rank the hero lacks
    await expect(sheet.locator(".sots-xy > input:visible")).toHaveCount(0);
    await expect(row.locator(".sots-pip:visible")).toHaveCount(2);
    await row.locator(".sots-pip").nth(1).click();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.find((/** @type {any} */ i) => i.name === "Stealth").system.pool, HERO)).toBe(1);
    await gm.screenshot({ path: "aia-tmp/shots/sheet/playing.png" });
    await pen.click();
    await expect(sheet).not.toHaveClass(/is-locked/u);
    await expect(setup.filter({ visible: true })).toHaveCount(2);
    await expect(row.locator("[data-field=rating]")).toHaveJSProperty("readOnly", false);
    await toTab(sheet, "abilities");
    const taunt = sheet.locator(".sots-row", { hasText: "Taunt" });
    const item = (/** @type {string} */ name) => gm.evaluate(([n, i]) => {
      const x = /** @type {any} */ (game).actors.getName(n).items.getName(i);
      return x ? [x.system.rating, x.getFlag("sots-extras", "cap") ?? null] : null;
    }, /** @type {const} */ ([HERO, name]));
    await taunt.locator("[data-field=rating]").fill("6");
    await taunt.locator("[data-field=rating]").press("Tab");
    await expect(taunt.locator(".sots-over")).toHaveText("over 4");
    await expect(taunt.locator(".sots-pip")).toHaveCount(6);
    await expect(sheet.locator("[data-action=addAbility]:visible, [data-action=removeAbility]:visible, .sots-row .sots-handle:visible")).toHaveCount(0);
    await gm.screenshot({ path: "aia-tmp/shots/sheet/character.png" });

    // turning to the sheet turns the character off: abilities are named and limited, and have no ranks
    await sheet.locator(".window-header [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "Edit the sheet" }).click();
    await expect(sheet).toHaveClass(/is-editing-sheet/u);
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await expect(sheet.locator("[data-field=rating]:visible, .sots-row .sots-pip")).toHaveCount(0);
    await expect(setup.filter({ visible: true })).toHaveCount(0);
    const cap = sheet.getByLabel("Taunt: at most this many ranks");
    await expect(cap).toHaveValue("4");
    await gm.screenshot({ path: "aia-tmp/shots/sheet/sheet.png" });
    await cap.fill("6");
    await cap.press("Tab");
    await expect.poll(() => item("Taunt")).toEqual([6, 6]);
    // emptied, the limit is the rules' again
    await cap.fill("");
    await cap.press("Tab");
    await expect.poll(() => item("Taunt")).toEqual([6, null]);
    await expect(cap).toHaveValue("4");
    // so has the number of best things in life a hero has: their own, else the rules'
    await toTab(sheet, "hero");
    const most = sheet.getByLabel("What is Best in Life?: at most this many");
    const own = () => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "sheet")?.bestMost ?? null, HERO);
    await most.fill("5");
    await most.press("Tab");
    await expect.poll(own).toBe(5);
    for (const [typed, kept] of /** @type {const} */ ([["0", 0], ["-1", 0], ["2.5", 2]])) {
      await most.fill(typed);
      await most.press("Tab");
      await expect.poll(own).toBe(kept);
    }
    await most.fill("");
    await most.press("Tab");
    await expect.poll(own).toBeNull();
    // past the number, the box says so in one line of its own and takes no more room for it
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).setFlag("sots-extras", "sheet", { bestMost: 1, best: ["one", "two"].map((text, i) => ({ id: `b${i}`, text, mark: false })) }), HERO);
    await pen.click();
    const over = sheet.locator(".sots-best > .sots-over");
    await expect(over).toHaveText("over 1");
    expect((await over.boundingBox())?.height).toBeLessThan(30);
    await sheet.locator(".window-header [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "Edit the sheet" }).click();
    await expect(over).toHaveCount(0);
    await toTab(sheet, "abilities");
    const named = sheet.getByLabel("Name of Taunt");
    await named.fill("Made-up jibe");
    await named.press("Tab");
    await expect.poll(() => item("Made-up jibe")).toEqual([6, null]);
    await pen.click();
    await expect(sheet).toHaveClass(/is-playing/u);
    // each window opens for playing once the hero has a rank
    await pen.click();
    await gm.evaluate(async (n) => {
      const s = /** @type {any} */ (game).actors.getName(n).sheet;
      await s.close();
      await s.render({ force: true });
    }, HERO);
    await expect(sheet).toHaveClass(/is-playing/u);
  } finally {
    await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, was]));
  }
});
