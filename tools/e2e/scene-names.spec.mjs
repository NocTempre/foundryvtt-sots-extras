/**
 * A scene's two names: the GM reads the printed one, the players its
 * navigation name. The player's whole page (text, tooltips and labels), the
 * stage it reads and its Adventure board are searched for every printed name of
 * the adventure: one made by hand here, then Losing Face as imported. What it
 * made is deleted after. Shoots both seats to aia-tmp/shots/scene-names.
 */
import { expect, quiet, test } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, pdf } from "./lf.mjs";

const NAME = "sots-extras names book";
const HERO = "sots-extras names hero";
const SHOTS = "aia-tmp/shots/scene-names";

/** @typedef {import("@playwright/test").Page} Page */

/** The printed names a player could read now, and where. */
const leaks = (/** @type {Page} */ page, /** @type {string[]} */ printed) =>
  page.evaluate((names) => {
    const g = /** @type {any} */ (game);
    const said = [...document.body.querySelectorAll("*")].flatMap((e) => [
      ...[...e.childNodes].filter((x) => x.nodeType === 3 && !["SCRIPT", "STYLE", "TEMPLATE"].includes(e.tagName)).map((x) => String(x.textContent)),
      ...[...e.attributes].map((a) => a.value),
    ]);
    said.push(document.title, JSON.stringify(g.settings.get("sots-extras", "stage")));
    for (const j of g.journal.filter((/** @type {any} */ x) => x.visible)) for (const p of j.pages) if (p.visible) said.push(p.name, String(p.text?.content ?? ""));
    for (const m of g.messages) said.push(String(m.speaker?.alias ?? ""), m.content);
    return names.flatMap((n) => said.filter((x) => x.toLowerCase().includes(n.toLowerCase())).map((x) => `${n}: ${x.slice(0, 80)}`));
  }, printed);

const settled = (/** @type {Page[]} */ pages, /** @type {string} */ id) =>
  Promise.all(pages.map((p) => p.waitForFunction((x) => {
    const c = /** @type {any} */ (globalThis).canvas;
    return c?.ready && !c.loading && c.scene?.id === x;
  }, id)));

/**
 * Walks the table through the scenes given, with a clue of the first found by
 * the player's hero and its picture shown, reading the player's page at each stop.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} journal
 * @param {string} shot
 */
async function walk(gm, player, journal, shot) {
  const scenes = await gm.evaluate(async (id) => {
    const g = /** @type {any} */ (game);
    const adventure = g.journal.get(id);
    await g.settings.set("sots-extras", "dashboard", {});
    await g.settings.set("sots-extras", "stage", { adventure: id });
    return g.modules.get("sots-extras").api.scenesOf(adventure).filter((/** @type {any} */ s) => s.n > 0).map((/** @type {any} */ s) => ({ id: s.scene, n: s.n, title: s.title, clue: s.sections.flatMap((/** @type {any} */ x) => x.clues)[0]?.id ?? "" }));
  }, journal);
  const printed = scenes.map((/** @type {any} */ s) => s.title);
  expect(printed.length).toBeGreaterThan(1);
  const nav = (/** @type {Page} */ page, /** @type {string} */ id) => page.locator(`#scene-navigation li.scene[data-scene-id="${id}"] > .ellipsis`).first();

  const [one, two] = scenes;
  for (const s of [one, two]) {
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), s.id);
    await settled([gm, player], s.id);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").scene)).toBe(`Scene ${s.n}`);
    await expect(nav(gm, s.id)).toHaveText(s.title);
    await expect(nav(player, s.id)).toHaveText(`Scene ${s.n}`);
    expect(await leaks(player, printed), `scene ${s.n}, on the stage`).toEqual([]);
  }

  // the first scene's clue, found by the player's hero: on the hero sheet and on the Adventure board
  const clue = await gm.evaluate(async ([id, key, name]) => {
    const g = /** @type {any} */ (game);
    const { giveClue } = await import(new URL("/modules/sots-extras/scripts/adventure/found.mjs", location.href).href);
    const item = g.items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === g.journal.get(id).getFlag("sots-extras", "adventure") && String(i.system.key || i.id) === key);
    await giveClue(item, [g.actors.getName(name)]);
    return String(item.system.text);
  }, /** @type {const} */ ([journal, one.clue, HERO]));
  await player.locator('button.tool[data-tool="board"]').click();
  await expect(player.locator(".sots-board-band")).toContainText([`Scene ${one.n}`]);
  await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 300, top: 60, width: 760, height: 760 } }), HERO);
  const sheet = player.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet.getByText(clue.slice(0, 30)).first()).toBeAttached();
  await expect(sheet.locator(".sots-boxtitle", { hasText: `Scene ${one.n}` }).first()).toBeAttached();
  expect(await leaks(player, printed), "the hero sheet and the Adventure board").toEqual([]);
  await player.evaluate(async () => {
    for (const a of [...foundry.applications.instances.values()]) if (a instanceof foundry.applications.api.DocumentSheetV2) await a.close();
  });

  await player.locator('button.tool[data-tool="stage"]').click();

  // a picture of the scene, then the map
  // (the GM's screen may still be writing the stage for the clue just found: put again until it stands)
  const put = (/** @type {any} */ change) => gm.evaluate(async (c) => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), ...c });
  }, change);
  const picture = await gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).pages.find((/** @type {any} */ p) => p.getFlag("sots-extras", "follows")).uuid, journal);
  await expect(async () => {
    await put({ presented: picture, shown: [picture], mode: "stage" });
    await expect(player.locator(".sots-screen-handout h3")).toHaveText("Handout", { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  expect(await leaks(player, printed), "a picture shown").toEqual([]);
  await expect(async () => {
    await put({ mode: "map" });
    await expect(player.locator(".sots-screen-graph")).toContainText(`Scene ${two.n}`, { timeout: 3000 });
  }).toPass({ timeout: 20_000 });
  await expect(gm.locator(".sots-screen-graph")).toBeVisible();
  await quiet();
  expect(await leaks(player, printed), "the map").toEqual([]);
  // the map leaves "Scene 2:" off a name, so what follows it is looked for too
  const drawn = String(await player.locator(".sots-screen-graph").textContent());
  expect(printed.map((/** @type {string} */ x) => x.replace(/^[^:]*:\s*/u, "")).filter((/** @type {string} */ x) => drawn.includes(x)), "the map").toEqual([]);
  // the bar unfolded on both seats, with a scene the GM lets the players see there
  await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ ownership: { default: 2 } }), one.id);
  for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (globalThis).ui.nav.toggleExpanded(true));
  await expect(nav(gm, one.id)).toHaveText(one.title);
  await expect(nav(player, one.id)).toHaveText(`Scene ${one.n}`);
  await quiet();
  await gm.screenshot({ path: `${SHOTS}/${shot}-gm.png` });
  await player.screenshot({ path: `${SHOTS}/${shot}-player.png` });
  expect(await leaks(player, printed), "the scene bar unfolded").toEqual([]);
  return { scenes, printed };
}

/** A hero for the player's seat. */
const hero = async (/** @type {Page} */ gm, /** @type {Page} */ player) => {
  const id = await player.evaluate(() => /** @type {any} */ (game).user.id);
  await gm.evaluate(async ([name, user]) => {
    const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [user]: 3 } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
  }, /** @type {const} */ ([HERO, id]));
};

const before = (/** @type {Page} */ gm) => gm.evaluate(() => {
  const g = /** @type {any} */ (game);
  return { stage: g.settings.get("sots-extras", "stage"), found: g.settings.get("sots-extras", "dashboard"), leads: g.journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "leads")).map((/** @type {any} */ j) => j.id), owned: g.scenes.map((/** @type {any} */ s) => ({ _id: s.id, ownership: s.ownership })), active: g.scenes.active?.id };
});
const after = (/** @type {Page} */ gm, /** @type {any} */ was) => gm.evaluate(async ([w, name]) => {
  const g = /** @type {any} */ (game);
  await g.settings.set("sots-extras", "stage", w.stage);
  await g.settings.set("sots-extras", "dashboard", w.found);
  for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "leads") && !w.leads.includes(x.id))) await j.delete();
  await /** @type {any} */ (foundry).documents.Scene.updateDocuments(w.owned.filter((/** @type {any} */ s) => g.scenes.has(s._id)));
  await g.scenes.get(w.active)?.activate();
  for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
}, /** @type {const} */ ([was, HERO]));

test("a scene made by hand: its printed name is the GM's alone, and its navigation name follows its number", async ({ gm, player }) => {
  const was = await before(gm);
  try {
    await clearMade(gm, NAME, HERO);
    await hero(gm, player);
    const made = await makeAdventure(gm, NAME, [
      { n: 1, title: "Made-up traitor's quay", clues: [{ key: "a", text: "A made-up rope, cut clean.", abilities: ["charm"] }] },
      { n: 2, title: "Made-up murder attic", clues: [] },
    ]);
    await gm.evaluate(async ([id, first]) => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.get(id);
      const [text] = await journal.createEmbeddedDocuments("JournalEntryPage", [{ name: "Made-up traitor's quay", type: "text" }]);
      await journal.createEmbeddedDocuments("JournalEntryPage", [{ name: "Made-up traitor's quay: Handout", type: "image", src: "icons/svg/book.svg", flags: { "sots-extras": { follows: text.id } } }]);
      await g.scenes.get(first).update({ journalEntryPage: text.id });
    }, /** @type {const} */ ([made.journal, made.scenes[0]]));
    const { printed } = await walk(gm, player, made.journal, "made");

    // a montage's card, which every seat reads
    await gm.evaluate(async (id) => {
      const { askTurn } = await import(new URL("/modules/sots-extras/scripts/adventure/montage.mjs", location.href).href);
      const scene = /** @type {any} */ (game).scenes.get(id);
      await scene.setFlag("sots-extras", "montage", [{ parts: [{ label: "Snag", asks: "What is in the way?", who: "playerOrGm" }], who: [""], said: [""] }]);
      await askTurn(scene, 0, 0);
    }, made.scenes[1]);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1)?.speaker.alias)).toBe("Scene 2");
    expect(await leaks(player, printed), "a montage's card").toEqual([]);

    // the name follows the number, until the GM types one; blank brings the number back
    const names = (/** @type {any} */ change) => gm.evaluate(async ([id, c]) => {
      const s = /** @type {any} */ (game).scenes.get(id);
      await s.update(c);
      return [s.name, s.navName];
    }, /** @type {const} */ ([made.scenes[1], change]));
    expect(await names({ "flags.sots-extras.adventure.n": 5 })).toEqual(["Made-up murder attic", "Scene 5"]);
    expect(await names({ navName: "The attic" })).toEqual(["Made-up murder attic", "The attic"]);
    expect(await names({ "flags.sots-extras.adventure.n": 2 })).toEqual(["Made-up murder attic", "The attic"]);
    expect(await names({ navName: "" })).toEqual(["Made-up murder attic", "Scene 2"]);
  } finally {
    // its scenes go first: the scene bar follows the stage a moment after it is put back
    await clearMade(gm, NAME, HERO);
    await after(gm, was);
  }
});

test("an imported adventure: no printed scene name reaches a player", async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names no PDF");
  test.setTimeout(900_000);
  const was = await before(gm);
  const had = await gm.evaluate(() => /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "lf" && j.getFlag("sots-extras", "adventure"))?.id ?? "");
  try {
    if (!had) await haveBook(gm);
    await hero(gm, player);
    const id = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "lf" && j.getFlag("sots-extras", "adventure"));
      return journal.id;
    });
    await walk(gm, player, id, "imported");
  } finally {
    if (!had) await cleanup(gm);
    await after(gm, was);
  }
});
