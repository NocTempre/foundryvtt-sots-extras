/**
 * An adventure put back to before play: everything, or only what is ticked.
 * One made up by hand is played (a fight begun and ended, a clue given, people
 * shown and hurt, notes written) and reset; the user's own Losing Face (named
 * by SOTS_PDF_LF) also gets its book's text back. All it made is deleted.
 */
import fs from "node:fs";
import { each, expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { addPdf, cleanup, openImporter, shutImporter } from "./lf.mjs";
import { clearMade, makeAdventure, makeQuestion, PARTS } from "./made.mjs";
import { stillCanvas } from "./play.mjs";
import { notWhole } from "./whole.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const NAME = "sots-extras reset";
const HERO = `${NAME} Ash`;
const FOE = `${NAME} Warden`;
const SHOTS = "aia-tmp/shots/reset";
const PDF = process.env.SOTS_PDF_LF;

/** Settings the test plays with, put back afterwards. */
const KEPT = ["stage", "dashboard", "board"];

/** What the world holds of the adventure that play moves. */
const state = (/** @type {Page} */ gm, /** @type {{journal: string, scenes: string[], hero: string, foe: string}} */ at) => gm.evaluate(({ journal, scenes, hero, foe }) => {
  const g = /** @type {any} */ (game);
  const [scene] = scenes.map((id) => g.scenes.get(id));
  const flag = (/** @type {any} */ doc, /** @type {string} */ key) => doc.getFlag("sots-extras", key);
  const progress = g.settings.get("sots-extras", "dashboard")[journal] ?? {};
  const board = g.settings.get("sots-extras", "board").boards?.[journal] ?? {};
  return {
    found: Object.keys(progress.found ?? {}),
    copies: g.actors.get(hero).items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue").length,
    visited: progress.visited ?? [],
    active: g.scenes.active?.id === scenes[0],
    fights: g.combats.filter((/** @type {any} */ c) => c.scene === scene).map((/** @type {any} */ c) => ({ id: c.id, name: c.name, started: c.started, who: c.combatants.map((/** @type {any} */ x) => ({ token: x.tokenId, hidden: x.hidden, defeated: x.defeated })) })),
    tokens: scene.tokens.map((/** @type {any} */ x) => ({ id: x.id, name: x.name, hidden: x.hidden, health: x.actor.system.resources.health?.value ?? null })).sort((/** @type {{id: string}} */ a, /** @type {{id: string}} */ b) => a.id.localeCompare(b.id)),
    foe: g.actors.get(foe).system.resources.health.value,
    effects: g.actors.get(foe).effects.size,
    refreshed: Boolean(flag(g.actors.get(foe), "foe")?.refreshed),
    answers: g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.question" && i.system.book === journal).map((/** @type {any} */ i) => i.system.answer),
    montage: (flag(scene, "montage") ?? []).length,
    rewards: Object.keys(flag(g.journal.get(journal), "rewards")?.had ?? {}).length,
    notes: Object.values(flag(g.journal.get(journal), "notes") ?? {}),
    board: [Object.keys(board.notes ?? {}).length, board.table ?? ""],
    pool: g.actors.get(hero).items.getName("sots-extras reset Skill").system.pool,
  };
}, at);

/** Waits for the canvas to have drawn the scene in view: Foundry breaks where that scene goes in the middle of it. */
const drawn = (/** @type {Page} */ gm) => gm.waitForFunction(() => {
  const { canvas, game: g } = /** @type {any} */ (globalThis);
  return !canvas.loading && (canvas.scene?.id ?? "") === (g.scenes.viewed?.id ?? "");
}, null, { timeout: 30_000 });

/** Waits on both seats until no words float over a token: Foundry breaks where the scene goes meanwhile. */
const still = (/** @type {Page[]} */ seats) => Promise.all(seats.map(stillCanvas));

/** Makes the adventure as a GM would before play. */
async function prepare(/** @type {Page} */ gm) {
  const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Example gate", clues: [{ key: "a", text: "Wet ash" }] }, { n: 2, title: "Example hall", clues: [] }]);
  const who = await gm.evaluate(async ([scenes, hero, foe]) => {
    const { Actor } = /** @type {any} */ (foundry).documents;
    const pc = await Actor.create({ name: hero, type: "pc", items: [{ name: "sots-extras reset Skill", type: "generalAbility", system: { rating: 5, pool: 5 } }] });
    const npc = await Actor.create({ name: foe, type: "npc", system: { resources: { health: { min: 0, value: 6, max: 6 } } } });
    const scene = /** @type {any} */ (game).scenes.get(scenes[0]);
    const token = async (/** @type {any} */ more) => (await npc.getTokenDocument({ hidden: true, x: 200, y: 200, ...more })).toObject();
    const tokens = await scene.createEmbeddedDocuments("Token", [await token({ actorLink: false, flags: { "sots-extras": { many: { n: 2, perHero: false } } } }), await token({ x: 600, actorLink: true })]);
    const one = tokens.find((/** @type {any} */ x) => !x.actorLink);
    const combat = await /** @type {any} */ (CONFIG).Combat.documentClass.create({ name: "Example ambush", scene: scene.id, active: false });
    await combat.createEmbeddedDocuments("Combatant", [{ actorId: npc.id, tokenId: one.id, sceneId: scene.id, hidden: true }]);
    return { hero: pc.id, foe: npc.id };
  }, /** @type {const} */ ([made.scenes, HERO, FOE]));
  await makeQuestion(gm, made.journal, "Who sent you?", { who: "table", asked: `Scene.${made.scenes[0]}` });
  await makeQuestion(gm, made.journal, "Who paid them?", { who: "gm" });
  await makeQuestion(gm, made.journal, "Who did they spare?", { who: "heroes" });
  return { ...made, ...who };
}

/** Plays it: the fight, a clue, the answers, notes and a move to the next scene. */
async function play(/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {Awaited<ReturnType<typeof prepare>>} */ at) {
  await gm.evaluate(async ({ journal, scenes }) => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal });
    const scene = g.scenes.get(scenes[0]);
    await scene.activate();
    await g.combats.find((/** @type {any} */ c) => c.scene === scene).startCombat();
  }, at);
  await expect.poll(() => gm.evaluate((id) => Boolean(/** @type {any} */ (game).combats.find((/** @type {any} */ c) => c.scene?.id === id)?.getFlag("sots-extras", "begun")), at.scenes[0]), { timeout: 30_000 }).toBe(true);
  await gm.evaluate(async (id) => {
    const combat = /** @type {any} */ (game).combats.find((/** @type {any} */ c) => c.scene?.id === id);
    for (const c of combat.combatants) if (c.actor.type === "npc") await c.actor.update({ "system.resources.health.value": 0 });
  }, at.scenes[0]);
  // the module strikes the fallen through and asks whether the fight ends: deleted before that is saved, the server has nothing to save it on
  await expect.poll(() => gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    const fight = g.combats.find((/** @type {any} */ c) => c.scene?.id === id);
    return g.messages.some((/** @type {any} */ m) => m.getFlag("sots-extras", "ending")?.combat === fight.id);
  }, at.scenes[0]), { timeout: 30_000 }).toBe(true);
  await gm.evaluate(async ([{ journal, scenes, hero, foe }, parts]) => {
    const g = /** @type {any} */ (game);
    const load = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
    const scene = g.scenes.get(scenes[0]);
    const combat = g.combats.find((/** @type {any} */ c) => c.scene === scene);
    await combat.delete();
    const npc = g.actors.get(foe);
    await npc.update({ "system.resources.health.value": 1, "flags.sots-extras.foe.refreshed": true });
    await npc.toggleStatusEffect("prone", { active: true });
    await g.actors.get(hero).items.getName("sots-extras reset Skill").update({ "system.pool": 1 });
    const { giveClue } = await load("adventure/found.mjs");
    await giveClue(g.items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === journal), [g.actors.get(hero)]);
    await g.items.getName("Who sent you?").update({ "system.answer": "The miller" });
    await g.items.getName("Who paid them?").update({ "system.answer": "The baker" });
    await g.items.getName("Who did they spare?").update({ "system.answer": "The cook" });
    await scene.update({ "flags.sots-extras.montage": [{ beat: "", parts, who: [], said: [] }] });
    await g.journal.get(journal).setFlag("sots-extras", "notes", { 1: "Owes a favour" });
    await g.journal.get(journal).setFlag("sots-extras", "rewards", { rows: [{ kind: "wealth", all: true, n: 3, when: "" }, { kind: "advance", all: true, n: 2, when: "" }], had: { reward1: { given: [hero] }, reward2: { shown: true } } });
    const board = g.settings.get("sots-extras", "board");
    await g.settings.set("sots-extras", "board", { ...board, boards: { ...board.boards, [journal]: { ...board.boards?.[journal], notes: { n1: { scene: 1, text: "Ask the miller", by: "Ash" } }, table: "Fire first" } } });
  }, /** @type {const} */ ([at, PARTS]));
  // "Prone" still floats off the Warden's token
  await still([gm, player]);
  await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), at.scenes[1]);
  await expect.poll(async () => (await state(gm, at)).visited).toContain(2);
  await drawn(gm);
  // the fight put the hero in the scene beside the Warden's tokens
  expect((await state(gm, at)).tokens.map((/** @type {{name: string}} */ x) => x.name)).toContain(HERO);
}

const dialog = (/** @type {Page} */ gm) => gm.locator(".sots-reset");
async function openReset(/** @type {Page} */ gm) {
  await gm.locator("#scene-navigation [data-sots-nav=reset]").click();
  await expect(dialog(gm).locator(".sots-reset-list")).toBeVisible({ timeout: 30_000 });
  return dialog(gm);
}
/** Ticks these parts alone. */
async function tickOnly(/** @type {import("@playwright/test").Locator} */ list, /** @type {string[]} */ parts) {
  for (const tick of await each(list.locator("input[name]:enabled"))) await tick.setChecked(parts.includes(await tick.getAttribute("name") ?? ""));
}
const said = (/** @type {Page} */ gm) => expect(gm.locator("#chat .message, #chat-notifications .message").filter({ hasText: `${NAME} is reset:` }).first()).toBeAttached({ timeout: 60_000 });

/** Runs a test on the made-up adventure, played, and cleans up. */
async function played(/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {(at: Awaited<ReturnType<typeof prepare>>, was: Awaited<ReturnType<typeof state>>) => Promise<void>} */ work) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate((keys) => ({ set: keys.map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)]), active: /** @type {any} */ (game).scenes.active?.id ?? "" }), KEPT);
  const clean = () => gm.evaluate(async (foe) => {
    const g = /** @type {any} */ (game);
    for (const c of g.combats.filter((/** @type {any} */ x) => x.name === "Example ambush")) await c.delete();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
  }, FOE).then(() => clearMade(gm, NAME, HERO));
  await clean();
  try {
    const at = await prepare(gm);
    const before = await state(gm, at);
    await play(gm, player, at);
    await work(at, before);
  } finally {
    try {
      await still([gm, player]);
    } finally {
      await gm.evaluate(async ({ set, active }) => {
        const g = /** @type {any} */ (game);
        // in a world with no scene of its own the test's is let go before it is deleted
        const back = g.scenes.get(active);
        await (back ? back.activate() : g.scenes.viewed?.unview());
        for (const [k, v] of set) await g.settings.set("sots-extras", k, v);
      }, was);
      try {
        await Promise.all([gm, player].map(drawn));
      } finally {
        await clean();
      }
    }
  }
}

test("Everything puts an adventure back to before it was played, and then nothing of it is left to reset", { tag: ["@antagonist.pause-reset.14", "@antagonist.pause-reset.15", "@antagonist.pause-reset.17"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  await played(gm, player, async (at, before) => {
    const list = await openReset(gm);
    await list.screenshot({ path: `${SHOTS}/open.png` });
    // it says whose points come back, and what no tick touches
    await expect(list).toContainText("The party's Health, Morale and points");
    await expect(list).toContainText("All else stays as it is, also what you added.");
    const all = list.locator("[data-sots-all]");
    await expect(all).toHaveJSProperty("indeterminate", true);
    for (const part of ["decided", "board", "notes", "heroes"]) await expect(list.locator(`[name=${part}]`)).not.toBeChecked();
    // of no book, so there is no book's text to put back
    await expect(list.locator("[name=book]")).toHaveCount(0);
    await all.click();
    for (const tick of await each(list.locator("input[name]"))) await expect(tick).toBeChecked();
    await list.screenshot({ path: `${SHOTS}/everything.png` });
    await list.locator("[data-action=ok]").click();
    await said(gm);
    // the table stands on its first scene, as when it begins
    await expect.poll(async () => ({ ...(await state(gm, at)), visited: [], active: true })).toEqual({ ...before, visited: [], active: true });
    await expect.poll(async () => (await state(gm, at)).active).toBe(true);
    // the first scene, where it begins, is no place the party has been to; the heroes can always be refilled
    const again = await openReset(gm);
    const left = await each(again.locator("input[name]"));
    expect(await Promise.all(left.map((x) => x.getAttribute("name")))).toEqual(["heroes"]);
    await again.locator("[data-action=cancel]").click();
  });
});

test("only what is ticked goes back, and Cancel changes nothing", async ({ gm, player }) => {
  test.setTimeout(180_000);
  await played(gm, player, async (at) => {
    // a hero's own clue, of no adventure, is not this one's to take
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).createEmbeddedDocuments("Item", [{ name: "By hand", type: "sots-extras.clue", system: { key: "own", text: "A made-up clue" } }]), at.hero);
    const was = await state(gm, at);
    let list = await openReset(gm);
    await list.locator("[data-action=cancel]").click();
    await expect(dialog(gm)).toHaveCount(0);
    expect(await state(gm, at)).toEqual(was);

    // with nothing ticked nothing goes back
    list = await openReset(gm);
    await tickOnly(list, []);
    await list.locator("[data-action=ok]").click();
    await expect(dialog(gm)).toHaveCount(0);
    expect(await state(gm, at)).toEqual(was);

    // the table's answers and who had a reward go, what the GM decided and the heroes did stays
    list = await openReset(gm);
    await tickOnly(list, ["clues", "answers"]);
    await list.locator("[data-action=ok]").click();
    await said(gm);
    expect([...was.answers].sort()).toEqual(["The baker", "The cook", "The miller"]);
    await expect.poll(() => state(gm, at)).toEqual({ ...was, found: [], copies: 1, rewards: 0, answers: was.answers.map((/** @type {string} */ x) => (x === "The miller" ? "" : x)) });
  });
});

test("with every line in it the window stands whole on the smallest screen, and what it could not do is not called reset", { tag: ["@antagonist.pause-reset.1", "@antagonist.pause-reset.8", "@antagonist.pause-reset.9", "@antagonist.pause-reset.10", "@antagonist.pause-reset.11"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  const size = gm.viewportSize();
  await played(gm, player, async (at) => {
    // of a book whose PDF is nowhere, with a fight fought in it before the module kept how it stood
    await gm.evaluate(async ({ journal, scenes }) => {
      const g = /** @type {any} */ (game);
      await g.journal.get(journal).update({ "flags.sots-extras.import": { id: journal, book: "madeup" } });
      await g.scenes.get(scenes[1]).setFlag("sots-extras", "fights", ["madeup.fight"]);
    }, at);
    await gm.setViewportSize({ width: 1366, height: 768 });
    try {
      let list = await openReset(gm);
      await expect(list.locator("input[name]")).toHaveCount(11);
      await expect(list).toContainText("1 fought before this version: only the book's next import sets up such a fight again.");
      await expect(list).toContainText("Only this can be undone: by the importer's report");
      await expect(list.locator("[data-action=ok]")).toBeInViewport({ ratio: 1 });
      await expect(list.locator(".sots-reset-all")).toBeInViewport({ ratio: 1 });
      expect(await list.evaluate(notWhole)).toEqual([]);
      // the line that can't be ticked stands as the others: box and name where theirs are, the reason at the end
      const [ticked, locked] = await list.locator(".sots-reset-list").evaluate((ul) => ["foes", "book"].map((part) => {
        const label = /** @type {HTMLElement} */ (ul.querySelector(`[name=${part}]`)?.closest("label"));
        const words = document.createRange();
        words.selectNodeContents(/** @type {Node} */ ([...label.childNodes].find((x) => x.nodeType === Node.TEXT_NODE && x.textContent?.trim())));
        const end = /** @type {Element} */ (label.querySelector(".sots-lock small") ?? label.querySelector(":scope > span"));
        return [/** @type {Element} */ (label.querySelector("input")).getBoundingClientRect().left, words.getBoundingClientRect().left, end.getBoundingClientRect().right].map(Math.round);
      }));
      expect(locked).toEqual(ticked);
      // the pointer off the button that opened it, whose tooltip lies over the name
      await list.locator(".sots-reset-list").hover();
      await list.screenshot({ path: `${SHOTS}/every-line.png` });
      await tickOnly(list, ["fights"]);
      await list.locator("[data-action=ok]").click();
      await said(gm);

      // reset, it waits for the next import; as if it had not been, it is all that is left of the fights
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).unsetFlag("sots-extras", "refight"), at.scenes[1]);
      list = await openReset(gm);
      await tickOnly(list, ["fights"]);
      // as if the PDF had gone after the window opened
      await list.locator("[name=book]").evaluate((/** @type {HTMLInputElement} */ el) => {
        el.disabled = false;
        el.checked = true;
      });
      const cards = gm.locator("#chat .message, #chat-notifications .message").filter({ hasText: "To have the fights from before this version again" });
      const before = await gm.evaluate(() => /** @type {any} */ (game).messages.size);
      await list.locator("[data-action=ok]").click();
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.size)).toBe(before + 1);
      await expect(cards.last()).toBeAttached();
      expect(await gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).content)).not.toContain("is reset:");
    } finally {
      await shutImporter(gm);
      if (size) await gm.setViewportSize(size);
    }
  });
});

test("a fight under way is set up again as it stood, with a player at the table", { tag: "@antagonist.pause-reset.12" }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  await played(gm, player, async (at) => {
    const reset = async () => {
      const cards = await gm.evaluate(() => /** @type {any} */ (game).messages.size);
      const list = await openReset(gm);
      await tickOnly(list, ["fights", "foes"]);
      await list.locator("[data-action=ok]").click();
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.size), { timeout: 60_000 }).toBeGreaterThan(cards);
    };
    const fight = (/** @type {string} */ id) => gm.evaluate((s) => {
      const c = /** @type {any} */ (game).combats.find((/** @type {any} */ x) => x.scene?.id === s);
      return { started: Boolean(c?.started), begun: Boolean(c?.getFlag("sots-extras", "begun")) };
    }, id);
    // set up anew after the first, to fight it once more
    await reset();
    await expect.poll(() => fight(at.scenes[0])).toEqual({ started: false, begun: false });
    await still([gm, player]);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), at.scenes[0]);
    await Promise.all([gm, player].map(drawn));
    const before = await state(gm, at);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.find((/** @type {any} */ c) => c.scene?.id === id).startCombat(), at.scenes[0]);
    await expect.poll(() => fight(at.scenes[0]), { timeout: 30_000 }).toEqual({ started: true, begun: true });
    // hurt, and under an effect that Foundry ends with the fight
    await gm.evaluate(async (id) => {
      const combat = /** @type {any} */ (game).combats.find((/** @type {any} */ c) => c.scene?.id === id);
      const foe = combat.combatants.find((/** @type {any} */ c) => c.actor.type === "npc").actor;
      await foe.update({ "system.resources.health.value": 2 });
      await foe.createEmbeddedDocuments("ActiveEffect", [{ name: "Made-up daze", duration: { expiry: "combatEnd" } }]);
    }, at.scenes[0]);
    await still([gm, player]);
    await reset();
    await expect.poll(() => state(gm, at)).toEqual(before);
    await still([gm, player]);
  });
});

test("the book's own text comes back over the GM's, whose words the report keeps", async ({ gm }) => {
  test.skip(!PDF, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(1_200_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  test.skip(await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === "lf")), "the world holds Losing Face: this takes it out");
  const stage = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage"));
  const texts = () => gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    const scenes = g.scenes.filter((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "lf").sort((/** @type {any} */ a, /** @type {any} */ b) => a.id.localeCompare(b.id));
    return { names: scenes.map((/** @type {any} */ s) => s.name), clues: g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === "lf").map((/** @type {any} */ i) => i.system.text).sort(), questions: g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.question" && i.system.book === "lf").map((/** @type {any} */ i) => i.name).sort(), fights: g.combats.filter((/** @type {any} */ c) => c.getFlag("sots-extras", "import")?.book === "lf").map((/** @type {any} */ c) => [c.name, c.combatants.size]).sort(), heroes: g.actors.filter((/** @type {any} */ a) => a.type === "pc").length };
  });
  try {
    await haveBook(gm);
    const printed = await texts();
    expect(printed.questions, "Losing Face asks something").not.toEqual([]);
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const scene = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "lf" && s.getFlag("sots-extras", "fights")?.length);
      await scene.update({ name: "Named by hand" });
      await g.items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === "lf").update({ "system.text": "Written by hand" });
      await g.items.find((/** @type {any} */ i) => i.type === "sots-extras.question" && i.system.book === "lf").update({ name: "Asked by hand" });
      // as a fight fought before the module kept how it stood
      await g.combats.find((/** @type {any} */ c) => c.scene === scene).delete();
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: scene.getFlag("sots-extras", "adventure").journal });
      await ui.nav?.render();
    });
    let list = await openReset(gm);
    // added for this visit alone, or on the server: without it the line says what it needs
    if (await list.locator("[name=book]:disabled").count()) {
      await expect(list.locator(".sots-lock small")).toHaveText("needs the book's PDF: add it in the importer");
      await list.locator("[data-action=cancel]").click();
      await addPdf(await openImporter(gm), { label: "Losing Face", file: PDF });
      await shutImporter(gm);
      list = await openReset(gm);
    }
    await list.screenshot({ path: `${SHOTS}/book.png` });
    await list.locator("[data-sots-all]").click();
    await list.locator("[data-action=ok]").click();
    await expect(gm.locator("#chat .message, #chat-notifications .message").filter({ hasText: "is reset:" }).first()).toBeAttached({ timeout: 900_000 });
    expect(await texts()).toEqual(printed);
    const kept = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "importReport").kept.map((/** @type {any} */ k) => [k.yours, Boolean(k.back)]));
    expect(kept).toEqual(expect.arrayContaining([["Named by hand", true], ["Written by hand", true], ["Asked by hand", true]]));
  } finally {
    await shutImporter(gm);
    await cleanup(gm, "lf");
    await gm.evaluate((was) => /** @type {any} */ (game).settings.set("sots-extras", "stage", was), stage);
  }
});
