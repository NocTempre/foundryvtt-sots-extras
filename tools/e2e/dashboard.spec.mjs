/**
 * The GM dashboard over an imported Losing Face (the user's own PDF, named by
 * SOTS_PDF_LF; skipped without it): a scene's clues show who at the table can
 * find each, a core clue still owed is flagged with the wild cards that can
 * give it, marking a clue found shows its follow-up, and a re-import keeps
 * what was found. What it made is deleted after.
 */
import fs from "node:fs";
import { each, expect, test, toPageOf } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { begin, cleanup, drawer, goPart, importBook, moveTo, navTo, pdf, register } from "./lf.mjs";

const PARTY = "sots-extras dashboard party";

test("the dashboard shows who can find each clue, owes core clues and keeps what is found", { tag: ["@core.2.7", "@core.51.9", "@core.212.20", "@lf.3.1"] }, async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(300_000);
  await cleanup(gm);
  const kept = await gm.evaluate(() => ({ dashboard: /** @type {any} */ (game).settings.get("sots-extras", "dashboard"), art: /** @type {any} */ (game).settings.get("sots-extras", "art"), theme: /** @type {any} */ (game).settings.get("sots-extras", "themeArt"), rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), party: /** @type {any} */ (game).settings.get("sots-extras", "party") }));
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "dashboard", {}));
  try {
    await haveBook(gm);
    // whom a book brings sits at no table until the GM picks them
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      const actorIds = g.actors.filter((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf").map((/** @type {any} */ a) => a.id);
      const party = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "party", system: { actorIds } });
      await g.settings.set("sots-extras", "party", party.id);
    }, PARTY);
    await gm.evaluate(async () => {
      const { DashboardApp } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
      await new DashboardApp().render({ force: true });
    });
    const dash = gm.locator("#sots-extras-dashboard");
    // what to look for, read from the import itself so no printed name sits in this file
    const foePages = Object.fromEntries(Object.values(register.entries).filter((e) => e.kind === "foes").flatMap((e) => (e.rows ?? []).map((row) => [`lf.${row.key}`, row.page])));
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
      const foe = (/** @type {string} */ uuid) => {
        const a = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
        return { id: a.id, name: a.name, page: pages[a.getFlag("sots-extras", "import")?.id] };
      };
      const second = foe(scene(2).foes[0]);
      // a foe whose statblock is printed before the scenes, offered in a later one
      const later = scenes.flatMap((/** @type {any} */ x) => (x.foes ?? []).map((/** @type {string} */ u) => ({ n: x.n, ...foe(u) }))).find((/** @type {any} */ f) => f.page < scene(1).from);
      const path = clues.find((/** @type {any} */ c) => c.scenes?.includes(2)).id;
      return { followed, follower, path, second, later };
    }, foePages);
    expect(book.later, "a foe printed before the scenes is offered in one").toBeTruthy();
    // Foundry's scene navigation lists the adventure's title scene and its five scenes
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).scenes.filter((/** @type {any} */ s) => s.navigation && s.getFlag("sots-extras", "adventure")).length)).toBe(6);
    await begin(gm);
    // Scene 1 opens with no way out found, and a pregen holds a wild card
    await expect(dash.locator(".sots-dashboard-owed")).toContainText("No way out");
    await expect(dash.locator(".sots-dashboard-owed")).toContainText("Wild cards");
    const clues = dash.locator(".sots-dashboard-clue");
    const before = await clues.count();
    expect(before).toBeGreaterThan(10);
    // a core clue with a follow-up: finding it shows the clue that follows
    const followed = dash.locator(`[data-clue="${book.followed}"]`);
    // its section's tab opens it
    await goPart(gm, Number(await followed.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))));
    await expect(followed.locator(".sots-mark").nth(1)).toBeVisible();
    await expect(followed.locator(".sots-clue-sub"), "someone at the table can find it").not.toContainText("no one here");
    // the GM sees its follow-up already, dimmed, saying what it waits on
    const follower = dash.locator(`[data-clue="${book.follower}"]`);
    await expect(follower).toHaveClass(/is-gated/u);
    await expect(follower.locator(".sots-clue-sub")).toContainText("Waits for");
    // hero-first: look through each hero in the cast until one is not dimmed there, and mark it found by them
    let revealed = false;
    for (const face of await each(dash.locator("button.sots-screen-face[data-action=look]"))) {
      await face.click();
      await expect(face).toHaveAttribute("aria-pressed", "true");
      revealed = !(await followed.getAttribute("class"))?.includes("is-dim");
      if (revealed) await followed.locator("[data-state=clue]").click();
      await face.click();
      if (revealed) break;
    }
    expect(revealed, "a hero in the cast is offered it").toBe(true);
    await expect(clues).toHaveCount(before);
    await expect(followed.locator(".sots-clue-sub")).toContainText("Found by");
    await expect(follower).not.toHaveClass(/is-gated/u);
    // Not found takes the heroes' copies back too, so no list still says who found it
    const holders = () => gm.evaluate((key) => {
      const g = /** @type {any} */ (game);
      const world = g.items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && (i.system.key || i.id) === key);
      return g.actors.filter((/** @type {any} */ a) => a.items.some((/** @type {any} */ i) => i.getFlag("sots-extras", "sourceClue") === world.uuid)).length;
    }, book.followed);
    await expect.poll(holders).toBe(1);
    await followed.locator("[data-state=none]").click();
    await expect.poll(holders).toBe(0);
    await expect(follower).toHaveClass(/is-gated/u);
    // with no hero picked one click finds it for the table: one core clue is enough to move on, and one that leads to a scene names it
    await followed.locator("[data-state=clue]").click();
    await expect(followed).toHaveClass(/is-clue/u);
    await expect(dash.locator(".sots-dashboard-clear")).toContainText("No clue found yet says where to");
    expect(await holders()).toBe(0);
    const path = dash.locator(`[data-clue="${book.path}"]`);
    await goPart(gm, Number(await path.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))));
    await path.locator("[data-state=clue]").click();
    await expect(dash.locator(".sots-dashboard-clear")).toContainText("The way is open to");
    await path.locator("[data-state=none]").click();
    await expect(dash.locator(".sots-dashboard-clear")).toContainText("No clue found yet says where to");
    await goPart(gm, Number(await followed.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))));
    await followed.locator("[data-state=none]").click();
    await expect(dash.locator(".sots-dashboard-owed")).toBeVisible();
    await followed.locator("[data-action=clueRead]").click();
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await dash.screenshot({ path: "aia-tmp/shots/dashboard.png" });
    // what players may see keeps the book's GM notes out
    const texts = await dash.locator(".sots-dashboard-text").allTextContents();
    expect(texts).toHaveLength(1);
    expect(texts.some((x) => x.includes("["))).toBe(false);
    // the players see which abilities would find a clue only once the GM shows it
    const tries = () => gm.evaluate(() => (/** @type {any} */ (game).settings.get("sots-extras", "stage").tries ?? []).length);
    await expect(dash.locator("[data-action=hints]")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(tries).toBe(0);
    await toPageOf(dash.locator("[data-action=hints]"));
    await dash.locator("[data-action=hints]").click();
    await expect.poll(tries).toBeGreaterThan(0);
    await dash.locator("[data-action=hints]").click();
    await expect.poll(tries).toBe(0);
    await toPageOf(followed);
    // the ways out are named, not buttons: Foundry's navigation is where the table moves on
    await expect(dash.locator(".sots-scene-out[data-scene=\"2\"]")).toHaveText(await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "lf" && s.getFlag("sots-extras", "adventure").n === 2).name));
    await expect(dash.locator("[data-action=go], [data-action=makeCurrent], [data-action=leavePrep], .sots-screen-map [role=button]")).toHaveCount(0);
    await moveTo(gm, 2);
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "2");
    // the scenes live in Foundry's navigation alone: the bar has no picker or trail of its own
    await expect(dash.locator(".sots-dashboard-trail, select[name=scene]")).toHaveCount(0);
    // the table's scene is Foundry's active one, so every seat's navigation follows
    const activeN = () => gm.evaluate(() => Number(/** @type {any} */ (game).scenes.active?.getFlag("sots-extras", "adventure")?.n));
    await expect.poll(activeN).toBe(2);
    await expect(dash.locator(".sots-screen-foot")).toContainText(book.second.name);
    // the fight is Foundry's to make and begin: the Stage Manager has no button for it
    await drawer(gm, "cast");
    await expect(dash.locator("[data-action=ready]")).toHaveCount(0);
    // the foe printed before the scenes shows in the scene that names it
    await navTo(gm, book.later.n);
    await expect(dash.locator(".sots-screen-foot")).toContainText(book.later.name);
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
    await followed.locator("[data-state=clue]").click();
    await expect(followed).toHaveClass(/is-clue/u);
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
    // a clue whose GM note says where it leads holds the link; one the GM emptied stays empty
    const paths = () => gm.evaluate(() => /** @type {any} */ (game).items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === "lf" && /path to Scene \d/iu.test(i.system.gm)).map((/** @type {any} */ i) => ({ id: i.id, links: i.system.scenes.length + i.system.beats.length })));
    const linked = await paths();
    expect(linked).toHaveLength(5);
    expect(linked.every((/** @type {any} */ x) => x.links === 1), "each path the book prints is a link").toBe(true);
    await gm.evaluate((id) => /** @type {any} */ (game).items.get(id).update({ "system.scenes": [], "system.beats": [] }), linked[0].id);
    await importBook(gm);
    expect((await paths()).filter((/** @type {any} */ x) => !x.links).map((/** @type {any} */ x) => x.id)).toEqual([linked[0].id]);
    await expect(dash.locator(`[data-clue="${book.followed}"].is-clue`)).toBeVisible();
    expect(await handMade()).toEqual({ wild: ["sway"], line: true });
  } finally {
    // whatever happened, the world goes back as it was
    await gm.evaluate(async ({ was, party }) => {
      const g = /** @type {any} */ (game);
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close();
      await g.settings.set("sots-extras", "dashboard", was.dashboard);
      await g.settings.set("sots-extras", "art", was.art);
      await g.settings.set("sots-extras", "themeArt", was.theme);
      await g.settings.set("sots-extras", "rules", was.rules);
      await g.settings.set("sots-extras", "party", was.party);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.type === "party" && x.name === party)) await a.delete();
    }, { was: kept, party: PARTY });
    await cleanup(gm);
  }
});
