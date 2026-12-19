/**
 * The GM dashboard over an imported Losing Face (the user's own PDF, named by
 * SOTS_PDF_LF; skipped without it): a scene's clues show who at the table can
 * find each, a core clue still owed is flagged with the wild cards that can
 * give it, marking a clue found shows its follow-up, and a re-import keeps
 * what was found. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { begin, cleanup, drawer, importBook, navTo, pdf, register } from "./lf.mjs";

test("the dashboard shows who can find each clue, owes core clues and keeps what is found", async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(300_000);
  await cleanup(gm);
  const kept = await gm.evaluate(() => ({ dashboard: /** @type {any} */ (game).settings.get("sots-extras", "dashboard"), art: /** @type {any} */ (game).settings.get("sots-extras", "art"), theme: /** @type {any} */ (game).settings.get("sots-extras", "themeArt"), rules: /** @type {any} */ (game).settings.get("sots-extras", "rules") }));
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "dashboard", {}));
  const combatBefore = await gm.evaluate(() => /** @type {any} */ (game).combat?.id ?? null);
  /** @type {string|null} */
  let readied = null;
  try {
    await importBook(gm);
    await gm.evaluate(async () => {
      const { DashboardApp } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
      await new DashboardApp().render({ force: true });
    });
    const dash = gm.locator("#sots-extras-dashboard");
    // what to look for, read from the import itself so no printed name sits in this file
    const foePages = Object.fromEntries(Object.entries(register.entries).filter(([, e]) => e.kind === "foe").map(([k, e]) => [`lf.${k}`, e.page]));
    const book = await gm.evaluate((pages) => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "lf" && j.getFlag("sots-extras", "adventure"));
      const scenes = /** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(journal);
      // scene 0 is the title scene: the book's own begin at 1
      const scene = (/** @type {number} */ n) => scenes.find((/** @type {any} */ x) => x.n === n);
      const clues = scene(1).sections.flatMap((/** @type {any} */ x) => x.clues);
      // a core clue in Scene 1 that another clue follows
      const followed = clues.find((/** @type {any} */ c) => c.core && clues.some((/** @type {any} */ f) => f.after === c.id)).id;
      const follower = clues.find((/** @type {any} */ f) => f.after === followed).id;
      const foe = (/** @type {string} */ uuid) => { const a = /** @type {any} */ (foundry.utils.fromUuidSync(uuid)); return { id: a.id, name: a.name, page: pages[a.getFlag("sots-extras", "import")?.id] }; };
      const second = foe(scene(2).foes[0]);
      // a foe whose statblock is printed before the scenes, offered in a later one
      const later = scenes.flatMap((/** @type {any} */ x) => (x.foes ?? []).map((/** @type {string} */ u) => ({ n: x.n, ...foe(u) }))).find((/** @type {any} */ f) => f.page < scene(1).from);
      return { followed, follower, second, later };
    }, foePages);
    expect(book.later, "a foe printed before the scenes is offered in one").toBeTruthy();
    // Foundry's scene navigation lists the adventure's title scene and its five scenes
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).scenes.filter((/** @type {any} */ s) => s.navigation && s.getFlag("sots-extras", "adventure")).length)).toBe(6);
    await begin(gm);
    // Scene 1 opens with its core clues owed, and a pregen holds a wild card
    await expect(dash.locator(".sots-dashboard-owed")).toContainText("core clues");
    await expect(dash.locator(".sots-dashboard-owed")).toContainText("Wild cards");
    const clues = dash.locator(".sots-dashboard-clue");
    const before = await clues.count();
    expect(before).toBeGreaterThan(10);
    // a core clue with a follow-up: finding it shows the clue that follows
    const followed = dash.locator(`[data-clue="${book.followed}"]`);
    // its section's tab opens it
    await dash.locator(`[data-action=beatTo][data-section="${await followed.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))}"]`).click();
    await expect(followed.locator(".sots-dashboard-core")).toBeVisible();
    expect(await followed.locator(".sots-dashboard-chip.is-held").count(), "someone at the table can find it").toBeGreaterThan(0);
    // the GM sees its follow-up already, dimmed, saying what it waits on
    const follower = dash.locator(`[data-clue="${book.follower}"]`);
    await expect(follower).toHaveClass(/is-gated/);
    await expect(follower.locator(".sots-dashboard-after")).toContainText("Shows once found");
    // hero-first: look through each hero in the cast until one is offered it, and reveal it by them
    let revealed = false;
    for (const face of await dash.locator("button.sots-screen-face[data-action=look]").all()) {
      await face.click();
      const offered = dash.locator(`.sots-dashboard-looking li[data-clue="${book.followed}"]`);
      if ((revealed = (await offered.count()) > 0)) await offered.locator("[data-action=found]").click();
      await face.click();
      if (revealed) break;
    }
    expect(revealed, "a hero in the cast is offered it").toBe(true);
    await expect(clues).toHaveCount(before);
    await expect(followed.locator(".sots-dashboard-found")).toContainText("Found by");
    await expect(follower).not.toHaveClass(/is-gated/);
    // Unfound takes the heroes' copies back too, so no list still says who found it
    const holders = () => gm.evaluate((key) => {
      const g = /** @type {any} */ (game);
      const world = g.items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && (i.system.key || i.id) === key);
      return g.actors.filter((/** @type {any} */ a) => a.items.some((/** @type {any} */ i) => i.getFlag("sots-extras", "sourceClue") === world.uuid)).length;
    }, book.followed);
    expect(await holders()).toBe(1);
    await followed.locator("[data-action=unfound]").click();
    await expect.poll(holders).toBe(0);
    await expect(follower).toHaveClass(/is-gated/);
    // revealed with no hero picked, it asks by whom
    await followed.locator("[data-action=found]").click();
    const give = gm.locator(".sots-give");
    await give.locator("input[type=checkbox]:not(:disabled)").first().check();
    await give.locator("button[data-action=ok]").click();
    await expect.poll(holders).toBe(1);
    await expect(followed.locator(".sots-dashboard-found")).toContainText("Found by");
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await dash.screenshot({ path: "aia-tmp/shots/dashboard.png" });
    // what players may see keeps the book's GM notes out
    const texts = await dash.locator(".sots-dashboard-text").allTextContents();
    expect(texts.some((x) => x.includes("["))).toBe(false);
    // the GM's switch hides from the players which abilities would find a clue, and brings it back
    const tries = () => gm.evaluate(() => (/** @type {any} */ (game).settings.get("sots-extras", "stage").tries ?? []).length);
    await expect.poll(tries).toBeGreaterThan(0);
    await dash.locator("[data-action=hints]").click();
    await expect.poll(tries).toBe(0);
    await expect(dash.locator("[data-action=hints]")).toHaveAttribute("aria-pressed", "false");
    await dash.locator("[data-action=hints]").click();
    await expect.poll(tries).toBeGreaterThan(0);
    // leaving with a core clue owed takes a second click; the trail keeps the visit
    const go = dash.locator("[data-action=go][data-scene=\"2\"]");
    await go.click();
    await expect(go).toHaveText(/go anyway/);
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1");
    await go.click();
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "2");
    // the scenes live in Foundry's navigation alone: the bar has no picker or trail of its own
    await expect(dash.locator(".sots-dashboard-trail, select[name=scene]")).toHaveCount(0);
    // the table's scene is Foundry's active one, so every seat's navigation follows
    const activeN = () => gm.evaluate(() => Number(/** @type {any} */ (game).scenes.active?.getFlag("sots-extras", "adventure")?.n));
    await expect.poll(activeN).toBe(2);
    // the scene's foe goes into the combat tracker once, however often it is readied
    await expect(dash.locator(".sots-dashboard-foes")).toContainText(book.second.name);
    await drawer(gm, "cast");
    await dash.locator("[data-action=ready]").click();
    await dash.locator("[data-action=ready]").click();
    readied = book.second.id;
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combat?.combatants.filter((/** @type {any} */ c) => c.actorId === id).length ?? 0, book.second.id)).toBe(1);
    // the foe printed before the scenes shows in the scene that names it
    await navTo(gm, book.later.n);
    await expect(dash.locator(".sots-dashboard-foes")).toContainText(book.later.name);
    // a scene with no clues says so, and owes nothing
    await navTo(gm, 5);
    await drawer(gm, "clues");
    await expect(dash.locator(".sots-dashboard-empty")).toBeVisible();
    // viewed from the navigation, it is prepared there: the table stays on Scene 2
    await expect(dash.locator(".sots-scene-prep")).toBeVisible();
    expect(await activeN()).toBe(2);
    await gm.screenshot({ path: "aia-tmp/shots/scene-navigation.png" });
    await expect(dash.locator(".sots-dashboard-owed")).toHaveCount(0);
    // a re-import rewrites the scenes and keeps what was found
    await navTo(gm, 1);
    // the GM's own wild cards and a line read aloud added by hand
    const handMade = () => gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "lf" && j.getFlag("sots-extras", "adventure"));
      const scene = g.scenes.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf" && x.getFlag("sots-extras", "adventure")?.n === 1);
      return { wild: journal.getFlag("sots-extras", "wild"), line: scene.getFlag("sots-extras", "adventure").readaloud.some((/** @type {any} */ l) => l.key === "by-hand") };
    });
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "lf" && j.getFlag("sots-extras", "adventure"));
      await journal.setFlag("sots-extras", "wild", ["sway"]);
      const scene = g.scenes.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf" && x.getFlag("sots-extras", "adventure")?.n === 1);
      const lines = scene.getFlag("sots-extras", "adventure").readaloud;
      await scene.update({ "flags.sots-extras.adventure.readaloud": [...lines, { key: "by-hand", text: "Typed by the GM.", speaker: "" }] });
    });
    expect(await handMade()).toEqual({ wild: ["sway"], line: true });
    await importBook(gm);
    await expect(dash.locator(`[data-clue="${book.followed}"] .sots-dashboard-found`)).toBeVisible();
    expect(await handMade()).toEqual({ wild: ["sway"], line: true });
  } finally {
    // whatever happened, the world goes back as it was
    await gm.evaluate(async ({ was, combat, readied }) => {
      const g = /** @type {any} */ (game);
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close();
      if (combat) for (const c of g.combats.get(combat)?.combatants.filter((/** @type {any} */ x) => x.actorId === readied) ?? []) await c.delete();
      else for (const c of g.combats.contents) await c.delete();
      await g.settings.set("sots-extras", "dashboard", was.dashboard);
      await g.settings.set("sots-extras", "art", was.art);
      await g.settings.set("sots-extras", "themeArt", was.theme);
      await g.settings.set("sots-extras", "rules", was.rules);
    }, { was: kept, combat: combatBefore, readied });
    await cleanup(gm);
  }
});
