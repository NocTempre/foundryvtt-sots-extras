/**
 * A clue taken back is as one never found, on a small adventure made up here:
 * a lead for nothing stays back where the party stands, after a reload too,
 * and comes again when the party does, or after a reset. Two changes to what
 * the table found at once both stay. Everything the spec made is deleted after.
 */
import { each, expect, test, toPageOf } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";
import { stillCanvas } from "./play.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const NAME = "sots-extras taken back";
const HERO = `${NAME} Ash`;
const SCENES = [
  { n: 1, title: "Made-up quay", clues: [{ key: "open", text: "Made-up tide.", general: true }, { key: "held", text: "Made-up knot.", lead: "Made-up rope.", abilities: ["charm"] }] },
  { n: 2, title: "Made-up attic", clues: [{ key: "later", text: "Made-up dust.", general: true }] },
];

const ready = (/** @type {Page} */ page) => page.waitForFunction(() => {
  const { canvas, game: g } = /** @type {any} */ (globalThis);
  return g?.ready && document.querySelector(".sots-dashboard") && canvas.ready && !canvas.loading;
}, null, { timeout: 60_000 });
const goTo = async (/** @type {Page} */ gm, /** @type {string} */ id) => {
  await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).activate(), id);
  await stillCanvas(gm);
};
/** The keys the record has of the adventure: found, then led to. */
const record = (/** @type {Page} */ gm, /** @type {string} */ journal) => gm.evaluate((id) => {
  const { found = {}, led = {} } = /** @type {any} */ (game).settings.get("sots-extras", "dashboard")[id] ?? {};
  return [Object.keys(found).sort(), Object.keys(led).sort()];
}, journal);
const cluesPane = async (/** @type {Page} */ gm) => {
  await gm.evaluate(async () => {
    const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
    if (s.pane !== "clues") await s.togglePane("clues");
  });
  return gm.locator(".sots-dashboard [data-pane=clues]");
};
/** Long enough for a lead given by itself to have come. */
const settled = (/** @type {Page} */ gm) => gm.waitForTimeout(1500);

test("a clue taken back leaves nothing, and a free lead comes again only when the party does", async ({ gm }) => {
  test.setTimeout(180_000);
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard", "board"].map((k) => [k, g.settings.get("sots-extras", k)]), active: g.scenes.active?.id ?? "" };
  });
  await clearMade(gm, NAME, HERO);
  try {
    const { journal, scenes: [quay, attic] } = await makeAdventure(gm, NAME, SCENES);
    const hero = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" })).id, HERO);
    await goTo(gm, quay);
    await expect.poll(() => record(gm, journal)).toEqual([["open"], ["held"]]);

    // taken back on the clue list, both are gone from the record, and nothing hands them out again
    const pane = await cluesPane(gm);
    for (const key of ["open", "held"]) {
      const none = pane.locator(`li[data-clue=${key}] [data-state=none]`);
      await toPageOf(none);
      await none.click();
      await expect(none).toHaveAttribute("aria-pressed", "true");
    }
    await settled(gm);
    expect(await record(gm, journal)).toEqual([[], []]);
    await gm.reload();
    await ready(gm);
    await settled(gm);
    expect(await record(gm, journal)).toEqual([[], []]);

    // the party leaves and comes back
    await goTo(gm, attic);
    await expect.poll(() => record(gm, journal)).toEqual([["later"], []]);
    await goTo(gm, quay);
    await expect.poll(() => record(gm, journal)).toEqual([["later", "open"], ["held"]]);

    // given to a hero and taken back from the hero's sheet, the lead goes as well
    const take = (/** @type {boolean} */ give) => gm.evaluate(async ([actor, book, on]) => {
      const { giveClue, takeClue } = await import(new URL("/modules/sots-extras/scripts/adventure/found.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      const who = g.actors.get(actor);
      if (on) await giveClue(g.items.find((/** @type {any} */ i) => i.system.book === book && i.system.key === "held"), [who]);
      else for (const copy of who.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue")) await takeClue(copy);
    }, /** @type {const} */ ([hero, journal, give]));
    await take(true);
    await expect.poll(() => record(gm, journal)).toEqual([["held", "later", "open"], ["held"]]);
    await take(false);
    await settled(gm);
    expect(await record(gm, journal)).toEqual([["later", "open"], []]);

    // a clue given while the party moves: the record keeps both
    await Promise.all([take(true), goTo(gm, attic)]);
    await expect.poll(() => gm.evaluate((id) => {
      const { found, scene } = /** @type {any} */ (game).settings.get("sots-extras", "dashboard")[id];
      return ["held" in found, scene];
    }, journal)).toEqual([true, 2]);

    // reset, the scene the party is in has its lead to give once more
    await stillCanvas(gm);
    await gm.locator("#scene-navigation [data-sots-nav=reset]").click();
    const reset = gm.locator(".sots-reset");
    for (const tick of await each(reset.locator("input[name]"))) await tick.uncheck();
    await reset.locator("[name=clues]").check();
    await reset.locator("[data-action=ok]").click();
    await expect.poll(() => record(gm, journal), { timeout: 30_000 }).toEqual([["later"], []]);
  } finally {
    await gm.evaluate(async ({ set, active }) => {
      const g = /** @type {any} */ (game);
      const back = g.scenes.get(active);
      await (back ? back.activate() : g.scenes.viewed?.unview());
      for (const [k, v] of set) await g.settings.set("sots-extras", k, v);
    }, was);
    await stillCanvas(gm);
    await clearMade(gm, NAME, HERO);
  }
});
