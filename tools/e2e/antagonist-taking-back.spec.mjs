/**
 * Undo as someone who never saw the code expects it: back to the number from
 * before, over the rating or under nothing; once, whoever presses; with the
 * mark of a defeat; and never from a player's seat. Then a small book brought
 * in, repaired, reset and taken out: who holds its clues each time. Made up;
 * what it made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

test("a hit undone puts back what was there, once, and only from the GM's seat", async ({ gm, player, steps }) => {
  test.setTimeout(180_000);
  const got = await stageFight(gm, player, "sots-extras taking back", [
    { key: "hero", name: "Made-up hero", type: "pc", own: true, abilities: { Health: 8, Morale: 8 }, system: { stats: { hitThreshold: 3 } } },
    { key: "foe", name: "Made-up guard", type: "npc", system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: { min: -12, value: 2, max: 10 } } } },
  ]);
  const { hero } = got.actors;
  try {
    const pools = () => gm.evaluate((id) => ["Health", "Morale"].map((x) => /** @type {any} */ (game).actors.get(id).items.getName(x).system.pool), hero);
    const type = (/** @type {string} */ name, /** @type {number} */ n) => gm.evaluate(([id, x, by]) => /** @type {any} */ (game).actors.get(id).items.getName(x).update({ "system.pool": by }), /** @type {const} */ ([hero, name, n]));
    const strike = async (/** @type {string} */ uuid, /** @type {"health"|"morale"} */ track, /** @type {number} */ n) => {
      const id = await gm.evaluate(async ([target, on, total]) => {
        const roll = await new /** @type {any} */ (foundry).dice.Roll(String(total)).evaluate();
        const card = { kind: "damage", ability: "", tracks: [on], targets: [{ uuid: target, name: "Made-up" }] };
        return (await roll.toMessage({ flavor: "Made-up blow", flags: { "sots-extras": { card } } })).id;
      }, /** @type {const} */ ([uuid, track, n]));
      const card = gm.locator(`#sidebar #chat .chat-message[data-message-id="${id}"]`);
      await card.locator(`[data-sots-apply=${track}]`).click();
      await expect(card.locator(`[data-sots-undo=${track}]`)).toBeVisible();
      return card;
    };

    steps.step("over the rating, as typed, and below nothing", async () => {
      await type("Health", 10);
      await type("Morale", -2);
      await expect.poll(pools).toEqual([10, -2]);
      const over = await strike(got.tokens.hero, "health", 3);
      await expect.poll(pools).toEqual([7, -2]);
      await over.locator("[data-sots-undo=health]").click();
      await expect.poll(pools).toEqual([10, -2]);
      const under = await strike(got.tokens.hero, "morale", 4);
      await expect.poll(pools).toEqual([10, -6]);
      await under.locator("[data-sots-undo=morale]").click();
      await expect.poll(pools).toEqual([10, -2]);
    });

    steps.step("pressed twice it is undone once, and a later hit stays", async () => {
      await type("Health", 8);
      await type("Morale", 8);
      const card = await strike(got.tokens.hero, "health", 3);
      await expect(player.locator(`#sidebar #chat .chat-message[data-message-id="${await card.getAttribute("data-message-id")}"] [data-sots-undo]`)).toHaveCount(0);
      await card.locator("[data-sots-undo=health]").dblclick();
      await expect.poll(pools).toEqual([8, 8]);
      await expect(card.locator("[data-sots-undo=health]")).toHaveCount(0);
      await strike(got.tokens.hero, "health", 2);
      await expect.poll(pools).toEqual([6, 8]);
      await expect(card.locator("[data-sots-undo=health]")).toHaveCount(0);
    });

    steps.step("a foe it defeated stands again", async () => {
      const foe = () => gm.evaluate(([uuid, combat]) => {
        const token = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
        return [token.actor.system.resources.health.value, /** @type {any} */ (game).combats.get(combat).combatants.find((/** @type {any} */ c) => c.tokenId === token.id).defeated];
      }, /** @type {const} */ ([got.tokens.foe, got.combat]));
      expect(await foe()).toEqual([2, false]);
      const card = await strike(got.tokens.foe, "health", 14);
      await expect.poll(foe).toEqual([-12, true]);
      await card.locator("[data-sots-undo=health]").click();
      await expect.poll(foe).toEqual([2, false]);
    });
    await steps.play();
  } finally {
    await strikeFight(gm, player, got);
  }
});

const NAME = "sots-extras brought";
const BOOK = "made-up-brought";

test("found clues live through a repair, and neither a reset nor a book taken out leaves any", async ({ gm }) => {
  test.setTimeout(120_000);
  const was = await gm.evaluate(() => ["dashboard", "board"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)]));
  try {
    /** Brings the book in, as an import does, whatever is there of it. */
    const bring = () => gm.evaluate(async ([name, book]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
      const [{ Keeper }, { writeScenes }, { newJournal }, { stampBook, workedOn }] = await Promise.all(["keep.mjs", "scene-write.mjs", "book-docs.mjs", "take-out.mjs"].map(at));
      const g = /** @type {any} */ (game);
      const keeper = new Keeper();
      const worked = await workedOn(book, keeper.asLeft);
      const reg = { book: { id: book, label: name } };
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.id === `${book}.adventure`) ?? await newJournal({ reg, keeper }, "adventure", { name });
      const clue = (/** @type {string} */ id) => ({ id, name: `${name} ${id}`, text: "Made up.", abilities: [], allegiances: [], general: false, core: true, together: false });
      await writeScenes(reg.book, journal, [{ n: 1, from: 1, page: "", title: `${name} scene`, sections: [{ id: "a", title: "A", clues: ["one", "two", "three"].map(clue) }], readaloud: [], outs: [], ins: [], kind: "" }], new Set(), keeper);
      await stampBook(book, worked);
      return journal.id;
    }, /** @type {const} */ ([NAME, BOOK]));
    const heroes = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Actor.createDocuments(["Ash", "Oak"].map((x) => ({ name: `${name} ${x}`, type: "pc" })))).map((/** @type {any} */ a) => a.id), NAME);
    const give = (/** @type {string[]} */ keys, take = false) => gm.evaluate(async ([ids, book, which, back]) => {
      const { giveClue, takeClue } = await import(new URL("/modules/sots-extras/scripts/adventure/found.mjs", location.href).href);
      const { copiesOf } = await import(new URL("/modules/sots-extras/scripts/adventure/copies.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      for (const key of which) {
        const clue = g.items.find((/** @type {any} */ i) => i.system.book === book && i.system.key === key);
        if (back) for (const copy of copiesOf(clue)) await takeClue(copy);
        else await giveClue(clue, ids.map((/** @type {string} */ id) => g.actors.get(id)));
      }
    }, /** @type {const} */ ([heroes, BOOK, keys, take]));
    /** Who holds which clue, and whether the clue itself says it is found. */
    const state = () => gm.evaluate(async ([ids, book]) => {
      const { copiesOf } = await import(new URL("/modules/sots-extras/scripts/adventure/copies.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      const keys = (/** @type {any[]} */ items) => items.map((i) => i.system.key).sort();
      const clues = g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === book);
      return { held: ids.map((id) => keys(g.actors.get(id).items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue"))), clues: keys(clues), found: keys(clues.filter((/** @type {any} */ c) => copiesOf(c).length === ids.length)) };
    }, /** @type {const} */ ([heroes, BOOK]));
    const all = ["one", "three", "two"];
    const none = { held: [[], []], clues: all, found: [] };
    const one = { held: [["one"], ["one"]], clues: all, found: ["one"] };

    const journal = await bring();
    await give(["one", "two"]);
    await give(["two"], true);
    expect(await state()).toEqual(one);

    // repaired twice, one clue and its scene deleted by hand before the second
    await bring();
    expect(await state()).toEqual(one);
    await gm.evaluate(async (book) => {
      const g = /** @type {any} */ (game);
      await g.items.find((/** @type {any} */ i) => i.system.book === book && i.system.key === "one").delete();
      await g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === book).delete();
    }, BOOK);
    await bring();
    expect(await state()).toEqual(one);

    // reset, then repaired
    const reset = gm.evaluate(async (id) => {
      const { resetAdventure } = await import(new URL("/modules/sots-extras/scripts/dashboard/reset.mjs", location.href).href);
      await resetAdventure(/** @type {any} */ (game).journal.get(id));
    }, journal);
    await gm.locator(".sots-reset [name=clues]").check();
    await gm.locator(".sots-reset [data-action=ok]").click();
    await reset;
    await expect.poll(state).toEqual(none);
    await bring();
    expect(await state()).toEqual(none);

    // taken out, then imported again
    await give(["one", "three"]);
    const out = gm.evaluate(async ([book, name]) => {
      const { takeOut } = await import(new URL("/modules/sots-extras/scripts/importer/take-out.mjs", location.href).href);
      return takeOut(book, name);
    }, /** @type {const} */ ([BOOK, NAME]));
    await gm.locator(".sots-take-out button[data-action=ok]").click();
    expect(await out).toBe(true);
    expect(await state()).toEqual({ held: [[], []], clues: [], found: [] });
    expect(await bring()).toBe(journal);
    expect(await state()).toEqual(none);
  } finally {
    await gm.evaluate(async ([name, book, set]) => {
      const g = /** @type {any} */ (game);
      for (const w of document.querySelectorAll(".sots-take-out, .sots-reset")) await /** @type {any} */ (foundry).applications.instances.get(w.id)?.close();
      for (const doc of [...g.scenes, ...g.items, ...g.journal, ...g.actors].filter((x) => x.name.startsWith(name) || x.system?.book === book)) await doc.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === book).reverse()) await f.delete();
      for (const [k, v] of set) await g.settings.set("sots-extras", k, v);
    }, /** @type {const} */ ([NAME, BOOK, was]));
  }
});
