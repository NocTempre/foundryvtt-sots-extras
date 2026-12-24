/**
 * An ability's note on the player's seat: a new hero's abilities link to the
 * pages of the abilities journal the importer writes (made up here, with a
 * made-up note), read on hover by a player who owns only their hero. The GM
 * rewrites what an ability covers on its page, and the player reads that. A page
 * dropped on the player's own ability links that one. What the spec made is
 * deleted after.
 */
import { expect, test, toTab } from "./fixtures.mjs";

const HERO = "sots-extras notes hero";
const JOURNAL = "sots-extras notes journal";

test("a player hovering an ability's name reads its note", { tag: ["@core.224.8"] }, async ({ gm, player }) => {
  test.skip(await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "abilities"))), "the world holds a book, whose own notes the hero reads first");
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  try {
    await gm.evaluate(async ([hero, journal, id]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero)) await a.delete();
      for (const j of g.journal.filter((/** @type {any} */ x) => x.name === journal)) await j.delete();
      await F.documents.JournalEntry.create({
        name: journal,
        ownership: { default: 2 },
        flags: { "sots-extras": { abilities: true } },
        pages: [
          { name: "Charm", type: "text", text: { content: "<p>Made-up note on charm.</p>" }, flags: { "sots-extras": { ability: "charm" } } },
          { name: "Knives", type: "text", text: { content: "<p>Made-up note on knives.</p>" } },
        ],
      });
      await F.documents.Actor.create({ name: hero, type: "pc", ownership: { [id]: 3 } });
    }, /** @type {const} */ ([HERO, JOURNAL, playerId]));
    await player.evaluate(async (hero) => {
      const pc = /** @type {any} */ (game).actors.getName(hero);
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, HERO);
    await player.locator(".sots-hero .sots-row", { hasText: "Charm" }).locator(".sots-name").hover();
    await expect(player.locator("#tooltip.sots-note-tip")).toHaveText("Made-up note on charm.");
    // the GM changes what it covers: the page is edited by hand, and the hover says so
    await player.mouse.move(0, 0);
    await gm.evaluate((journal) => {
      void /** @type {any} */ (game).journal.getName(journal).pages.getName("Charm").sheet.render({ force: true });
    }, JOURNAL);
    const page = gm.locator(".application", { has: gm.locator("prose-mirror[name='text.content']") }).last();
    await page.locator(".ProseMirror").click();
    await gm.keyboard.press("Control+a");
    await gm.keyboard.type("Charm covers made-up geese too.");
    await page.locator("footer.form-footer button[type=submit]").click();
    await expect.poll(() => player.evaluate((journal) => /** @type {any} */ (game).journal.getName(journal).pages.getName("Charm").text.content, JOURNAL)).toContain("made-up geese");
    await page.locator(".window-header button[data-action=close]").click();
    await expect(page).toHaveCount(0);
    // the open sheet draws itself again; a hover before it has is tried once more
    await expect(async () => {
      await player.mouse.move(0, 0);
      await player.locator(".sots-hero .sots-row", { hasText: "Charm" }).locator(".sots-name").hover();
      await expect(player.locator("#tooltip.sots-note-tip")).toHaveText("Charm covers made-up geese too.", { timeout: 1500 });
    }).toPass({ timeout: 15_000 });
    // the player's own ability takes the page dropped on its row
    await player.evaluate((hero) => /** @type {any} */ (game).actors.getName(hero).createEmbeddedDocuments("Item", [{ name: "Knife throwing", type: "generalAbility", system: { categoryId: "General", rating: 1, pool: 1 } }]), HERO);
    await toTab(player.locator(".sots-hero"), "general");
    const knife = player.locator(".sots-hero .sots-grow-row", { hasText: "Knife throwing" });
    await expect(knife).toHaveCount(1);
    const drop = await player.evaluateHandle((journal) => {
      const dt = new DataTransfer();
      const page = /** @type {any} */ (game).journal.getName(journal).pages.getName("Knives");
      dt.setData("text/plain", JSON.stringify({ type: "JournalEntryPage", uuid: page.uuid }));
      return dt;
    }, JOURNAL);
    await knife.dispatchEvent("drop", { dataTransfer: drop });
    await knife.locator(".sots-name").hover();
    await expect(player.locator("#tooltip.sots-note-tip")).toHaveText("Made-up note on knives.");
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
    });
    await gm.evaluate(async ([hero, journal]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero)) await a.delete();
      for (const j of g.journal.filter((/** @type {any} */ x) => x.name === journal)) await j.delete();
    }, /** @type {const} */ ([HERO, JOURNAL]));
  }
});

test("a Talent item dropped on a Talent names it and shows its page", async ({ gm }) => {
  const HERO2 = "sots-extras talent hero";
  const TALENT = "sots-extras talent item";
  try {
    const uuid = await gm.evaluate(async ([hero, journal, talent]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero)) await a.delete();
      for (const j of g.journal.filter((/** @type {any} */ x) => x.name === journal)) await j.delete();
      for (const i of g.items.filter((/** @type {any} */ x) => x.name === talent)) await i.delete();
      const j = await F.documents.JournalEntry.create({ name: journal, pages: [{ name: "Leap", type: "text", text: { content: "<p>Made-up note on a leap.</p>" } }] });
      const item = await F.documents.Item.create({ name: talent, type: "sots-extras.ability", system: { kind: "talent", ref: j.pages.contents[0].uuid } });
      const pc = await F.documents.Actor.create({ name: hero, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
      return item.uuid;
    }, /** @type {const} */ ([HERO2, JOURNAL, TALENT]));
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    await toTab(sheet, "general");
    const athletics = sheet.locator(".sots-grow-row", { hasText: "Athletics" }).locator(".sots-talent");
    await expect(athletics).toHaveText("Dodge");
    const drop = await gm.evaluateHandle((u) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: u }));
      return dt;
    }, uuid);
    await athletics.dispatchEvent("drop", { dataTransfer: drop });
    await expect(athletics).toHaveText(TALENT);
    await athletics.hover();
    await expect(gm.locator("#tooltip.sots-note-tip")).toContainText("Made-up note on a leap.");
    await expect(gm.locator("#tooltip.sots-note-tip .sots-talent-hint")).toHaveText("Unlocks at Athletics 8");
  } finally {
    await gm.evaluate(async ([hero, journal, talent]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero)) await a.delete();
      for (const j of g.journal.filter((/** @type {any} */ x) => x.name === journal)) await j.delete();
      for (const i of g.items.filter((/** @type {any} */ x) => x.name === talent)) await i.delete();
    }, /** @type {const} */ ([HERO2, JOURNAL, TALENT]));
  }
});
