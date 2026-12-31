/**
 * Brought to Light imported from the user's own PDF (named by SOTS_PDF_BTL;
 * skipped without it): four adventures side by side, each with its own scenes,
 * clues, fights and questions; a second import changes nothing; and taken out,
 * nothing of it stays but the heroes. It counts, and never names, what the
 * book holds. Only in a world without the book, and it leaves none.
 */
import fs from "node:fs";
import { chaseSays } from "./chase-board.mjs";
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { addPdf, barePictures, cleanup, cluesTelling, importBook, lookAt, lostPictures, openImporter, shutImporter } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const BOOK = { id: "btl", label: "Brought to Light", file: process.env.SOTS_PDF_BTL };
// local only: the pictures show the user's own book
const SHOTS = "aia-tmp/shots/btl-import";

/** What the import made, counted. */
const held = (/** @type {Page} */ gm) =>
  gm.evaluate(async (id) => {
    const { tableAsks } = await import(new URL("/modules/sots-extras/scripts/adventure/question.mjs", location.href).href);
    const { peopleIn } = await import(new URL("/modules/sots-extras/scripts/adventure/who.mjs", location.href).href);
    const { opensSorcery } = await import(new URL("/modules/sots-extras/scripts/rules/sorcery-track.mjs", location.href).href);
    const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
    const g = /** @type {any} */ (game);
    const ours = (/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === id;
    const flag = (/** @type {any} */ s) => s.getFlag("sots-extras", "adventure");
    const actors = g.actors.filter(ours);
    const heroes = actors.filter((/** @type {any} */ a) => a.type === "pc");
    const stored = await g.packs.get(`world.sots-${id}-heroes`)?.getDocuments() ?? [];
    const gear = await Promise.all(g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${id}-`) && p.documentName === "Item").map((/** @type {any} */ p) => p.getDocuments()));
    const adventures = g.journal.filter((/** @type {any} */ j) => ours(j) && flag(j)).sort((/** @type {any} */ a, /** @type {any} */ b) => String(flag(a)).localeCompare(String(flag(b)))).map((/** @type {any} */ j) => {
      const scenes = g.scenes.filter((/** @type {any} */ s) => flag(s)?.journal === j.id).sort((/** @type {any} */ a, /** @type {any} */ b) => flag(a).n - flag(b).n);
      const clues = g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === flag(j));
      const listed = new Set(scenes.flatMap((/** @type {any} */ s) => Object.values(flag(s).sections ?? {}).flatMap((/** @type {any} */ x) => x.clues)));
      return {
        adrift: scenes.filter((/** @type {any} */ s) => ![...(flag(s).ins ?? []), ...(flag(s).outs ?? [])].length).length,
        scenes: scenes.map((/** @type {any} */ s) => flag(s).n),
        clues: clues.length,
        // each clue stands in a beat, says something, and someone finds it
        loose: clues.filter((/** @type {any} */ c) => !listed.has(c.system.key) || !c.system.text || (!c.system.general && ![...c.system.abilities, ...c.system.allegiances, ...(c.system.unlinked ?? [])].length)).map((/** @type {any} */ c) => c.system.key),
        unlinked: clues.filter((/** @type {any} */ c) => [...(c.system.unlinked ?? [])].length).length,
        meant: clues.filter((/** @type {any} */ c) => [...(c.system.meant ?? [])].length).length,
        strangers: clues.flatMap((/** @type {any} */ c) => [...(c.system.meant ?? [])]).filter((/** @type {string} */ x) => !stored.some((/** @type {any} */ h) => h.id === x)).length,
        costs: clues.filter((/** @type {any} */ c) => [c.system.costs?.health, c.system.costs?.morale].some(Boolean)).length,
        asks: scenes.filter((/** @type {any} */ s) => tableAsks(s).length).map((/** @type {any} */ s) => flag(s).n),
        // what its beats ask of the heroes, and what a failure does
        tests: scenes.flatMap((/** @type {any} */ s) => Object.values(flag(s).sections ?? {}).flatMap((/** @type {any} */ x) => (x.asks ?? []).filter((/** @type {any} */ a) => a.kind !== "chase").map((/** @type {any} */ a) => [a.kind, ...a.keys, a.difficulty, a.damage, a.leaves]))),
        chases: scenes.flatMap((/** @type {any} */ s) => Object.values(flag(s).sections ?? {}).flatMap((/** @type {any} */ x) => (x.asks ?? []).filter((/** @type {any} */ a) => a.kind === "chase").map((/** @type {any} */ a) => ({ ...a.chase, people: a.chase.people.map((/** @type {any} */ p) => ({ ...p, from: p.who === "party" ? p.who : (/** @type {any} */ (foundry).utils.fromUuidSync(p.who)?.getFlag("sots-extras", "import")?.id ?? "") })) })))),
        // who stands in each scene: the book's people, and how many of its foes
        cast: scenes.flatMap((/** @type {any} */ s) => peopleIn(s).filter((/** @type {any} */ x) => x.actor.getFlag("sots-extras", "npc"))).length,
        foes: scenes.map((/** @type {any} */ s) => peopleIn(s).filter((/** @type {any} */ x) => !x.actor.getFlag("sots-extras", "npc")).length),
        shown: scenes.flatMap((/** @type {any} */ s) => peopleIn(s, false)).length,
        twice: scenes.flatMap((/** @type {any} */ s) => peopleIn(s).filter((/** @type {any} */ x) => x.tokens.length > 1)).length,
        most: Math.max(...scenes.flatMap((/** @type {any} */ s) => peopleIn(s).map((/** @type {any} */ x) => x.many))),
        // one the system knows no kind of, or whose fighters have another, is not run
        fights: g.combats.filter((/** @type {any} */ c) => ours(c) && flag(g.scenes.get(c.scene?.id))?.journal === j.id && c.type !== "base" && c.combatants.every((/** @type {any} */ x) => x.type === c.type)).length,
        handouts: j.pages.filter((/** @type {any} */ p) => p.getFlag("sots-extras", "handout")).length,
        hidden: j.ownership.default === 0,
      };
    });
    return {
      adventures,
      // the effect one of them leaves, beside whatever else the rules values hold
      effects: getTable("effects").filter((r) => String(r.key).startsWith(`${id}-`)).map((r) => [r.key, Boolean(r.name), r.stat, r.n, r.lasts]),
      foes: actors.filter((/** @type {any} */ a) => a.type === "npc" && !a.getFlag("sots-extras", "npc")).length,
      // named here, printed in the core book; and one with a second shape
      blank: actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "standIn")).length,
      shapes: actors.filter((/** @type {any} */ a) => Object.keys(a.getFlag("sots-extras", "foe")?.forms ?? {}).length).length,
      // no Threshold: nobody has filled it in
      bare: actors.filter((/** @type {any} */ a) => a.type === "npc" && !a.getFlag("sots-extras", "npc") && !a.system.stats.hitThreshold).length,
      people: actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "npc")).length,
      heroes: heroes.length,
      stored: stored.length,
      pictured: heroes.filter((/** @type {any} */ a) => a.img.includes(`${id}-art`)).length,
      // a hero whose sheet prints another ability in Corruption's place
      sorcery: heroes.flatMap((/** @type {any} */ a) => a.items.filter((/** @type {any} */ i) => i.getFlag("sots-extras", "imported") === "sorcery").map((/** @type {any} */ i) => [Boolean(i.name) && i.name !== "Corruption", i.system.rating, opensSorcery(i), a.items.getName("Corruption").system.rating])),
      // hits a foe's own Armor and Grit turn back on whoever dealt them
      turners: actors.filter((/** @type {any} */ a) => a.items.some((/** @type {any} */ i) => ["turnsArmor", "turnsGrit"].every((stat) => Object.values(i.system.does ?? {}).some((/** @type {any} */ d) => d.stat === stat)))).length,
      gear: gear.flat().filter((/** @type {any} */ i) => i.type === "equipment").length,
      ids: [...actors, ...g.items, ...g.scenes, ...g.combats, ...g.journal].map((/** @type {any} */ d) => d.uuid).sort(),
    };
  }, BOOK.id);

test("Brought to Light brings four adventures, each on its own, and leaves with nothing behind", { tag: ["@btl.5.1", "@btl.6.8", "@btl.7.1", "@btl.8.2", "@btl.8.5", "@btl.8.12", "@btl.8.14", "@btl.9.1", "@btl.10.6", "@btl.11.1", "@btl.12.1", "@btl.12.11", "@btl.12.15", "@btl.13.1", "@btl.16.1", "@btl.16.11", "@btl.16.18", "@btl.16.25", "@btl.16.27", "@btl.16.28", "@btl.17.7", "@btl.17.25", "@btl.19.1", "@btl.20.14", "@btl.21.6", "@btl.21.16", "@btl.22.1", "@btl.22.13", "@btl.23.1", "@btl.29.1", "@btl.33.6", "@btl.33.12", "@btl.33.19", "@btl.35.6", "@btl.36.1", "@btl.39.1", "@btl.42.1", "@btl.44.1", "@btl.45.1", "@btl.51.1", "@btl.55.16", "@btl.56.6", "@btl.56.14", "@btl.58.1", "@btl.60.9", "@btl.61.1", "@btl.62.4", "@btl.63.1", "@btl.64.4", "@btl.64.5", "@btl.64.14", "@btl.66.5", "@btl.67.1", "@btl.70.1", "@btl.70.11", "@btl.70.20", "@btl.70.29", "@btl.71.4", "@btl.72.12", "@btl.73.11", "@btl.73.18", "@btl.73.24", "@btl.74.1", "@btl.74.4", "@btl.74.9", "@btl.75.1", "@btl.76.1", "@btl.77.1", "@btl.83.1", "@btl.87.2", "@btl.87.4.1", "@btl.87.11", "@btl.87.29", "@btl.88.6", "@btl.89.6", "@btl.90.6", "@btl.90.14", "@btl.92.1", "@btl.96.1", "@btl.96.13", "@btl.96.19", "@btl.96.22", "@btl.97.1", "@btl.98.1", "@btl.98.9", "@btl.98.17", "@btl.100.1", "@btl.100.10", "@btl.100.12", "@btl.100.20", "@btl.102.1"] }, async ({ gm, steps }) => {
  test.skip(!BOOK.file, "SOTS_PDF_BTL names the user's own Brought to Light PDF");
  test.skip(await gm.evaluate((id) => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === id), BOOK.id), "the world holds the book: this takes it out");
  test.setTimeout(1_800_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => Object.fromEntries(["stage", "art", "themeArt", "rules"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])));
  const core = await gm.evaluate(() => /** @type {any} */ (game).packs.has("world.sots-core-foes"));
  try {
    // each adventure's title scene stands under it, and a title typed over is what all of its adventure is called
    const app = await openImporter(gm);
    await addPdf(app, BOOK);
    await lookAt(app, BOOK.id);
    const own = app.locator(".sots-importer-group", { hasText: "Adventure" }).locator("xpath=following-sibling::li[position() <= 4]").locator(".sots-importer-label");
    await expect(own).toHaveCount(4);
    const title = String(await own.nth(0).textContent()).trim();
    await expect(own.nth(1)).toContainText(title);
    await own.nth(1).click();
    const box = app.locator(".sots-importer-lands [data-reading=title]");
    await box.fill("Typed over");
    await box.press("Tab");
    await expect(own).toContainText(["Typed over", "Typed over", "Typed over", "Typed over"]);
    await box.fill("");
    await box.press("Tab");
    await expect(own.nth(0)).toHaveText(title);
    await shutImporter(gm);

    await haveBook(gm, BOOK);
    const first = await held(gm);
    fs.writeFileSync(`${SHOTS}/held.json`, JSON.stringify({ ...first, ids: first.ids.length }, null, 2));

    steps.step("every scene, clue, foe and hero is there, and no clue tells players what is the GM's", async () => {
      expect(first.adventures.map((/** @type {any} */ a) => a.scenes)).toEqual([[0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [0, 1, 2, 3, 4, 5, 6]]);
      expect(first.adventures.map((/** @type {any} */ a) => a.clues)).toEqual([24, 39, 55, 28]);
      expect(first.adventures.map((/** @type {any} */ a) => a.loose)).toEqual([[], [], [], []]);
      expect(await cluesTelling(gm)).toEqual([]);
      expect(first.adventures.every((/** @type {any} */ a) => a.hidden && !a.adrift)).toBe(true);
      expect([first.foes, first.people, first.heroes, first.pictured, first.gear, first.turners]).toEqual([30, 4, 24, 24, 2, 2]);
      expect([first.shapes, first.sorcery]).toEqual([1, [[true, 3, true, 0]]]);
      // with the core book imported, the foe only it prints comes filled in
      expect([first.blank, first.bare]).toEqual(core ? [0, 0] : [1, 1]);
    });

    steps.step("clues meant for a hero, their costs, and the scenes that ask the table something", () => {
      expect(first.adventures.map((/** @type {any} */ a) => [a.meant, a.strangers, a.costs])).toEqual([[0, 0, 0], [0, 0, 1], [0, 0, 0], [24, 0, 1]]);
      expect(first.adventures.map((/** @type {any} */ a) => a.asks)).toEqual([[0, 1, 2], [0, 2], [0, 2], [0, 1]]);
    });

    steps.step("a ward to blunder into and to disarm, and a fear that leaves its effect", () => {
      expect(first.adventures.map((/** @type {any} */ a) => a.tests)).toEqual([[], [["each", "health", 4, "8", ""], ["sum", "burglary", 8, "", ""]], [], [["each", "morale", 4, "4", "btl-effect1"]]]);
      // the chase the first begins with: each side tests with its own, and what else is done raises that action
      expect(first.adventures.map((/** @type {any} */ a) => a.chases.map((/** @type {any} */ x) => chaseSays(x)))).toEqual([[{
        rules: ["fail all", "key b malus", "key a athletics", "diff all 4", "act all 2 act", "bolt a"],
        people: [["foe2", "b", ""], ["foe2", "b", ""], ["foe2", "b", ""], ["party", "a", "bolt"]],
      }], [], [], []]);
      expect(first.effects).toEqual([["btl-effect1", true, "moreMorale", 2, "scene"]]);
    });

    steps.step("everyone stands in their scene, one card each, and the players see none of them yet", () => {
      expect(first.adventures.map((/** @type {any} */ a) => a.cast)).toEqual([0, 0, 4, 0]);
      expect(first.adventures.map((/** @type {any} */ a) => a.foes)).toEqual([[0, 1, 0, 3, 0, 4, 2], [0, 0, 0, 0, 2], [0, 0, 0, 0, 0, 2, 0, 0, 3, 4, 0], [0, 0, 0, 2, 0, 2, 2]]);
      expect(first.adventures.map((/** @type {any} */ a) => [a.shown, a.twice])).toEqual([[0, 0], [0, 0], [0, 0], [0, 0]]);
      expect(first.adventures[0].most).toBe(24);
    });

    steps.step("every picture is where the register says, and shows something", async () => {
      expect(await lostPictures(gm, BOOK.id)).toEqual([]);
      expect(await barePictures(gm, BOOK.id)).toEqual([]);
    });

    steps.step("the foe with a second shape turns to it and back", async () => {
      const at = await gm.evaluate(async (id) => {
        const { formsOf, turnTo } = await import(new URL("/modules/sots-extras/scripts/rules/foe-forms.mjs", location.href).href);
        const foe = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === id && formsOf(a).length);
        const now = () => ({ health: foe.system.resources.health.max, morale: foe.system.resources.morale.max, specials: foe.items.filter((/** @type {any} */ i) => i.system.kind === "special").length });
        const seen = [now()];
        await turnTo(foe);
        seen.push(now());
        await turnTo(foe);
        return { uuid: foe.uuid, named: formsOf(foe).every((/** @type {any} */ f) => f.name), seen: [...seen, now()] };
      }, BOOK.id);
      const [whole, turned, back] = at.seen;
      expect([at.named, back]).toEqual([true, whole]);
      expect([turned.health < whole.health, turned.morale < whole.morale, Number(turned.specials) - Number(whole.specials)]).toEqual([true, true, 2]);
      const open = (/** @type {boolean} */ on) => gm.evaluate(async ([uuid, show]) => {
        const { sheet: own } = /** @type {any} */ (await /** @type {any} */ (foundry).utils.fromUuid(uuid));
        await (show ? own.render({ force: true }) : own.close());
      }, /** @type {const} */ ([at.uuid, on]));
      await open(true);
      const sheet = gm.locator(`[id*="${at.uuid.split(".").pop()}"]`).first();
      await expect(sheet).toBeVisible();
      await sheet.screenshot({ path: `${SHOTS}/two-shapes.png` });
      await open(false);
    });

    steps.step("each adventure runs on the scene screen", async () => {
      for (const n of [0, 1, 2, 3]) {
        const scene = await gm.evaluate(async ([id, at]) => {
          const g = /** @type {any} */ (game);
          const journal = g.journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === id && j.getFlag("sots-extras", "adventure")).sort((/** @type {any} */ a, /** @type {any} */ b) => String(a.getFlag("sots-extras", "adventure")).localeCompare(String(b.getFlag("sots-extras", "adventure"))))[at];
          await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal.id });
          const second = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === journal.id && s.getFlag("sots-extras", "adventure").n === 2);
          await second.view();
          return second.id;
        }, /** @type {const} */ ([BOOK.id, n]));
        await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas?.ready && !(globalThis).canvas.loading && /** @type {any} */ (globalThis).canvas.scene?.id === id, scene, { timeout: 60_000 });
        await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", "2");
        await gm.screenshot({ path: `${SHOTS}/adventure-${n + 1}.png` });
      }
    });

    steps.step("a clue meant for a ready-made hero is for whoever was dragged in from it, and the clue names them once", async () => {
      expect(first.stored).toBe(24);
      const meant = await gm.evaluate(async () => {
        const { clueOf } = await import(new URL("/modules/sots-extras/scripts/adventure/clue.mjs", location.href).href);
        const g = /** @type {any} */ (game);
        return g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book.startsWith("btl") && i.system.meant.length).map((/** @type {any} */ i) => [clueOf(i).meant.length, clueOf(i).meant.every((/** @type {string} */ x) => g.actors.has(x))]);
      });
      expect(meant).toHaveLength(24);
      expect(meant.every((/** @type {any[]} */ [n, here]) => n > 0 && here)).toBe(true);
    });

    steps.step("a second import makes nothing twice", async () => {
      await importBook(gm, BOOK);
      expect(await held(gm)).toEqual(first);
    });

    steps.step("the GM takes it out, and only the heroes stay", async () => {
      await gm.evaluate(async () => {
        const { ImporterApp } = await import(new URL("/modules/sots-extras/scripts/importer/importer.mjs", location.href).href);
        await new ImporterApp().render({ force: true });
      });
      const app = gm.locator("#sots-extras-importer");
      await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
      await app.locator("[data-action=takeOut][data-source=btl]").click();
      const list = gm.locator(".sots-take-out");
      await expect(list.locator("[data-line]").first()).toBeVisible();
      await gm.screenshot({ path: `${SHOTS}/take-out.png` });
      await list.locator("button[data-action=ok]").click();
      await expect(app.locator("[data-action=takeOut][data-source=btl]")).toHaveCount(0, { timeout: 120_000 });
      const left = await held(gm);
      expect([left.adventures.length, left.foes, left.people, left.gear, left.heroes, left.stored]).toEqual([0, 0, 0, 0, 24, 0]);
      await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
    });
    await steps.play();
  } finally {
    await gm.evaluate(async (kept) => {
      for (const [k, v] of Object.entries(kept)) await /** @type {any} */ (game).settings.set("sots-extras", k, v);
    }, was);
    // Foundry deletes no scene cleanly while it still draws one
    await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
    await cleanup(gm, BOOK.id);
  }
});
