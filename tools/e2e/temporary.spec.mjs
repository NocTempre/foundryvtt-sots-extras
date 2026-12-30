/**
 * Abilities for one adventure: the GM adds them on the Party sheet, a player
 * takes ranks in the Advancement window, and the end of the adventure clears
 * them, with an Undo.
 */
import { each, expect, test, toPageOf, toTab } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

const NAMES = ["Made-up Ana", "Made-up Berin"];
const RULES = { restHeals: 1, advancePoints: 1, advanceGeneral: 1, advanceInvestigative: 3 };

test("the party shares temporary ranks for one adventure", { tag: ["@core.224.3"] }, async ({ gm, player }) => {
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const { ids, was } = await gm.evaluate(async ([names, owner, rules]) => {
    const g = /** @type {any} */ (game);
    const before = g.settings.get("sots-extras", "rules");
    await g.settings.set("sots-extras", "rules", rules);
    const out = [];
    for (const name of names) {
      const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(owner)]: 3 }, flags: { "sots-extras": { sheet: { advanceEarned: 4 } } } });
      for (let i = 0; i < 100 && a.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await a.items.getName("Athletics").update({ "system.rating": 4, "system.pool": 4 });
      out.push(a.id);
    }
    return { ids: out, was: before };
  }, /** @type {const} */ ([NAMES, user, RULES]));
  const leave = await asParty(gm, ids);
  try {
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    // the GM adds two: one with ranks for all, one Investigative
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.render({ force: true, position: { left: 200, top: 20 } });
    });
    const party = gm.locator(".sots-party");
    const rows = party.locator("[data-temporary]");
    for (const [i, { name, group, ranks }] of [{ name: "Raft steering", group: "General", ranks: 7 }, { name: "Tide lore", group: "Sentinel", ranks: 2 }].entries()) {
      await party.locator("[data-action=addTemporary]").click();
      await expect(rows).toHaveCount(i + 1);
      const set = async (/** @type {string} */ field, /** @type {(l: import("@playwright/test").Locator) => Promise<unknown>} */ act) => {
        await act(rows.nth(i).locator(`[data-field=${field}]`));
      };
      await set("name", async (l) => {
        await l.fill(name);
        await l.press("Tab");
      });
      await expect.poll(() => gm.evaluate((n) => {
        const g = /** @type {any} */ (game);
        return g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "temporary")[n].name;
      }, i)).toBe(name);
      await set("group", (l) => l.selectOption(group));
      // typed while the group is still being saved, the ranks outlive the redraw
      await set("ranks", async (l) => {
        await l.fill(String(ranks));
        await l.press("Tab");
      });
      await expect(rows.nth(i).locator("small")).toHaveText(`${ranks} of ${ranks} left`);
    }

    // the list has every group and the Ancestry's, and Custom takes a name of its own
    const list = rows.nth(1).locator("[data-field=group]");
    const own = rows.nth(1).locator("[data-field=own]");
    const stored = () => gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "temporary")[1].group;
    });
    expect(await list.locator("option").allTextContents()).toEqual(["Social", "Sentinel", "Thief", "Sorcerer", "Warrior", "General", "Ancestry", "Custom"]);
    await expect(own).toBeHidden();
    await list.selectOption({ label: "Custom" });
    await expect(own).toBeFocused();
    await expect.poll(stored).toBe("Sentinel");
    await own.fill("Made-up crew");
    await own.press("Tab");
    await expect.poll(stored).toBe("Made-up crew");
    await expect(list).toHaveValue("custom");
    await expect(own).toHaveValue("Made-up crew");
    await party.screenshot({ path: "aia-tmp/shots/temporary/custom.png" });
    for (const group of ["Ancestry", "Sentinel"]) {
      await list.selectOption(group);
      await expect.poll(stored).toBe(group);
      await expect(own).toBeHidden();
    }

    // a player takes ranks with them, and one with an Advancement point beside
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 20, width: 900, height: 900 } }), ids[0]);
    const sheet = player.locator(".sots-hero");
    await toPageOf(sheet.locator(".sots-advance summary"));
    await sheet.locator(".sots-advance summary").click();
    await sheet.locator("[data-action=spendAdvance]").click();
    const board = player.locator(".sots-roll-dialog");
    // its icon in the title bar is as light or dark as the title
    const title = await board.locator(".window-title").evaluate((el) => getComputedStyle(el).color);
    await expect(board.locator(".window-header .sots-board-head > .sots-extras-icon")).toHaveCSS("background-color", title);
    const more = (/** @type {string} */ name) => board.locator(".sots-rise", { hasText: name }).locator("[data-stack='1']");
    await more("Athletics").click();
    for (let n = 0; n < 2; n++) await more("Raft steering").click();
    for (let n = 0; n < 2; n++) await more("Tide lore").click();
    await expect(more("Tide lore")).toBeDisabled();
    await expect(board.locator(".sots-rise-points")).toContainText("4 − 1 = 3 left");
    await expect(board.locator(".sots-rise", { hasText: "Raft steering" }).locator(".sots-rise-left")).toContainText("5 left");
    await player.screenshot({ path: "aia-tmp/shots/temporary/window.png" });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    const has = () => gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return Object.fromEntries(["Athletics", "Raft steering", "Tide lore"].map((n) => [n, a.items.getName(n)?.system.rating ?? null]));
    }, ids[0]);
    const taken = { "Athletics": 5, "Raft steering": 2, "Tide lore": 2 };
    await expect.poll(has).toEqual(taken);
    await expect(sheet.locator(".sots-advance-left")).toHaveText("3");
    // the hourglass marks them, and the party sees who has what
    await toTab(sheet, "general");
    await expect(sheet.locator(".sots-name", { hasText: "Raft steering" }).locator(".sots-temporary")).toBeVisible();
    await toTab(sheet, "abilities");
    await expect(sheet.locator("[data-category=Sentinel] .sots-name", { hasText: "Tide lore" }).locator(".sots-temporary")).toBeVisible();
    // it takes the colour of temporary ranks from the GM's table
    const glass = await player.evaluate(async () => {
      const { paletteColor } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      const c = /** @type {any} */ (foundry).utils.Color.from(paletteColor("temporary"));
      return `rgb(${c.rgb.map((/** @type {number} */ x) => Math.round(x * 255)).join(", ")})`;
    });
    for (const icon of await each(sheet.locator(".sots-temporary .sots-extras-icon"))) await expect(icon).toHaveCSS("background-color", glass);
    await expect(rows.nth(0).getByText("5 of 7 left", { exact: true })).toBeVisible();
    await expect(rows.nth(1).locator("td").first().locator(".sots-pip")).toHaveCount(2);
    await expect(rows.nth(1).locator("[data-field=group]")).toBeDisabled();
    await sheet.screenshot({ path: "aia-tmp/shots/temporary/hero.png" });
    await rows.last().scrollIntoViewIfNeeded();
    await party.locator("[data-action=addTemporary]").scrollIntoViewIfNeeded();
    await party.screenshot({ path: "aia-tmp/shots/temporary/party.png" });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids[0]);

    // the adventure ends: they go, and come back with the Undo
    await gm.evaluate(async () => {
      const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
      void openGrants();
    });
    const grants = gm.locator(".sots-grants");
    await grants.locator("[name=reason]").selectOption("end");
    await expect(grants.locator(".sots-grant[data-kind=ends] [data-g=pick]")).toHaveValue("temporary");
    const undos = gm.locator("#sidebar .sots-band-card").getByRole("button", { name: "Undo" });
    const before = await undos.count();
    await grants.locator("button[data-action=ok]").click();
    await expect.poll(has).toEqual({ "Athletics": 5, "Raft steering": null, "Tide lore": null });
    await expect(rows).toHaveCount(0);
    // its card comes once all of it is done: until then the last Undo is the player's
    await expect(undos).toHaveCount(before + 1);
    await undos.last().click();
    await expect.poll(has).toEqual(taken);
    await expect(rows).toHaveCount(2);

    // Undo on the player's line gives the ranks back to the party
    await gm.locator("#sidebar .chat-message").getByRole("button", { name: "Undo" }).last().click();
    await expect.poll(has).toEqual({ "Athletics": 4, "Raft steering": null, "Tide lore": null });
    await expect(rows.nth(0).locator("small")).toHaveText("7 of 7 left");
  } finally {
    await leave();
    await gm.evaluate(async ([all, rules]) => {
      const g = /** @type {any} */ (game);
      for (const id of all) {
        const a = g.actors.get(id);
        await g.journal.find((/** @type {any} */ j) => j.uuid === a?.getFlag("sots-extras", "journal"))?.delete();
        await a?.delete();
      }
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([ids, was]));
  }
});
