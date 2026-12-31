/**
 * The books for the specs: Losing Face's register and the user's own PDF of it
 * (named by SOTS_PDF_LF), a book imported through the importer window, and a
 * cleanup that deletes what an import made.
 */
import fs from "node:fs";
import { expect, quiet } from "./fixtures.mjs";

export const register = /** @type {{entries: Record<string, {kind: string, page: number, rows?: {key: string, page: number}[]}>}} */ (JSON.parse(fs.readFileSync("register/lf.json", "utf8")));

export const pdf = process.env.SOTS_PDF_LF;

/**
 * @param {import("@playwright/test").Page} gm
 * @param {string} [id] the book's id
 */
export const cleanup = (gm, id = "lf") =>
  gm.evaluate(async (book) => {
    const g = /** @type {any} */ (game);
    // what it says of the rules, as taking the book out does it
    const { setBookRules } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
    await setBookRules(book, null);
    // a book of several adventures names each after itself
    const its = (/** @type {unknown} */ name) => name === book || String(name).startsWith(`${book}.`);
    // its fights first, before the foes and scenes they stand on
    for (const c of g.combats.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === book)) await c.delete();
    // tokens the dashboard placed for the book's foes go with them
    const cast = new Set(g.actors.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === book).map((/** @type {any} */ x) => x.id));
    for (const scene of g.scenes) {
      const ids = scene.tokens.filter((/** @type {any} */ t) => cast.has(t.actorId)).map((/** @type {any} */ t) => t.id);
      if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
    }
    for (const a of g.actors.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === book)) await a.delete();
    // the adventure's Scenes, Clue and Open question items, and the setting's maps
    for (const s of g.scenes.filter((/** @type {any} */ x) => its(x.getFlag("sots-extras", "adventure")?.book) || x.getFlag("sots-extras", "import")?.book === book)) await s.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => ["sots-extras.clue", "sots-extras.question"].includes(x.type) && its(x.system.book))) await i.delete();
    // the book's foe special definitions, in its folder or out of it
    for (const i of g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.ability" && [x.getFlag("sots-extras", "import")?.book, x.folder?.getFlag("sots-extras", "book")].includes(book))) await i.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => its(x.getFlag("sots-extras", "book")))) await f.delete();
    for (const p of g.packs.filter((/** @type {any} */ x) => x.collection.startsWith(`world.sots-${book}-`))) await p.deleteCompendium();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === book)) await j.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => x.type === "JournalEntry" && x.getFlag("sots-extras", "book") === book)) await f.delete();
    for (const x of g.tables.filter((/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === book)) await x.delete();
    // the table's Leads journals and the stage go with the adventure
    for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "leads"))) await j.delete();
    await g.settings.set("sots-extras", "stage", {});
    // the shelf's note of its last import
    const shelf = { ...g.settings.get("sots-extras", "books") };
    Reflect.deleteProperty(shelf, book);
    await g.settings.set("sots-extras", "books", shelf);
    // and what was typed over the book's readings
    await g.settings.set("sots-extras", "readings", g.settings.get("sots-extras", "readings").filter((/** @type {any} */ r) => r[0] !== book));
    await g.settings.set("sots-extras", "library", g.settings.get("sots-extras", "library").filter((/** @type {any} */ e) => e.book !== book));
  }, id);

/**
 * The importer's window, opened.
 * @param {import("@playwright/test").Page} gm
 */
export async function openImporter(gm) {
  await gm.evaluate(async () => {
    const { ImporterApp } = await import(new URL("/modules/sots-extras/scripts/importer/importer.mjs", location.href).href);
    await new ImporterApp().render({ force: true });
  });
  return gm.locator("#sots-extras-importer");
}

/** Closes the importer's window, if it is open. */
export const shutImporter = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());

/**
 * Adds a PDF as the GM does, for this visit alone.
 * @param {import("@playwright/test").Locator} app
 * @param {{label: string, file: string|undefined}} book
 */
export async function addPdf(app, { label, file }) {
  await app.locator("[name=keep]").uncheck();
  await app.locator("input[type=file]").setInputFiles(String(file));
  await expect(app.locator(".sots-importer-status")).toHaveText(`${label} can be read until you reload.`, { timeout: 180_000 });
}

/**
 * Reads a book or a site in the Inspect tab.
 * @param {import("@playwright/test").Locator} app
 * @param {string} id
 */
export async function lookAt(app, id) {
  await app.locator("[data-action=tab][data-tab=inspect]").click();
  await app.locator("select[name=source]").selectOption(id);
  await expect(app.locator(".sots-importer-item").first()).toBeVisible({ timeout: 600_000 });
}

/**
 * Ticks these articles in the Inspect tab and nothing else.
 * @param {import("@playwright/test").Locator} app
 * @param {string[]} articles
 */
export async function tickOnly(app, articles) {
  const every = app.locator(".sots-importer-all .sots-importer-check");
  // all of them, then none, whatever was ticked
  if ((await every.getAttribute("aria-pressed")) !== "true") await every.click();
  await expect(every).toHaveAttribute("aria-pressed", "true");
  await every.click();
  await expect(app.locator(".sots-importer-item .is-kept")).toHaveCount(0);
  for (const key of articles) await app.locator(`.sots-importer-check[data-group=${key}]`).click();
  await expect(app.locator(".sots-importer-group .is-kept")).toHaveCount(articles.length);
}

/**
 * Waits for the report of an import that went through: the core book took up to 690 s on a busy machine.
 * @param {import("@playwright/test").Locator} app
 */
export async function finished(app) {
  await expect(app.locator(".sots-importer-progress [role=status]")).toHaveText(/^Import finished: /u, { timeout: 1_500_000 });
  await expect(app.locator(".sots-importer-source[data-state=failed]")).toHaveCount(0);
}

/**
 * Writes what is ticked, and waits for the report.
 * @param {import("@playwright/test").Locator} app
 */
export async function importTicked(app) {
  await app.locator("[data-action=importTicked]").click();
  await finished(app);
}

/**
 * Drags a book's ready-made heroes in from their compendium, as the GM does with those who are played; one here already stays alone.
 * @param {import("@playwright/test").Page} gm
 * @param {string} book
 */
export const dragHeroes = (gm, book) => gm.evaluate(async (name) => {
  const g = /** @type {any} */ (game);
  const pack = g.packs.get(`world.${name}`);
  const here = new Set(g.actors.map((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.id));
  for (const d of (await pack?.getDocuments()) ?? []) if (!here.has(d.getFlag("sots-extras", "import").id)) await g.actors.importFromCompendium(pack, d.id);
}, `sots-${book}-heroes`);

/**
 * Imports a book, all of it, low matches too, and drags its ready-made heroes
 * in. For a test about the import: any other has the book by `haveBook`
 * (books.mjs). Not by way of the Inspect tab, which reads the book for itself.
 * @param {import("@playwright/test").Page} gm
 * @param {{id: string, label: string, file: string|undefined}} [book]
 */
export async function importBook(gm, book = { id: "lf", label: "Losing Face", file: pdf }) {
  const app = await openImporter(gm);
  const run = (/** @type {boolean} */ isStart) => gm.evaluate(async ([id, starts]) => {
    const { everything, picked, runImport } = await import(new URL("/modules/sots-extras/scripts/importer/import-run.mjs", location.href).href);
    if (!starts) return picked.has(id);
    const job = (await everything()).jobs.find((/** @type {any} */ j) => j.id === id);
    const over = runImport([{ ...job, skip: new Set() }]);
    /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer").changeTab("report", "primary");
    await over;
    return true;
  }, /** @type {const} */ ([book.id, isStart]));
  // one picked for an earlier import is there until the page goes
  if (!(await run(false))) await addPdf(app, book);
  await run(true);
  await finished(app);
  await shutImporter(gm);
  await dragHeroes(gm, book.id);
  await runs(gm, book.id);
}

/** A picture is looked at this wide, but for its edge, where torn paper or a frame shows. */
const LOOKED = { width: 200, edge: 20 };
/** Two points side by side this far apart are a line or a letter, not the grain of paper. */
const INK = 25;
/** The least part of a picture that is drawn on, of 100: bare paper has none, and the faintest figure 7. */
const DRAWN_ON = 2;

/**
 * Every picture a book's import put somewhere, by its file: on a character, an item, a journal page or a row of a rules table, or over a journal.
 * @param {import("@playwright/test").Page} gm
 * @param {string} book
 * @returns {Promise<string[]>}
 */
function placedPictures(gm, book) {
  return gm.evaluate(async (id) => {
    const { game: g } = /** @type {any} */ (globalThis);
    const packs = g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${id}-`));
    const docs = [...g.actors, ...g.journal, ...(await Promise.all(packs.map((/** @type {any} */ p) => p.getDocuments()))).flat()];
    const files = docs.flatMap((/** @type {any} */ d) => [d.img, d.getFlag("sots-extras", "ribbon"), ...(d.pages?.map((/** @type {any} */ p) => p.src) ?? [])]).concat(g.tables.contents.flatMap((/** @type {any} */ x) => x.results.contents.map((/** @type {any} */ y) => y.getFlag("sots-extras", "row")?.img)));
    return [...new Set(files.filter((/** @type {unknown} */ f) => String(f).includes(`/${id}-art`)).map(String))];
  }, book);
}

/**
 * The world's clues whose words for the players hold what the book tells the GM: a page or scene to turn to, or the mark of a core clue.
 * @param {import("@playwright/test").Page} gm
 * @returns {Promise<string[]>} each as its adventure and key
 */
export const cluesTelling = (gm) => gm.evaluate(() => /** @type {any} */ (game).items
  .filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && /\bpp?\.\s?\d|\bcore (?:clue|lead)\b|\bsee (?:scene|page)\b/iu.test(i.system.text))
  .map((/** @type {any} */ i) => `${i.system.book} ${i.system.key}`));

/**
 * The pictures the register gives a place that an import did not put anywhere.
 * @param {import("@playwright/test").Page} gm
 * @param {string} book
 * @returns {Promise<string[]>} their keys
 */
export async function lostPictures(gm, book) {
  const placed = await placedPictures(gm, book);
  const { entries } = JSON.parse(fs.readFileSync(new URL(`../../register/${book}.json`, import.meta.url), "utf8"));
  // a map lies on its scenes; the sheets' own art and the spare pictures wait in the picker
  return Object.keys(entries).filter((key) => entries[key].kind === "art" && !entries[key].spare && !["map", "logo", "paper"].includes(entries[key].use) && !placed.some((f) => f.endsWith(`-${key}.webp`)));
}

/**
 * The pictures a book's import placed that show nothing, such as
 * the bare paper under a letter or behind a sidebar.
 * @param {import("@playwright/test").Page} gm
 * @param {string} book
 * @returns {Promise<string[]>} their files
 */
export async function barePictures(gm, book) {
  return gm.evaluate(async ([files, { width, edge }, ink, least]) => {
    const bare = [];
    for (const src of files) {
      const picture = await createImageBitmap(await (await fetch(new URL(src, location.origin).href, { cache: "no-store" })).blob());
      const height = Math.round((width * picture.height) / picture.width);
      const context = /** @type {OffscreenCanvasRenderingContext2D} */ (new OffscreenCanvas(width, height).getContext("2d"));
      context.fillStyle = "white";
      context.fillRect(0, 0, width, height);
      context.drawImage(picture, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      const at = (/** @type {number} */ x, /** @type {number} */ y) => data[(y * width + x) * 4];
      let [seen, drawn] = [0, 0];
      for (let y = edge; y < height - edge; y++) {
        for (let x = edge; x < width - edge; x++) {
          seen++;
          if (Math.abs(at(x, y) - at(x + 1, y)) > ink || Math.abs(at(x, y) - at(x, y + 1)) > ink) drawn++;
        }
      }
      if (drawn * 100 < seen * least) bare.push(src);
    }
    return bare;
  }, /** @type {const} */ ([await placedPictures(gm, book), LOOKED, INK, DRAWN_ON]));
}

/**
 * Takes a book out as a GM does, from the importer's shelf.
 * @param {import("@playwright/test").Page} gm
 * @param {string} book or what a site's articles are stamped with
 * @param {(name: string) => string} [shot] where a picture of each window goes
 */
export async function takeOut(gm, book, shot) {
  const app = await openImporter(gm);
  // a site's articles have a page of their own
  if (book.startsWith("web-")) await app.locator('.sots-tabs [data-tab="articles"]').click();
  const button = app.locator(`[data-action=takeOut][data-source=${book}]`);
  await expect(button).toBeVisible();
  if (shot) await gm.screenshot({ path: shot("take-out.png") });
  await button.click();
  const list = gm.locator(".sots-take-out");
  await expect(list.locator("[data-line]").first()).toBeVisible();
  if (shot) await gm.screenshot({ path: shot("take-out-list.png") });
  await list.locator("button[data-action=ok]").click();
  await expect(button).toHaveCount(0, { timeout: 120_000 });
  await shutImporter(gm);
}

/**
 * The screen runs a book's adventure, not one the world already had.
 * @param {import("@playwright/test").Page} gm
 * @param {string} book
 */
export async function runs(gm, book) {
  await gm.evaluate(async (id) => {
    const g = /** @type {any} */ (game);
    const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === id && j.getFlag("sots-extras", "adventure"));
    if (journal) await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal.id });
  }, book);
}

/**
 * The running adventure's scene `n`, once Foundry's navigation lists it: the world may hold another adventure, and the bar changes a moment after the pick.
 * @param {import("@playwright/test").Page} gm
 * @param {number} n
 * @returns {Promise<string>} the Scene's id
 */
async function onBar(gm, n) {
  const id = () => gm.evaluate(async (k) => {
    const { running } = await import(new URL("/modules/sots-extras/scripts/dashboard/table-record.mjs", location.href).href);
    const a = (/** @type {any} */ s) => s.getFlag("sots-extras", "adventure");
    return /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.navigation && a(s)?.journal === running()?.id && Number(a(s).n) === k)?.id ?? "";
  }, n);
  await expect.poll(id).not.toBe("");
  return id();
}

/**
 * Opens the running adventure's scene `n` from Foundry's own scene navigation,
 * as a GM does to prepare it on the scene screen.
 * @param {import("@playwright/test").Page} gm
 * @param {number} n
 */
export async function navTo(gm, n) {
  const id = await onBar(gm, n);
  // Foundry changes no scene while it still draws one
  await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading));
  const item = gm.locator(`#scene-navigation .scene[data-scene-id="${id}"]`);
  await quiet();
  // the navigation shows the other scenes once expanded, as a click on its toggle does
  if (!(await item.isVisible())) await gm.locator("#scene-navigation [data-action=toggleExpand]").click();
  await item.click();
}

/**
 * Moves the table to the running adventure's scene `n`, by Activate in the
 * menu Foundry's own scene navigation gives each scene.
 * @param {import("@playwright/test").Page} gm
 * @param {number} n
 */
export async function moveTo(gm, n) {
  await activate(gm, await onBar(gm, n));
}

/**
 * Activates a scene from the menu of its entry in Foundry's scene navigation.
 * @param {import("@playwright/test").Page} gm
 * @param {string} id the Scene's
 */
export async function activate(gm, id) {
  // the menu has no Activate for the scene already active
  if (await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x)?.active, id)) return;
  // Foundry changes no scene while it still draws one
  await gm.waitForFunction(() => {
    const c = /** @type {any} */ (globalThis).canvas;
    return !c.loading;
  });
  const item = gm.locator(`#scene-navigation .scene[data-scene-id="${id}"]`).first();
  await quiet();
  if (!(await item.isVisible())) await gm.locator("#scene-navigation [data-action=toggleExpand]").click();
  await item.click({ button: "right" });
  await gm.locator("#context-menu .context-item", { hasText: "Activate" }).first().click();
  await expect.poll(() => gm.evaluate((x) => Boolean(/** @type {any} */ (game).scenes.get(x)?.active), id)).toBe(true);
}

/**
 * From the title scene, which an adventure opens on, to the
 * book's first scene; done once every seat given has drawn it.
 * @param {import("@playwright/test").Page} gm
 * @param {...import("@playwright/test").Page} others
 */
export async function begin(gm, ...others) {
  const screen = gm.locator("#sots-extras-dashboard .sots-screen");
  await expect(screen).toHaveAttribute("data-n", "0");
  await moveTo(gm, 1);
  await expect(screen).toHaveAttribute("data-n", "1");
  for (const page of [gm, ...others]) {
    await page.waitForFunction(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c?.ready && !c.loading && Number(c.scene?.getFlag("sots-extras", "adventure")?.n) === 1;
    }, null, { timeout: 30_000 });
  }
}

/**
 * Clicks one of the module's tools in Foundry's scene controls, opening its group first.
 * @param {import("@playwright/test").Page} page
 * @param {string} tool
 */
export async function rail(page, tool) {
  // Foundry draws its scene tools again once a scene is up: a click before that can be lost. A world may have no scene on, so `ready` isn't asked for
  await page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading));
  const button = page.locator(`#scene-controls-tools [data-tool="${tool}"]`);
  const name = await page.evaluate((id) => Object.values(/** @type {any} */ (globalThis).ui.controls.controls).find((c) => c.name.startsWith("sots") && id in c.tools)?.name, tool);
  const group = page.locator(`#scene-controls [data-control="${name}"]`);
  if ((await group.getAttribute("aria-pressed")) !== "true") await group.click();
  await button.click();
  // off the button, so its tooltip covers nothing
  await page.mouse.move(700, 4);
}

/**
 * Opens one of the scene screen's drawers, unless it is open already.
 * @param {import("@playwright/test").Page} page
 * @param {string} pane
 */
export async function drawer(page, pane) {
  const open = page.locator(`#sots-extras-dashboard [data-pane="${pane}"]`);
  // each moment of play has its own drawer open: asked while the scene still changes, one about to open is pressed shut
  await quiet();
  if (!(await open.isVisible())) await rail(page, pane);
  await open.waitFor({ state: "visible" });
}

/**
 * Takes the party to a part of the open scene by its place in the row, as the GM does: opened to read, then "Go here". The drawer open before is open again.
 * @param {import("@playwright/test").Page} page the GM's
 * @param {number|string} at its place in the row, or its id
 */
export async function goPart(page, at) {
  const dash = page.locator("#sots-extras-dashboard");
  const step = dash.locator(typeof at === "number" ? `.sots-screen-beats [data-table-row="${at}"] button[data-part]` : `.sots-screen-beats button[data-part="${at}"]`);
  const drawers = dash.locator("[data-pane]:not(.is-folded)");
  await quiet();
  const pane = await drawers.count() ? await drawers.first().getAttribute("data-pane") : "";
  await step.click();
  await dash.locator("[data-pane=notes]").waitFor({ state: "visible" });
  if (await step.getAttribute("aria-current") !== "step") {
    await expect(step).toHaveAttribute("aria-pressed", "true");
    await dash.locator("[data-action=beatGo]").click();
  } else if (await step.evaluate((el) => el.classList.contains("is-out"))) await dash.locator("[data-action=beatGo]").click();
  await expect(step).toHaveAttribute("aria-current", "step");
  await expect(step).not.toHaveClass(/is-out/u);
  if (pane && pane !== "notes") await drawer(page, pane);
}

/**
 * The scenes of every imported adventure that have two parts of one name, an article or a map's key aside, but for a way in that the book itself names as the room it leads to: a place told of in the text and drawn on the map is one part. Counted, never named.
 * @param {import("@playwright/test").Page} gm
 * @returns {Promise<{scene: string, twice: number}[]>}
 */
export const placesTwice = (gm) => gm.evaluate(async () => {
  const g = /** @type {any} */ (game);
  const { beatsOf } = await import(new URL("/modules/sots-extras/scripts/adventure/beats.mjs", location.href).href);
  const plain = (/** @type {string} */ title) => title.toLowerCase().replace(/^[\d.\s]+/u, "").replace(/\b(?:the|a|an)\b/gu, "").replace(/[^\p{L}\d]+/gu, " ").trim();
  return g.scenes.contents.flatMap((/** @type {any} */ s) => {
    const a = s.getFlag("sots-extras", "adventure");
    // the core book has a way of sneaking in (p. 367) named as the room it leads to (p. 372); b8 in a world imported before the parts had their own ids
    const wayIn = (/** @type {any} */ b) => a.book === "core" && ["beat23", "b8"].includes(b.id);
    // a book's heading and its first subheading may have one name: two parts of the text in a row, neither of them a place
    const parts = a ? beatsOf(a).filter((/** @type {any} */ b) => !wayIn(b)).map((/** @type {any} */ b) => ({ name: plain(b.title), place: Boolean(b.place || b.spot) })) : [];
    const names = parts.filter((/** @type {any} */ b, /** @type {number} */ i) => b.name && !(i && parts[i - 1].name === b.name && !b.place && !parts[i - 1].place)).map((/** @type {any} */ b) => b.name);
    const twice = names.length - new Set(names).size;
    return twice ? [{ scene: `${a.book} ${a.n}`, twice }] : [];
  });
});
