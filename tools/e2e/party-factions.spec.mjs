/**
 * The Party sheet's Factions tab: every hero's Allies, Enemies, Favors, Grudges
 * and Repute by faction, read off the hero sheets and following them, with the
 * running adventure's factions first for the GM alone. A click spends a point.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras factions check";
const [ONE, TWO, GUILD] = [`${NAME} one`, `${NAME} two`, `${NAME} guild`];
const SHOTS = "aia-tmp/shots/factions";

test("the party's Factions tab shows where every hero stands, and spends from there", { tag: ["@core.54.12", "@core.210.8", "@btl.10.1"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { rules: g.settings.get("sots-extras", "rules"), stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  /** @type {(() => Promise<void>)|undefined} */
  let leave;
  const clear = async () => {
    for (const who of [ONE, TWO]) await clearMade(gm, NAME, who);
    await gm.evaluate(async (n) => {
      for (const j of /** @type {any} */ (game).journal.filter((/** @type {any} */ x) => x.name === n)) await j.delete();
    }, GUILD);
  };
  try {
    await clear();
    const { ids, uuid } = await gm.evaluate(async ([one, two, guild, owner, rules]) => {
      const { Actor, JournalEntry } = /** @type {any} */ (foundry).documents;
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", { .../** @type {any} */ (rules), tables: { lifestyle: [{ name: "Grim", repute: -2 }, { name: "Fair", repute: 0 }], factions: [{ name: "Rope makers" }, { name: "Bell ringers" }, { name: "Lamp lighters" }] } });
      const page = await JournalEntry.create({ name: guild });
      const hero = (/** @type {string} */ name, /** @type {object} */ ownership, /** @type {object} */ sheet) => Actor.create({ name, type: "pc", ownership, flags: { "sots-extras": { sheet } } });
      const a = await hero(one, { default: 2 }, { lifestyleLevel: 1, allegiances: [{ id: "a", name: "Rope makers", side: "against", rating: 2, pool: 1 }, { id: "b", name: "Rope makers", side: "for", rating: 1, pool: 1 }, { id: "c", name: "Bell ringers", side: "against", rating: 0, pool: 0, unranked: 2 }] });
      const b = await hero(two, { default: 2, [String(owner)]: 3 }, { lifestyleLevel: 2, allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 2, pool: 2, unranked: 1 }, { id: "b", name: "Bell ringers", side: "against", rating: 1, pool: 1 }, { id: "c", name: "Rope makers", side: "against", rating: 0, pool: 0, unranked: 1 }] });
      return { ids: [a.id, b.id], uuid: page.uuid };
    }, /** @type {const} */ ([ONE, TWO, GUILD, user, was.rules]));
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [{ key: "friend", text: "A made-up friend talks.", allegiances: [uuid] }] }]);
    leave = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);

    // the quick references' button opens the tab, for the GM alone
    const open = (/** @type {Page} */ page) => page.evaluate(() => {
      const tool = /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools.factions;
      tool?.onChange(new Event("x"), true);
      return Boolean(tool);
    });
    expect(await open(player)).toBe(false);
    expect(await open(gm)).toBe(true);
    const tab = (/** @type {Page} */ page) => page.locator(".sots-party .sots-party-factions");
    const row = (/** @type {string} */ name, page = gm) => tab(page).locator("tbody tr", { has: page.locator(`th .sots-party-faction :text-is("${name}")`) });
    const points = (/** @type {string} */ name, /** @type {number} */ hero, /** @type {string} */ kind, page = gm) => row(name, page).locator("td").nth(hero).locator(`[data-kind=${kind}]`);
    const full = (/** @type {string} */ name, /** @type {number} */ hero, /** @type {string} */ kind) => points(name, hero, kind).locator(".sots-pip.filled");
    await expect(tab(gm)).toBeVisible();
    await expect(tab(gm).locator("thead th")).toHaveCount(3);
    await expect(tab(gm).locator(".sots-party-legend li")).toHaveText(["Ally", "Enemy", "Favor", "Grudge"]);

    // the factions its clues link to are the adventure's; a hero's Ally and Enemy points with one share a cell
    const part = (/** @type {string} */ name) => tab(gm).locator(`[data-part=${name}] tr:not(.sots-party-group) th .sots-party-faction`);
    await expect(part("adventure")).toHaveText([GUILD]);
    await expect(part("world")).toHaveText(["Rope makers", "Bell ringers", "Lamp lighters"]);
    await expect(points("Rope makers", 0, "ally").locator(".sots-pip")).toHaveCount(1);
    await expect(points("Rope makers", 0, "enemy").locator(".sots-pip")).toHaveCount(2);
    await expect(full("Rope makers", 0, "enemy")).toHaveCount(1);
    await expect(points("Rope makers", 1, "favor").locator(".sots-pip.is-use.is-ringed")).toHaveCount(1);
    // a Favor and a Grudge with one faction stand side by side
    await expect(points("Rope makers", 1, "grudge").locator(".sots-pip.is-use.is-ringed")).toHaveCount(1);
    await expect(points("Bell ringers", 0, "grudge").locator(".sots-pip.is-use.is-ringed")).toHaveCount(2);
    await expect(points("High and low Repute", 0, "low").locator(".sots-pip")).toHaveCount(2);
    await expect(row("Rope makers")).not.toHaveClass(/is-uncovered/u);
    await expect(row("Bell ringers")).toHaveClass(/is-uncovered/u);

    // a faction whose page has a picture shows the first, and the others leave its place blank
    await expect(tab(gm).locator(".sots-party-face")).toHaveCount(0);
    await gm.evaluate(async ([id, party]) => {
      await (await /** @type {any} */ (foundry).utils.fromUuid(id)).createEmbeddedDocuments("JournalEntryPage", [{ name: "Second", type: "image", src: "icons/svg/book.svg", sort: 2000 }, { name: "First", type: "image", src: "icons/svg/mystery-man.svg", sort: 1000 }]);
      await /** @type {any} */ (game).actors.get(/** @type {any} */ (game).settings.get("sots-extras", party)).sheet.render();
    }, /** @type {const} */ ([uuid, "party"]));
    await expect(row(GUILD).locator(".sots-party-face img")).toHaveAttribute("src", "icons/svg/mystery-man.svg");
    await expect(row("Rope makers").locator(".sots-party-face")).toBeVisible();
    await expect(row("Rope makers").locator("img")).toHaveCount(0);

    // as tall as its rows, and the Abilities tab as it was
    const sheet = gm.locator(".sots-party");
    const room = () => tab(gm).evaluate((el) => el.clientHeight - /** @type {HTMLElement} */ (el.firstElementChild).offsetHeight);
    await expect.poll(async () => Math.abs(await room())).toBeLessThan(24);
    await sheet.screenshot({ path: `${SHOTS}/gm.png` });
    await sheet.locator('[data-action=tab][data-tab="abilities"]').click();
    await expect.poll(async () => (await sheet.boundingBox())?.height ?? 0).toBeGreaterThan(700);
    await sheet.locator('[data-action=tab][data-tab="factions"]').click();

    // a click spends a point, no further than none, and a right-click gives it back
    await points("Rope makers", 0, "enemy").click();
    await expect(full("Rope makers", 0, "enemy")).toHaveCount(0);
    await points("Rope makers", 0, "enemy").click();
    await points("High and low Repute", 0, "low").click();
    await expect(full("High and low Repute", 0, "low")).toHaveCount(1);
    await expect(points("Rope makers", 0, "enemy").locator(".sots-pip.spent")).toHaveCount(2);
    await points("Rope makers", 0, "enemy").click({ button: "right" });
    await expect(full("Rope makers", 0, "enemy")).toHaveCount(1);
    await points("Bell ringers", 0, "grudge").click();
    await expect(points("Bell ringers", 0, "grudge").locator(".sots-pip")).toHaveCount(1);

    // what is typed on a hero's sheet shows here at once, a faction nobody listed with it
    await gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return a.setFlag("sots-extras", "sheet", { allegiances: [...a.getFlag("sots-extras", "sheet").allegiances, { id: "z", name: "Salt carriers", side: "for", rating: 1, pool: 1 }] });
    }, ids[1]);
    await expect(part("world")).toHaveText(["Rope makers", "Bell ringers", "Lamp lighters", "Salt carriers"]);

    // a player has one list, nothing says which are the adventure's, and spends their own hero's Allies and Favors alone
    await player.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.render({ force: true });
    });
    await player.locator('.sots-party [data-action=tab][data-tab="factions"]').click();
    await expect(tab(player).locator("[data-part=adventure]")).toHaveCount(0);
    await expect(tab(player)).not.toContainText(GUILD);
    await expect(tab(player).locator("button[data-action=stepPoint]")).toHaveCount(3);
    await points("Rope makers", 1, "ally", player).click();
    await expect(full("Rope makers", 1, "ally")).toHaveCount(1);
    await player.locator(".sots-party").screenshot({ path: `${SHOTS}/player.png` });

    // the GM shapes the adventure's list: adds one of the world's and one of their own, reorders, takes one out
    const pick = tab(gm).locator("[data-add-faction=pick]");
    await pick.selectOption("Lamp lighters");
    await expect(part("adventure")).toHaveText([GUILD, "Lamp lighters"]);
    await expect(part("world")).toHaveText(["Rope makers", "Bell ringers", "Salt carriers"]);
    await pick.selectOption("custom");
    await tab(gm).locator("[data-add-faction=own]").fill("Kite flyers");
    await tab(gm).locator("[data-add-faction=own]").blur();
    await expect(part("adventure")).toHaveText([GUILD, "Lamp lighters", "Kite flyers"]);
    await row("Kite flyers").hover();
    await expect(row("Kite flyers").locator(".sots-handle")).toHaveCSS("opacity", "0.6");
    await sheet.screenshot({ path: `${SHOTS}/unlocked.png` });
    await row("Kite flyers").locator(".sots-handle").dragTo(row(GUILD));
    await expect(part("adventure")).toHaveText(["Kite flyers", GUILD, "Lamp lighters"]);
    await row("Lamp lighters").locator("[data-action=dropFaction]").click();
    await expect(part("adventure")).toHaveText(["Kite flyers", GUILD]);
    await expect(part("world")).toContainText(["Lamp lighters"]);

    // its name opens its page
    await row(GUILD).locator("[data-action=openFaction]").click();
    await expect.poll(() => gm.evaluate((n) => Boolean(/** @type {any} */ (game).journal.getName(n).sheet.rendered), GUILD)).toBe(true);

    // on the smallest screen it stays inside, and scrolls
    await gm.setViewportSize({ width: 1366, height: 768 });
    await gm.evaluate(async (n) => {
      await /** @type {any} */ (game).journal.getName(n).sheet.close();
    }, GUILD);
    await expect.poll(async () => {
      const b = await sheet.boundingBox();
      return b ? b.y >= 0 && b.y + b.height <= 768 : false;
    }).toBe(true);
    await gm.screenshot({ path: `${SHOTS}/small-screen.png` });
    // in a window too low for its rows the heroes' names stay over them
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      g.actors.get(g.settings.get("sots-extras", "party")).sheet.setPosition({ height: 300 });
    });
    const page = sheet.locator("[data-tab=factions].tab");
    await expect.poll(() => page.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
      return e.scrollTop;
    })).toBeGreaterThan(20);
    expect(await page.evaluate((e) => Math.round(/** @type {HTMLElement} */ (e.querySelector("thead th")).getBoundingClientRect().top - e.getBoundingClientRect().top))).toBe(0);
    await sheet.screenshot({ path: `${SHOTS}/scrolled.png` });
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app instanceof /** @type {any} */ (foundry).applications.api.DocumentSheetV2) await app.close();
      });
    }
    await leave?.();
    await clear();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      for (const [key, value] of Object.entries({ stage: w.stage, dashboard: w.dashboard, rules: w.rules })) await g.settings.set("sots-extras", key, value);
    }, was);
  }
});
