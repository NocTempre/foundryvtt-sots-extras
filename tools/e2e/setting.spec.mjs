/**
 * The core book's setting, imported from the user's own PDF (named by
 * SOTS_PDF_CORE; skipped without it): a page a place, the maps as scenes, the
 * plot hooks as clues and the people as characters. Then the same made by
 * hand: a clue given its place, and a page pinned to a map.
 */
import fs from "node:fs";
import { expect, penOn, test, toPageOf } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { barePictures, cleanup, importBook, lostPictures } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const file = process.env.SOTS_PDF_CORE;
const SHOTS = "aia-tmp/shots/setting";
const HAND = "sots-extras hand-made place";
const BOOK = { id: "core", label: "Swords of the Serpentine", file };
/** The city's map without labels, a PDF of its own; its step is left out without it. */
const CITY = { id: "citymap", label: "City map without labels", file: process.env.SOTS_PDF_CITYMAP };
const register = /** @type {{entries: Record<string, any>}} */ (JSON.parse(fs.readFileSync("register/core.json", "utf8")));
/** What each paragraph of the setting on the rules list lands on. */
const shows = /** @type {Record<string, string[]>} */ (JSON.parse(fs.readFileSync("tests/coverage/setting.json", "utf8")));
const chapters = Object.entries(register.entries).filter(([, e]) => e.kind === "chapter" && e.rows);

/**
 * What the import made of the setting: ids and keys, none of the book's words.
 * @param {Page} gm
 */
const made = (gm) => gm.evaluate(async () => {
  const g = /** @type {any} */ (game);
  const key = (/** @type {any} */ doc) => String(doc.getFlag("sots-extras", "import")?.id ?? "").replace("core.", "");
  const own = (/** @type {any} */ list) => list.filter((/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === "core");
  const hooks = await g.packs.get("world.sots-core-hooks").getDocuments();
  const gear = await g.packs.get("world.sots-core-equipment").getDocuments();
  const size = (/** @type {string} */ end) => g.packs.get(`world.sots-core-${end}`)?.index.size ?? 0;
  const count = (/** @type {string} */ category) => gear.filter((/** @type {any} */ i) => i.folder?.getFlag("sots-extras", "category") === category).length;
  return {
    /** What the rest of the import holds, by the names tests/coverage/setting.json gives it. */
    held: /** @type {Record<string, number>} */ ({
      allegiances: size("allegiances"), foes: g.packs.filter((/** @type {any} */ p) => p.collection.startsWith("world.sots-core-") && p.documentName === "Actor").reduce((/** @type {number} */ n, /** @type {any} */ p) => n + Number(p.index.size), 0),
      disease: count("disease"), poison: count("poison"), sorcerous: count("sorcerous"),
      adventure: g.journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") && j.getFlag("sots-extras", "import")?.book === "core").length,
      scenes: g.scenes.filter((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "core").length,
    }),
    journals: Object.fromEntries(own(g.journal).map((/** @type {any} */ j) => [key(j), {
      id: j.id,
      groups: j.categories.size,
      pages: j.pages.contents.map((/** @type {any} */ p) => ({ id: p.id, uuid: p.uuid, key: p.getFlag("sots-extras", "page"), grouped: j.categories.has(p.category), secret: p.text.content?.includes("class=\"secret\"") ?? false, empty: !p.name.trim() })),
    }])),
    maps: Object.fromEntries(own(g.scenes).filter((/** @type {any} */ s) => !s.getFlag("sots-extras", "adventure")).map((/** @type {any} */ s) => [key(s), { id: s.id, width: s.width, height: s.height, src: s.initialLevel?.background?.src ?? "", pins: s.notes.contents.map((/** @type {any} */ n) => ({ page: n.pageId, opens: Boolean(n.page) })) }])),
    keys: own(g.actors).map((/** @type {any} */ a) => key(a)),
    people: own(g.actors).filter((/** @type {any} */ a) => key(a).startsWith("person")).map((/** @type {any} */ a) => ({ named: a.name !== "", notes: String(a.system.notes ?? "").length, type: a.type })),
    hooks: hooks.map((/** @type {any} */ i) => ({ id: i.id, place: i.system.place, text: i.system.text.length })),
  };
});

/**
 * Waits until a seat's canvas has drawn a scene.
 * @param {Page} seat
 * @param {string} scene
 */
const drawn = (seat, scene) => seat.waitForFunction((id) => /** @type {any} */ (globalThis).canvas?.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, scene, { timeout: 60_000 });

/**
 * Waits until no seat is drawing a scene: core breaks where one goes while it is drawn.
 * @param {Page[]} seats
 */
const settled = (seats) => Promise.all(seats.map((seat) => seat.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading))));

/**
 * Drops a journal page on something, as from the sidebar.
 * @param {import("@playwright/test").Locator} on
 * @param {string} uuid
 */
const dropPage = (on, uuid) => on.evaluate((el, id) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.setData("text/plain", JSON.stringify({ type: "JournalEntryPage", uuid: id }));
  const box = el.getBoundingClientRect();
  el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }));
}, uuid);

test("the setting imports as pages, maps, clues and people, and a second import adds nothing", { tag: [
  "@core.4.3", "@core.4.6", "@core.4.9", "@core.8.11", "@core.8.13", "@core.8.16", "@core.9.1", "@core.9.3", "@core.9.5", "@core.9.7", "@core.9.11",
  "@core.9.14", "@core.10.1", "@core.10.3", "@core.10.5", "@core.10.7", "@core.85.12", "@core.126.4", "@core.138.1", "@core.141.1", "@core.166.7.2",
  "@core.183.1", "@core.210.13.2", "@core.225.1", "@core.227.2", "@core.227.6", "@core.229.2", "@core.229.6", "@core.229.11", "@core.230.5",
  "@core.230.7", "@core.232.3", "@core.233.1", "@core.233.8", "@core.234.1", "@core.234.4", "@core.234.6", "@core.235.1", "@core.235.2",
  "@core.235.3", "@core.235.4", "@core.235.5", "@core.235.10", "@core.236.10", "@core.236.13", "@core.237.1", "@core.237.3", "@core.237.4",
  "@core.237.5", "@core.237.9", "@core.238.3", "@core.239.2", "@core.239.4", "@core.239.5", "@core.240.10", "@core.240.11", "@core.241.3",
  "@core.242.1", "@core.244.1", "@core.244.4", "@core.244.5", "@core.245.1", "@core.245.4", "@core.245.8", "@core.245.9", "@core.246.3",
  "@core.246.6", "@core.247.1", "@core.247.3", "@core.247.6", "@core.247.9", "@core.250.1", "@core.250.3", "@core.250.8", "@core.250.11",
  "@core.251.1", "@core.251.3", "@core.251.5", "@core.251.8", "@core.252.1", "@core.252.4", "@core.253.3", "@core.253.7", "@core.253.9",
  "@core.254.1", "@core.254.3", "@core.254.6", "@core.254.9", "@core.255.1", "@core.255.7", "@core.255.10", "@core.256.1", "@core.256.4",
  "@core.257.3", "@core.257.8", "@core.257.11", "@core.258.1", "@core.258.6", "@core.258.10", "@core.259.1", "@core.259.4", "@core.260.4",
  "@core.261.1", "@core.261.6", "@core.261.7", "@core.261.11", "@core.262.1", "@core.262.4", "@core.263.1", "@core.263.5", "@core.263.6",
  "@core.264.2", "@core.264.6", "@core.264.9", "@core.264.11", "@core.265.1", "@core.265.3", "@core.265.6", "@core.265.9", "@core.266.1",
  "@core.267.1", "@core.267.6", "@core.267.9", "@core.268.3", "@core.268.7", "@core.269.3", "@core.270.1", "@core.270.4", "@core.270.9",
  "@core.271.1", "@core.271.7", "@core.272.1", "@core.272.6", "@core.273.1", "@core.273.5", "@core.273.6", "@core.273.11", "@core.274.1",
  "@core.274.5", "@core.275.1", "@core.275.9", "@core.275.10", "@core.275.10.2", "@core.276.3", "@core.276.8", "@core.277.1", "@core.277.8",
  "@core.278.1", "@core.279.1", "@core.279.6", "@core.279.8", "@core.279.10", "@core.280.2", "@core.280.5", "@core.281.2", "@core.281.4",
  "@core.282.1", "@core.283.1", "@core.283.6", "@core.284.5", "@core.284.10", "@core.284.12", "@core.284.13", "@core.285.1", "@core.285.3",
  "@core.285.5", "@core.285.7", "@core.285.10", "@core.286.3", "@core.286.10", "@core.287.1", "@core.288.1", "@core.290.1", "@core.291.1",
  "@core.291.13", "@core.292.6", "@core.293.10", "@core.295.1", "@core.295.12", "@core.297.8", "@core.298.6", "@core.299.3", "@core.301.1",
  "@core.302.1", "@core.302.12", "@core.303.11", "@core.304.2", "@core.304.10", "@core.305.1", "@core.305.10", "@core.306.1", "@core.306.5",
  "@core.306.8", "@core.306.10", "@core.306.12", "@core.307.1", "@core.307.3", "@core.307.6", "@core.307.7", "@core.307.10", "@core.307.13",
  "@core.308.1", "@core.308.3", "@core.308.5", "@core.308.7", "@core.308.9", "@core.308.11", "@core.309.1", "@core.310.1", "@core.312.1",
  "@core.312.5", "@core.313.8", "@core.313.12", "@core.314.2", "@core.314.7", "@core.315.10", "@core.316.1", "@core.316.5", "@core.318.6",
  "@core.318.10", "@core.318.13", "@core.318.18", "@core.320.1", "@core.320.4", "@core.320.5", "@core.321.2", "@core.321.2.2", "@core.321.10",
  "@core.321.14", "@core.322.1", "@core.322.6", "@core.323.6", "@core.324.1", "@core.324.6", "@core.325.5", "@core.326.1", "@core.327.1",
  "@core.327.2", "@core.327.4", "@core.327.9", "@core.328.1", "@core.328.5", "@core.328.5.2", "@core.331.1", "@core.334.1", "@core.337.1.2",
  "@core.353.1",
] }, async ({ gm, player, steps }) => {
  test.skip(!file, "SOTS_PDF_CORE names the user's own core book PDF");
  test.setTimeout(2_700_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const had = await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "core"));
  test.skip(had, "the world holds the core book: this takes it out");
  const was = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? null);
  const paused = await gm.evaluate(() => Boolean(/** @type {any} */ (game).paused));
  /** The pages the pins of the map without labels open, null without the map. */
  const cityPins = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "import")?.book === id)?.notes.contents.map((/** @type {any} */ n) => n.page?.uuid ?? "").sort() ?? null, CITY.id);
  // before the book whose pages its pins open
  const cityFirst = Boolean(CITY.file) && (await cityPins()) === null;
  try {
    if (cityFirst) {
      // on its own once in this run, to be put beside the map
      await haveBook(gm, BOOK);
      await settled([gm]);
      await cleanup(gm, BOOK.id);
      await importBook(gm, CITY);
      expect(await cityPins(), "no pin that opens nothing").toEqual([]);
    }
    // its copy knows nothing of the map: the pins come with the import further down
    await haveBook(gm, BOOK, cityFirst ? CITY.id : "");
    const first = await made(gm);

    steps.step("a page a place, listed in groups, each heading the register lists", () => {
      for (const [key, entry] of chapters) {
        const journal = first.journals[key];
        const want = entry.rows.filter((/** @type {any} */ r) => !r.of).map((/** @type {any} */ r) => r.key);
        expect(journal.pages.map((/** @type {any} */ p) => p.key).filter((/** @type {string} */ k) => k !== "intro"), key).toEqual(expect.arrayContaining(want));
        expect(journal.pages.filter((/** @type {any} */ p) => p.empty), key).toEqual([]);
        if (journal.groups) expect(journal.pages.every((/** @type {any} */ p) => p.grouped), key).toBe(true);
      }
      expect(first.journals.chapter2.groups).toBeGreaterThan(8);
    });

    steps.step("every picture is where the register says, and shows something", async () => {
      expect(await lostPictures(gm, BOOK.id)).toEqual([]);
      expect(await barePictures(gm, BOOK.id)).toEqual([]);
    });

    steps.step("a portrait shows its foe, and a journal of pictures wears no chapter's banner", async () => {
      const found = await gm.evaluate(async () => {
        const g = /** @type {any} */ (game);
        const packs = g.packs.filter((/** @type {any} */ p) => p.documentName === "Actor" && p.collection.startsWith("world.sots-core-"));
        const foes = [...g.actors, ...(await Promise.all(packs.map((/** @type {any} */ p) => p.getDocuments()))).flat()];
        const gallery = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.id === "core.gallery");
        const size = async (/** @type {string} */ src) => {
          const i = await createImageBitmap(await (await fetch(new URL(src, location.origin).href)).blob());
          return i.width * i.height;
        };
        const whole = gallery?.pages.find((/** @type {any} */ p) => p.src.endsWith("-art132.webp"))?.src;
        const own = foes.find((/** @type {any} */ a) => String(a.img).endsWith("-art63.webp"))?.img;
        return { banner: gallery?.getFlag("sots-extras", "ribbon") ?? "", part: whole && own ? (await size(own)) / (await size(whole)) : 1 };
      });
      // the snake's head alone, not the captive it is coiled round
      expect(found.part).toBeLessThan(0.2);
      expect(found.banner).toBe("");
    });

    steps.step("each map is a scene, every pin on a page", () => {
      for (const [key, entry] of chapters.filter(([, e]) => e.map)) {
        const pins = [...entry.rows.flatMap((/** @type {any} */ r) => r.pins ?? []), ...(entry.map.also ?? [])].length;
        expect(first.maps[key].pins.length, key).toBe(pins);
        expect(first.maps[key].pins.every((/** @type {any} */ p) => p.opens), key).toBe(true);
        expect(first.maps[key].src, key).not.toBe("");
      }
    });

    steps.step("each district's map is a scene, with the pins that fall on it", () => {
      const parts = Object.entries(register.entries).filter(([, e]) => e.map?.place);
      expect(parts.length).toBeGreaterThan(0);
      for (const [key, entry] of parts) {
        expect(first.maps[key].pins.length, key).toBe(Object.values(entry.map.pins).flat().length);
        expect(first.maps[key].pins.every((/** @type {any} */ p) => p.opens), key).toBe(true);
        expect(first.maps[key].src, key).toContain(`-${key}.webp`);
      }
    });

    steps.step("each faction, level of danger and the spirit world has its picture", async () => {
      const seen = await gm.evaluate(async () => {
        const g = /** @type {any} */ (game);
        const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
        const factions = await g.packs.get("world.sots-core-allegiances").getDocuments();
        return {
          bare: factions.filter((/** @type {any} */ f) => !f.pages.contents.some((/** @type {any} */ p) => p.type === "image" && p.src)).map((/** @type {any} */ f) => f.name),
          levels: getTable("dangerLevels").map((/** @type {any} */ r) => Boolean(r.img)),
          spirit: g.settings.get("sots-extras", "art").spirit ?? "",
        };
      });
      expect(seen.bare).toEqual([]);
      expect(seen.levels).toEqual([true, true, true, true]);
      expect(seen.spirit).not.toBe("");
    });

    steps.step("each hook names its place, and that place's page has it for the GM", () => {
      const pages = Object.values(first.journals).flatMap((/** @type {any} */ j) => j.pages);
      expect(first.hooks.length).toBeGreaterThan(0);
      for (const hook of first.hooks) expect(pages.find((p) => p.uuid === hook.place)?.secret, hook.id).toBe(true);
    });

    steps.step("the people named are characters with the book's words as notes", () => {
      expect(first.people.length).toBe(chapters.flatMap(([, e]) => e.people ?? []).length);
      expect(first.people.every((/** @type {any} */ p) => p.named && p.notes > 0 && p.type === "npc")).toBe(true);
    });

    steps.step("each paragraph of the setting on the rules list lands on something that holds it", () => {
      const hooks = new Map(chapters.flatMap(([, e]) => e.rows.filter((/** @type {any} */ r) => r.of).map((/** @type {any} */ r) => [r.key, r.of])));
      const pages = new Map(Object.values(first.journals).flatMap((/** @type {any} */ j) => j.pages.map((/** @type {any} */ p) => [p.key, p])));
      const holds = (/** @type {string} */ at) => {
        const [key = "", map] = at.split(".");
        if (map) return first.maps[key].pins.length > 0;
        if (key.startsWith("person")) return first.keys.includes(key);
        if (first.journals[key]) return first.journals[key].pages.length > 0;
        if (hooks.has(key)) return first.hooks.some((/** @type {any} */ h) => h.place === pages.get(hooks.get(key))?.uuid);
        return pages.has(key) || (first.held[key] ?? 0) > 0;
      };
      expect(Object.entries(shows).filter(([, list]) => !list.every(holds)).map(([id]) => id)).toEqual([]);
    });

    steps.step("a player sees a pin once its page is shown, and none of what is the GM's", async () => {
      const map = first.maps.chapter2;
      const page = first.journals.chapter2.pages.find((/** @type {any} */ p) => p.secret && map.pins.some((/** @type {any} */ n) => n.page === p.id));
      const seen = (/** @type {Page} */ seat) => seat.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.notes.contents.filter((/** @type {any} */ n) => n.object?.visible).length ?? 0, map.id);
      // Foundry opens a player with no character on their own settings, and starts paused: neither belongs in the pictures
      await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.document?.documentName === "User").map((app) => app.close())));
      if (paused) await gm.evaluate(() => /** @type {any} */ (game).togglePause(false, { broadcast: true }));
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), map.id);
      for (const seat of [gm, player]) await drawn(seat, map.id);
      await expect.poll(() => seen(gm)).toBe(map.pins.length);
      // the table is on the map the GM looks at: nothing says they prepare another
      await expect(gm.locator(".sots-scene-prep")).toHaveCount(0);
      expect(await seen(player)).toBe(0);
      await gm.screenshot({ path: `${SHOTS}/map-gm.png` });
      await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).update({ "ownership.default": 2 }), page.uuid);
      const own = map.pins.filter((/** @type {any} */ n) => n.page === page.id).length;
      await expect.poll(() => seen(player)).toBe(own);
      await player.screenshot({ path: `${SHOTS}/map-player.png` });
      for (const [seat, who, says] of /** @type {const} */ ([[gm, "gm", 1], [player, "player", 0]])) {
        await seat.evaluate(([id, at]) => /** @type {any} */ (game).journal.get(id).sheet.render(true, { pageId: at }), /** @type {const} */ ([first.journals.chapter2.id, page.id]));
        const text = seat.locator(".journal-page-content").filter({ visible: true }).first();
        await expect(text).toBeVisible();
        await expect(text.locator("section.secret")).toHaveCount(says);
        await seat.screenshot({ path: `${SHOTS}/page-${who}.png` });
        await seat.evaluate((id) => /** @type {any} */ (game).journal.get(id).sheet.close(), first.journals.chapter2.id);
      }
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), first.maps.chapter3.id);
      await drawn(gm, first.maps.chapter3.id);
      await gm.screenshot({ path: `${SHOTS}/world-gm.png` });
    });

    steps.step("an import where the book is already makes nothing twice, and brings the pins of a map that came before it", async () => {
      if (cityFirst) expect(await cityPins(), "none before it").toEqual([]);
      await importBook(gm, BOOK);
      if (cityFirst) expect(await cityPins(), "the pins come with the book").toEqual(await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "import")?.id === "core.chapter2").notes.contents.map((/** @type {any} */ n) => n.page.uuid).sort()));
      const again = await made(gm);
      const ids = (/** @type {typeof first} */ m) => ({ pages: Object.values(m.journals).flatMap((/** @type {any} */ j) => j.pages.map((/** @type {any} */ p) => p.id)).sort(), hooks: m.hooks.map((/** @type {any} */ h) => `${h.id} ${h.place}`).sort(), maps: Object.values(m.maps).map((/** @type {any} */ s) => `${s.id} ${s.pins.length}`).sort(), people: m.people.length });
      expect(ids(again)).toEqual(ids(first));
    });
    await steps.play();
  } finally {
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(id)?.activate();
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close();
    }, was);
    if (paused) await gm.evaluate(() => /** @type {any} */ (game).togglePause(true, { broadcast: true }));
    await settled([gm, player]);
    await cleanup(gm, "core");
    if (cityFirst) await cleanup(gm, CITY.id);
  }
});

test("by hand: a clue takes its place from a page dropped on it, and a page dropped on a map is a pin", async ({ gm, player }) => {
  const { clue, page, scene, was } = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    const docs = /** @type {any} */ (foundry).documents;
    const journal = await docs.JournalEntry.create({ name, pages: [{ name, type: "text", text: { content: "<p>A mill.</p>" } }] });
    const item = await docs.Item.create({ name, type: "sots-extras.clue", system: { text: "The mill has stopped." } });
    const map = await docs.Scene.create({ name, width: 1200, height: 800, padding: 0, grid: { type: 0 }, tokenVision: false, navigation: false });
    const active = g.scenes.active?.id ?? null;
    await map.activate();
    await item.sheet.render({ force: true });
    return { clue: item.id, page: journal.pages.contents[0].uuid, scene: map.id, was: active };
  }, HAND);
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    const sheet = gm.locator(".sots-clue").filter({ has: gm.locator(".sots-clue-place") });
    await penOn(sheet);
    await toPageOf(sheet.locator(".sots-clue-place"));
    await dropPage(sheet.locator(".sots-clue-place"), page);
    const place = () => gm.evaluate((id) => /** @type {any} */ (game).items.get(id).system.place, clue);
    await expect.poll(place).toBe(page);
    await expect(sheet.locator(".sots-clue-place a.content-link")).toHaveText(HAND);
    await sheet.screenshot({ path: `${SHOTS}/clue-by-hand.png` });
    await sheet.locator(".sots-clue-place [data-action=noPlace]").click();
    await expect.poll(place).toBe("");
    await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.close(), clue);

    await drawn(gm, scene);
    await drawn(player, scene);
    await dropPage(gm.locator("#board"), page);
    const config = gm.locator(".application.note-config, .application[id^=NoteConfig]").first();
    await config.locator("button[type=submit]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).notes.contents.map((/** @type {any} */ n) => n.page?.uuid ?? null), scene)).toEqual([page]);
  } finally {
    await settled([gm, player]);
    await gm.evaluate(async ([name, back]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(back)?.activate();
      for (const doc of [...g.scenes, ...g.items, ...g.journal].filter((d) => d.name === name)) await doc.delete();
    }, /** @type {const} */ ([HAND, was]));
  }
});
