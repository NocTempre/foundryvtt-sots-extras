/**
 * What the antagonist found in the online articles' adventures, on a real
 * import from their own site: an answer that stands in running text, foes a
 * book prints and an article only names, an epilogue, ways of playing an act
 * apart from each other, an item, and what an outcome costs. Nothing of an
 * article stands here, only its keys; it leaves none of them in the world.
 */
import { expect, test } from "./fixtures.mjs";
import { have } from "./books.mjs";
import { SITE, clearSite, importArticles } from "./site.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/** The scenes of an adventure, as the module itself reads them. */
const scenesOf = (/** @type {Page} */ gm, /** @type {number} */ n) => gm.evaluate((key) => {
  const g = /** @type {any} */ (game);
  const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === key);
  return g.modules.get("sots-extras").api.scenesOf(journal).map((/** @type {any} */ s) => ({ n: s.n, scene: s.scene, outs: s.outs, beats: s.sections.map((/** @type {any} */ x) => ({ note: Boolean(x.note), either: Boolean(x.either), clues: x.clues.map((/** @type {any} */ c) => ({ core: c.core, scenes: c.scenes ?? [], gm: Boolean(c.gm), note: Boolean(c.note) })) })) }));
}, `${SITE}.adventure${n}`);

/** The foe one of the site's rows made. */
const foeOf = (/** @type {Page} */ gm, /** @type {string} */ key) => gm.evaluate((id) => {
  const a = /** @type {any} */ (game).actors.find((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.id === id);
  return a ? { id: String(a.id), blank: Boolean(a.getFlag("sots-extras", "standIn")), health: Number(a.system.resources?.health?.max ?? 0) } : null;
}, `${SITE}.${key}`);

test("the articles' adventures bring all that is played: answers, foes, endings and a prize", { tag: ["@antagonist.adv-web.1", "@antagonist.adv-web.4", "@antagonist.adv-web.5", "@antagonist.adv-web.6", "@antagonist.adv-web.10", "@antagonist.adv-web.11", "@antagonist.adv-web.12", "@antagonist.adv-web.13", "@antagonist.adv-web.17", "@antagonist.adv-web.18"] }, async ({ gm, steps }) => {
  test.setTimeout(600_000);
  const { stage, core } = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), core: g.packs.some((/** @type {any} */ p) => p.collection === "world.sots-core-foes") };
  });
  try {
    await have(gm, SITE, () => importArticles(gm));

    steps.step("the main road to the last scene is a core clue, and no way leads to a scene that is not there", async () => {
      const scenes = await scenesOf(gm, 2);
      const seventh = scenes.find((/** @type {any} */ s) => s.n === 7);
      expect(seventh.outs).toEqual([8]);
      expect(seventh.beats.flatMap((/** @type {any} */ b) => b.clues)).toEqual([{ core: true, scenes: [8], gm: true, note: false }]);
    });

    steps.step("six stand in the hall whoever plays, and those a book prints wait to be filled in", async () => {
      const six = await gm.evaluate((key) => {
        const g = /** @type {any} */ (game);
        const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === key);
        const scene = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === journal.id && s.getFlag("sots-extras", "adventure").n === 6);
        const fight = g.combats.find((/** @type {any} */ c) => c.scene?.id === scene.id);
        return fight.combatants.map((/** @type {any} */ c) => c.token.getFlag("sots-extras", "many")).map((/** @type {any} */ m) => (m?.n ? `${m.n}${m.perHero ? " each" : ""}` : "1")).sort();
      }, `${SITE}.adventure2`);
      expect(six).toEqual(["1", "5"]);
      for (const key of ["standin2", "standin4", "standin6", "standin7"]) expect((await foeOf(gm, key))?.blank, key).toBe(!core);
    });

    steps.step("the epilogue and the three ways of an act are steps of their own", async () => {
      const scenes = await scenesOf(gm, 3);
      const [fourth, fifth] = [4, 5].map((n) => scenes.find((/** @type {any} */ s) => s.n === n));
      expect(fourth.beats.slice(-3).map((/** @type {any} */ b) => [b.note, b.either])).toEqual([[true, false], [true, true], [true, true]]);
      // the last way's clues are its own, and wait on the scene until the GM picks that way
      expect(fourth.beats.at(-1).clues).toEqual([]);
      const kept = await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").sections.map((/** @type {any} */ x) => x.clues.length), fourth.scene);
      expect(kept.slice(-3)).toEqual([0, 0, 3]);
      expect(fifth.beats.length).toBe(2);
      // what a point buys is the GM's to tell
      const first = scenes.find((/** @type {any} */ s) => s.n === 1).beats.flatMap((/** @type {any} */ b) => b.clues);
      expect(first.every((/** @type {any} */ c) => c.gm)).toBe(true);
    });

    steps.step("the prize is an item, and an outcome's Grudge or Enemies wait in the rewards", async () => {
      const found = await gm.evaluate(async (site) => {
        const g = /** @type {any} */ (game);
        const items = await g.packs.get(`world.sots-${site}-equipment`).getDocuments();
        const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === `${site}.adventure1`);
        return { gear: items.filter((/** @type {any} */ i) => i.getFlag("sots-extras", "import")?.id.endsWith(".gear1")).length, rewards: journal.getFlag("sots-extras", "rewards")?.rows.map((/** @type {any} */ r) => `${r.kind} ${r.n} ${Boolean(r.when)}`) };
      }, SITE);
      expect(found).toEqual({ gear: 1, rewards: ["wealth 4 true", "enemy 1 true", "grudge 1 true"] });
    });

    steps.step("a second import leaves what the GM filled in", async () => {
      const apprentice = await foeOf(gm, "standin4");
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.resources.health.max": 13, "system.resources.health.value": 13 }).then(() => undefined), String(apprentice?.id));
      await importArticles(gm);
      expect(await foeOf(gm, "standin4")).toMatchObject({ id: apprentice?.id, health: 13 });
    });
    await steps.play();
  } finally {
    await gm.evaluate((s) => /** @type {any} */ (game).settings.set("sots-extras", "stage", s), stage);
    await clearSite(gm, SITE);
  }
});
