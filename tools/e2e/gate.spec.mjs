/**
 * The phase 0 gate: a hero and a foe made by hand, a test with a spend and a
 * damage roll, damage marked on a track, an Allegiance dropped in from a
 * journal and another typed by hand, a point of each kind spent, Gear and a
 * Sphere entered, and every value still there after a reload, with a clean
 * console on both seats.
 */
import { expect, test, toTab, toPageOf } from "./fixtures.mjs";
import { closeParty, poolsBack, poolsNow, setPools } from "./pools.mjs";

/**
 * Types a row's most (its rating, a track's maximum) in its X / Y, waits for it
 * to be stored, then right-clicks a circle, which refills the row to it.
 * @param {import("@playwright/test").Locator} row
 * @param {number} n
 * @param {() => Promise<number>} stored
 */
async function setMost(row, n, stored) {
  // typed again if a render replaced the field before it was stored
  await expect(async () => {
    if ((await stored()) !== n) {
      await row.locator("[data-field=rating]").fill(String(n));
      await row.locator("[data-field=rating]").press("Tab");
    }
    expect(await stored()).toBe(n);
  }).toPass();
  await row.locator(".sots-pip, .sots-tpip").first().click({ button: "right" });
}

const HERO = "sots-extras gate hero";
const FOE = "sots-extras gate foe";
const FACTION = "sots-extras gate faction";

/**
 * Fills the open roll dialog and presses its button.
 * @param {import("@playwright/test").Page} page
 * @param {Record<string, string>} fields
 */
async function answer(page, fields) {
  const dialog = page.locator(".sots-roll-dialog");
  await expect(dialog).toBeVisible();
  for (const [name, value] of Object.entries(fields)) await dialog.locator(`[name="${name}"]`).fill(value);
  await dialog.locator("button[data-action=ok]").click();
  await expect(dialog).toHaveCount(0);
}

/**
 * The gate itself, on a hero sheet that is open.
 * @param {import("@playwright/test").Page} gm
 * @param {string} factionUuid
 */
async function walk(gm, factionUuid) {
  const hero = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(hero.locator(".is-missing")).toHaveCount(0);

  // enter: a profession, ratings, maxima, an Ally line
  await toPageOf(hero.locator("[data-list=profession]"));
  await hero.locator("[data-list=profession]").fill("Duelist");
  await hero.locator("[data-list=profession]").press("Tab");
  await expect
    .poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.type === "personalDetail")?.name, HERO))
    .toBe("Duelist");
  // the most is typed; a right-click refills the row to it
  const rated = (/** @type {string} */ item) => () => gm.evaluate(([name, i]) => /** @type {any} */ (game).actors.getName(name).items.getName(i).system.rating, /** @type {const} */ ([HERO, item]));
  await toTab(hero, "general");
  await setMost(hero.locator(".sots-grow-row", { hasText: "Warfare" }), 6, rated("Warfare"));
  await toTab(hero, "abilities");
  await setMost(hero.locator(".sots-row", { hasText: "Taunt" }), 2, rated("Taunt"));
  await setMost(hero.locator(".sots-track", { hasText: "Health" }), 10, rated("Health"));
  await setMost(hero.locator(".sots-track", { hasText: "Morale" }), 8, rated("Morale"));
  // the printed Profession box can hold an Ancestry instead
  await expect(hero.locator(".sots-own")).toHaveCount(0);
  await toPageOf(hero.locator(".sots-origin"));
  await hero.locator(".sots-origin").selectOption("ancestry");
  await expect(hero.locator(".sots-origin")).toHaveValue("ancestry");
  await toTab(hero, "abilities");
  await gm.evaluate(([name, what]) => /** @type {any} */ (game).actors.getName(name).sheet.edit(what), /** @type {const} */ ([HERO, "sheet"]));
  // abilities: one taken off (after asking), one added to a printed group, one to the Ancestry's, a row dragged up
  const warrior = hero.locator("[data-category=Warrior]");
  await warrior.locator(".sots-row", { has: gm.locator("[data-field=name][value='Wilderness Mastery']") }).hover();
  await warrior.locator(".sots-row", { has: gm.locator("[data-field=name][value='Wilderness Mastery']") }).locator("[data-action=removeAbility]").click();
  await gm.locator(".dialog button[data-action=yes]").click();
  await expect(warrior.locator(".sots-row", { has: gm.locator("[data-field=name][value='Wilderness Mastery']") })).toHaveCount(0);
  await warrior.hover();
  await warrior.locator("[data-action=addAbility]").click();
  await expect(warrior.locator(".sots-row", { has: gm.locator("[data-field=name][value='New ability']") })).toHaveCount(1);
  // an Ancestry comes with a box for its own ability, in the room under Social; a Profession has none
  const own = hero.locator("[data-category=Social] + .sots-own [data-category=Ancestry]");
  await expect(own).toHaveCount(1);
  await expect(own.locator(".sots-row")).toHaveCount(0);
  await own.hover();
  await own.locator("[data-action=addAbility]").click();
  await expect(own.locator(".sots-row")).toHaveCount(1);
  await gm.evaluate(async () => {
    for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.document?.documentName === "Item") await app.close();
  });
  await warrior.locator(".sots-row", { has: gm.locator("[data-field=name][value='Tactics of Death']") }).locator(".sots-handle").dragTo(warrior.locator(".sots-row", { has: gm.locator("[data-field=name][value='Know Monstrosities']") }));
  await expect.poll(() => warrior.locator("[data-field=name]").evaluateAll((all) => all.map((el) => /** @type {HTMLInputElement} */ (el).value))).toEqual(["Tactics of Death", "Know Monstrosities", "Spot Frailty", "New ability"]);
  await gm.evaluate(([name, what]) => /** @type {any} */ (game).actors.getName(name).sheet.edit(what), /** @type {const} */ ([HERO, "character"]));
  await toTab(hero, "abilities");
  // Allegiances start empty; a faction dropped in from the sidebar becomes a line with its link
  await expect(hero.locator(".sots-line-row")).toHaveCount(0);
  const drop = await gm.evaluateHandle((uuid) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", JSON.stringify({ type: "JournalEntry", uuid }));
    return dt;
  }, factionUuid);
  await hero.locator("[data-list-name=allegiances]").dispatchEvent("drop", { dataTransfer: drop });
  await expect(hero.locator(".sots-line-row")).toHaveCount(1);
  const dropped = hero.locator(".sots-line-row").first();
  await expect(dropped.locator("[data-field=name]")).toHaveValue(FACTION);
  await setMost(dropped, 3, () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet").allegiances[0].rating, HERO));
  // a second line, added and typed by hand, set against
  await hero.locator("[data-action=addEntry][data-list=allegiances]").click();
  await expect(hero.locator(".sots-line-row")).toHaveCount(2);
  const typed = hero.locator(".sots-line-row").last();
  await typed.locator("[data-field=name]").fill("Typed faction");
  await typed.locator("[data-field=name]").press("Tab");
  await expect(hero.locator(".sots-line-row").last().locator("[data-field=name]")).toHaveValue("Typed faction");
  await expect
    .poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet").allegiances.at(-1).name, HERO))
    .toBe("Typed faction");
  await hero.locator(".sots-line-row").last().locator("[data-field=side]").selectOption("against");
  await expect(hero.locator(".sots-line-row").last().locator("[data-field=side]")).toHaveValue("against");
  await expect
    .poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet").allegiances.at(-1).side, HERO))
    .toBe("against");
  await hero.locator(".sots-line-row").last().locator("[data-field=rating]").fill("2");
  await hero.locator(".sots-line-row").last().locator("[data-field=rating]").press("Tab");
  // each write reads the list as stored: wait for this one before the next
  await expect
    .poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet").allegiances.at(-1).rating, HERO))
    .toBe(2);
  // a third line added and taken out again: two lines
  await hero.locator("[data-action=addEntry][data-list=allegiances]").click();
  await expect(hero.locator(".sots-line-row")).toHaveCount(3);
  await hero.locator(".sots-line-row").last().hover();
  await hero.locator(".sots-line-row").last().locator("[data-action=removeEntry]").click();
  await expect(hero.locator(".sots-line-row")).toHaveCount(2);
  // the typed line dragged by its grip above the dropped one
  await hero.locator(".sots-line-row").last().locator(".sots-handle").dragTo(hero.locator(".sots-line-row").first());
  await expect(hero.locator(".sots-line-row").first().locator("[data-field=name]")).toHaveValue("Typed faction");

  // play: Health refills to its maximum on a refresh; mark damage at 7
  await hero.locator(".sots-track", { hasText: "Health" }).locator(".sots-tpip", { hasText: /^7$/u }).click();
  // spend an Allegiance point: the dropped line's pool drops from 3 to 2
  await hero.locator(".sots-line-row").last().locator(".sots-pip").nth(2).click();
  // a Warfare point typed in the X / Y: 6 rated, 5 in the pool
  await toTab(hero, "general");
  // a redraw from an earlier click may still land: type again until the stored pool is 5
  const warfare = () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.getName("Warfare").system.pool, HERO);
  await expect(async () => {
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-field=pool]").fill("5");
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-field=pool]").press("Tab");
    expect(await warfare()).toBe(5);
  }).toPass({ timeout: 10_000 });
  // Gear and a Sphere as entries, on the Inventory page
  await hero.locator(".sots-tabs [data-tab=inventory]").click();
  await hero.locator("[data-action=addGear]").click();
  await expect(hero.locator("[data-gear]")).toHaveCount(1);
  await hero.locator("[data-gear] input").fill("Rapier");
  await hero.locator("[data-gear] input").press("Tab");
  await expect(hero.locator("[data-gear] input")).toHaveValue("Rapier");
  await hero.locator("[data-action=addEntry][data-list=spheres]").click();
  const sphere = hero.locator("[data-list-name=spheres] [data-entry]").first();
  await sphere.locator("input").fill("Typed sphere");
  await sphere.locator("input").press("Tab");
  await expect(hero.locator("[data-list-name=spheres] [data-entry]").first().locator("input")).toHaveValue("Typed sphere");
  // stored before the next click renders the sheet again
  await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "sheet")?.spheres?.[0]?.name, HERO)).toBe("Typed sphere");
  await hero.locator("[data-list-name=spheres] [data-entry]").first().locator("[data-kind=morale]").click();
  // a long What is Best in Life? entry wraps onto a second line, as the printed lines do
  await toPageOf(hero.locator("[data-action=addEntry][data-list=best]"));
  await hero.locator("[data-action=addEntry][data-list=best]").click();
  const best = hero.locator(".sots-best-line textarea").first();
  await best.fill("A line long enough that it has to wrap onto the next line of the box");
  await best.press("Tab");
  await expect(hero.locator(".sots-best-line textarea").first()).toHaveValue("A line long enough that it has to wrap onto the next line of the box");
  await expect.poll(() => hero.locator(".sots-best-line textarea").first().evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(30);

  // a Warfare test spending 2 against Difficulty 4, then a damage roll, back on the General page
  await hero.locator(".sots-tabs [data-tab=general]").click();
  await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
  await answer(gm, { spend: "2", difficulty: "4" });
  await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-action=damage]").click({ button: "right" });
  await answer(gm, { dice: "1d6", modifier: "1" });

  // spend a point of the party's second pool, on the Party sheet: clicks faster than a save must each count
  await gm.locator("#sots-extras-refresh button").click();
  const party = gm.locator(".sots-party .sots-party-pools");
  const jar = party.locator("[data-pool=jar]");
  await jar.locator("[data-do=spend]").evaluate((pips) => {
    const press = (/** @type {string} */ type, /** @type {number} */ button) => pips.dispatchEvent(new MouseEvent(type, { button, bubbles: true, cancelable: true }));
    press("click", 0);
    press("click", 0);
    press("auxclick", 2);
    press("auxclick", 2);
  });
  await jar.locator("[data-do=spend]").click();
  await expect.poll(async () => (await poolsNow(gm)).pools[1].value).toBe(2);
  // and rename that pool, then add another and take it away
  await jar.locator("[data-pool-field=name]").fill("Gate tokens");
  await jar.locator("[data-pool-field=name]").press("Tab");
  await expect.poll(async () => (await poolsNow(gm)).pools[1].name).toBe("Gate tokens");
  await party.locator(".sots-party-more").click();
  await expect(party.locator("[data-pool]")).toHaveCount(2);
  await party.locator("[data-pool]").last().locator("[data-do=remove]").click();
  await expect(party.locator("[data-pool]")).toHaveCount(1);
  await closeParty(gm);

  // a foe by hand
  await gm.evaluate(async (foe) => {
    const npc = await /** @type {any} */ (foundry.documents.Actor).create({ name: foe, type: "npc" });
    await npc.sheet.render({ force: true, position: { left: 920, top: 10, width: 900, height: 820 } });
  }, FOE);
  const foe = gm.locator(".sots-foe");
  await expect(foe).toBeVisible();
  await foe.locator("[name='system.resources.health.max']").fill("12");
  await foe.locator("[name='system.resources.health.max']").blur();
  await foe.locator("[name='system.resources.health.value']").fill("12");
  await foe.locator("[name='system.resources.health.value']").blur();
  await foe.locator("[name='system.stats.hitThreshold']").fill("4");
  await foe.locator("[name='system.stats.hitThreshold']").blur();
  // the GM gives the foe a Sway attack and its bonus
  await toPageOf(foe.locator("[data-add-attack]"));
  await foe.locator("[data-add-attack]").selectOption("sway");
  await foe.locator("[data-attack=sway] [data-item-field=bonus]").fill("2");
  await foe.locator("[data-attack=sway] [data-item-field=bonus]").blur();
  await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.find((/** @type {any} */ i) => i.system.ability === "sway")?.system.bonus, FOE)).toBe(2);
  await toPageOf(foe.locator("[data-action=addPool]"));
  await foe.locator("[data-action=addPool]").click();
  await foe.locator("[data-pool-field=name]").fill("Foe tokens");
  await foe.locator("[data-pool-field=name]").press("Tab");
  await expect(foe.locator("[data-pool-field=name]")).toHaveValue("Foe tokens");
  // each write reads the pools as stored: wait for the name before the most
  await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "foe").pools?.[0]?.name, FOE)).toBe("Foe tokens");
  await foe.locator("[data-pool-field=max]").fill("6");
  await foe.locator("[data-pool-field=max]").press("Tab");
  await expect(foe.locator("[data-pool-field=max]")).toHaveValue("6");
  // built: Edit is let go, and the card is played. Each click waits for the sheet to show the one before
  await foe.locator("[data-action=toggleLock]").click();
  // a new pool's most fills it; its last pip takes one, and is given back
  const points = foe.locator(".sots-foe-pool");
  await expect(points).toHaveValue("6");
  await foe.locator("[data-action=pool][data-n='6']").click();
  await expect(points).toHaveValue("5");
  await foe.locator("[data-action=pool][data-n='6']").click();
  await expect(points).toHaveValue("6");
  await foe.locator("[data-what=health] [data-action=track][data-n='11']").click();
  await foe.locator("[data-attack=sway] [data-action=attack]").click({ button: "right" });
  await answer(gm, {});
  await expect(points).toHaveValue("6");
  // the foe sheet and the chat cards the rolls posted, for the owner to look at
  await gm.evaluate(() => document.fonts.ready);
  await foe.screenshot({ path: "aia-tmp/shots/foe-sheet.png" });
  await gm.evaluate(() => {
    const ui = /** @type {any} */ (globalThis).ui;
    ui.sidebar.expand?.();
    ui.sidebar.changeTab("chat", "primary");
  });
  // the sheets fold up out of the way of the chat log, then open again
  const fold = (/** @type {boolean} */ up) =>
    gm.evaluate(async (u) => {
      for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.hasFrame && app.rendered) await (u ? app.minimize() : app.maximize());
    }, up);
  await fold(true);
  await expect(gm.locator("#sidebar .chat-message").last()).toBeVisible();
  await gm.locator("#sidebar").screenshot({ path: "aia-tmp/shots/chat-cards.png" });
  await fold(false);

  const read = async () => ({
    party: (await poolsNow(gm)).pools.map((p) => [p.name, p.value]),
    ...(await gm.evaluate(([heroName, foeName]) => {
      const g = /** @type {any} */ (game);
      const pc = g.actors.getName(heroName);
      const npc = g.actors.getName(foeName);
      const ab = (/** @type {string} */ n) => pc.items.find((/** @type {any} */ i) => i.name === n)?.system;
      const sheet = pc.getFlag("sots-extras", "sheet");
      const al = (/** @type {any} */ a) => [a.name, a.side, a.rating, a.pool, Boolean(a.uuid)];
      return {
        warfare: [ab("Warfare").rating, ab("Warfare").pool],
        taunt: ab("Taunt").rating,
        health: [pc.system.resources.health.value, pc.system.resources.health.max],
        morale: pc.system.resources.morale.max,
        profession: pc.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1)?.name,
        origin: sheet.origin,
        warrior: pc.items.filter((/** @type {any} */ i) => i.system.categoryId === "Warrior").sort((/** @type {any} */ x, /** @type {any} */ y) => x.sort - y.sort).map((/** @type {any} */ i) => i.name),
        ancestry: pc.items.filter((/** @type {any} */ i) => i.system.categoryId === "Ancestry").map((/** @type {any} */ i) => i.name),
        allegiances: sheet.allegiances.map(al).filter((/** @type {any[]} */ a) => a[0]),
        lines: sheet.allegiances.length,
        gear: pc.items.filter((/** @type {any} */ i) => i.type === "equipment").map((/** @type {any} */ i) => i.name),
        sphere: [sheet.spheres[0].name, sheet.spheres[0].health, sheet.spheres[0].morale],
        foe: [npc.system.resources.health.value, npc.system.resources.health.max, npc.system.stats.hitThreshold, npc.items.find((/** @type {any} */ i) => i.system?.ability === "sway")?.system.bonus, npc.getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => [p.name, p.value, p.max])],
        chat: g.messages.filter((/** @type {any} */ m) => m.speaker?.alias === heroName || m.speaker?.alias === foeName).length,
      };
    }, [HERO, FOE])),
  });
  const expected = {
    warfare: [6, 3],
    taunt: 2,
    health: [7, 10],
    morale: 8,
    profession: "Duelist",
    allegiances: [
      ["Typed faction", "against", 2, 0, false],
      [FACTION, "for", 3, 2, true],
    ],
    origin: "ancestry",
    warrior: ["Tactics of Death", "Know Monstrosities", "Spot Frailty", "New ability"],
    ancestry: ["New ability"],
    lines: 2,
    gear: ["Rapier"],
    sphere: ["Typed sphere", false, true],
    party: [["", 3], ["Gate tokens", 2]],
    foe: [11, 12, 4, 2, [["Foe tokens", 6, 6]]],
    // the three rolls, and a line for each of the two General pools refilled from their circles
    chat: 6,
  };
  await expect.poll(read).toEqual(expected);

  await gm.reload();
  await gm.waitForFunction(() => /** @type {any} */ (game).ready === true, undefined, { timeout: 60_000 });
  expect(await read()).toEqual(expected);

  // the filled sheet, for comparison with the blank one, tall enough to show it whole
  await gm.setViewportSize({ width: 1400, height: 1240 });
  await gm.evaluate(async (name) => {
    await /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 1160 } });
  }, HERO);
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await toTab(sheet, "general");
  await expect(sheet.locator(".sots-name", { hasText: "Warfare" })).toBeVisible();
  await gm.evaluate(() => document.fonts.ready);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-filled.png" });
}

test("phase 0: enter, roll and track a hero and a foe, and it all persists", { tag: ["@core.314.9"] }, async ({ gm }) => {
  // what the world had, put back at the end
  const before = await poolsNow(gm);
  const factionUuid = await gm.evaluate(async ([hero, foe, faction]) => {
    const g = /** @type {any} */ (game);
    // sheets other specs left open would match this spec's locators
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero || x.name === foe)) await a.delete();
    // a card deleted while another seat still slides it in breaks core's notification
    await new Promise((r) => {
      setTimeout(r, 600);
    });
    for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === hero || x.speaker?.alias === foe)) await m.delete();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.name === faction)) await j.delete();
    const journal = await /** @type {any} */ (foundry.documents.JournalEntry).create({ name: faction });
    const Actor = /** @type {any} */ (foundry.documents.Actor);
    const pc = await Actor.create({ name: hero, type: "pc" });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } });
    return journal.uuid;
  }, /** @type {const} */ ([HERO, FOE, FACTION]));
  try {
    await setPools(gm, [{ id: "party", name: "", value: 3, max: 0 }, { id: "jar", name: "", value: 3, max: 0 }]);
    await walk(gm, factionUuid);
  } finally {
    await gm.evaluate(async ([heroName, foeName, factionName]) => {
      const g = /** @type {any} */ (game);
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === heroName || x.speaker?.alias === foeName)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === heroName || x.name === foeName)) await a.delete();
      for (const j of g.journal.filter((/** @type {any} */ x) => x.name === factionName)) await j.delete();
    }, /** @type {const} */ ([HERO, FOE, FACTION]));
    await poolsBack(gm, before);
  }
});
