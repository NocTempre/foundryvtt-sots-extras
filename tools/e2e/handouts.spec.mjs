/**
 * A scene's pictures go with it by a flag naming the scene's page, never by
 * the picture's title (against the user's own Losing Face PDF, named by
 * SOTS_PDF_LF; skipped without it): the import links each handout, a second
 * import finds each page by its key however the GM renamed it, and an image
 * page's sheet picks it.
 */
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";

const PICTURE = "sots-extras hand-made picture";

test("a scene's pictures follow its page by flag; the GM picks it on the image page's sheet", async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  await cleanup(gm);
  await haveBook(gm);

  const journal = () => gm.evaluate(() => {
    const j = /** @type {any} */ (game).journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") === "lf");
    const scenes = /** @type {any} */ (game).scenes.filter((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === j.id).map((/** @type {any} */ s) => s.journalEntryPage);
    return { id: j.id, scenes, pages: j.pages.contents.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, type: p.type, handout: Boolean(p.getFlag("sots-extras", "handout")), follows: p.getFlag("sots-extras", "follows") ?? null })) };
  });
  // every handout imported under a scene's chapter names that chapter's page; one under another chapter names none, as its sheet would show
  const first = await journal();
  const handouts = first.pages.filter((p) => p.handout);
  expect(handouts.length).toBeGreaterThan(0);
  const chapterOf = (/** @type {{name: string}} */ h) => first.pages.find((p) => p.type === "text" && h.name.startsWith(`${p.name}:`))?.id;
  for (const h of handouts) expect(h.follows, h.name).toBe(first.scenes.includes(chapterOf(h)) ? chapterOf(h) : null);

  // a second import finds each page by its key, however the GM renamed it: no page is doubled
  const old = /** @type {typeof handouts[0]} */ (handouts.find((h) => h.follows));
  const chapter = /** @type {string} */ (old.follows);
  await gm.evaluate(async ([j, ids]) => {
    const journal = /** @type {any} */ (game).journal.get(j);
    for (const id of ids) await journal.pages.get(id).update({ name: `renamed ${id}` });
  }, /** @type {const} */ ([first.id, [old.id, chapter]]));
  await importBook(gm);
  const again = await journal();
  expect(again.pages.map((p) => p.id).sort()).toEqual(first.pages.map((p) => p.id).sort());
  expect(again.pages.find((p) => p.id === old.id)?.follows).toBe(chapter);

  // a picture the GM adds picks its scene on its own sheet
  const made = await gm.evaluate(async ([j, name]) => {
    const journal = /** @type {any} */ (game).journal.get(j);
    const [page] = await journal.createEmbeddedDocuments("JournalEntryPage", [{ name, type: "image", src: "icons/svg/book.svg" }]);
    await page.sheet.render({ force: true, mode: 2 });
    return page.id;
  }, /** @type {const} */ ([first.id, PICTURE]));
  const select = gm.locator(".sots-handout-scene select");
  await expect(select).toBeVisible();
  await select.selectOption(old.follows);
  await gm.evaluate(async ([j, p]) => {
    const page = /** @type {any} */ (game).journal.get(j).pages.get(p);
    await page.sheet.submit();
    await page.sheet.close();
  }, /** @type {const} */ ([first.id, made]));
  await expect.poll(async () => (await journal()).pages.find((p) => p.id === made)?.follows).toBe(old.follows);
  await cleanup(gm);
});
