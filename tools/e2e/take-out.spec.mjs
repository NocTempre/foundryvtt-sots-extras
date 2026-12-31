/**
 * A book taken out takes all it brought, changed or in play or not, and what
 * was played of it; what the GM made by hand in its adventure stays, and so do
 * the heroes. A made-up book with made-up names; all it made is deleted.
 */
import fs from "node:fs";
import { each, expect, test } from "./fixtures.mjs";
import { call, setting } from "./integration/page.mjs";
import { hardToRead } from "./whole.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras take out";
const BOOK = "made-up-out";
const SHOTS = "aia-tmp/shots/take-out";

/** A book with an adventure that has been played, beside the GM's own things; ids by what they are. */
const stage = (/** @type {Page} */ gm) => gm.evaluate(async ([name, book]) => {
  const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
  const [{ stampBook }, { editProgress }] = await Promise.all([at("importer/take-out.mjs"), at("dashboard/table-record.mjs")]);
  const g = /** @type {any} */ (game);
  const d = /** @type {any} */ (foundry).documents;
  const by = (/** @type {string} */ key) => ({ import: { id: `${book}.${key}`, book } });
  // Foundry turns the first scene of an empty world on: that one is the table's own
  if (!g.scenes.active) await (await d.Scene.create({ name: `${name} table`, tokenVision: false })).activate();
  const journal = await d.JournalEntry.create({ name: `${name} adventure`, flags: { "sots-extras": { ...by("adventure"), adventure: book } } });
  const sceneIn = (/** @type {string} */ key, /** @type {number} */ n, /** @type {object} */ flags) => d.Scene.create({ name: `${name} ${key}`, tokenVision: false, flags: { "sots-extras": { ...flags, adventure: { book, n, journal: journal.id, sections: [] } } } });
  const clueIn = (/** @type {string} */ key, /** @type {object} */ flags) => d.Item.create({ name: `${name} ${key}`, type: "sots-extras.clue", system: { book, scene: 1, key, text: "Made up." }, flags: { "sots-extras": flags } });
  const scene = await sceneIn("place", 1, by("place"));
  const clue = await clueIn("clue", by("clue"));
  const foe = await d.Actor.create({ name: `${name} foe`, type: "npc", flags: { "sots-extras": by("foe") } });
  // the book's list says what a special does, and another book's special of that name is linked to it
  const special = (/** @type {string} */ whose, /** @type {object} */ more) => d.Item.create({ name: `${name} special`, type: "sots-extras.ability", system: { kind: "special" }, flags: { "sots-extras": { import: { id: `${whose}.special.made-up`, book: whose }, ...more } } });
  const said = await special(book, {});
  const linked = await special(`${book}-two`, { source: said.uuid });
  await stampBook(book, new Set());

  // the GM's own, in the book's adventure and out of it
  const ownScene = await sceneIn("own map", 2, {});
  const ownClue = await clueIn("own clue", {});
  const other = await d.Actor.create({ name: `${name} other book`, type: "npc", flags: { "sots-extras": { import: { id: `${book}-two.foe`, book: `${book}-two` } } } });
  const field = await d.Scene.create({ name: `${name} field`, tokenVision: false });
  const hero = await d.Actor.create({ name: `${name} hero`, type: "pc" });
  await hero.createEmbeddedDocuments("Item", [{ name: `${name} rope`, type: "equipment", flags: { "sots-extras": by("gear.rope") } }]);
  const [heroToken] = await field.createEmbeddedDocuments("Token", [(await hero.getTokenDocument({ x: 100, y: 100 })).toObject()]);
  const [token] = await field.createEmbeddedDocuments("Token", [(await foe.getTokenDocument({ x: 300, y: 100 })).toObject()]);
  // the system's own Combat class, as the tracker makes one
  const fight = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene: field.id, active: true });
  await fight.createEmbeddedDocuments("Combatant", [heroToken, token].map((x) => ({ tokenId: x.id, sceneId: field.id, actorId: x.actorId })));
  // a fight under way, and the one who goes is up
  await fight.startCombat();
  await (await at("rules/initiative.mjs")).giveTurn(fight, fight.combatants.find((/** @type {any} */ c) => c.actorId === foe.id).id);

  // worked on and played: a foe renamed, clues found, a card on the board
  await foe.update({ name: `${name} foe, renamed` });
  await hero.createEmbeddedDocuments("Item", [clue, ownClue].map((c) => ({ ...c.toObject(), flags: { "sots-extras": { sourceClue: c.uuid } } })));
  await editProgress(book, (/** @type {any} */ was) => ({ ...was, visited: [1], found: { [clue.id]: { by: "", at: 1 } } }));
  await g.settings.set("sots-extras", "board", { ...g.settings.get("sots-extras", "board"), boards: { ...g.settings.get("sots-extras", "board").boards, [journal.id]: { table: "Made up." } } });
  return { journal: journal.id, scene: scene.id, clue: clue.id, foe: foe.id, ownScene: ownScene.id, ownClue: ownClue.id, field: field.id, hero: hero.id, other: other.id, fight: fight.id, said: said.id, linked: linked.id };
}, /** @type {const} */ ([NAME, BOOK]));

/** @typedef {Awaited<ReturnType<typeof stage>>} Ids */

const seen = (/** @type {Page} */ gm, /** @type {Ids} */ ids) => gm.evaluate(([x, book]) => {
  const g = /** @type {any} */ (game);
  return {
    book: [g.journal.has(x.journal), g.scenes.has(x.scene), g.items.has(x.clue), g.actors.has(x.foe)],
    own: [g.scenes.has(x.ownScene), g.items.has(x.ownClue), g.scenes.has(x.field), g.actors.has(x.hero), g.combats.has(x.fight), g.actors.has(x.other)],
    tokens: g.scenes.get(x.field)?.tokens.map((/** @type {any} */ t) => t.actorId === x.hero),
    fighters: g.combats.get(x.fight)?.combatants.map((/** @type {any} */ c) => c.actorId === x.hero),
    held: g.actors.get(x.hero)?.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue").map((/** @type {any} */ i) => i.system.key),
    gear: g.actors.get(x.hero)?.items.filter((/** @type {any} */ i) => i.getFlag("sots-extras", "import")).length,
    up: g.combats.get(x.fight)?.combatant?.actorId === x.hero,
    special: [g.items.has(x.said), Object.keys(g.items.get(x.linked)?.flags["sots-extras"] ?? {}).sort()],
    played: [book in g.settings.get("sots-extras", "dashboard"), x.journal in (g.settings.get("sots-extras", "board").boards ?? {})],
  };
}, /** @type {const} */ ([ids, BOOK]));

test("a book taken out takes all of its own and none of the GM's", async ({ gm, steps }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const [board, dashboard] = await Promise.all([setting(gm, "board"), setting(gm, "dashboard")]);
  try {
    const ids = await stage(gm);
    const before = await seen(gm, ids);
    expect(before.book).toEqual([true, true, true, true]);
    expect(before.played).toEqual([true, true]);
    expect(before.up).toBe(false);
    expect(before.special).toEqual([true, ["import", "source"]]);
    const list = gm.locator(".sots-take-out");
    const line = (/** @type {string} */ key) => list.locator(`[data-line=${key}]`);

    steps.step("thought better of, nothing goes", async () => {
      const asked = call(gm, "importer/take-out.mjs", "takeOut", BOOK, NAME);
      await expect(line("clues").locator("summary > span")).toHaveText("1");
      await expect(line("copies").locator("summary > span")).toHaveText("1");
      await expect(line("played")).toBeVisible();
      await expect(line("people")).toContainText("also out of your own scenes (1)");
      await expect(line("people")).toContainText("also out of your own fights (1)");
      await expect(line("own").locator("summary > span")).toHaveText("2");
      await line("own").locator("summary").click();
      await expect(line("own").locator("li")).toHaveText([`${NAME} own clue`, `${NAME} own map`]);
      await gm.screenshot({ path: `${SHOTS}/window.png` });
      await expect(list.locator("h4")).toBeVisible();
      expect(await list.evaluate(hardToRead)).toEqual([]);
      // every line opened by the keys: the list alone is longer, and both buttons stay on the screen
      const shot = gm.viewportSize();
      await gm.setViewportSize({ width: 1366, height: 768 });
      for (const fold of await each(list.locator("details"))) if (!await fold.evaluate((/** @type {HTMLDetailsElement} */ el) => el.open)) await fold.locator("summary").press("Enter");
      for (const action of ["ok", "cancel"]) await expect(list.locator(`button[data-action=${action}]`)).toBeInViewport({ ratio: 1 });
      if (shot) await gm.setViewportSize(shot);
      await list.locator("button[data-action=cancel]").click();
      expect(await asked).toBe(false);
      expect(await seen(gm, ids)).toEqual(before);
    });

    steps.step("pressed, all of it goes", async () => {
      const asked = call(gm, "importer/take-out.mjs", "takeOut", BOOK, NAME);
      await list.locator("button[data-action=ok]").click();
      expect(await asked).toBe(true);
      expect(await seen(gm, ids)).toEqual({ book: [false, false, false, false], own: [true, true, true, true, true, true], tokens: [true], fighters: [true], held: ["own clue"], gear: 1, up: true, special: [false, ["import"]], played: [false, false] });
    });
    await steps.play();
  } finally {
    await gm.evaluate(async ([name, was, progress]) => {
      const g = /** @type {any} */ (game);
      for (const w of document.querySelectorAll(".sots-take-out")) await /** @type {any} */ (foundry).applications.instances.get(w.id)?.close();
      const fights = g.combats.filter((/** @type {any} */ x) => x.scene?.name.startsWith(name));
      for (const c of fights) await c.delete();
      // a card deleted while a seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => fights.some((/** @type {any} */ c) => c.id === x.getFlag("sots-extras", "pass")?.combat))) await m.delete();
      for (const doc of [...g.scenes, ...g.journal, ...g.actors, ...g.items].filter((x) => x.name.startsWith(name))) await doc.delete();
      await g.settings.set("sots-extras", "board", was);
      await g.settings.set("sots-extras", "dashboard", progress);
    }, /** @type {const} */ ([NAME, board, dashboard]));
  }
});
