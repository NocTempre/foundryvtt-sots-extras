/**
 * Clues in play, on a small adventure made up here: the lead anyone finds goes
 * to the table by itself, a player's look finds what their hero's ability
 * reaches, and nothing hidden or meant for the GM reaches the player's seat.
 * The GM's list of every clue says what each lacks, and mends it. Everything
 * the spec made is deleted after.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const HERO = "sots-extras clue hero";
const NAME = "sots-extras clue adventure";

const clue = (/** @type {string} */ key, /** @type {any} */ more = {}) => ({ key, text: `Made-up ${key}.`, ...more });
const SCENES = [{ n: 1, title: "Made-up quay", clues: [
  clue("open", { general: true }),
  clue("hidden", { abilities: ["charm"], gm: "SECRET FOR THE GM" }),
  clue("next", { general: true, after: "hidden" }),
  clue("strict", { abilities: ["charm"], note: "only after dark" }),
  clue("stray", { abilities: ["taunt"], after: "nothing" }),
  clue("empty", { text: "" }),
] }, { n: 2, title: "Made-up attic", clues: [clue("later", { general: true })] }];

test("free leads are given, a look finds what it reaches, and the GM's list mends the rest", async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id };
  });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  try {
    await clearMade(gm, NAME, HERO);
    const made = await makeAdventure(gm, NAME, SCENES);
    await gm.evaluate(async ([name, id]) => {
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [id]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Charm").update({ "system.rating": 2, "system.pool": 2 });
      await /** @type {any} */ (game).users.get(id).update({ character: pc.id });
    }, /** @type {const} */ ([HERO, playerId]));
    const said = (/** @type {string} */ text) => gm.evaluate((x) => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.content.includes(x)).map((/** @type {any} */ m) => ({ content: m.content, whisper: m.whisper.length })), text);

    // the table comes to the scene: the lead anyone finds is theirs, once, and nothing else
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await expect.poll(async () => (await said("Made-up open")).length).toBe(1);
    const leads = player.locator(".sots-dashboard [data-pane=clues]");
    await player.evaluate(async () => {
      const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
      if (s.pane !== "clues") await s.togglePane("clues");
    });
    await expect(leads.locator(".sots-screen-leads")).toContainText("Made-up open.");
    await expect(leads).not.toContainText("Made-up hidden");
    // what finds a clue is shown to the players once the GM says so
    await expect(leads.locator("button[data-action=lookWith][data-key=charm]")).toHaveCount(0);
    await gm.evaluate(async () => {
      const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
      if (s.pane !== "clues") await s.togglePane("clues");
    });
    await toPageOf(gm.locator(".sots-dashboard [data-action=hints]"));
    await gm.locator(".sots-dashboard [data-action=hints]").click();
    await player.screenshot({ path: "aia-tmp/shots/clues-player-before.png" });

    // the player looks with Charm: the hidden clue is found by their hero, and the lead behind it follows
    await leads.locator("button[data-action=lookWith][data-key=charm]").click();
    await expect(leads.locator(".sots-screen-leads")).toContainText("Made-up hidden.");
    await expect(leads.locator(".sots-screen-leads")).toContainText("Made-up next.");
    expect((await said("Made-up hidden"))[0].whisper).toBe(0);
    // one with a condition is the GM's to give, and told to the GM alone
    await expect.poll(async () => (await said("only after dark")).map((m) => m.whisper > 0)).toEqual([true]);
    await expect(leads).not.toContainText("Made-up strict");
    await player.screenshot({ path: "aia-tmp/shots/clues-player-after.png" });
    // the GM's words reach neither chat, nor the leads, nor what the player's seat holds of the clue
    expect(await said("SECRET")).toEqual([]);
    expect(await player.evaluate(() => {
      const g = /** @type {any} */ (game);
      return JSON.stringify([g.settings.get("sots-extras", "stage"), g.journal.contents.filter((/** @type {any} */ j) => j.visible), g.user.character]);
    })).not.toContain("SECRET");
    // looking again with nothing left to give says so to the GM only
    await expect(leads.locator("select[name=look]")).toBeVisible();

    // a lead the GM takes back stays back
    const pane = gm.locator(".sots-dashboard [data-pane=clues]");
    await gm.evaluate(async () => {
      const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
      if (s.pane !== "clues") await s.togglePane("clues");
    });
    await toPageOf(pane.locator("li[data-clue=open]"));
    await pane.locator("li[data-clue=open] [data-state=none]").click();
    await expect(leads.locator(".sots-screen-leads")).not.toContainText("Made-up open.");
    await gm.waitForTimeout(1500);
    await expect(leads.locator(".sots-screen-leads")).not.toContainText("Made-up open.");
    // the clue that follows one the adventure lacks shows, not dimmed
    await expect(pane.locator("li[data-clue=stray]")).not.toHaveClass(/is-gated/u);

    // the manager lists the scene's clues as rows, saying what each lacks
    await pane.locator("[data-action=manage]").click();
    const manager = gm.locator("#sots-extras-clue-manager");
    const line = (/** @type {string} */ key) => manager.locator(`tr[data-clue=${key}]`);
    await expect(manager.locator("tr[data-clue]")).toHaveCount(6);
    await expect(line("stray")).toContainText("Follows a clue that is gone");
    await expect(line("empty")).toContainText("Names nobody to find it");
    await gm.screenshot({ path: "aia-tmp/shots/clues-manager.png" });
    await manager.locator("[data-action=only]").click();
    await expect(manager.locator("tr[data-clue]")).toHaveCount(2);
    // a cell is changed where it is read: the answer, then who finds it
    await line("empty").locator("[data-cell=learn]").click();
    await line("empty").locator("textarea[name='system.text']").fill("Made-up mended.");
    await line("empty").locator("textarea[name='system.text']").press("Tab");
    await line("empty").locator("[data-cell=found]").click();
    await line("empty").locator("input[name='system.general']").check();
    await line("empty").locator("[data-action=done]").click();
    await expect(manager.locator("tr[data-clue]")).toHaveCount(1);
    // mended, it is a lead anyone finds, and goes to the table
    await expect(leads.locator(".sots-screen-leads")).toContainText("Made-up mended.");
    await manager.locator("[data-action=only]").click();
    // where a clue leads is written on the clue it opens
    await line("hidden").locator("[data-cell=leads]").click();
    await line("hidden").locator("multi-select[name=opened] select").selectOption("strict");
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "strict").system.after)).toBe("hidden");
    await line("hidden").locator("[data-action=done]").click();
    await expect(line("strict")).toContainText("Waits:");
    // a long clue is cut in two at the cursor, the second straight after the first
    await line("hidden").locator("[data-cell=learn]").click();
    await line("hidden").locator("textarea[name='system.text']").evaluate((el) => {
      const box = /** @type {HTMLTextAreaElement} */ (el);
      box.focus();
      box.setSelectionRange(7, 7);
    });
    await line("hidden").locator("[data-action=split]").click();
    await expect(manager.locator("tr[data-clue]")).toHaveCount(7);
    await expect(line("hidden").locator("[data-cell=learn]")).toContainText("Made-up");
    await expect(line("hidden").locator("xpath=following-sibling::tr[1]").locator("[data-cell=learn]")).toHaveText("hidden.");
    // an empty lead opens to be written
    await line("strict").locator("[data-cell=lead]").click();
    await expect(line("strict").locator("textarea[name='system.lead']")).toBeFocused();
    await line("strict").locator("[data-action=done]").click();
    // Edit opens every cell at once; what is typed lands on its own clue, with the cursor still in its row after a redraw
    await manager.locator("[data-action=editBoard]").click();
    await expect(manager.locator("[data-action=edit]")).toHaveCount(0);
    await gm.screenshot({ path: "aia-tmp/shots/clues-manager-edit.png" });
    const box = (/** @type {string} */ key, /** @type {string} */ field) => line(key).locator(`textarea[name="system.${field}"]`);
    await box("hidden", "gm").fill("Made-up first note");
    await box("strict", "gm").click();
    const held = (/** @type {string} */ key) => gm.evaluate((k) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === k).system.gm, key);
    await expect.poll(() => held("hidden")).toBe("Made-up first note");
    await gm.waitForTimeout(600);
    await expect(box("strict", "gm")).toBeFocused();
    await gm.keyboard.type("Made-up second");
    // another clue changes while this one is half typed
    await gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "hidden").update({ "system.fact": "made-up" }));
    await expect(line("hidden").locator("input[name='system.fact']")).toHaveValue("made-up");
    await gm.keyboard.type(" note");
    await box("hidden", "gm").click();
    await expect.poll(() => held("strict")).toBe("Made-up second note");
    expect(await held("hidden")).toBe("Made-up first note");
    await manager.locator("[data-action=editBoard]").click();
    await expect(line("strict").locator("[data-cell=learn]")).toContainText("Made-up second note");
    // a new clue is written straight into another scene
    await manager.locator("select[name=scene]").selectOption("2");
    await manager.locator("[data-action=add]").click();
    await expect(manager.locator("tr[data-clue]")).toHaveCount(2);
    await gm.screenshot({ path: "aia-tmp/shots/clues-manager-new.png" });
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-clue-manager").close());
    // the attic's own lead waits for the table to come there
    expect(await said("Made-up later")).toEqual([]);
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).users.get(id).update({ character: null }), playerId);
    await clearMade(gm, NAME, HERO);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.settings.set("sots-extras", "stage", w.stage);
    }, was);
  }
});
