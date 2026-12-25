/**
 * The party's sanctum, an online article's optional rule, with made-up numbers:
 * no tab while it is off; claimed, filled within its limits, seen on the roll
 * and spend boards of whoever is in it, spent and undone, given points and
 * refilled by the grants window, and moved with every point back; a second one
 * beside it takes what the party takes out of the first, one hero is in one of
 * them at a time, and either is given up.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const RULES = { sanctumAdventure: 2, sanctumLife: 1, sanctumWealth: 6, sanctumGeneral: 1, sanctumGeneralMost: 4, sanctumRank: 3, sanctumRankMost: 2, sanctumRaise: 1, sanctumMost: 1, tables: { lifestyle: [{ name: "Grim", repute: 0, cost: 0 }, { name: "Gilded", repute: 1, cost: 6 }] } };

test("the party holds a sanctum, and whoever is in it spends its points", async ({ gm, player }, info) => {
  test.setTimeout(240_000);
  const shot = (/** @type {import("@playwright/test").Locator} */ what, /** @type {string} */ name) => what.screenshot({ path: info.outputPath(`${name}.png`) });
  const ids = await stageFight(gm, player, "sots-extras sanctum", [
    { key: "one", name: "One", type: "pc", own: true, abilities: { Athletics: 2, Charm: 1, Sorcery: 0 }, flags: { "sots-extras": { sheet: { wealth: 7, lifestyleLevel: 2 } } } },
    { key: "two", name: "Two", type: "pc", abilities: { Athletics: 1 }, flags: { "sots-extras": { sheet: { wealth: 7, lifestyleLevel: 1 } } } },
  ]);
  const [one, two] = [ids.actors.one, ids.actors.two];
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "sanctum"));
  /** @type {(() => Promise<void>)|undefined} */
  let leave;
  const turn = async (/** @type {boolean} */ on) => {
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "sanctum", v), on);
    await player.waitForFunction((v) => /** @type {any} */ (game).settings.get("sots-extras", "sanctum") === v, on);
  };
  const held = (page = gm) => page.evaluate(() => {
    const g = /** @type {any} */ (game);
    const s = g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "sanctum");
    return s ? { name: s.sites.map((/** @type {any} */ x) => x.name).join(", "), points: s.points, pools: Object.fromEntries(s.abilities.map((/** @type {any} */ e) => [e.name, [e.pool, e.kind === "general" ? e.ranks : e.places.length]])) } : null;
  });
  const board = (/** @type {string} */ fn, /** @type {string} */ ability) => player.evaluate(async ([id, name, call]) => {
    const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
    void rolls[call](/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
  }, /** @type {const} */ ([one, ability, fn]));
  const own = (/** @type {string} */ ability) => gm.evaluate(([id, name]) => /** @type {any} */ (game).actors.get(id).items.getName(name).system.pool, /** @type {const} */ ([one, ability]));
  const last = gm.locator("#sidebar .chat-message").last();
  const undo = () => last.getByRole("button", { name: "Undo" }).click();
  const dialog = gm.locator(".sots-roll-dialog");
  const [ok, tab] = [dialog.locator("button[data-action=ok]"), gm.locator(".sots-party .sots-party-sanctum")];
  /** Moves the mouse off a button, so that its hint lies over no picture. */
  const clearHint = async () => {
    await gm.mouse.move(0, 0);
    await expect(gm.locator("#tooltip.active")).toHaveCount(0);
  };
  const put = async (/** @type {string} */ ability) => {
    // the board before this one fades out first
    await expect(dialog).toHaveCount(0);
    await tab.locator("[data-action=putPoints]").click();
    const value = await dialog.locator("[name=ability] option", { hasText: ability }).first().getAttribute("value");
    await dialog.locator("[name=ability]").selectOption(value);
  };
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    leave = await asParty(gm, [one, two]);
    const open = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.render({ force: true });
    });
    await open(gm);
    const button = gm.locator('.sots-party [data-action=tab][data-tab="sanctum"]');
    await expect(gm.locator('.sots-party [data-action=tab][data-tab="factions"]')).toBeVisible();
    await expect(button, "off, there is no such tab").toHaveCount(0);
    await turn(true);
    await button.click();
    await expect(tab).toBeVisible();

    // claimed for Wealth from each hero
    await tab.locator("[data-claim=name]").fill("The Dry Cistern");
    await tab.locator("[data-claim=wealth]").fill("2");
    await shot(gm.locator(".sots-party"), "1-none");
    await tab.locator("[data-action=claimSanctum]").click();
    await expect.poll(() => held()).toEqual({ name: "The Dry Cistern", points: 0, pools: {} });
    expect(await gm.evaluate((all) => all.map((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").wealth), [one, two])).toEqual([5, 5]);

    // the end of an adventure gives its points: two, and one for the hero who lives well
    const grants = async (/** @type {string} */ reason, /** @type {string} */ name) => {
      await gm.evaluate(async (all) => {
        const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
        void openGrants({ who: all.map((id) => /** @type {any} */ (game).actors.get(id)) });
      }, [one, two]);
      const win = gm.locator(".sots-grants");
      await win.locator("[name=reason]").selectOption(reason);
      if (reason === "end") await expect(win.locator('.sots-grant[data-kind="sanctum"] [data-g=n]')).toHaveValue("3");
      await shot(win, name);
      await win.locator("button[data-action=ok]").click();
      await expect(win).toHaveCount(0);
    };
    await grants("end", "2-adventure-ends");
    await expect.poll(async () => (await held())?.points).toBe(3);
    // the GM gives more by hand, a point a right-click
    const points = tab.locator(".sots-hall-points [data-action=stepSanctum]");
    for (let n = 4; n <= 9; n++) {
      await points.click({ button: "right" });
      await expect.poll(async () => (await held())?.points).toBe(n);
    }

    // General ranks work everywhere, an Investigative one has its room or person
    await put("Athletics");
    await dialog.locator("[name=ranks]").fill("3");
    await expect(dialog.locator("[name=place]")).toBeHidden();
    await ok.click();
    await expect.poll(async () => (await held())?.pools).toEqual({ Athletics: [3, 3] });
    await put("Charm");
    await expect(ok).toBeDisabled();
    await dialog.locator("[name=kept][value=person]").check();
    await dialog.locator("[name=place]").fill("Old Marrow");
    await expect(dialog.locator(".sots-hall-cost")).toContainText("3 left");
    await clearHint();
    await shot(dialog, "3-put-in");
    await ok.click();
    await expect.poll(async () => (await held())?.pools.Charm).toEqual([1, 1]);
    // a second rank in one adventure is past the limit, which the board says
    await put("Charm");
    await expect(dialog.locator(".sots-hall-limits .is-past")).toHaveCount(1);
    await dialog.locator("button[data-action=cancel]").click();
    expect((await held())?.points).toBe(3);

    // who is in it
    await tab.locator(`[data-hall=here][value="${one}"]`).check();
    await player.waitForFunction((id) => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "sanctum").sites[0].here.includes(id);
    }, one);
    await shot(gm.locator(".sots-party"), "4-tab");

    // their boards offer its points beside their own, and the sanctum pays its share
    const theirs = player.locator(".sots-roll-dialog");
    await board("rollTest", "Athletics");
    await expect(theirs.locator(".sots-hall")).toContainText("The Dry Cistern");
    await theirs.locator("[name=difficulty]").fill("4");
    await theirs.locator("[name=spend]").fill("1");
    await theirs.locator("[name=sanctum]").fill("2");
    await shot(theirs, "5-roll");
    await theirs.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await held())?.pools.Athletics).toEqual([1, 3]);
    await expect.poll(() => own("Athletics")).toBe(1);
    // the roll's own card, not the one that put the ranks in
    await expect(last).toContainText("Difficulty 4");
    await undo();
    await expect.poll(async () => (await held())?.pools.Athletics).toEqual([3, 3]);
    await expect.poll(() => own("Athletics")).toBe(2);

    await expect(theirs).toHaveCount(0);
    await board("spendInvestigative", "Charm");
    await expect(theirs.locator(".sots-hall")).toContainText("Old Marrow");
    await theirs.locator("[name=spend]").fill("1");
    await theirs.locator("[name=sanctum]").fill("1");
    await expect(theirs.locator(".sots-hall-sum")).toContainText("2");
    await shot(theirs, "6-spend");
    await theirs.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await held())?.pools.Charm).toEqual([0, 1]);
    await expect.poll(() => own("Charm")).toBe(0);
    await expect(last).toContainText("Charm");
    await shot(last, "7-card");

    // from the tab a click spends one, and the next adventure brings all back
    const row = tab.locator("[data-hall-entry]", { hasText: "Athletics" });
    await row.locator("[data-action=stepSanctum]").click();
    await expect.poll(async () => (await held())?.pools.Athletics).toEqual([2, 3]);
    await grants("begin", "8-adventure-begins");
    await expect.poll(async () => (await held())?.pools).toEqual({ Athletics: [3, 3], Charm: [1, 1] });

    // a player who doesn't own the party reads the tab, and changes nothing
    await open(player);
    await player.locator('.sots-party [data-action=tab][data-tab="sanctum"]').click();
    await expect(player.locator(".sots-party .sots-party-sanctum button")).toHaveCount(0);
    await expect(player.locator(".sots-party .sots-party-sanctum")).toContainText("Old Marrow");

    // a person who is gone takes the rank along, a move gives the rest back
    await tab.locator("[data-action=dropPlace]").click();
    await expect(dialog).toBeVisible();
    await clearHint();
    await shot(dialog, "9-remove");
    await dialog.locator("button[data-action=yes]").click();
    await expect.poll(async () => (await held())?.pools).toEqual({ Athletics: [3, 3] });
    await expect(dialog).toHaveCount(0);
    await tab.locator("[data-action=moveSanctum]").click();
    await dialog.locator("[name=name]").fill("The Lamp Loft");
    await shot(dialog, "10-move");
    await ok.click();
    await expect.poll(() => held()).toEqual({ name: "The Lamp Loft", points: 6, pools: {} });

    // the adventure's end took the Lifestyle that points come back by, so it is paid for again
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { lifestyleLevel: 2 }), one);
    // a second beside it, past the limit, which is the GM's to pass; two of three ranks come along
    await expect(dialog).toHaveCount(0);
    await put("Athletics");
    await dialog.locator("[name=ranks]").fill("3");
    await ok.click();
    await expect.poll(async () => (await held())?.points).toBe(3);
    await expect(dialog).toHaveCount(0);
    await tab.locator("[data-action=moveSanctum]").click();
    await dialog.locator("[name=name]").fill("The Net Shed");
    await expect(dialog.locator(".sots-out")).toBeHidden();
    await expect(dialog.locator(".sots-hall-limits .is-past")).toHaveCount(0);
    await dialog.locator("[name=open][value=keep]").check();
    await dialog.locator("[data-out='1']").click();
    await dialog.locator("[data-out='1']").click();
    await expect(dialog.locator(".sots-hall-cost")).toContainText("2");
    await expect(dialog.locator(".sots-hall-limits .is-past")).toContainText("2, of 1 at most");
    await clearHint();
    await shot(dialog, "12-second");
    await ok.click();
    await expect.poll(() => held()).toEqual({ name: "The Lamp Loft, The Net Shed", points: 5, pools: { Athletics: [1, 1] } });
    const sites = tab.locator(".sots-hall-site > :is(button, input)");
    await expect(sites).toHaveCount(2);
    await expect(tab.locator("[data-hall=name]"), "the new one opens").toHaveValue("The Net Shed");
    await expect(tab.locator("[data-hall-entry]")).toHaveCount(0);
    // whoever goes into one leaves the other, and only the one a hero is in lends its points
    const inIt = () => gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "sanctum").sites.map((/** @type {any} */ x) => x.here);
    });
    const hall = () => gm.evaluate(async (id) => {
      const { hallFor } = await import(new URL("/modules/sots-extras/scripts/rules/sanctum.mjs", location.href).href);
      return hallFor(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"))?.name ?? "";
    }, one);
    await sites.first().click();
    await tab.locator(`[data-hall=here][value="${one}"]`).check();
    await expect.poll(inIt).toEqual([[one], []]);
    expect(await hall()).toBe("The Lamp Loft");
    await sites.last().click();
    await expect(tab.locator(".sots-hall-here")).toContainText("at The Lamp Loft");
    await clearHint();
    await shot(gm.locator(".sots-party"), "13-two");
    await tab.locator(`[data-hall=here][value="${one}"]`).check();
    await expect.poll(inIt).toEqual([[], [one]]);
    expect(await hall()).toBe("");
    // a name dragged onto another takes its place
    await tab.locator(".sots-hall-site .sots-handle").first().dragTo(sites.last());
    await expect.poll(async () => (await held())?.name).toBe("The Net Shed, The Lamp Loft");
    // the player sees both, and changes neither
    await expect(player.locator(".sots-party .sots-hall-sites button")).toHaveCount(2);
    await player.locator(".sots-party .sots-hall-sites button", { hasText: "The Lamp Loft" }).click();
    await expect(player.locator(".sots-party .sots-party-sanctum")).toContainText("Athletics");
    // one given up brings its points back, and Undo brings it back
    await sites.last().click();
    await expect(tab.locator("[data-hall=name]")).toHaveValue("The Lamp Loft");
    await tab.locator("[data-action=giveUpSanctum]").click();
    await clearHint();
    await shot(dialog, "14-give-up");
    await dialog.locator("button[data-action=yes]").click();
    await expect.poll(() => held()).toEqual({ name: "The Net Shed", points: 6, pools: {} });
    await expect(last).toContainText("gives up a sanctum: The Lamp Loft");
    await undo();
    await expect.poll(() => held()).toEqual({ name: "The Net Shed, The Lamp Loft", points: 5, pools: { Athletics: [1, 1] } });

    // on the smallest screen it stays inside
    await gm.setViewportSize({ width: 1366, height: 768 });
    await gm.screenshot({ path: info.outputPath("11-small-screen.png") });
    await turn(false);
    await expect(button).toHaveCount(0);
    await expect(gm.locator(".sots-party .tab.active")).toHaveCount(1);
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (/sots-(?:party|roll-dialog|grants)/u.test(app.element?.className ?? "")) await app.close();
      });
    }
    await turn(was);
    await leave?.();
    await strikeFight(gm, player, ids);
  }
});
