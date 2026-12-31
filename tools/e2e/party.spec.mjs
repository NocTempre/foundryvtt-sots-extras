/**
 * GUMSHOE's Party actor in the book's group tracker: pips for what is left and
 * spent, a row nobody covers shaded, and the same party on the scene screen.
 */
import { each, expect, quiet, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras party adventure";
const HEROES = ["Made-up Ala", "Made-up Bruna", "Made-up Corvo"];
const LATE = "Made-up Dario";

test("the Party sheet shows who covers what, and is the scene screen's party", async ({ gm, player }) => {
  let leave = () => Promise.resolve();
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  const clear = async () => {
    for (const who of [...HEROES, LATE]) await clearMade(gm, NAME, who);
  };
  try {
    await clear();
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [] }]);
    const ids = await gm.evaluate(async (names) => {
      const out = [];
      for (const [n, name] of names.entries()) {
        const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 2 } });
        for (let k = 0; k < 100 && a.items.size < 35; k++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        const rate = (/** @type {string} */ ability, /** @type {number} */ rating, /** @type {number} */ pool) => ({ "_id": a.items.getName(ability).id, "system.rating": rating, "system.pool": pool });
        await a.updateEmbeddedDocuments("Item", [rate("Charm", n ? 0 : 3, n ? 0 : 1), rate("Vigilance", n, 0), rate("Athletics", 4 + n, 1)]);
        if (n === 2) {
          await a.updateEmbeddedDocuments("Item", [rate("Warfare", 12, 11), rate("Sorcery", 10, 10), rate("Corruption", 2, 2), rate("Prophecy", 1, 1)]);
          await a.createEmbeddedDocuments("Item", [{ type: "investigativeAbility", name: "Made-up gills", system: { categoryId: "Made-up folk", rating: 1, pool: 1, min: 0, max: 5 } }]);
        }
        out.push(a.id);
      }
      return out;
    }, [...HEROES, LATE]);
    leave = await asParty(gm, ids.slice(0, 3));
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.render({ force: true, position: { left: 200, top: 20 } });
    });

    const sheet = gm.locator(".sots-party");
    const grid = sheet.locator("[data-tab=abilities].tab");
    const row = (/** @type {string} */ name) => grid.locator("tbody tr", { has: gm.locator(`th:text-is("${name}")`) });
    await expect(grid.locator("thead th")).toHaveCount(4);
    const charm = row("Charm").locator("td").first();
    await expect(charm.locator(".sots-pip")).toHaveCount(3);
    await expect(charm.locator(".sots-pip.spent")).toHaveCount(2);
    await expect(row("Vigilance").locator("td").nth(2).locator(".sots-pip.spent")).toHaveCount(2);
    // a General ability the same way: what is left filled, never a number
    for (const [n, cell] of (await each(row("Athletics").locator("td"))).entries()) {
      await expect(cell).toHaveText("");
      await expect(cell.locator(".sots-pip")).toHaveCount(4 + n);
      await expect(cell.locator(".sots-pip.filled")).toHaveCount(1);
    }
    // Corruption's dots in its own colour, as on the hero's sheet
    const dot = (/** @type {string} */ name) => row(name).locator("td").nth(2).locator(".sots-pip.filled").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await dot("Corruption"), "Corruption has a colour of its own").not.toBe(await dot("Prophecy"));
    // a long row keeps to its column, its count beside it
    await expect(row("Warfare").locator("td").nth(2).locator("b")).toHaveText("11");
    expect(await grid.locator("td button").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).length), "pips stay in their column").toBe(0);
    const middles = await grid.locator("td .sots-pip-row > span").evaluateAll((all) => all.map((e) => {
      const pips = [...e.children].map((p) => p.getBoundingClientRect());
      const [left, right] = [Math.min(...pips.map((p) => p.left)), Math.max(...pips.map((p) => p.right))];
      const cell = /** @type {HTMLElement} */ (e.closest("td button")).getBoundingClientRect();
      return e.parentElement?.querySelector("b") ? 0 : Math.abs(left + right - cell.left - cell.right) / 2;
    }));
    expect(Math.max(...middles), "pips stand in the middle of their column").toBeLessThan(1);
    // the heroes' names stay while the abilities scroll under them
    const top = () => grid.evaluate((e) => Math.round(/** @type {HTMLElement} */ (e.querySelector("thead th")).getBoundingClientRect().top - e.getBoundingClientRect().top));
    expect(await grid.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
      return e.scrollTop;
    })).toBeGreaterThan(100);
    expect(await top()).toBe(0);
    await sheet.screenshot({ path: "aia-tmp/shots/party/scrolled.png" });
    await grid.evaluate((e) => {
      e.scrollTop = 0;
    });
    // an ability of a hero's own group stands under that group's name
    await expect(grid.locator("tbody", { has: gm.locator('.sots-party-group th:text-is("Made-up folk")') }).locator("tr:not(.sots-party-group) th")).toHaveText(["Made-up gills"]);
    await expect(row("Charm")).not.toHaveClass(/is-uncovered/u);
    await expect(row("Taunt")).toHaveClass(/is-uncovered/u);
    await sheet.screenshot({ path: "aia-tmp/shots/party/open.png" });

    // its picture is picked as a hero's is
    await sheet.locator("[data-action=portrait]").click();
    const picker = gm.locator("[id^=sots-extras-picker-]");
    await expect(picker).toBeVisible();
    await picker.locator("[data-action=close]").first().click();
    await expect(picker).toHaveCount(0);

    // a point spent on the hero's own sheet spends a pip here
    await gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return a.items.getName("Charm").update({ "system.pool": 0 });
    }, ids[0]);
    await expect(charm.locator(".sots-pip.spent")).toHaveCount(3);

    // one drops out and another is brought in from the scene screen
    const faces = gm.locator(".sots-dashboard .sots-screen-foot");
    await expect(faces.locator(".sots-screen-tile")).toHaveCount(3);
    await sheet.locator("[data-action=dropHero]").first().click();
    await expect(grid.locator("thead th")).toHaveCount(3);
    await expect(faces).not.toContainText(HEROES[0]);
    await gm.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href)).setMember(id, true), ids[3]);
    await expect(grid.locator("thead")).toContainText(LATE);
    for (const page of [gm, player]) await expect(page.locator(".sots-dashboard .sots-screen-foot")).toContainText(LATE);

    // locked, nothing here changes who is in it
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).setFlag("sots-extras", "partyLocked", true);
    });
    await expect(sheet.locator("[data-action=dropHero], [name=name]")).toHaveCount(0);
    await gm.setViewportSize({ width: 1024, height: 768 });
    await quiet();
    await gm.screenshot({ path: "aia-tmp/shots/party/small-screen.png" });

    // a cell's pips open the module's own window to roll them, with nothing spent yet
    await row("Athletics").locator("button").first().click();
    const board = gm.locator(".sots-roll-dialog");
    await expect(board).toContainText("Athletics");
    expect(await gm.evaluate((id) => Boolean(/** @type {any} */ (game).actors.get(id).items.getName("Athletics").sheet.rendered), ids[1])).toBe(false);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, ids[1])).toBe(1);
    await board.locator("[data-action=close]").first().click();
    await expect(board).toHaveCount(0);
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
    await gm.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app instanceof /** @type {any} */ (foundry).applications.api.DocumentSheetV2) await app.close();
    });
    await leave();
    await clear();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
    }, was);
  }
});

test("a Party nobody was picked for takes in the players' heroes alone, and leaves the scene its cast", async ({ gm, player }) => {
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const { ids, held, left, theirs, blank } = await gm.evaluate(async ([names, owner]) => {
    const { Actor } = /** @type {any} */ (foundry).documents;
    const g = /** @type {any} */ (game);
    const { makeParty, partyHeroes } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
    const mine = await Actor.create({ name: names[0], type: "pc", ownership: { default: 0, [owner]: 3 } });
    const nobodys = await Actor.create({ name: names[1], type: "pc", ownership: { default: 0 } });
    const was = g.settings.get("sots-extras", "party");
    const made = await makeParty();
    const members = [...made.system.actorIds];
    // emptied, it stands for no pick at all: the scene keeps the heroes it had
    await made.update({ system: { actorIds: [] } });
    await g.settings.set("sots-extras", "party", made.id);
    const cast = partyHeroes().map((/** @type {any} */ a) => a.id);
    // and with no hero of a player's either, nobody is there
    const theirs = g.actors.filter((/** @type {any} */ a) => a.type === "pc" && a.hasPlayerOwner && a !== mine).length;
    await mine.update({ ownership: { [owner]: 0 } });
    const blank = theirs || partyHeroes().length;
    await g.settings.set("sots-extras", "party", was);
    for (const a of [made, mine, nobodys]) await a.delete();
    return { ids: [mine.id, nobodys.id], held: members, left: cast, theirs, blank };
  }, /** @type {const} */ ([[`${NAME} played`, `${NAME} ready-made`], user]));
  expect(held).toContain(ids[0]);
  expect(held).not.toContain(ids[1]);
  expect(left).toContain(ids[0]);
  expect(left).not.toContain(ids[1]);
  expect(blank, "a scene with no party starts blank").toBe(theirs);
});
