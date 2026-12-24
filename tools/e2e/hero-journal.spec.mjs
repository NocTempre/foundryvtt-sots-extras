/**
 * The hero sheet's Journal tab: the description and what internalized
 * Corruption did are boxes of their own, kept on the first two pages of the
 * hero's journal. The player writes both, Foundry's own journal changes both,
 * a journal linked by hand gains them ahead of its pages, and the Inventory
 * page's "Changes from Corruption" is a section apart.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras hero journal check";
const SHOTS = "aia-tmp/shots/hero-journal";

test("a hero's description and internalized Corruption are the first two pages of their journal", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  try {
    const id = await gm.evaluate(async ([name, user]) => {
      const F = /** @type {any} */ (foundry).documents;
      const a = await F.Actor.create({ name, type: "pc", ownership: { default: 0, [user]: 3 }, flags: { "sots-extras": { sheet: { changes: [{ id: "c1", text: "Kept on the Inventory page" }] } } } });
      await a.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
      return a.id;
    }, /** @type {const} */ ([NAME, playerId]));
    const hero = (/** @type {import("@playwright/test").Page} */ page) => page.locator(".sots-hero:not(.sots-foe)");
    const box = (/** @type {import("@playwright/test").Page} */ page) => hero(page).locator("[data-application-part=description]");
    const lines = (/** @type {import("@playwright/test").Page} */ page) => hero(page).locator("[data-application-part=corruption]");
    const pages = () => gm.evaluate(async (x) => {
      const entry = /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "journal") ?? ""));
      const el = document.createElement("div");
      return (entry?.pages.contents ?? []).sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort).map((/** @type {any} */ p) => {
        el.innerHTML = p.text.content ?? "";
        return [p.getFlag("sots-extras", "heroPage") ?? p.name, [...(el.querySelector("li") ? el.querySelectorAll("li") : [el])].map((e) => (e.textContent ?? "").trim())];
      });
    }, id);

    // no journal yet: the first line added makes it, with both pages
    await hero(gm).locator(".sots-tabs [data-tab=journal]").click();
    expect(await pages()).toEqual([]);
    await lines(gm).locator("[data-action=addCorruption]").click();
    await expect.poll(pages).toEqual([["description", [""]], ["corruption", [""]]]);
    await lines(gm).locator("textarea").fill("Eyes like wet slate");
    await lines(gm).locator("textarea").press("Tab");
    await expect.poll(pages).toEqual([["description", [""]], ["corruption", ["Eyes like wet slate"]]]);

    // their player writes the description in Foundry's own editor; a line added meanwhile leaves the half-written text alone
    // the page changes just as the sheet first opens: it is not left with the words from before
    await player.evaluate(async (x) => {
      const actor = /** @type {any} */ (game).actors.get(x);
      const entry = /** @type {any} */ (await foundry.utils.fromUuid(actor.getFlag("sots-extras", "journal")));
      const page = entry.pages.contents.find((/** @type {any} */ p) => p.getFlag("sots-extras", "heroPage") === "corruption");
      const now = page.text.content;
      page.updateSource({ "text.content": now.replace("wet slate", "dry chalk") });
      const hooks = /** @type {any} */ (globalThis).Hooks;
      hooks.once("preRenderHeroSheet", () => {
        page.updateSource({ "text.content": now });
        hooks.callAll("updateJournalEntryPage", page, {}, {}, "");
      });
      await actor.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, id);
    await hero(player).locator(".sots-tabs [data-tab=journal]").click();
    await expect(lines(player).locator("textarea")).toHaveValue("Eyes like wet slate");
    await toPageOf(box(player));
    await box(player).locator("prose-mirror").hover();
    await box(player).locator("prose-mirror button.toggle").click();
    const editor = box(player).locator(".ProseMirror");
    await editor.click();
    await player.keyboard.type("Tall, and ");
    await lines(gm).locator("[data-action=addCorruption]").click();
    await expect(lines(player).locator("textarea")).toHaveCount(2);
    await editor.click();
    await player.keyboard.press("End");
    await player.keyboard.type("seldom dry.");
    await box(player).locator("prose-mirror [data-action=save]").click();
    await expect.poll(async () => (await pages())[0]).toEqual(["description", ["Tall, and seldom dry."]]);
    await expect(box(gm)).toContainText("Tall, and seldom dry.");
    await toPageOf(lines(player));
    await lines(player).locator("textarea").nth(1).fill("Never casts a shadow at noon");
    await lines(player).locator("textarea").nth(1).press("Tab");
    await expect.poll(async () => (await pages())[1][1]).toEqual(["Eyes like wet slate", "Never casts a shadow at noon"]);
    await hero(gm).screenshot({ path: `${SHOTS}/tab.png` });

    // changed in the journal itself: the sheet shows it, and a line's edit keeps what else the page says
    await gm.evaluate(async (x) => {
      const entry = /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "journal")));
      await entry.pages.contents.find((/** @type {any} */ p) => p.getFlag("sots-extras", "heroPage") === "corruption").update({ "name": "Renamed", "text.content": "<p>Since the flood:</p><ul><li><p>One</p></li><li><p>Two</p></li></ul>" });
    }, id);
    await expect(lines(player).locator("textarea")).toHaveCount(2);
    await expect(lines(player).locator("textarea").first()).toHaveValue("One");
    // a line shows its remove button under the pointer, as every list on the sheet does
    await lines(player).locator("[data-entry]").first().hover();
    await lines(player).locator("[data-action=removeCorruption]").first().click();
    await expect.poll(async () => (await pages())[1][1]).toEqual(["Two"]);
    expect(await gm.evaluate(async (x) => /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "journal"))).pages.getName("Renamed").text.content, id)).toContain("Since the flood:");

    // two sections, not one: the Inventory page's list is as it was, and neither shows the other's lines
    await hero(gm).locator(".sots-tabs [data-tab=inventory]").click();
    await expect(hero(gm).locator("[data-list-name=changes] [data-field=text]")).toHaveValue("Kept on the Inventory page");
    expect(await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "sheet").changes.length, id)).toBe(1);

    // a journal linked by hand is left alone until one of the two is written, then has them first
    await gm.evaluate(async ([x, name]) => {
      const old = await /** @type {any} */ (foundry).documents.JournalEntry.create({ name: `${name} old`, pages: [{ name: "Session one", type: "text", text: { content: "<p>We met.</p>" } }] });
      await /** @type {any} */ (game).actors.get(x).setFlag("sots-extras", "journal", old.uuid);
    }, /** @type {const} */ ([id, NAME]));
    await hero(gm).locator(".sots-tabs [data-tab=journal]").click();
    await expect(hero(gm).locator(".sots-journal-page")).toContainText("We met.");
    expect(await pages()).toEqual([["Session one", ["We met."]]]);
    await lines(gm).locator("[data-action=addCorruption]").click();
    await expect.poll(pages).toEqual([["description", [""]], ["corruption", [""]], ["Session one", ["We met."]]]);
    // the player does not own this one, nor may they see it: no boxes, and the tab says why
    await expect(box(player)).toBeHidden();
    await expect(hero(player).locator(".sots-journal")).toContainText("not shared with you");
  } finally {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const docs of [g.actors, g.journal]) {
        for (const d of docs.filter((/** @type {any} */ x) => x.name.startsWith(name))) {
          await d.sheet?.close();
          await d.delete();
        }
      }
    }, NAME);
  }
});
