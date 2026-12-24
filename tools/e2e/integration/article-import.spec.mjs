/**
 * An online article's foes and heroes land in the world, a hero's Ancestry
 * ability with its rank, and a second import makes nothing twice and keeps
 * what the table changed. A made-up article, no site asked.
 */
import { expect, test } from "./page.mjs";

const SITE = "sots-extras-check";

test("an article's foe and hero are written once, and one that changed is not read", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async (id) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
      const { articleAt, shapeOf } = await at("article.mjs");
      const { writeArticles } = await at("article-import.mjs");
      const { Keeper } = await at("keep.mjs");
      const blocks = ["Example Guard", "Mark 4, Points 9, Refresh 3", "Example Hero", "Charm 2, Reedfolk 3"].map((text) => ({ kind: "p", text }));
      const n = (/** @type {number} */ block, /** @type {number} */ word) => ({ op: "number", block, word });
      const article = {
        post: 0,
        shape: shapeOf(blocks),
        foes: [{ key: "foe1", block: 0, fields: { name: { op: "name" }, hitThreshold: n(1, 1), health: n(1, 3), refresh: n(1, 5) }, none: ["morale"] }],
        heroes: [{ key: "hero1", block: 2, fields: { name: { op: "name" } }, ratings: { charm: n(3, 1) }, ancestry: { name: { op: "name", block: 3, word: 2 }, n: n(3, 3) }, gear: [{ op: "name", block: 0, word: 1 }] }],
      };
      const site = { site: { id, label: id, host: "" }, articles: { article1: article } };
      const bring = async (/** @type {any[]} */ now) => {
        const keeper = new Keeper();
        const results = await writeArticles(site, [{ key: "article1", title: "Example", link: "", blocks: now, read: articleAt(article, now) }], new Set(), keeper);
        return { kept: keeper.kept.length, missed: results.filter((/** @type {any} */ r) => r.name === "Example").length };
      };
      const ours = () => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === `web-${id}`);
      const look = () => {
        const foe = ours().find((/** @type {any} */ a) => a.type === "npc");
        const hero = ours().find((/** @type {any} */ a) => a.type === "pc");
        const own = hero.items.filter((/** @type {any} */ i) => i.getFlag("sots-extras", "imported") === "ancestry");
        return {
          actors: ours().length,
          foe: [foe.name, foe.system.stats.hitThreshold, foe.system.resources.health.max],
          hero: hero.name,
          charm: hero.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "charm").system.rating,
          ancestry: own.map((/** @type {any} */ i) => [i.name, i.system.rating]),
          origin: hero.getFlag("sots-extras", "sheet").origin,
          gear: hero.items.filter((/** @type {any} */ i) => i.type === "equipment").length,
        };
      };
      const changed = await bring(blocks.slice(1));
      const none = ours().length;
      const first = await bring(blocks);
      const made = look();
      await ours().find((/** @type {any} */ a) => a.type === "npc").update({ "system.stats.hitThreshold": 5 });
      const second = await bring(blocks);
      return { changed, none, first, made, second, after: look() };
    }, SITE);
    const made = { actors: 2, foe: ["Example Guard", 4, 9], hero: "Example Hero", charm: 2, ancestry: [["Ancestry (Reedfolk)", 3]], origin: "ancestry", gear: 1 };
    expect(got).toEqual({
      changed: { kept: 0, missed: 1 },
      none: 0,
      first: { kept: 0, missed: 0 },
      made,
      second: { kept: 1, missed: 0 },
      after: { ...made, foe: ["Example Guard", 5, 9] },
    });
  } finally {
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const book = `web-${id}`;
      for (const a of g.actors.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === book)) await a.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === book)) await f.delete();
      await g.settings.set("sots-extras", "books", Object.fromEntries(Object.entries(g.settings.get("sots-extras", "books")).filter(([k]) => k !== book)));
    }, SITE);
  }
});
