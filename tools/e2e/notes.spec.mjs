/**
 * An ability's note on the player's seat: the abilities journal the importer
 * writes (made up here, with a made-up note) is read on hover by a player
 * who owns only their hero. What the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras notes hero";
const JOURNAL = "sots-extras notes journal";

test("a player hovering an ability's name reads its note", async ({ gm, player }) => {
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
        pages: [{ name: "Charm", type: "text", text: { content: "<p>Made-up note on charm.</p>" }, flags: { "sots-extras": { ability: "charm" } } }],
      });
      await F.documents.Actor.create({ name: hero, type: "pc", ownership: { [id]: 3 } });
    }, /** @type {const} */ ([HERO, JOURNAL, playerId]));
    await player.evaluate(async (hero) => {
      const pc = /** @type {any} */ (game).actors.getName(hero);
      for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, HERO);
    await player.locator(".sots-hero .sots-row", { hasText: "Charm" }).locator(".sots-name").hover();
    await expect(player.locator("#tooltip.sots-note-tip")).toHaveText("Made-up note on charm.");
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
