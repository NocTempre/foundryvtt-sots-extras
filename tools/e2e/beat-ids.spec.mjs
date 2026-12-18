/**
 * A clue's beat is the beat's id, never its title (against the user's own
 * Losing Face PDF, named by SOTS_PDF_LF; skipped without it): the import
 * numbers each scene's beats, the clue sheet moves a clue between them and
 * picks the clue it follows,
 * retitling a beat in the scene's settings keeps its clues, removing one
 * hands its clues to the beat before it, and an old beat gets an id on the
 * GM's load.
 */
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";

test("beats have ids: clues move by id, survive a retitle, and a removed beat's clues are kept", async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  await cleanup(gm);
  await importBook(gm);

  // a beat with a clue in it, and a beat after it
  const picked = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    const flagOf = (/** @type {any} */ s) => s.getFlag("sots-extras", "adventure");
    const at = (/** @type {any} */ s) => (flagOf(s)?.sections ?? []).findIndex((/** @type {any} */ x, /** @type {number} */ i, /** @type {any[]} */ all) => x.clues.length && i + 1 < all.length);
    const scene = g.scenes.find((/** @type {any} */ s) => at(s) >= 0);
    const a = flagOf(scene);
    const i = at(scene);
    const key = a.sections[i].clues[0];
    const clue = g.items.find((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.key === key);
    return { scene: scene.id, ids: a.sections.map((/** @type {any} */ x) => x.id), from: a.sections[i].id, to: a.sections[i + 1].id, key, clue: clue.id };
  });
  expect(picked.ids).toEqual(picked.ids.map((_, i) => `b${i + 1}`));
  const beats = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").sections.map((/** @type {any} */ x) => ({ id: x.id, title: x.title, clues: x.clues })), picked.scene);

  // the clue's sheet picks its beat; the scene's list follows
  await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.render({ force: true }), picked.clue);
  const sheet = gm.locator(".sots-clue");
  await expect(sheet.locator("select[name=beat]")).toHaveValue(picked.from);
  await sheet.locator("select[name=beat]").selectOption(picked.to);
  await expect.poll(async () => (await beats()).find((b) => b.id === picked.to)?.clues.includes(picked.key)).toBe(true);
  expect((await beats()).find((b) => b.id === picked.from)?.clues).not.toContain(picked.key);
  // and which clue of its scene it follows from, by key
  const other = (await beats()).flatMap((b) => b.clues).find((k) => k !== picked.key);
  await sheet.locator("select[name='system.after']").selectOption(String(other));
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).items.get(id).system.after, picked.clue)).toBe(other);
  await sheet.locator("select[name='system.after']").selectOption("");
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).items.get(id).system.after, picked.clue)).toBe("");
  await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.close(), picked.clue);

  // the settings form sends ids, titles and notes; a retitle keeps the clues, a removed beat's go to the one before
  const was = await beats();
  const sent = was.filter((b) => b.id !== picked.to).map((b) => ({ id: b.id, title: b.id === picked.from ? "Renamed" : b.title, note: "" }));
  await gm.evaluate(([id, list]) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.adventure": { beatsShown: "1", sections: list } }), /** @type {const} */ ([picked.scene, sent]));
  const now = await beats();
  const from = now.find((b) => b.id === picked.from);
  expect(from?.title).toBe("Renamed");
  expect(now.some((b) => b.id === picked.to)).toBe(false);
  expect(from?.clues).toEqual([...(was.find((b) => b.id === picked.from)?.clues ?? []), ...(was.find((b) => b.id === picked.to)?.clues ?? [])]);

  // a beat stored before ids gets one on the GM's load
  await gm.evaluate(async (id) => {
    const scene = /** @type {any} */ (game).scenes.get(id);
    const sections = scene.getFlag("sots-extras", "adventure").sections.map((/** @type {any} */ x) => ({ title: x.title, clues: x.clues, note: x.note }));
    await scene.setFlag("sots-extras", "adventure.sections", sections);
  }, picked.scene);
  await gm.reload();
  await gm.waitForFunction(() => /** @type {any} */ (game).ready);
  await expect.poll(async () => (await beats()).every((b) => b.id)).toBe(true);
  await cleanup(gm);
});
