/**
 * The importer against the user's own Losing Face PDF, named by SOTS_PDF_LF
 * (skipped without it): the window names the book, imports its foes onto foe
 * sheets, its pregens onto hero sheets and its Allegiances into their compendium in a folder of the book's name with every field the register names
 * found, and a second import updates the same actors in place, both from the
 * PDF saved on the server. What it made is deleted
 * after; the PDF on the server stays, as Foundry offers no delete.
 */
import fs from "node:fs";
import { each, expect, penOn, test, toTab } from "./fixtures.mjs";
import { dragHeroes, cluesTelling, importTicked, lookAt, runs } from "./lf.mjs";

/** The rows of the importer's shelf: four books and four maps. */
const SHELF = 8;
const pdf = process.env.SOTS_PDF_LF;

/** @param {import("@playwright/test").Page} gm */
const cleanup = (gm) =>
  gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf")) await a.delete();
    // the adventure's Scenes and Clue items
    for (const s of g.scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf")) await s.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === "lf")) await i.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === "lf")) await f.delete();
    await g.packs.get("world.sots-lf-allegiances")?.deleteCompendium();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf")) await j.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => x.type === "JournalEntry" && x.getFlag("sots-extras", "book") === "lf")) await f.delete();
  });

test("Losing Face is named, and its foes and pregens land on their sheets; a second import updates them", { tag: ["@lf.31.1"] }, async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  await cleanup(gm);
  // the art an import sets, put back afterwards
  const art = await gm.evaluate(() => ({ sheet: /** @type {any} */ (game).settings.get("sots-extras", "art"), theme: /** @type {any} */ (game).settings.get("sots-extras", "themeArt"), rules: /** @type {any} */ (game).settings.get("sots-extras", "rules") }));
  try {
    // the GM opens it from the foot of the Compendium sidebar
    await gm.locator("#sidebar [data-tab=compendium], #sidebar-tabs [data-tab=compendium]").first().click();
    await gm.locator(".sots-importer-open").click();
    const app = gm.locator("#sots-extras-importer");
    // what an unchecked entry must leave as it is
    const held = () =>
      gm.evaluate(() => {
        const g = /** @type {any} */ (game);
        const j = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf" && x.getFlag("sots-extras", "adventure"));
        const scenes = /** @type {any[]} */ (/** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(j) ?? []);
        return {
          handouts: j?.pages.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "handout")).map((/** @type {any} */ x) => x.src).sort() ?? [],
          lines: scenes.flatMap((x) => (x.readaloud ?? []).map((/** @type {any} */ l) => l.text)),
          cast: scenes.flatMap((x) => x.cast ?? []).sort((x, y) => (x < y ? -1 : Number(x > y))),
        };
      });
    /** @type {Awaited<ReturnType<typeof held>>|null} */
    let first = null;
    // the server's book folder may hold the PDF from an earlier run: Foundry offers no delete
    const saved = await gm.evaluate(() => /** @type {any} */ (foundry).applications.apps.FilePicker.implementation.browse("data", "sots-extras-books").then((/** @type {any} */ r) => r.files.filter((/** @type {string} */ p) => p.endsWith(".pdf")), () => /** @type {string[]} */ ([])));
    // every book stands on the shelf, and each whose PDF is nowhere says where to buy it
    await expect(app.locator(".sots-importer-book")).toHaveCount(SHELF);
    await expect(app.locator(".sots-importer-book .sots-importer-buy")).toHaveText(Array.from({ length: SHELF - saved.length }, () => "Buy here"));
    if (saved.length < SHELF) for (const a of await each(app.locator(".sots-importer-book .sots-importer-buy"))) expect(await a.getAttribute("href")).toMatch(/^https:\/\/pelgranepress\.com\//u);
    await gm.screenshot({ path: "aia-tmp/shots/importer-shelf.png" });
    const lf = app.locator(".sots-importer-book[data-book=lf]");
    // the PDF added is named, and goes on the server; the second time, nothing is picked
    await app.locator("input[type=file]").setInputFiles(String(pdf));
    await expect(app.locator(".sots-importer-status")).toHaveText("Losing Face is on the server.", { timeout: 180_000 });
    await expect(lf.locator(".sots-importer-held")).toHaveText("PDF on the server");
    for (const round of [1, 2]) {
      await lookAt(app, "lf");
      await expect(app.locator(".sots-importer-item.is-low"), `round ${round}: every entry reads in full`).toHaveCount(0);
      // a picture says whose it is
      const labels = await app.locator(".sots-importer-item .sots-importer-label").allTextContents();
      const [figures, others] = [labels.filter((x) => /^\s*Portrait\b/u.test(x)), new Set(labels.map((x) => x.trim()))];
      expect(figures.length).toBeGreaterThan(0);
      expect(figures.filter((x) => !others.has(x.replace(/^\s*Portrait: /u, "").trim())), `round ${round}: whose figure each is`).toEqual([]);
      // a foe shows against its page, the part read boxed
      await app.locator(".sots-importer-group", { hasText: "Foes" }).locator("xpath=following-sibling::li[1]").locator("[data-action=select]").click();
      await expect(app.locator(".sots-importer-sheet img")).toBeVisible();
      await expect(app.locator(".sots-importer-box")).toBeVisible();
      if (round === 1) await gm.screenshot({ path: "aia-tmp/shots/session/importer-review.png" });
      if (round === 1) {
        // a reading typed over says what the page has; a blank one goes back to it
        const name = app.locator(".sots-importer-lands [data-reading=name]");
        const read = await name.inputValue();
        await name.fill("Typed over");
        await name.press("Tab");
        await expect(app.locator(".sots-importer-reading", { has: gm.locator("[data-reading=name]") }).locator("small")).toContainText("the book reads:");
        await gm.screenshot({ path: "aia-tmp/shots/session/importer-reading.png" });
        await name.fill("");
        await name.press("Tab");
        await expect(name).toHaveValue(read);
      }
      if (round === 2) {
        // a handout, the read-aloud and a person left unticked: the count drops by three
        const all = await app.locator(".sots-importer-item").count();
        await expect(app.locator(".sots-importer-tally")).toHaveText(`${all} of ${all} ticked`);
        await app.locator(".sots-importer-item", { hasText: /^\s*Handout\b/u }).first().locator("[data-action=toggle]").click();
        const people = app.locator(".sots-importer-group", { hasText: "People" }).locator("xpath=following-sibling::li");
        await people.nth(0).locator("[data-action=toggle]").click();
        await app.locator(".sots-importer-item", { hasText: "Read aloud" }).first().locator("[data-action=toggle]").click();
        await expect(app.locator(".sots-importer-tally")).toHaveText(`${all - 3} of ${all} ticked`);
      }
      await importTicked(app);
      await expect(app.locator(".sots-importer-out"), `round ${round}: every field found`).toHaveCount(0);
      if (round === 1) {
        // the ready-made heroes wait in a compendium only the GM sees, whole, and the GM drags them in
        const stored = await gm.evaluate(async () => {
          const pack = /** @type {any} */ (game).packs.get("world.sots-lf-heroes");
          const docs = await pack.getDocuments();
          return { world: /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf").length, count: docs.length, players: pack.ownership.PLAYER, twice: docs.filter((/** @type {any} */ a) => {
            const keys = a.items.map((/** @type {any} */ i) => i.getFlag("sots-extras", "key")).filter(Boolean);
            return new Set(keys).size !== keys.length;
          }).length, blank: docs.filter((/** @type {any} */ a) => !a.items.some((/** @type {any} */ i) => i.type === "generalAbility" && i.system.rating > 0 && i.system.pool === i.system.rating)).length };
        });
        expect(stored).toEqual({ world: 0, count: 6, players: "NONE", twice: 0, blank: 0 });
        await dragHeroes(gm, "lf");
      }
      if (round === 1) first = await held();
      else expect(await held(), "unchecked entries keep what the world had").toEqual(first);
      if (round === 2) {
        // only what was changed by hand is listed, and the book's word is a click away
        const own = app.locator(".sots-importer-own[data-kept]");
        await gm.screenshot({ path: "aia-tmp/shots/session/importer-kept.png" });
        await expect(own).toHaveCount(1);
        await expect(own).toContainText("Changed by hand");
        const tagline = () => gm.evaluate((id) => /** @type {any} */ (foundry).utils.fromUuidSync(String(id).split("|")[0]).getFlag("sots-extras", "foe").tagline, keptId);
        const keptId = await own.getAttribute("data-kept");
        // the book's word for all of them, and the table's back
        await app.locator("[data-action=swapAll]").click();
        await expect(app.locator("[data-action=swapAll]")).toHaveText("Put mine back for all 1");
        expect(await tagline()).not.toBe("Changed by hand");
        await app.locator("[data-action=swapAll]").click();
        await expect(app.locator("[data-action=swapAll]")).toHaveText("Use the book's for all 1");
        expect(await tagline()).toBe("Changed by hand");
        await own.locator("[data-action=swap]").click();
        await expect(own).toContainText("(now used)");
      }
      await app.locator("[data-action=tab][data-tab=books]").click();
      await expect(lf.locator(".sots-importer-when")).toBeVisible();
      // the book's cover, not a chapter's banner
      await expect(lf.locator(".sots-importer-spine img")).toHaveAttribute("src", /lf-art1\.webp$/u);
      if (round === 1) await gm.screenshot({ path: "aia-tmp/shots/session/importer.png" });
      if (round === 1) {
        // play spends a point before the second import, which must keep it spent
        await gm.evaluate(async () => {
          const hero = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
          const item = hero.items.find((/** @type {any} */ i) => i.type === "generalAbility" && i.system.rating > 1);
          await item.update({ "system.pool": item.system.rating - 1 });
          await hero.setFlag("sots-extras", "spentProbe", item.id);
          // and the GM changes a foe by hand
          await /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.type === "npc" && a.getFlag("sots-extras", "import")?.book === "lf" && a.getFlag("sots-extras", "foe")?.tagline).update({ "flags.sots-extras.foe.tagline": "Changed by hand" });
        });
      }
    }
    const kept = await gm.evaluate(() => {
      const hero = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.getFlag("sots-extras", "spentProbe"));
      const item = hero.items.get(hero.getFlag("sots-extras", "spentProbe"));
      return item.system.pool === item.system.rating - 1;
    });
    expect(kept, "a second import keeps points spent in play").toBe(true);
    // the book's rules values come back out
    const said = () => gm.evaluate(() => {
      const r = /** @type {any} */ (game).settings.get("sots-extras", "rules");
      return { crit: r.critMargin ?? null, kept: Object.keys(/** @type {any} */ (game).settings.get("sots-extras", "rulesBooks")).includes("lf") };
    });
    const full = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return { rules: g.settings.get("sots-extras", "rules"), books: g.settings.get("sots-extras", "rulesBooks") };
    });
    expect((await said()).crit).not.toBeNull();
    const out = app.locator(".sots-importer-book", { hasText: "Losing Face" }).locator("[data-action=takeOut]");
    await gm.screenshot({ path: "aia-tmp/shots/importer-take-out.png" });
    await out.click();
    // everything it brought stays for the rest of this spec: only the rules values go, by hand
    const taking = gm.locator(".sots-take-out");
    await expect(taking.locator("[data-line=rules]")).toBeVisible();
    for (const line of await each(taking.locator("[data-line] summary"))) await line.click();
    await gm.screenshot({ path: "aia-tmp/shots/importer-take-out-list.png" });
    await taking.locator("button[data-action=cancel]").click();
    await expect(taking).toHaveCount(0);
    expect((await said()).kept, "nothing goes until it is pressed").toBe(true);
    await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href)).setBookRules("lf", null));
    await expect.poll(async () => (await said()).kept).toBe(false);
    // a value another book gave the world too stays
    expect((await said()).crit).toBe(art.rules.critMargin ?? null);
    await gm.evaluate(async (/** @type {any} */ was) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", was.rules);
      await g.settings.set("sots-extras", "rulesBooks", was.books);
    }, full);
    const foes = await gm.evaluate(() =>
      /** @type {any} */ (game).actors
        .filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === "lf" && !a.getFlag("sots-extras", "npc"))
        .map((/** @type {any} */ a) => ({ type: a.type, folder: a.folder?.name, stats: [a.system.stats.hitThreshold, a.system.resources.health.max, a.system.stats.moraleThreshold, a.system.resources.morale.max], foe: a.getFlag("sots-extras", "foe") ?? {}, img: String(a.img), specials: a.items.filter((/** @type {any} */ i) => i.type === "sots-extras.ability" && i.system.kind === "special").map((/** @type {any} */ i) => ({ name: i.name, cost: i.system.cost, pool: i.system.pool, source: /** @type {any} */ (foundry).utils.fromUuidSync(i.getFlag("sots-extras", "source"))?.name ?? "" })) })),
    );
    // values the spec checks are the shape, not the book's numbers: they are the user's to read
    expect(foes.filter((/** @type {any} */ f) => f.type === "npc")).toHaveLength(6);
    expect(foes.filter((/** @type {any} */ f) => f.type === "pc")).toHaveLength(6);
    // each ready-made hero keeps the Investigative ranks it came with, and the page says how many players it is made for
    expect(await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const heroes = g.actors.filter((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
      return heroes.every((/** @type {any} */ a) => a.getFlag("sots-extras", "sheet").printed === a.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility").reduce((/** @type {number} */ n, /** @type {any} */ i) => n + i.system.rating, 0) && a.getFlag("sots-extras", "sheet").printed > 0);
    })).toBe(true);
    expect(await gm.evaluate(async () => Number((await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href)).rulesValues().readyPlayers))).toBeGreaterThan(1);
    for (const foe of foes) {
      if (foe.type !== "npc") continue;
      expect(foe.folder).toBe("Losing Face");
      expect(foe.stats.every((/** @type {unknown} */ n) => Number.isInteger(n))).toBe(true);
      // every foe has a pool its specials cost, and Refresh tokens to give
      expect(foe.foe.pools?.[0]?.max).toBeGreaterThan(0);
      expect(foe.foe.refresh).toBeGreaterThan(0);
    }
    // a foe the book draws stands in its own figure, and a foe's tagline sits under its name
    const npcs = foes.filter((/** @type {any} */ f) => f.type === "npc");
    expect(npcs.filter((/** @type {any} */ f) => f.img.includes("/sots-extras/lf-art"))).toHaveLength(2);
    expect(npcs.filter((/** @type {any} */ f) => f.foe.tagline)).toHaveLength(5);
    // the book has built it: its sheet starts locked
    expect(npcs.every((/** @type {any} */ f) => f.foe.locked === true)).toBe(true);
    // a named foe's tokens are linked to the sheet; a sort the GM places several of keeps them apart
    expect(await gm.evaluate(() => [true, false].map((named) => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.type === "npc" && a.getFlag("sots-extras", "import")?.book === "lf" && !a.getFlag("sots-extras", "npc") && a.prototypeToken.actorLink === named).length))).toEqual([3, 3]);
    expect(await gm.evaluate(() => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === "lf" && a.getFlag("sots-extras", "npc")).every((/** @type {any} */ a) => a.prototypeToken.actorLink))).toBe(true);
    // half the foes list specials as items linked to the book's definitions, a costed one paid from the foe's imported pool
    const costed = npcs.filter((/** @type {any} */ f) => f.specials.some((/** @type {any} */ s) => s.cost > 0));
    expect(costed).toHaveLength(3);
    for (const f of costed) expect(f.specials.filter((/** @type {any} */ s) => s.cost > 0).every((/** @type {any} */ s) => s.pool === f.foe.pools[0].id && s.name && s.source === s.name)).toBe(true);
    expect(npcs.every((/** @type {any} */ f) => f.foe.abilities === undefined)).toBe(true);
    // the people the book names without stats are plain NPCs in their scene's cast, with the prose that brings them in;
    // the line read aloud is kept with who says it, and a picture's own text goes with it
    const people = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const list = g.actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "npc"));
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") && j.getFlag("sots-extras", "import")?.book === "lf");
      const first = /** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(journal).find((/** @type {any} */ x) => x.n === 1);
      const handout = journal.pages.find((/** @type {any} */ p) => p.type === "image" && p.image?.caption);
      return {
        uuids: list.map((/** @type {any} */ a) => a.uuid),
        notes: list.every((/** @type {any} */ a) => String(a.system.notes).length > 40),
        pictured: list.filter((/** @type {any} */ a) => String(a.img).includes("/sots-extras/lf-art")).length,
        cast: first.cast,
        lines: first.readaloud.map((/** @type {any} */ l) => [l.text.length > 20, list.some((/** @type {any} */ a) => a.uuid === l.speaker)]),
        caption: Boolean(handout),
      };
    });
    expect(people.uuids).toHaveLength(4);
    expect(people.notes).toBe(true);
    expect(people.pictured).toBe(1);
    expect([...people.cast].sort((x, y) => (x < y ? -1 : Number(x > y)))).toEqual([...people.uuids].sort((x, y) => (x < y ? -1 : Number(x > y))));
    expect(people.lines).toEqual([[true, true]]);
    expect(people.caption).toBe(true);
    // the adventure's journal wears its own title ribbon, and a handout sits on the city's umber
    const handoutId = await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === "lf");
      const page = journal.pages.find((/** @type {any} */ x) => x.getFlag("sots-extras", "handout"));
      await journal.sheet.render(true, { pageId: page.id });
      return page.id;
    });
    const journalSheet = gm.locator(".journal-entry.sots-journal");
    const ribbon = journalSheet.locator(".sots-journal-ribbon");
    await expect(ribbon).toBeVisible();
    // in its own shape, so no bars stand beside it
    await expect.poll(() => ribbon.evaluate((/** @type {HTMLImageElement} */ i) => Math.abs(i.clientWidth / i.clientHeight - i.naturalWidth / i.naturalHeight))).toBeLessThan(0.05);
    await expect(journalSheet.locator(`.journal-entry-page.sots-handout[data-page-id="${handoutId}"] img`)).toBeVisible();
    await gm.screenshot({ path: "aia-tmp/shots/session/journal.png" });
    await gm.evaluate(() => /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === "lf").sheet.close());
    // the book's Allegiances fill their compendium once, and every pregen's Allegiance links to one
    const allegiances = await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const pack = g.packs.get("world.sots-lf-allegiances");
      const linked = g.actors
        .filter((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf")
        .flatMap((/** @type {any} */ a) => a.getFlag("sots-extras", "sheet").allegiances.map((/** @type {any} */ e) => e.uuid));
      // a pregen whose Spheres are marked to affect a track carries the mark
      const spheres = g.actors.some((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === "lf" && (a.getFlag("sots-extras", "sheet")?.spheres ?? []).some((/** @type {any} */ e) => e.health || e.morale));
      return { count: (await pack?.getIndex())?.size ?? 0, linked, spheres };
    });
    expect(allegiances.count).toBe(12);
    // the adventure is a GM-only journal: the scene map first, then a page a chapter, foes linked from their headings
    const adventure = await gm.evaluate(() => {
      const j = /** @type {any} */ (game).journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf" && x.getFlag("sots-extras", "adventure"));
      const pages = j?.pages.contents.sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort) ?? [];
      const scenes = /** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(j) ?? [];
      return { kinds: scenes.filter((/** @type {any} */ x) => x.kind).length, scenes: scenes.map((/** @type {any} */ x) => [x.n, x.sections.reduce((n, /** @type {any} */ y) => n + y.clues.length, 0), x.sections.some((/** @type {any} */ y) => y.clues.some((/** @type {any} */ c) => c.core)), Boolean(j.pages.get(x.page))]), handouts: pages.filter((/** @type {any} */ p) => p.type === "image" && p.name.includes(":")).length, gmOnly: j?.ownership.default === 0, first: pages[0]?.type, count: pages.length, links: pages.filter((/** @type {any} */ p) => p.text?.content?.includes("@UUID[Actor.")).length };
    });
    expect(adventure.gmOnly).toBe(true);
    // each scene is a Scene and each clue a Clue item, the GM's to open and edit
    const docs = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const scenes = g.scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf");
      const clues = g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === "lf");
      return { scenes: scenes.length, linked: scenes.every((/** @type {any} */ x) => x.journal), clues: clues.length, named: clues.every((/** @type {any} */ x) => x.name.length > 8 && x.folder), own: clues.every((/** @type {any} */ x) => [x.folder, x.folder?.folder].every((f) => f?.getFlag("sots-extras", "kind") === "clues")) };
    });
    expect(docs.scenes).toBe(adventure.scenes.length);
    expect(docs.linked).toBe(true);
    // run, Foundry's scene navigation lists its scenes
    await runs(gm, "lf");
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf").every((/** @type {any} */ x) => x.navigation))).toBe(true);
    expect(docs.clues).toBe(adventure.scenes.reduce((n, /** @type {any[]} */ x) => n + x[1], 0));
    expect(docs.named).toBe(true);
    expect(await cluesTelling(gm), "clues that tell players what is the GM's").toEqual([]);
    expect(docs.own, "clues sit in the clue folders, never among the foe specials").toBe(true);
    // the GM edits a clue on its sheet, and the scene reads it edited
    const clueId = await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const clue = g.items.find((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === "lf" && x.system.scene === 1);
      await clue.sheet.render({ force: true });
      return clue.id;
    });
    const clueSheet = gm.locator(".sots-clue");
    await penOn(clueSheet);
    await expect(clueSheet.locator("textarea[name='system.gm']")).toBeVisible();
    await clueSheet.locator("textarea[name='system.text']").fill("Edited by the GM for this table.");
    await clueSheet.locator("textarea[name='system.text']").blur();
    await expect.poll(() => gm.evaluate((id) => {
      const g = /** @type {any} */ (game);
      const j = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") === "lf");
      const key = g.items.get(id).system.key;
      return g.modules.get("sots-extras").api.scenesOf(j).find((/** @type {any} */ x) => x.n === 1).sections.flatMap((/** @type {any} */ x) => x.clues).find((/** @type {any} */ c) => c.id === key)?.text;
    }, clueId)).toBe("Edited by the GM for this table.");
    await gm.screenshot({ path: "aia-tmp/shots/session/clue-sheet.png" });
    await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.close(), clueId);
    // a scene's revelation and read-aloud are in the scene's own settings
    await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf" && x.getFlag("sots-extras", "adventure").n === 1).sheet.render({ force: true }));
    const config = gm.locator(".sots-scene-fields");
    await expect(config.locator("textarea").first()).not.toBeEmpty();
    await gm.screenshot({ path: "aia-tmp/shots/session/scene-config.png" });
    await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf" && x.getFlag("sots-extras", "adventure").n === 1).sheet.close());
    // the scene map draws itself from the Scenes: a box a scene, a box opens its Scene, a new link redraws it
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const j = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") === "lf");
      await j.sheet.render({ force: true, pageId: j.pages.find((/** @type {any} */ x) => x.getFlag("sots-extras", "sceneMap")).id });
    });
    const map = gm.locator(".sots-scene-map").first();
    await expect(map.locator("[data-sots-scene]")).toHaveCount(adventure.scenes.length);
    const paths = await map.locator("svg > path, svg g path").count();
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const scenes = g.scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf");
      const first = scenes.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure").n === 1);
      const last = Math.max(...scenes.map((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure").n));
      const outs = first.getFlag("sots-extras", "adventure").outs;
      await first.update({ "flags.sots-extras.adventure.outs": [...outs, last] });
    });
    await expect.poll(() => gm.locator(".sots-scene-map").first().locator("svg > path, svg g path").count()).toBeGreaterThan(paths);
    await gm.screenshot({ path: "aia-tmp/shots/session/scene-map-live.png" });
    // the map is a picture: its boxes open nothing
    await expect(gm.locator(".sots-scene-map [role=button]")).toHaveCount(0);
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      void F.applications.instances.get("sots-extras-dashboard")?.close();
      g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") === "lf").sheet.close();
    });
    // each of the book's scenes has its type, where its header names one; the title scene has none
    expect(adventure.kinds).toBeGreaterThanOrEqual(adventure.scenes.filter((/** @type {any[]} */ x) => x[0] > 0).length - 1);
    expect(adventure.first).toBe("image");
    expect(adventure.handouts).toBe(3);
    // the dashboard's scenes with clues, each with its page: the first three have the book's core ones, and the fourth's only clue is none
    expect(adventure.scenes.filter((/** @type {any[]} */ x) => x[1]).map((/** @type {any[]} */ [n, , core, page]) => [n, core, page])).toEqual([[1, true, true], [2, true, true], [3, true, true], [4, false, true]]);
    // the book's pictures reach the sheets and the theme
    const set = await gm.evaluate(() => ({ sheet: /** @type {any} */ (game).settings.get("sots-extras", "art"), theme: /** @type {any} */ (game).settings.get("sots-extras", "themeArt"), logo: getComputedStyle(document.documentElement).getPropertyValue("--sots-extras-art-logo") }));
    expect(set.sheet.logo).toMatch(/lf-art\d\.webp$/u);
    expect(set.sheet.paper).toMatch(/lf-art\d\.webp$/u);
    expect(set.theme).toMatch(/lf-art\d\.webp$/u);
    expect(set.logo).toContain("lf-art");
    // every rules value the automations read comes off its page, a whole number or a name (they stay in the world)
    const rules = await gm.evaluate(async () => {
      const { RULES } = await import(new URL("/modules/sots-extras/scripts/rules/schema.mjs", location.href).href);
      const got = /** @type {any} */ (game).settings.get("sots-extras", "rules");
      // only the values Losing Face prints: the rest come from the core book, and a lone player's extra is the GM's own
      const single = RULES.filter((/** @type {any} */ r) => r.page.startsWith("LF ") && r.key !== "readySolo").filter((/** @type {any} */ r) => (r.text ? !(typeof got[r.key] === "string" && got[r.key]) : !Number.isInteger(got[r.key]))).map((/** @type {any} */ r) => r.key);
      // and every cell of the tables Losing Face prints: six Difficulty levels, four bands a track
      const cells = /** @type {[string, number, string, "n"|"s"][]} */ ([
        ...[0, 1, 2, 3, 4, 5].flatMap((r) => [["difficulty", r, "n", "n"], ["difficulty", r, "name", "s"]]),
        ...["health", "morale"].flatMap((tr) => [
          ...[0, 1, 2, 3].map((r) => [`${tr}Bands`, r, "name", "s"]),
          ...[1, 2, 3].map((r) => [`${tr}Bands`, r, "edge", "n"]),
          ...[1, 2].map((r) => [`${tr}Bands`, r, "penalty", "n"]),
        ]),
      ]);
      const lacking = cells.filter(([id, r, k, kind]) => {
        const v = got.tables?.[id]?.[r]?.[k];
        return kind === "n" ? !Number.isInteger(v) : !(typeof v === "string" && v);
      }).map(([id, r, k]) => `${id}.${r}.${k}`);
      // the ready-made effects come with the book, each with its printed name, beside the ones the module's rules put on
      const entries = await (await fetch("/modules/sots-extras/register/lf.json")).json();
      const effects = JSON.stringify(entries).match(/"effect\d+"/gu) ?? [];
      const unnamed = effects.map((/** @type {string} */ k) => JSON.parse(k)).filter((/** @type {string} */ k) => !got.tables?.effects?.find((/** @type {any} */ e) => e.key === k)?.name);
      return [...single, ...lacking, ...(effects.length ? unnamed : ["effects"])];
    });
    // what each ability does: one journal the table reads, a page an ability, shown on hover
    const notes = await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const { GENERAL, INVESTIGATIVE, keyOf } = await import(new URL("/modules/sots-extras/scripts/sheet/layout.mjs", location.href).href);
      const journals = g.journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "abilities"));
      const pages = journals.flatMap((/** @type {any} */ j) => [...j.pages]);
      const keys = [...INVESTIGATIVE.flatMap((/** @type {any} */ x) => x.abilities), ...GENERAL.map((/** @type {any} */ x) => x.name)].map(keyOf);
      const paragraphs = (/** @type {string} */ k) => (pages.find((/** @type {any} */ p) => p.getFlag("sots-extras", "ability") === k)?.text.content.match(/<p>/gu) ?? []).length;
      return { journals: journals.length, observer: journals[0]?.ownership.default, missing: keys.filter((k) => paragraphs(k) < 2), pages: pages.length };
    });
    expect(notes).toEqual({ journals: 1, observer: 2, missing: [], pages: 32 });
    await gm.evaluate(async () => {
      const pc = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === "lf" && a.type === "pc");
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    });
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    await sheet.locator(".sots-row", { hasText: "Charm" }).locator(".sots-name").hover();
    await expect(gm.locator("#tooltip.sots-note-tip p").first()).toBeVisible();
    await toTab(sheet, "general");
    await sheet.locator(".sots-grow-row", { hasText: "Athletics" }).locator(".sots-name").hover();
    await expect(gm.locator("#tooltip.sots-note-tip strong")).toHaveCount(1);
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await gm.screenshot({ path: "aia-tmp/shots/ability-note.png" });
    await gm.evaluate(() => /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.sheet?.rendered)?.sheet.close());
    expect(rules).toEqual([]);
    expect(adventure.count).toBeGreaterThan(5);
    expect(adventure.links).toBeGreaterThan(0);
    expect(allegiances.linked.length).toBeGreaterThan(0);
    expect(allegiances.spheres).toBe(true);
    expect(allegiances.linked.every((/** @type {string} */ u) => u.startsWith("Compendium.world.sots-lf-allegiances."))).toBe(true);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
    await cleanup(gm);
    await gm.evaluate(async (was) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "art", was.sheet);
      await /** @type {any} */ (game).settings.set("sots-extras", "themeArt", was.theme);
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", was.rules);
    }, art);
  }
});
