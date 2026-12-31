/**
 * The pictures of a world that holds all four books: what a player can find of
 * them, what a second import leaves as the GM has it, the list of them worked
 * by keyboard, and a book taken out and brought in again. It puts back what it
 * changes (the user's own PDFs, SOTS_PDF_CORE and SOTS_PDF_PBOS; skipped where
 * a book is missing).
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { addPdf, barePictures, importBook, importTicked, lookAt, lostPictures, openImporter, shutImporter, takeOut } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** Where the maps of their own print what the core book's have, in pixels of the scene: the city higher, the world a little larger. */
const CITY = { scale: 1, x: 0, y: -18 };
const WORLD = { scale: 1.0145, x: -18, y: -11 };
/** How far off a pin may be, in pixels of the scene: a sixth of its size. */
const NEAR = 4;
/** How far a pin stands above its place. */
const ABOVE = 28;
const MAPS = [
  { id: "citymap", label: "City map without labels", file: process.env.SOTS_PDF_CITYMAP, like: "core.chapter2", moved: CITY },
  { id: "citymaplabels", label: "City map with labels", file: process.env.SOTS_PDF_CITYMAPLABELS, like: "core.chapter2", moved: CITY },
  { id: "worldmap", label: "World map without labels", file: process.env.SOTS_PDF_WORLDMAP, like: "core.chapter3", moved: WORLD },
  { id: "worldmaplabels", label: "World map with labels", file: process.env.SOTS_PDF_WORLDMAPLABELS, like: "core.chapter3", moved: WORLD },
];
const CORE = { id: "core", label: "Swords of the Serpentine", file: process.env.SOTS_PDF_CORE };
const PBOS = { id: "pbos", label: "Pillars Built on Sand", file: process.env.SOTS_PDF_PBOS };
const BOOKS = ["lf", "core", "btl", "pbos"];
// local only: the pictures show the user's own books
const SHOTS = "aia-tmp/shots/book-art";
const SMALL = { width: 1366, height: 768 };
const LONG = 1_800_000;
const HERO = "sots-extras book-art hero";
/** A picture of the GM's own, which no book has. */
const OWN = "icons/svg/book.svg";
/** The pictures looked at, by their keys in the core book's register: an item's, a foe's, two pages of the city, a Profession's. */
const SHOWN = { item: "art40", foe: "art63", renamed: "art75", moved: "art76", unticked: "art41", profession: "art58" };

/** The books whose import the world holds. */
const holds = (/** @type {Page} */ gm) => gm.evaluate(() => [...new Set(/** @type {any} */ (game).journal.map((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book))]);

/**
 * Every document a book's import made, with what it holds, by a key that outlives the document.
 * @param {Page} gm
 * @param {string} book
 * @returns {Promise<string[]>}
 */
const made = (gm, book) => gm.evaluate(async (id) => {
  const g = /** @type {any} */ (game);
  const packs = g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${id}-`));
  const docs = [...g.actors, ...g.journal, ...g.scenes, ...(await Promise.all(packs.map((/** @type {any} */ p) => p.getDocuments()))).flat()];
  return docs.filter((d) => d.getFlag("sots-extras", "import")?.book === id).flatMap((d) => {
    const own = `${d.documentName} ${d.getFlag("sots-extras", "import").id}`;
    return [`${own} ${d.img ?? ""} ${d.getFlag("sots-extras", "ribbon") ?? ""}`, ...(d.pages?.map((/** @type {any} */ p) => `${own} ${p.name} ${p.src ?? ""}`) ?? [])];
  }).sort((x, y) => (x < y ? -1 : Number(x > y)));
}, book);

/**
 * The documents that wear the core pictures the test changes.
 * @param {Page} gm
 * @param {typeof SHOWN} keys
 */
const wearing = (gm, keys) => gm.evaluate(async (by) => {
  const g = /** @type {any} */ (game);
  const packs = g.packs.filter((/** @type {any} */ p) => p.collection.startsWith("world.sots-core-"));
  const docs = [...g.actors, ...(await Promise.all(packs.map((/** @type {any} */ p) => p.getDocuments()))).flat()];
  const pages = g.journal.contents.flatMap((/** @type {any} */ j) => j.pages.contents);
  const of = (/** @type {string} */ key, /** @type {any[]} */ list, /** @type {string} */ at) => String(list.find((d) => String(d[at] ?? "").endsWith(`/core-${key}.webp`))?.uuid ?? "");
  return { item: of(by.item, docs, "img"), foe: of(by.foe, docs, "img"), unticked: of(by.unticked, docs, "img"), renamed: of(by.renamed, pages, "src"), moved: of(by.moved, pages, "src") };
}, keys);

/**
 * Some values of some documents.
 * @param {Page} gm
 * @param {[string, string][]} asked each a document's uuid and the path of a value
 */
const read = (gm, asked) => gm.evaluate((list) => Promise.all(list.map(async ([uuid, at]) => /** @type {unknown} */ (/** @type {any} */ (foundry).utils.getProperty(await /** @type {any} */ (foundry).utils.fromUuid(uuid), at)))), asked);

/**
 * Writes one value to a document, as its sheet would.
 * @param {Page} gm
 * @param {[string, string, unknown][]} changes
 */
const write = (gm, changes) => gm.evaluate(async (list) => {
  for (const [uuid, at, value] of list) await (await /** @type {any} */ (foundry).utils.fromUuid(uuid)).update({ [at]: value });
}, changes);

test.beforeEach(async ({ gm }) => {
  test.skip(!CORE.file || !PBOS.file, "SOTS_PDF_CORE and SOTS_PDF_PBOS name the user's own PDFs");
  const had = await holds(gm);
  test.skip(!BOOKS.every((id) => had.includes(id)), "the world does not hold all four books");
  test.setTimeout(LONG);
  fs.mkdirSync(SHOTS, { recursive: true });
});

test("a player finds no plot map and no picture kept for the GM, and picks from the portraits, the Professions' among them", async ({ gm, player }) => {
  const size = player.viewportSize();
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const hero = await gm.evaluate(async ([name, id]) => String((await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { [id]: 3 } })).uuid), [HERO, user]);
  try {
    await player.setViewportSize(SMALL);
    const seen = await player.evaluate(() => {
      const g = /** @type {any} */ (game);
      const hidden = g.journal.contents.filter((/** @type {any} */ j) => ["gallery", "adventure", "chapter"].some((kind) => String(j.getFlag("sots-extras", "import")?.id ?? "").split(".")[1]?.startsWith(kind)));
      return {
        hidden: hidden.length,
        // a page shown on purpose is the GM's doing: none is, unless the world has it so
        found: hidden.flatMap((/** @type {any} */ j) => j.pages.contents).filter((/** @type {any} */ p) => p.type === "image" && !p.getFlag("sots-extras", "handout") && p.testUserPermission(g.user, "LIMITED")).length,
      };
    });
    expect(seen.hidden).toBeGreaterThan(0);
    expect(seen.found).toBe(0);
    await player.evaluate(async (uuid) => {
      const { pickPortrait } = await import(new URL("/modules/sots-extras/scripts/sheet/art-picker.mjs", location.href).href);
      await pickPortrait(/** @type {any} */ (foundry).utils.fromUuidSync(uuid));
    }, hero);
    const picker = player.locator(".sots-picker");
    await expect(picker.locator(".sots-picker-thumb").first()).toBeVisible();
    await player.screenshot({ path: `${SHOTS}/player-picker.png` });
    const offered = await picker.locator(".sots-picker-thumb").evaluateAll((all) => all.map((b) => String(/** @type {HTMLElement} */ (b).dataset.path)));
    const portraits = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "library").filter((/** @type {any} */ e) => e.use === "foe").map((/** @type {any} */ e) => String(e.path)));
    expect(offered.sort()).toEqual(portraits.sort());
    expect(offered.filter((src) => src.endsWith(`/core-${SHOWN.profession}.webp`))).toHaveLength(1);
  } finally {
    await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((a) => a.element?.classList.contains("sots-picker")).map((a) => a.close())));
    if (size) await player.setViewportSize(size);
    await gm.evaluate(async (uuid) => (await /** @type {any} */ (foundry).utils.fromUuid(uuid))?.delete(), hero);
  }
});

test("the list of pictures works by keyboard, and a second import leaves what the GM changed, showed or left out", { tag: ["@antagonist.book-art.10", "@antagonist.book-art.18"] }, async ({ gm, player, steps }) => {
  const size = gm.viewportSize();
  const on = await wearing(gm, SHOWN);
  for (const [what, uuid] of Object.entries(on)) expect(uuid, what).not.toBe("");
  const [shown, kept] = await gm.evaluate(() => /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.id === "core.adventure1").pages.contents.filter((/** @type {any} */ p) => p.getFlag("sots-extras", "handout")).slice(0, 2).map((/** @type {any} */ p) => String(p.uuid)));
  /** @type {[string, string, unknown][]} */
  const changes = [[on.item, "img", OWN], [on.foe, "img", OWN], [on.renamed, "name", "Renamed by hand"], [on.moved, "sort", 5], [shown, "ownership.default", 2]];
  /** @type {[string, string][]} */
  const values = changes.map(([uuid, at]) => [uuid, at]);
  const was = await read(gm, values);
  const pictures = await read(gm, [[on.unticked, "img"]]);
  const before = await made(gm, CORE.id);
  const sees = (/** @type {string} */ uuid) => player.evaluate((id) => Boolean(/** @type {any} */ (foundry).utils.fromUuidSync(id)?.testUserPermission(/** @type {any} */ (game).user, "OBSERVER")), uuid);
  try {
    await write(gm, changes);
    await expect.poll(() => sees(shown)).toBe(true);
    expect(await sees(kept)).toBe(false);
    await gm.setViewportSize(SMALL);
    const app = gm.locator("#sots-extras-importer");
    const listed = async () => {
      await openImporter(gm);
      await addPdf(app, CORE);
      await lookAt(app, CORE.id);
      const every = app.locator(".sots-importer-all .sots-importer-check");
      if ((await every.getAttribute("aria-pressed")) !== "true") await every.click();
      // the list is drawn again with the click
      await expect(every).toHaveAttribute("aria-pressed", "true");
    };
    await listed();
    steps.step("the last picture is reached and unticked by keyboard, with the import button on screen", async () => {
      const last = app.locator(".sots-importer-item[data-key^=art] .sots-importer-check").last();
      await last.focus();
      await expect(last).toBeInViewport();
      await gm.keyboard.press("Space");
      await expect(last).toHaveAttribute("aria-pressed", "false");
      // the list is drawn again with the change: the keyboard stays where it was
      await expect(last).toBeFocused();
      await expect(app.locator("[data-action=importTicked]")).toBeInViewport({ ratio: 1 });
      await gm.screenshot({ path: `${SHOTS}/list.png` });
      await gm.keyboard.press("Space");
      await expect(last).toHaveAttribute("aria-pressed", "true");
    }, { arrive: listed });
    steps.step("each picture's row says which one it is", async () => {
      const said = (await app.locator(".sots-importer-item[data-key^=art]").allTextContents()).map((x) => x.replace(/\s+/gu, " ").trim());
      expect(said.filter((x, i) => said.indexOf(x) !== i), "no two rows read alike").toEqual([]);
    }, { arrive: listed });
    steps.step("a second import leaves what the GM changed, showed or left out", async () => {
      await app.locator(`.sots-importer-item[data-key=${SHOWN.unticked}] .sots-importer-check`).click();
      await importTicked(app);
      // a picture the GM keeps shows as one, beside the book's
      await expect(app.locator(`.sots-importer-own img[src$="${OWN}"]`).first()).toBeVisible();
      await gm.screenshot({ path: `${SHOTS}/report.png` });
      await shutImporter(gm);

      expect(await read(gm, values), "what the GM changed").toEqual(changes.map(([, , value]) => value));
      expect(await read(gm, [[on.unticked, "img"]]), "the picture left out stays as it was").toEqual(pictures);
      expect(await sees(shown)).toBe(true);
      expect(await sees(kept)).toBe(false);
    }, { arrive: listed });
    await steps.play();
  } finally {
    await write(gm, values.map(([uuid, at], i) => [uuid, at, was[i]]));
    await shutImporter(gm);
    if (size) await gm.setViewportSize(size);
  }
  expect(await made(gm, CORE.id), "nothing twice, nothing gone").toEqual(before);
});

test("a book taken out and brought in again is what it was, and the core book's pictures stay", async ({ gm }) => {
  const size = gm.viewportSize();
  const before = { core: await made(gm, CORE.id), pbos: await made(gm, PBOS.id) };
  try {
    await gm.setViewportSize(SMALL);
    await takeOut(gm, PBOS.id, (name) => `${SHOTS}/${name}`);
    expect(await made(gm, PBOS.id)).toEqual([]);
    expect(await made(gm, CORE.id)).toEqual(before.core);
  } finally {
    // the world keeps its four books, whatever failed
    if (!(await made(gm, PBOS.id)).length) await importBook(gm, PBOS);
    if (size) await gm.setViewportSize(size);
  }
  expect(await made(gm, PBOS.id)).toEqual(before.pbos);
  expect(await made(gm, CORE.id)).toEqual(before.core);
  for (const { id } of [CORE, PBOS]) {
    expect(await lostPictures(gm, id)).toEqual([]);
    expect(await barePictures(gm, id)).toEqual([]);
  }
});

for (const map of MAPS) {
  test(`the ${map.label.toLowerCase()} is a scene with the core map's pins, the GM's until they show it`, async ({ gm, player }) => {
    test.skip(!map.file, `SOTS_PDF_${map.id.toUpperCase()} names the user's own PDF`);
    test.skip((await made(gm, map.id)).length > 0, "the world holds the map: this takes it out");
    const pins = (/** @type {string} */ id) => gm.evaluate((stamp) => {
      const scene = /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "import")?.id === stamp);
      return scene && { size: [scene.width, scene.height], src: Boolean(scene.initialLevel?.background?.src), notes: /** @type {{key: string, x: number, y: number}[]} */ (scene.notes.contents.map((/** @type {any} */ n) => ({ key: [n.getFlag("sots-extras", "pin"), n.pageId, n.text].join(" "), x: n.x, y: n.y }))).sort((x, y) => x.key.localeCompare(y.key)) };
    }, id);
    try {
      await importBook(gm, map);
      const like = await pins(map.like);
      expect(like.notes.length).toBeGreaterThan(0);
      const own = await pins(`${map.id}.art1`);
      expect({ size: own.size, src: own.src, keys: own.notes.map((n) => n.key) }).toEqual({ size: like.size, src: true, keys: like.notes.map((n) => n.key) });
      const { scale, x, y } = map.moved;
      expect(own.notes.filter((n, i) => Math.hypot(n.x - like.notes[i].x * scale - x, n.y - (like.notes[i].y + ABOVE) * scale - y + ABOVE) > NEAR), "each pin stands over what the map prints").toEqual([]);
      expect(await player.evaluate((id) => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "import")?.id === id)?.visible ?? false, `${map.id}.art1`)).toBe(false);
    } finally {
      await takeOut(gm, map.id);
    }
    expect(await made(gm, map.id)).toEqual([]);
    expect((await pins(map.like)).notes.length).toBeGreaterThan(0);
  });
}
