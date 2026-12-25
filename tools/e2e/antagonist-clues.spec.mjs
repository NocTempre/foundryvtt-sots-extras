/**
 * What the antagonist found in clues: one hero's clue told to all by its cost,
 * its lead told to nobody, a look that finds or answers nothing where it
 * should, what says whether the party can go on, and a long title at the
 * smallest screen. Made-up names and values; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{ids: string[], pane: import("@playwright/test").Locator, row: (key: string) => import("@playwright/test").Locator}} Table */

const NAME = "sots-extras antagonist clues";
const LONG = "Unbrokentitle".repeat(7);
// the player's own hero, then one of nobody's
const HEROES = [
  { name: "sots-extras clues Bo", ranks: { "Charm": 1, "Taunt": 1, "Nobility": 0, "Prophecy": 1, "Stealth": 4, "Spirit Sight": 0 } },
  { name: "sots-extras clues Ada", ranks: { "Charm": 1, "Taunt": 0, "Nobility": 0, "Prophecy": 0, "Stealth": 3, "Spirit Sight": 0 } },
];

/**
 * An adventure with these scenes, on the first of them, its drawers open and two heroes at the table.
 * @param {Page} gm
 * @param {Page} player
 * @param {{n: number, title: string, clues: any[]}[]} scenes
 * @param {(at: Table) => Promise<void>} work
 */
async function atTable(gm, player, scenes, work) {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard", "board"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const clean = async () => {
    for (const h of HEROES) await clearMade(gm, NAME, h.name);
  };
  let leave = () => Promise.resolve();
  try {
    await clean();
    const made = await makeAdventure(gm, NAME, scenes);
    const ids = await gm.evaluate(async ([heroes, owner, journal]) => {
      const g = /** @type {any} */ (game);
      const out = [];
      for (const [i, h] of heroes.entries()) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: h.name, type: "pc", ownership: { default: 0, ...(i ? {} : { [owner]: 3 }) } });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        for (const [name, n] of Object.entries(h.ranks)) await pc.items.getName(name).update({ "system.rating": n, "system.pool": 0 });
        out.push(pc.id);
      }
      await g.users.get(owner).update({ character: out[0] });
      await g.journal.get(journal).setFlag("sots-extras", "wild", ["prophecy"]);
      for (const item of g.items.filter((/** @type {any} */ x) => x.system.book === journal)) {
        if (item.system.key === "own") await item.update({ "name": "SECRET name", "system.meant": [out[1]] });
        if (item.system.key === "mine") await item.update({ "system.meant": [out[0]] });
      }
      return out;
    }, /** @type {const} */ ([HEROES, user, made.journal]));
    leave = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await drawer(gm, "clues");
    await drawer(player, "clues");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=clues]");
    await expect(pane.locator("li[data-clue]")).toHaveCount(scenes[0].clues.length);
    await work({ ids, pane, row: (key) => pane.locator(`li[data-clue=${key}]`) });
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).users.get(id).update({ character: null }), user);
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-clue-manager")?.close());
    await leave();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      if (w.active) await g.scenes.get(w.active)?.activate();
    }, was);
  }
}

/** What a seat may read in chat. */
const chat = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.visible).map((/** @type {any} */ m) => `${m.content} ${m.flavor}`).join("\n"));

test("a look is answered once and in full, and one hero's clue stays theirs", { tag: ["@antagonist.clues.1", "@antagonist.clues.2", "@antagonist.clues.3", "@antagonist.clues.4", "@antagonist.clues.9", "@antagonist.clues.18"] }, async ({ gm, player }) => {
  await atTable(gm, player, [{ n: 1, title: "Made-up quay", clues: [
    { key: "coin", text: "Made-up coin.", abilities: ["charm"], costs: { health: "", morale: "1" } },
    { key: "own", text: "SECRET answer.", lead: "SECRET hint.", abilities: ["charm"], costs: { health: "", morale: "1" } },
    { key: "mine", text: "Made-up letter.", lead: "A made-up whisper.", abilities: ["nobility"] },
    { key: "dark", text: "Made-up lantern.", note: "only after dark", abilities: ["taunt"] },
    { key: "creep", text: "Made-up back way in.", abilities: ["stealth"] },
    { key: "vision", text: "Made-up way on.", abilities: ["nobility"], core: true, scenes: [2] },
  ] }, { n: 2, title: "Made-up attic", clues: [{ key: "trunk", text: "Made-up trunk.", abilities: ["charm"] }] }], async ({ ids, row }) => {
    const look = (/** @type {string} */ key, times = 1) => player.evaluate(async ([hero, k, n]) => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await Promise.all(Array.from({ length: n }, () => relay("look", { hero, key: k })));
    }, /** @type {const} */ ([ids[0], key, times]));
    const costs = () => gm.evaluate(() => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.kind === "damage" && m.flavor.startsWith("Finding")).length);

    // two looks at one moment: the clue is found, told and paid for once
    await look("charm", 2);
    await expect(row("coin")).toHaveClass(/is-clue/u);
    await expect.poll(() => chat(player)).toContain("finds nothing new here");
    expect((await chat(player)).split("Made-up coin.</li>")).toHaveLength(2);
    expect(await costs()).toBe(1);
    await expect(row("own")).toHaveClass(/is-none/u);

    // one with a condition is the GM's to give: the player is told so, and no more
    await look("taunt");
    await expect.poll(() => chat(player)).toContain("The GM has the answer.");
    expect(await chat(player)).not.toContain("lantern");
    await expect.poll(() => chat(gm)).toContain("Made-up lantern. (only after dark)");

    // a General ability good enough is there to look with
    const mine = player.locator("#sots-extras-dashboard [data-pane=clues]");
    await mine.locator("select[name=look]").selectOption({ label: "Stealth" });
    // whatever anyone changes meanwhile, the pick stays
    await player.evaluate(async () => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").render();
    });
    await expect(mine.locator("select[name=look] option:checked")).toHaveText("Stealth");
    await mine.locator(".sots-screen-look [data-action=lookWith]").click();
    await expect(row("creep")).toHaveClass(/is-clue/u);

    // a wild card can always point the way on: the GM reads which core clue is theirs to give
    await look("prophecy");
    await expect.poll(() => chat(gm)).toContain("Made-up way on.");
    expect(await chat(player)).not.toContain("Made-up way on.");
    expect(await chat(player)).not.toMatch(/Prophecy and finds nothing/u);
    await expect(row("vision")).toHaveClass(/is-none/u);

    // what finds a lead shows for this one clue while the GM says so, and never that it is core
    const open = mine.locator("[data-leads=open]");
    const show = (/** @type {boolean|null} */ on) => gm.evaluate((to) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "vision").update({ "system.showSkills": to }).then(() => undefined), on);
    await row("vision").locator("[data-state=lead]").click();
    await expect(open).toContainText("There is more to learn");
    await expect(open).not.toContainText("Try");
    await show(true);
    await expect(open).toContainText("Try Nobility");
    await expect(open).not.toContainText("Core");
    await show(null);
    await expect(open).not.toContainText("Try");

    // the lead of one hero's clue goes to their player alone, and so does all that finding it says
    await row("mine").locator("[data-state=lead]").click();
    await expect.poll(() => chat(player)).toContain("A made-up whisper.");
    await expect(open).not.toContainText("A made-up whisper.");
    await row("own").locator("[data-state=lead]").click();
    await expect.poll(() => chat(gm)).toContain("SECRET hint.");
    await row("own").locator("[data-state=clue]").click();
    await expect.poll(costs).toBe(2);
    await expect.poll(() => chat(player)).toMatch(/Finding[^\n]*clues Ada/u);
    const reads = await player.evaluate(() => JSON.stringify(["stage", "board"].map((key) => /** @type {any} */ (game).settings.get("sots-extras", key))));
    expect(reads + (await chat(player))).not.toContain("SECRET");
  });
});

test("the drawer and the Chains say what nobody here can find, and who can still point the way", { tag: ["@antagonist.clues.3", "@antagonist.clues.12", "@antagonist.clues.15", "@antagonist.clues.16"] }, async ({ gm, player }) => {
  await atTable(gm, player, [{ n: 1, title: "Made-up quay", clues: [
    { key: "porter", text: "Made-up porter.", abilities: ["charm"], fact: "Made-up face" },
    { key: "loose", text: "Made-up loose thread.", abilities: ["nobility"], after: "porter" },
    { key: "vision", text: "Made-up way on.", abilities: ["nobility"], core: true, scenes: [2] },
    { key: "twin", text: "Made-up twin.", abilities: ["taunt"], fact: "made-up  Face " },
  ] }, { n: 2, title: "Made-up attic", clues: [{ key: "trunk", text: "Made-up trunk.", abilities: ["charm"] }] }], async ({ pane, row }) => {
    const way = pane.locator(".sots-dashboard-owed");
    await expect(way).toContainText("No way out that anyone here can find.");
    const warned = await way.evaluate((el) => getComputedStyle(el).borderLeftColor);

    await pane.locator("[data-action=manage]").click();
    const manager = gm.locator("#sots-extras-clue-manager");
    await manager.locator("[data-view=chains]").click();
    // a line is whole only where the party can get along all of it
    const lines = manager.locator(".sots-chains-sheet svg g");
    await expect(lines).toHaveCount(2);
    await expect(manager.locator(".sots-chains-sheet svg g.is-cut")).toHaveCount(2);
    await expect(manager.locator(".sots-chains-panel")).toContainText("Prophecy can still point the way.");
    await manager.locator(".sots-chains-sheet [data-card=vision]").click();
    await expect(manager.locator(".sots-chains-panel")).toContainText("Prophecy can still point the way.");

    // once someone here can find it, it is only still to be found, and no warning
    await gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "vision").update({ "system.abilities": ["charm"] }).then(() => undefined));
    await expect(way).toContainText("No way out of this scene found yet.");
    expect(await way.evaluate((el) => getComputedStyle(el).borderLeftColor)).not.toBe(warned);
    await expect(manager.locator(".sots-chains-sheet svg g.is-good")).toHaveCount(1);

    // the same fact, a capital and a space apart
    await row("porter").locator("[data-state=clue]").click();
    await expect(row("twin").locator(".sots-clue-sub")).toContainText("Known already");
  });
});

test("at the smallest screen a long title stays in its row, and the keys keep their place", { tag: "@antagonist.clues.20" }, async ({ gm, player }) => {
  const clues = Array.from({ length: 15 }, (_, i) => ({ key: `c${i}`, text: `Made-up clue ${i}.`, abilities: ["charm"] }));
  await atTable(gm, player, [{ n: 1, title: "Made-up quay", clues }], async ({ pane, row }) => {
    const size = gm.viewportSize();
    try {
      await gm.setViewportSize({ width: 1366, height: 768 });
      await gm.evaluate((name) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "c14").update({ name }).then(() => undefined), LONG);
      await expect(row("c14")).toContainText(LONG);
      const over = (/** @type {import("@playwright/test").Locator} */ el) => el.evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(await over(pane.locator(".sots-screen-scroll"))).toBeLessThanOrEqual(0);
      // each press draws the row anew, with the cursor still on its button
      for (const key of ["lead", "clue"]) {
        const button = row("c14").locator(`[data-state=${key}]`);
        await button.focus();
        await gm.keyboard.press("Enter");
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await expect(button).toBeFocused();
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      await pane.locator("[data-action=manage]").click();
      const cell = gm.locator("#sots-extras-clue-manager tr[data-clue=c14] [data-cell=title]");
      await expect(cell).toContainText(LONG);
      expect(await over(cell)).toBeLessThanOrEqual(0);
    } finally {
      if (size) await gm.setViewportSize(size);
    }
  });
});

test("deleting a clue takes its links, and says first what nobody could reach", { tag: "@antagonist.stage.11" }, async ({ gm, player }) => {
  await atTable(gm, player, [{ n: 1, title: "Made-up cellar steps", clues: [
    { key: "hatch", text: "Made-up hatch.", abilities: ["charm"], scenes: [2] },
    { key: "ledger", text: "Made-up ledger.", abilities: ["charm"], after: "hatch" },
    { key: "lamp", text: "Made-up lamp.", abilities: ["charm"] },
  ] }, { n: 2, title: "Made-up vault", clues: [{ key: "coin", text: "Made-up coin.", abilities: ["charm"] }] }], async ({ pane, row }) => {
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const [hatch, scene] = [g.items.find((/** @type {any} */ i) => i.system.key === "hatch"), g.scenes.getName("Made-up cellar steps")];
      const list = [["y", "Made-up yard"], ["c", "Made-up cellar"]].map(([id, name], i) => ({ id, name, n: "", x: 20 + i * 40, y: 50, shown: true, holds: [] }));
      await scene.setFlag("sots-extras", "rooms", { here: "y", list, ways: [{ a: "y", b: "c", note: "", needs: [hatch.uuid], open: false }] });
      /** @type {any} */ (globalThis).ui.sidebar.changeTab("items", "primary");
      /** @type {any} */ (globalThis).ui.sidebar.expand();
    });
    const press = async () => {
      await gm.locator("#items [data-entry-id]", { hasText: `${NAME} hatch` }).first().click({ button: "right" });
      await gm.locator("#context-menu .context-item", { hasText: "Delete" }).click();
    };
    const asked = gm.locator(".sots-roll-dialog", { hasText: "Nobody could reach these any more" });
    await press();
    await expect(asked).toContainText("Its links go with it: 2 leads and 1 path between rooms.");
    await expect(asked.locator("li")).toHaveText([/ledger, a clue in Made-up cellar steps$/u, "Made-up vault, a scene", "Made-up cellar, a room in Made-up cellar steps"]);
    await gm.screenshot({ path: "aia-tmp/shots/clue-delete.png" });
    await asked.locator("button[data-action=no]").click();
    await expect(asked).toHaveCount(0);
    expect(await gm.evaluate(() => /** @type {any} */ (game).items.some((/** @type {any} */ i) => i.system.key === "hatch"))).toBe(true);

    await press();
    await asked.locator("button[data-action=yes]").click();
    await expect.poll(() => gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const scene = g.scenes.getName("Made-up cellar steps");
      return [g.items.some((/** @type {any} */ i) => i.system.key === "hatch"), g.items.find((/** @type {any} */ i) => i.system.key === "ledger").system.after, scene.getFlag("sots-extras", "rooms").ways.length, scene.getFlag("sots-extras", "adventure").sections[0].clues];
    })).toEqual([false, "", 0, ["ledger", "lamp"]]);
    // it stays out of sight, marked, until something leads there again
    await pane.locator("[data-action=manage]").click();
    const manager = gm.locator("#sots-extras-clue-manager");
    const cell = manager.locator("tr[data-clue=ledger] [data-cell=title]");
    await expect(cell).toContainText("Nothing leads here");
    await gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "ledger").update({ "system.after": "lamp" }).then(() => undefined));
    await expect(cell).not.toContainText("Nothing leads here");
    await row("lamp").locator("[data-state=clue]").click();
    await expect(row("ledger")).toBeVisible();
  });
});
