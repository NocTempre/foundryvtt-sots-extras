/**
 * A clue's beat is the beat's id, never its title (against the user's own
 * Losing Face PDF, named by SOTS_PDF_LF; skipped without it): the import
 * numbers each scene's beats, the clue sheet moves a clue between them and
 * picks the clue it follows, retitling a beat on the stage keeps its clues, and removing one hands its clues to the beat before it.
 */
import { expect, penOn, test, toPageOf } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, goPart, pdf } from "./lf.mjs";

test("beats have ids: clues move by id, survive a retitle, and a removed beat's clues are kept", async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  await cleanup(gm);
  await haveBook(gm);

  // a beat with a clue in it, and a beat after it
  const picked = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    const flagOf = (/** @type {any} */ s) => s.getFlag("sots-extras", "adventure");
    const at = (/** @type {any} */ s) => (flagOf(s)?.sections ?? []).findIndex((/** @type {any} */ x, /** @type {number} */ i, /** @type {any[]} */ all) => x.clues.length && i + 1 < all.length);
    // of this book: the world may hold others, imported long ago
    const scene = g.scenes.find((/** @type {any} */ s) => flagOf(s)?.book === "lf" && at(s) >= 0);
    const a = flagOf(scene);
    const i = at(scene);
    const key = a.sections[i].clues[0];
    const clue = g.items.find((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.key === key);
    return { scene: scene.id, ids: a.sections.map((/** @type {any} */ x) => x.id), from: a.sections[i].id, to: a.sections[i + 1].id, key, clue: clue.id };
  });
  // each by its row in the register, so that a later release that puts one between two moves no other
  expect(picked.ids.filter((id) => !/^(?:beat|scene)\d+$/u.test(id))).toEqual([]);
  const beats = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").sections.map((/** @type {any} */ x) => ({ id: x.id, title: x.title, clues: x.clues })), picked.scene);

  // the clue's sheet picks its beat; the scene's list follows
  await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.render({ force: true }), picked.clue);
  const sheet = gm.locator(".sots-clue");
  await penOn(sheet);
  await expect(sheet.locator("select[name=beat]")).toHaveValue(picked.from);
  await toPageOf(sheet.locator("select[name=beat]"));
  await sheet.locator("select[name=beat]").selectOption(picked.to);
  await expect.poll(async () => (await beats()).find((b) => b.id === picked.to)?.clues.includes(picked.key)).toBe(true);
  expect((await beats()).find((b) => b.id === picked.from)?.clues).not.toContain(picked.key);
  // and which clue of the adventure it follows from, by key: its own scene may hold no other
  await toPageOf(sheet.locator("multi-select[name=opens]"));
  const openers = sheet.locator("multi-select[name=opens] select");
  const other = await openers.locator("option").evaluateAll((all) => all.map((o) => /** @type {HTMLOptionElement} */ (o).value).find(Boolean));
  expect(other).toBeTruthy();
  expect(other).not.toBe(picked.key);
  await openers.selectOption(String(other));
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).items.get(id).system.after, picked.clue)).toBe(other);
  await sheet.locator("multi-select[name=opens] .tag .remove").first().click();
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).items.get(id).system.after, picked.clue)).toBe("");
  await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.close(), picked.clue);

  // on the stage, reached from the scene's settings, a retitle keeps the clues, and a removed beat's go to the one before
  const was = await beats();
  await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true }), picked.scene);
  await gm.locator(".sots-scene-beats button").evaluate((el) => {
    /** @type {HTMLElement} */ (el).click();
  });
  const stage = gm.locator("#sots-extras-dashboard");
  await expect(stage.locator("[data-action=editStage]")).toHaveAttribute("aria-pressed", "true");
  // folded away, the settings would stand on the parts' names
  await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.close(), picked.scene);
  await goPart(gm, picked.from);
  await stage.locator("[data-beat-field=title]").fill("Renamed");
  await stage.locator("[data-beat-field=title]").press("Tab");
  await expect.poll(async () => (await beats()).find((b) => b.id === picked.from)?.title).toBe("Renamed");
  await goPart(gm, picked.to);
  await stage.locator("[data-action=beatRemove]").click();
  // a part with a note, tests or paths asks first
  const yes = gm.locator(".sots-board [data-action=yes]");
  await expect.poll(async () => (await yes.count()) > 0 || (await beats()).length < was.length).toBe(true);
  if (await yes.count()) await yes.click();
  await expect.poll(async () => (await beats()).length).toBe(was.length - 1);
  const now = await beats();
  const from = now.find((b) => b.id === picked.from);
  expect(from?.title).toBe("Renamed");
  expect(now.some((b) => b.id === picked.to)).toBe(false);
  expect(from?.clues).toEqual([...(was.find((b) => b.id === picked.from)?.clues ?? []), ...(was.find((b) => b.id === picked.to)?.clues ?? [])]);
  await cleanup(gm);
});
