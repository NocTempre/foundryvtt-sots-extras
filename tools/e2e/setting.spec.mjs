/**
 * The core book's setting, imported from the user's own PDF (named by
 * SOTS_PDF_CORE; skipped without it): a page a place, the maps as scenes, the
 * plot hooks as clues and the people as characters. Then the same made by
 * hand: a clue given its place, and a page pinned to a map.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const file = process.env.SOTS_PDF_CORE;
const SHOTS = "aia-tmp/shots/setting";
const HAND = "sots-extras hand-made place";
const BOOK = { id: "core", label: "Swords of the Serpentine", file };
const register = /** @type {{entries: Record<string, any>}} */ (JSON.parse(fs.readFileSync("register/core.json", "utf8")));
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
  return {
    journals: Object.fromEntries(own(g.journal).map((/** @type {any} */ j) => [key(j), {
      id: j.id,
      groups: j.categories.size,
      pages: j.pages.contents.map((/** @type {any} */ p) => ({ id: p.id, uuid: p.uuid, key: p.getFlag("sots-extras", "page"), grouped: j.categories.has(p.category), secret: p.text.content?.includes("class=\"secret\"") ?? false, empty: !p.name.trim() })),
    }])),
    maps: Object.fromEntries(own(g.scenes).filter((/** @type {any} */ s) => !s.getFlag("sots-extras", "adventure")).map((/** @type {any} */ s) => [key(s), { id: s.id, width: s.width, height: s.height, src: s.initialLevel?.background?.src ?? "", pins: s.notes.contents.map((/** @type {any} */ n) => ({ page: n.pageId, opens: Boolean(n.page) })) }])),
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

test("the setting imports as pages, maps, clues and people, and a second import adds nothing", async ({ gm, player }) => {
  test.skip(!file, "SOTS_PDF_CORE names the user's own core book PDF");
  test.setTimeout(1_800_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const had = await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "core"));
  test.skip(had, "the world holds the core book: this takes it out");
  const was = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? null);
  try {
    await importBook(gm, BOOK);
    const first = await made(gm);

    await test.step("a page a place, listed in groups, each heading the register lists", () => {
      for (const [key, entry] of chapters) {
        const journal = first.journals[key];
        const want = entry.rows.filter((/** @type {any} */ r) => !r.of).map((/** @type {any} */ r) => r.key);
        expect(journal.pages.map((/** @type {any} */ p) => p.key).filter((/** @type {string} */ k) => k !== "intro"), key).toEqual(expect.arrayContaining(want));
        expect(journal.pages.filter((/** @type {any} */ p) => p.empty), key).toEqual([]);
        if (journal.groups) expect(journal.pages.every((/** @type {any} */ p) => p.grouped), key).toBe(true);
      }
      expect(first.journals.chapter2.groups).toBeGreaterThan(8);
    });

    await test.step("each map is a scene, every pin on a page", () => {
      for (const [key, entry] of chapters.filter(([, e]) => e.map)) {
        const pins = [...entry.rows.flatMap((/** @type {any} */ r) => r.pins ?? []), ...(entry.map.also ?? [])].length;
        expect(first.maps[key].pins.length, key).toBe(pins);
        expect(first.maps[key].pins.every((/** @type {any} */ p) => p.opens), key).toBe(true);
        expect(first.maps[key].src, key).not.toBe("");
      }
    });

    await test.step("each hook names its place, and that place's page has it for the GM", () => {
      const pages = Object.values(first.journals).flatMap((/** @type {any} */ j) => j.pages);
      expect(first.hooks.length).toBeGreaterThan(0);
      for (const hook of first.hooks) expect(pages.find((p) => p.uuid === hook.place)?.secret, hook.id).toBe(true);
    });

    await test.step("the people named are characters with the book's words as notes", () => {
      expect(first.people.length).toBe(chapters.flatMap(([, e]) => e.people ?? []).length);
      expect(first.people.every((/** @type {any} */ p) => p.named && p.notes > 0 && p.type === "npc")).toBe(true);
    });

    await test.step("a player sees a pin once its page is shown, and none of what is the GM's", async () => {
      const map = first.maps.chapter2;
      const page = first.journals.chapter2.pages.find((/** @type {any} */ p) => p.secret && map.pins.some((/** @type {any} */ n) => n.page === p.id));
      const seen = (/** @type {Page} */ seat) => seat.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.notes.contents.filter((/** @type {any} */ n) => n.object?.visible).length ?? 0, map.id);
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), map.id);
      for (const seat of [gm, player]) await drawn(seat, map.id);
      await expect.poll(() => seen(gm)).toBe(map.pins.length);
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

    await test.step("a second import makes nothing twice", async () => {
      await importBook(gm, BOOK);
      const again = await made(gm);
      const ids = (/** @type {typeof first} */ m) => ({ pages: Object.values(m.journals).flatMap((/** @type {any} */ j) => j.pages.map((/** @type {any} */ p) => p.id)).sort(), hooks: m.hooks.map((/** @type {any} */ h) => `${h.id} ${h.place}`).sort(), maps: Object.values(m.maps).map((/** @type {any} */ s) => `${s.id} ${s.pins.length}`).sort(), people: m.people.length });
      expect(ids(again)).toEqual(ids(first));
    });
  } finally {
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(id)?.activate();
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close();
    }, was);
    await cleanup(gm, "core");
  }
});

test("by hand: a clue takes its place from a page dropped on it, and a page dropped on a map is a pin", async ({ gm }) => {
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
    await dropPage(sheet.locator(".sots-clue-place"), page);
    const place = () => gm.evaluate((id) => /** @type {any} */ (game).items.get(id).system.place, clue);
    await expect.poll(place).toBe(page);
    await expect(sheet.locator(".sots-clue-place a.content-link")).toHaveText(HAND);
    await sheet.screenshot({ path: `${SHOTS}/clue-by-hand.png` });
    await sheet.locator(".sots-clue-place [data-action=noPlace]").click();
    await expect.poll(place).toBe("");
    await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).sheet.close(), clue);

    await drawn(gm, scene);
    await dropPage(gm.locator("#board"), page);
    const config = gm.locator(".application.note-config, .application[id^=NoteConfig]").first();
    await config.locator("button[type=submit]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).notes.contents.map((/** @type {any} */ n) => n.page?.uuid ?? null), scene)).toEqual([page]);
  } finally {
    await gm.evaluate(async ([name, back]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(back)?.activate();
      for (const doc of [...g.scenes, ...g.items, ...g.journal].filter((d) => d.name === name)) await doc.delete();
    }, /** @type {const} */ ([HAND, was]));
  }
});
