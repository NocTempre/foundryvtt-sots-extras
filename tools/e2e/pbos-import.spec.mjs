/**
 * Pillars Built on Sand imported from the user's own PDF (named by
 * SOTS_PDF_PBOS; skipped without it): five adventures side by side, with their
 * rewards, tables to roll on and maps with rooms, and blank foes for those the
 * core book prints; a second import changes nothing; and taken out, nothing of
 * it stays. It counts, and never names, what the book holds. Only in a world
 * without the book, and it leaves none.
 */
import fs from "node:fs";
import { chaseSays } from "./chase-board.mjs";
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { barePictures, cleanup, cluesTelling, importBook, lostPictures, placesTwice, takeOut } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const BOOK = { id: "pbos", label: "Pillars Built on Sand", file: process.env.SOTS_PDF_PBOS };
// local only: the pictures show the user's own book
const SHOTS = "aia-tmp/shots/pbos-import";
const LONG = 1_800_000;
const DRAWN = 60_000;
/** The scene with the most rooms, in the fourth adventure. */
const CHAPEL = 6;
const CHAPEL_ROOMS = 13;

/** What the import made, counted. */
const held = (/** @type {Page} */ gm) =>
  gm.evaluate(async (id) => {
    const { game: g } = /** @type {any} */ (globalThis);
    const own = (/** @type {any} */ d, /** @type {string} */ key) => d.getFlag("sots-extras", key);
    // as the screen reads them: which of two endings happens is worked out, not stored, until the GM picks
    const { beatsOf } = await import(new URL("/modules/sots-extras/scripts/adventure/beats.mjs", location.href).href);
    const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
    const of = (/** @type {any} */ list) => list.filter((/** @type {any} */ d) => own(d, "import")?.book === id);
    const actors = of(g.actors);
    const journals = of(g.journal);
    const adventures = journals.filter((/** @type {any} */ j) => own(j, "adventure")).sort((/** @type {any} */ a, /** @type {any} */ b) => own(a, "adventure").localeCompare(own(b, "adventure")));
    const packed = await Promise.all(g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${id}-`)).map((/** @type {any} */ p) => p.getIndex()));
    return {
      adventures: adventures.map((/** @type {any} */ j) => {
        const scenes = g.scenes.filter((/** @type {any} */ s) => own(s, "adventure")?.journal === j.id).sort((/** @type {any} */ a, /** @type {any} */ b) => own(a, "adventure").n - own(b, "adventure").n);
        const clues = g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === own(j, "adventure"));
        const beats = scenes.flatMap((/** @type {any} */ s) => beatsOf(own(s, "adventure")));
        const listed = new Set(beats.flatMap((/** @type {any} */ b) => b.clues));
        const rewards = own(j, "rewards")?.rows ?? [];
        const maps = scenes.map((/** @type {any} */ s) => beatsOf(own(s, "adventure")).filter((/** @type {any} */ b) => b.spot)).filter((/** @type {any} */ r) => r.length);
        return {
          scenes: scenes.length,
          clues: clues.length,
          tests: beats.flatMap((/** @type {any} */ b) => (b.asks ?? []).map((/** @type {any} */ a) => a.difficulty)),
          asks: beats.flatMap((/** @type {any} */ b) => (b.asks ?? []).map((/** @type {any} */ a) => a.kind)).sort(),
          // what points buy each hero, and against whom
          buys: beats.flatMap((/** @type {any} */ b) => (b.asks ?? []).filter((/** @type {any} */ a) => a.kind === "buy").map((/** @type {any} */ a) => [...a.keys, a.need, a.leaves, /** @type {any} */ (foundry).utils.fromUuidSync(a.against)?.getFlag("sots-extras", "import")?.id.endsWith("foe48")])),
          chases: beats.flatMap((/** @type {any} */ b) => (b.asks ?? []).filter((/** @type {any} */ a) => a.kind === "chase").map((/** @type {any} */ a) => ({ ...a.chase, people: a.chase.people.map((/** @type {any} */ p) => ({ ...p, from: p.who === "party" ? p.who : (/** @type {any} */ (foundry).utils.fromUuidSync(p.who)?.getFlag("sots-extras", "import")?.id ?? "") })) }))),
          endings: beats.filter((/** @type {any} */ b) => b.either).length,
          out: beats.filter((/** @type {any} */ b) => b.out).length,
          loose: clues.filter((/** @type {any} */ c) => !listed.has(c.system.key) || !c.system.text).length,
          rewards: rewards.length,
          empty: rewards.filter((/** @type {any} */ r) => !r.n).length,
          rooms: maps.map((/** @type {any} */ r) => r.length),
          nameless: maps.flat().filter((/** @type {any} */ r) => !r.title || !r.place).length,
          pictured: scenes.filter((/** @type {any} */ s) => own(s, "picture")?.src).length,
          triggered: scenes.filter((/** @type {any} */ s) => own(s, "adventure").starts).length,
          fights: of(g.combats).filter((/** @type {any} */ c) => scenes.some((/** @type {any} */ s) => s.id === c.scene?.id)).length,
          handouts: j.pages.filter((/** @type {any} */ p) => own(p, "handout")).length,
          links: j.pages.contents.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + Number(p.text.content?.match(/@UUID\[RollTable/gu)?.length ?? 0), 0),
          grids: j.pages.filter((/** @type {any} */ p) => p.text.content?.includes("<table>")).length,
          hidden: j.ownership.default === 0,
        };
      }),
      journals: journals.length,
      // the effect one of them buys, beside whatever else the rules values hold
      effects: getTable("effects").filter((r) => String(r.key).startsWith(`${id}-`)).map((r) => [Boolean(r.name), r.stat, r.n, r.lasts]),
      foes: actors.filter((/** @type {any} */ a) => !own(a, "npc") && !own(a, "standIn")).length,
      // of two shapes, each with a switch on its sheet
      shapes: actors.filter((/** @type {any} */ a) => Object.keys(own(a, "foe")?.forms ?? {}).length).length,
      bound: actors.map((/** @type {any} */ a) => own(a, "foe")?.ends).filter(Boolean).filter((/** @type {any} */ e) => e.name && e.hit && e.maneuver && !e.found).length,
      blank: actors.filter((/** @type {any} */ a) => own(a, "standIn")).length,
      people: actors.filter((/** @type {any} */ a) => own(a, "npc")).length,
      tables: of(g.tables).map((/** @type {any} */ x) => x.results.size),
      packed: packed.reduce((/** @type {number} */ n, /** @type {any} */ index) => n + Number(index.size), 0),
      ids: [...actors, ...journals, ...of(g.scenes), ...of(g.tables), ...of(g.combats), ...g.items.filter((/** @type {any} */ i) => String(i.system.book).startsWith(`${id}.`))].map((d) => d.uuid).sort(),
    };
  }, BOOK.id);

test("Pillars Built on Sand brings five adventures with their maps, tables and rewards, and leaves with nothing behind", { tag: ["@pbos.7.17", "@pbos.56.16", "@pbos.159.29", "@pbos.11.14", "@pbos.164.18", "@pbos.24.8", "@pbos.24.17", "@pbos.64.2", "@pbos.83.9", "@pbos.109.16", "@pbos.110.8", "@pbos.127.18", "@pbos.152.8", "@pbos.159.11", "@pbos.162.28", "@pbos.164.1", "@pbos.164.22", "@pbos.166.6", "@pbos.8.12", "@pbos.12.1", "@pbos.12.16", "@pbos.14.5", "@pbos.16.1", "@pbos.17.1", "@pbos.17.17", "@pbos.18.1", "@pbos.18.4", "@pbos.18.14", "@pbos.18.24", "@pbos.19.7", "@pbos.19.10", "@pbos.19.14", "@pbos.20.1", "@pbos.20.6", "@pbos.21.1", "@pbos.22.16", "@pbos.26.10", "@pbos.30.14", "@pbos.31.12", "@pbos.32.13", "@pbos.36.1", "@pbos.37.9", "@pbos.38.10", "@pbos.39.6", "@pbos.41.1", "@pbos.41.10", "@pbos.42.1", "@pbos.43.1", "@pbos.44.1", "@pbos.44.10.1", "@pbos.44.14", "@pbos.44.20", "@pbos.45.13", "@pbos.45.14", "@pbos.46.11", "@pbos.47.1", "@pbos.48.1", "@pbos.48.11", "@pbos.49.5", "@pbos.50.1", "@pbos.51.1", "@pbos.52.11", "@pbos.53.7", "@pbos.55.1", "@pbos.57.10", "@pbos.63.1.1", "@pbos.65.1", "@pbos.66.1", "@pbos.68.1", "@pbos.70.3", "@pbos.71.1", "@pbos.71.12", "@pbos.72.1", "@pbos.73.5", "@pbos.74.1", "@pbos.74.9", "@pbos.74.14", "@pbos.74.17", "@pbos.75.1", "@pbos.76.1", "@pbos.76.5", "@pbos.78.8", "@pbos.79.1", "@pbos.83.1", "@pbos.84.5", "@pbos.84.8", "@pbos.84.9", "@pbos.84.18", "@pbos.87.1", "@pbos.90.1", "@pbos.91.1", "@pbos.92.1", "@pbos.93.14", "@pbos.94.10", "@pbos.96.1", "@pbos.97.9", "@pbos.98.7", "@pbos.98.11", "@pbos.100.1", "@pbos.100.14", "@pbos.100.17", "@pbos.100.18", "@pbos.100.19", "@pbos.101.1", "@pbos.102.1", "@pbos.103.1", "@pbos.103.9", "@pbos.106.12", "@pbos.107.28", "@pbos.107.32", "@pbos.107.38", "@pbos.109.3", "@pbos.112.1", "@pbos.114.11", "@pbos.118.23", "@pbos.119.4", "@pbos.119.6", "@pbos.121.16", "@pbos.122.1", "@pbos.126.9", "@pbos.126.20", "@pbos.127.9", "@pbos.130.9", "@pbos.131.5", "@pbos.133.1", "@pbos.133.9", "@pbos.133.14", "@pbos.133.21", "@pbos.134.1", "@pbos.135.6", "@pbos.135.9", "@pbos.135.16", "@pbos.136.1", "@pbos.136.8", "@pbos.137.1", "@pbos.137.4", "@pbos.138.16", "@pbos.139.6", "@pbos.141.9", "@pbos.143.13", "@pbos.146.17", "@pbos.147.6", "@pbos.147.19", "@pbos.147.24", "@pbos.148.13", "@pbos.150.7", "@pbos.150.18", "@pbos.154.8", "@pbos.155.1", "@pbos.155.24", "@pbos.156.13", "@pbos.156.24", "@pbos.156.27", "@pbos.156.32", "@pbos.158.1", "@pbos.159.1", "@pbos.159.3", "@pbos.160.10", "@pbos.160.12", "@pbos.161.5", "@pbos.163.11", "@pbos.164.9", "@pbos.165.4", "@pbos.165.7", "@pbos.171.6", "@pbos.171.9", "@pbos.171.12", "@pbos.172.7", "@antagonist.adv-pbos-a.2", "@antagonist.adv-pbos-a.18", "@antagonist.adv-pbos-b.1", "@antagonist.adv-pbos-b.3"] }, async ({ gm, steps }) => {
  test.skip(!BOOK.file, "SOTS_PDF_PBOS names the user's own Pillars Built on Sand PDF");
  test.skip(await gm.evaluate((id) => /** @type {any} */ (globalThis).game.journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === id), BOOK.id), "the world holds the book: this takes it out");
  test.setTimeout(LONG);
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => Object.fromEntries(["stage", "art", "themeArt", "rules"].map((k) => [k, /** @type {any} */ (globalThis).game.settings.get("sots-extras", k)])));
  const core = await gm.evaluate(() => /** @type {any} */ (globalThis).game.packs.has("world.sots-core-foes"));
  try {
    await haveBook(gm, BOOK);
    const first = await held(gm);
    fs.writeFileSync(`${SHOTS}/held.json`, JSON.stringify({ ...first, ids: first.ids.length }, null, 2));
    const each = (/** @type {string} */ key) => first.adventures.map((/** @type {any} */ a) => a[key]);

    steps.step("every scene, clue, foe, map and reward is there", () => {
      expect(each("scenes")).toEqual([9, 14, 8, 8, 11]);
      expect(each("clues")).toEqual([32, 60, 33, 39, 45]);
      expect(each("rewards")).toEqual([19, 10, 11, 14, 1]);
      expect(each("rooms")).toEqual([[4, 3], [8], [12, 12], [8, 13], [10, 10]]);
      expect(each("asks")).toEqual([["each", "each", "each", "each"], ["chase", "points"], ["each", "sum"], ["each", "each", "each"], ["buy", "chase", "each", "each", "each", "each", "each"]]);
      expect([each("endings"), each("out"), first.bound]).toEqual([[0, 0, 0, 0, 1], [0, 0, 0, 0, 1], 7]);
      expect(each("triggered")).toEqual([0, 3, 0, 0, 0]);
      expect(each("links")).toEqual([0, 0, 0, 0, 4]);
      expect(each("grids")).toEqual([0, 1, 0, 0, 0]);
      expect(first.adventures.every((/** @type {any} */ a) => a.hidden && a.fights && a.handouts && a.pictured && !a.loose && !a.empty && !a.nameless)).toBe(true);
      expect([first.journals, Number(first.foes) + Number(first.blank), first.people, first.tables]).toEqual([6, 74, 13, [6, 6, 6, 6]]);
      expect([first.shapes, first.packed]).toEqual([4, 4]);
      // with the core book imported, those foes come filled in
      expect(first.blank).toBe(core ? 0 : 15);
    });

    steps.step("every picture is where the register says, and shows something", async () => {
      expect(await lostPictures(gm, BOOK.id)).toEqual([]);
      expect(await barePictures(gm, BOOK.id)).toEqual([]);
    });

    steps.step("a clue tells players nothing the book tells the GM, and a beat's tests have their numbers", async () => {
      expect(await cluesTelling(gm)).toEqual([]);
      expect(first.adventures[0].tests).toEqual([10, 4, 8, 4]);
      expect(each("buys")).toEqual([[], [], [], [], [["prophecy", 1, "pbos-effect1", true]]]);
      // what the page leaves out as every chase has it stays empty, for the rules of the world to fill
      expect(each("chases").map((/** @type {any[]} */ all) => all.map((x) => chaseSays(x)))).toEqual([[], [{
        rules: ["beat b 3", "fail all", "key all athletics", "diff all", "act all"],
        people: [["party", "b", ""], ["foe7", "a", ""]],
      }], [], [], [{
        rules: ["pool b", "foe b 1", "lead a 15", "key all malus", "diff all", "act all", "back a 10 7 1", "sail all"],
        people: [["foe59", "b", ""], ["party", "b", "aboard foe59"], ["foe60", "a", ""], ["foe1", "a", "aboard foe60 skull"]],
      }]]);
      expect(first.effects).toEqual([[true, "opensFoe", 2, "adventure"]]);
    });

    steps.step("no scene has a place twice", async () => {
      expect(await placesTwice(gm)).toEqual([]);
    });

    steps.step("a map's rooms stand on its picture", async () => {
      const scene = await gm.evaluate(async ([id, n]) => {
        const { game: g } = /** @type {any} */ (globalThis);
        const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === `${id}.adventure4`);
        await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal.id, mode: "map" });
        const chapel = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === journal.id && s.getFlag("sots-extras", "adventure").n === n);
        await chapel.view();
        return chapel.id;
      }, /** @type {const} */ ([BOOK.id, CHAPEL]));
      await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas?.ready && !(/** @type {any} */ (globalThis).canvas.loading) && /** @type {any} */ (globalThis).canvas.scene?.id === id, scene, { timeout: DRAWN });
      await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", String(CHAPEL));
      await expect(gm.locator(".sots-dashboard .sots-screen-map .sots-room-pin")).toHaveCount(CHAPEL_ROOMS);
      await gm.screenshot({ path: `${SHOTS}/chapel.png` });
    });

    steps.step("a second import makes nothing twice", async () => {
      await importBook(gm, BOOK);
      expect(await held(gm)).toEqual(first);
    });

    steps.step("the GM takes it out, and nothing of it stays", async () => {
      await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
      await takeOut(gm, BOOK.id);
      const left = await held(gm);
      expect([left.adventures.length, left.foes, left.blank, left.people, left.tables.length, left.ids.length]).toEqual([0, 0, 0, 0, 0, 0]);
    });
    await steps.play();
  } finally {
    await gm.evaluate(async (kept) => {
      for (const [k, v] of Object.entries(kept)) await /** @type {any} */ (globalThis).game.settings.set("sots-extras", k, v);
    }, was);
    // Foundry deletes no scene cleanly while it still draws one
    await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
    await cleanup(gm, BOOK.id);
  }
});
