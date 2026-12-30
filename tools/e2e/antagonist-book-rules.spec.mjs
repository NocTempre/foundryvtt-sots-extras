/**
 * What the antagonist asked and the book settled: what a surprise leaves open
 * ends with the round, no Sorcery attack without a rank of Corruption, a ward
 * on Health or on Morale, who tests first in a contest, a test rolled once
 * from two boards, points that are the GM's, the Grit of iconic gear, foes who
 * come later into a fight, and one who rises from its death. Made-up names
 * and values; all it made is deleted.
 */
import { begin, light, openBoard, pen, put } from "./chase-board.mjs";
import { expect, test, toTab } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";
import { sidebar } from "./play.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras book rules";
const setRules = (/** @type {Page} */ gm, /** @type {any} */ values) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), values);
const flagsOf = (/** @type {Page} */ gm, /** @type {string} */ id) => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet"), id);
const foe = (/** @type {string} */ key, /** @type {any} */ more = {}) => ({ key, name: key, type: /** @type {const} */ ("npc"), system: { resources: { health: { min: 0, value: 9, max: 9 }, morale: { min: 0, value: 9, max: 9 } } }, ...more });
const openSheet = async (/** @type {Page} */ page, /** @type {string} */ id, /** @type {"character"|""} */ mode = "") => {
  await page.evaluate(async ([a, what]) => {
    const { sheet } = /** @type {any} */ (game).actors.get(a);
    await sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 740 } });
    await sheet.edit(what);
  }, /** @type {const} */ ([id, mode]));
  const sheet = page.locator(".sots-hero:not(.sots-foe)");
  await toTab(sheet, "general");
  return sheet;
};

test("what a surprise leaves open ends with the first round", { tag: "@antagonist.fights.6" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} surprise`, [{ key: "hero", name: "Bram", type: "pc", own: true }, foe("Thug")]);
  const now = () => gm.evaluate((uuid) => {
    const { surprised, cover } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.flags["sots-extras"]?.now ?? {};
    return [surprised ?? 0, cover?.health ?? 0];
  }, ids.tokens.hero);
  const next = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound().then(() => undefined), ids.combat);
  try {
    await setRules(gm, { surpriseRaise: 3, surpriseTest: 5, coverExposed: 1, coverMost: 2 });
    const card = player.locator("#sots-extras-carousel .is-card");
    const cover = card.locator("[data-field=cover][data-track=health]");
    await card.locator("[data-field=surprised]").check();
    await expect.poll(now).toEqual([3, 0]);
    await cover.selectOption("-1");
    await expect.poll(now).toEqual([3, -1]);
    await next();
    await expect.poll(now).toEqual([0, 0]);
    // a new round starts with nobody up: the hero's card is opened from their portrait
    await expect(card).toHaveCount(0);
    await player.locator(`#sots-extras-carousel [data-combatant-id="${ids.turns.hero}"]`).first().click();
    // nobody was surprised: standing in the open lasts until it is changed
    await cover.selectOption("-1");
    await expect.poll(now).toEqual([0, -1]);
    await next();
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).combats.active.round)).toBe(3);
    expect(await now()).toEqual([0, -1]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("Sorcery attacks only with a rank of Corruption", { tag: "@antagonist.fights.19" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} sorcery`, [{ key: "hero", name: "Mira", type: "pc", own: true, abilities: { Sorcery: 5 } }, foe("Thug")]);
  const rolled = () => gm.evaluate((name) => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.type === "abilityTest" && m.speaker.alias.startsWith(name)).length, "Mira");
  const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Sorcery").system.pool, ids.actors.hero);
  const attack = (/** @type {boolean} */ board) => player.evaluate(async ([id, open]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery"), { board: open });
  }, /** @type {const} */ ([ids.actors.hero, board]));
  try {
    await setRules(gm, { unratedDamage: 2 });
    await aimAt(player, ids.tokens.Thug);
    const said = player.locator("#notifications .notification", { hasText: "no rank in Corruption" });
    const had = await rolled();
    await attack(false);
    await expect(said).toHaveCount(1);
    // nor from the board, whatever is typed on it
    const dialog = player.locator(".sots-roll-dialog");
    await attack(true);
    await dialog.locator("[name=spend]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await player.waitForTimeout(500);
    expect([await rolled(), await pool()]).toEqual([had, 5]);
    // with a rank it rolls
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "role")?.corruption).update({ "system.rating": 1, "system.pool": 1 }), ids.actors.hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "role")?.corruption).system.rating, ids.actors.hero)).toBe(1);
    const cards = () => gm.evaluate((id) => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.system?.abilityUuid === /** @type {any} */ (game).actors.get(id).items.getName("Sorcery").uuid).length, ids.actors.hero);
    const before = await cards();
    await attack(false);
    await expect.poll(cards).toBe(before + 1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a ward guards Health or Morale, whichever is picked as it is used", { tag: "@antagonist.foes.12" }, async ({ gm, player }) => {
  const ward = { name: "Smoke veil", type: "sots-extras.ability", system: { kind: "special", pool: "m", cost: 2, does: ["halfHealth", "halfMorale"].map((stat) => ({ stat, n: null, lasts: "round", of: "" })) } };
  const ids = await stageFight(gm, player, `${NAME} ward`, [{ key: "hero", name: "Bram", type: "pc", own: true }, foe("Witch", { items: [ward], flags: { "sots-extras": { foe: { pools: [{ id: "m", name: "Malus", value: 9, max: 9 }] } } } })]);
  const halved = () => gm.evaluate(async (uuid) => {
    const { halvedNow } = await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href);
    const { actor } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
    return ["health", "morale"].map((track) => halvedNow(actor, track));
  }, ids.tokens.Witch);
  const use = () => gm.evaluate(async (uuid) => {
    const { useSpecial } = await import(new URL("/modules/sots-extras/scripts/rules/special-use.mjs", location.href).href);
    const { actor } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
    void useSpecial(actor, actor.items.getName("Smoke veil").id, false);
  }, ids.tokens.Witch);
  try {
    const dialog = gm.locator(".sots-roll-dialog");
    await use();
    await dialog.locator("[name=ward]").selectOption("halfMorale");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(halved).toEqual([false, true]);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound().then(() => undefined), ids.combat);
    await expect.poll(halved).toEqual([false, false]);
    await expect(dialog).toHaveCount(0);
    await use();
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(halved).toEqual([true, false]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("the lowest rank tests first in a contest unless the GM says otherwise, and a test rolled on one board is not rolled on another", { tag: ["@antagonist.contests.17", "@antagonist.rolls.12"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} contest`, [{ key: "hero", name: "Ada", type: "pc", own: true, abilities: { Athletics: 6 } }, foe("Runner")]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.hero]);
    await setRules(gm, { chaseTest: 4 });
    await openBoard(gm, "contest");
    const app = gm.locator("#sots-extras-chase");
    // the board calls a hero what the sheet does
    const HERO = `${NAME} contest hero`;
    await put(app, "Runner", "a");
    await put(app, HERO, "b");
    const up = app.locator(".sots-chase-who.is-up .sots-chase-name > b");
    await begin(app);
    // no rank puts the foe first; nobody bolts in a contest, but the pen says who tests next
    await expect(up).toHaveText("Runner");
    await pen(app, true);
    await light(app, HERO, "up");
    await pen(app, false);
    await expect(up).toHaveText(HERO);
    await gm.evaluate(async () => {
      await /** @type {any} */ (game).settings.set("sots-extras", "contest", null);
      const { openAskTest } = await import(new URL("/modules/sots-extras/scripts/rules/ask-test.mjs", location.href).href);
      void openAskTest(4);
    });
    await gm.locator(".sots-ask-dialog button[data-action=ok]").click();

    // the player's board stays open while the GM rolls for them
    const button = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message:has(.sots-ask-head)").last().locator("[data-sots-asked]");
    const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, ids.actors.hero);
    await button(player).click({ button: "right" });
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=spend]").fill("3");
    await button(gm).click();
    await expect(player.locator("#sidebar .chat-message:has(.sots-ask-head) li").last()).toContainText(/Passed|Failed/u);
    const had = await pool();
    await dialog.locator("button[data-action=ok]").click();
    await expect(player.locator("#notifications .notification", { hasText: "rolled already" })).toHaveCount(1);
    expect(await pool()).toBe(had);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "contest", null));
    await leave();
    await strikeFight(gm, player, ids);
  }
});

test("Enemies and Grudges are the GM's to use, Favors the GM's to give, and five iconic things are Grit", { tag: ["@antagonist.rolls.19", "@antagonist.party.3", "@antagonist.herosheet.14"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} points`, [{ key: "hero", name: "Ada", type: "pc", own: true, items: [1, 2, 3, 4, 5].map((n) => ({ name: `Keepsake ${n}`, type: "equipment", system: { categoryId: "general" }, flags: { "sots-extras": { iconic: n < 5 } } })) }]);
  const { hero } = ids.actors;
  const line = async (/** @type {string} */ id) => {
    const { pool, unranked } = (await flagsOf(gm, hero)).allegiances.find((/** @type {any} */ a) => a.id === id);
    return [pool, unranked];
  };
  let leave = () => Promise.resolve();
  try {
    await setRules(gm, { buildGear: 5, buildGrit: 1 });
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 2, pool: 2, unranked: 1 }, { id: "b", name: "Bell ringers", side: "against", rating: 2, pool: 2, unranked: 1 }] }), hero);
    leave = await asParty(gm, [hero]);
    const theirs = await openSheet(player, hero);
    await toTab(theirs, "abilities");
    const at = (/** @type {import("@playwright/test").Locator} */ sheet, /** @type {string} */ id) => sheet.locator(`.sots-allegiances [data-entry=${id}]`);
    // a player's clicks do nothing against their own hero, and give no Favor
    await at(theirs, "b").locator("[data-action=allegiance]").first().click();
    await at(theirs, "b").locator("[data-action=owed]").click();
    await at(theirs, "a").locator("[data-action=owed]").click({ button: "right" });
    await at(theirs, "a").locator("[data-action=owed]").click();
    await expect.poll(() => line("a")).toEqual([2, 0]);
    await at(theirs, "a").locator("[data-action=owed]").click();
    await at(theirs, "a").locator("[data-action=allegiance]").first().click();
    await expect.poll(async () => (await line("a"))[0]).toBeLessThan(2);
    expect(await line("b")).toEqual([2, 1]);
    expect((await line("a"))[1]).toBe(0);
    // the GM's do
    const gms = await openSheet(gm, hero);
    await toTab(gms, "abilities");
    await at(gms, "a").locator("[data-action=owed]").click();
    await at(gms, "b").locator("[data-action=owed]").click();
    await expect.poll(async () => [(await line("a"))[1], (await line("b"))[1]]).toEqual([1, 0]);
    // on the Party sheet a player spends the Favor and can't give it back
    await player.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/sheet/party-sheet.mjs", location.href).href)).openParty("factions"));
    const favor = player.locator(`.sots-party-factions [data-hero="${hero}"][data-kind=favor]`);
    await favor.click({ button: "right" });
    await player.waitForTimeout(300);
    expect((await line("a"))[1]).toBe(1);

    // four iconic things give nothing yet; the fifth gives Grit at once, and stops as it is taken off
    const grit = () => player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href)).statNow(/** @type {any} */ (game).actors.get(id), "grit"), hero);
    expect(await grit()).toBe(0);
    const fifth = (/** @type {boolean} */ on) => gm.evaluate(([id, v]) => /** @type {any} */ (game).actors.get(id).items.getName("Keepsake 5").setFlag("sots-extras", "iconic", v).then(() => undefined), /** @type {const} */ ([hero, on]));
    await fifth(true);
    await expect.poll(grit).toBe(1);
    await expect(theirs.locator(".sots-iconic-count")).toHaveText("5 marked as iconic gear: Grit 1");
    await fifth(false);
    await expect.poll(grit).toBe(0);
  } finally {
    await leave();
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
      });
    }
    await strikeFight(gm, player, ids);
  }
});

test("foes who come later stay hidden as a fight begins, until the GM shows them", { tag: "@antagonist.adv-lf-core.18" }, async ({ gm, player }) => {
  await clearMade(gm, NAME);
  const was = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? "");
  const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Loud deck", clues: [] }]);
  const actors = await gm.evaluate(async (name) => {
    const all = await /** @type {any} */ (foundry).documents.Actor.createDocuments(["Deckhand", "Boatswain"].map((x) => ({ name: `${name} ${x}`, type: "npc", system: { resources: { health: { min: 0, value: 3, max: 3 } } } })));
    return ["Deckhand", "Boatswain"].map((x) => all.find((/** @type {any} */ a) => a.name === `${name} ${x}`).uuid);
  }, NAME);
  try {
    const fight = await gm.evaluate(async ([journal, hand, mate]) => {
      const at = (/** @type {string} */ path) => import(new URL(`/modules/sots-extras/scripts/${path}`, location.href).href);
      const { writeFights } = await at("importer/fights.mjs");
      const { Keeper } = await at("importer/keep.mjs");
      const g = /** @type {any} */ (game);
      await writeFights("made-up", g.journal.get(journal), [{ n: 1, fights: [{ key: "a", name: "On deck", foes: [{ uuid: hand, name: "Deckhand", many: null }, { uuid: mate, name: "Boatswain", many: null, waits: true }] }] }], new Set(), new Keeper());
      const combat = g.combats.find((/** @type {any} */ c) => c._source.name === "On deck");
      await combat.scene.activate();
      await combat.activate();
      await combat.startCombat();
      return combat.id;
    }, /** @type {const} */ ([made.journal, ...actors]));
    const hidden = () => gm.evaluate((id) => {
      const c = /** @type {any} */ (game).combats.get(id);
      return c.getFlag("sots-extras", "begun") ? Object.fromEntries(c.combatants.filter((/** @type {any} */ x) => x.actor?.type === "npc").map((/** @type {any} */ x) => [x.name, [x.hidden, x.token.hidden]])) : null;
    }, fight);
    await expect.poll(hidden).toEqual({ Deckhand: [false, false], Boatswain: [true, true] });
    // the mark stands in the token's own settings, for the GM to take off
    await gm.evaluate((id) => {
      const c = /** @type {any} */ (game).combats.get(id).combatants.find((/** @type {any} */ x) => x.name === "Boatswain");
      c.token.sheet.render(true);
    }, fight);
    const config = gm.locator(".application.token-config");
    await expect(config.locator('[name="flags.sots-extras.waits"]')).toBeChecked();
    await config.locator("[data-action=close]").first().click();
    await player.evaluate(() => {
      const { sidebar } = /** @type {any} */ (globalThis).ui;
      sidebar.expand();
      sidebar.changeTab("combat", "primary");
    });
    const listed = player.locator("#sidebar #combat .combatant");
    await expect(listed.filter({ hasText: "Deckhand" })).toBeVisible();
    // the tracker keeps the hidden in the page, undisplayed
    await expect(listed.filter({ hasText: "Boatswain" })).toBeHidden();
  } finally {
    await gm.evaluate(async ([name, scene]) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ x) => x._source.name === "On deck")) await c.delete();
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      if (scene) await g.scenes.get(scene)?.activate();
      else await g.scenes.active?.update({ active: false });
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    }, /** @type {const} */ ([NAME, was]));
    await clearMade(gm, NAME);
  }
});

test("one who dies rises whole in the form that follows, and one who gave up does not", { tag: "@antagonist.adv-btl.8" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} rising`, [{ key: "hero", name: "Bram", type: "pc", own: true }, foe("Guard")]);
  const state = () => gm.evaluate(([uuid, combat, turn]) => {
    const { health, morale } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources;
    return [health.value, morale.value, /** @type {any} */ (game).combats.get(combat).combatants.get(turn).defeated];
  }, /** @type {const} */ ([ids.tokens.Guard, ids.combat, ids.turns.Guard]));
  const change = (/** @type {any} */ data) => gm.evaluate(([uuid, d]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update(d).then(() => undefined), /** @type {const} */ ([ids.tokens.Guard, data]));
  const turn = (/** @type {number} */ n) => gm.evaluate(async ([uuid, at]) => {
    const { formsOf, turnTo } = await import(new URL("/modules/sots-extras/scripts/rules/foe-forms.mjs", location.href).href);
    const { actor } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
    await turnTo(actor, formsOf(actor)[at].id);
  }, /** @type {const} */ ([ids.tokens.Guard, n]));
  try {
    await gm.evaluate(async (uuid) => {
      const { addForm } = await import(new URL("/modules/sots-extras/scripts/rules/foe-forms.mjs", location.href).href);
      await addForm(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor);
    }, ids.tokens.Guard);
    await turn(1);
    await change({ "system.resources.health": { min: 0, value: 1, max: 1 }, "system.resources.morale": { min: 0, value: 1, max: 1 } });
    await turn(0);
    await change({ "system.resources.health.value": 9, "system.resources.morale.value": 6 });
    await expect.poll(state).toEqual([9, 6, false]);

    await change({ "system.resources.health.value": 0 });
    await expect.poll(state).toEqual([0, 6, true]);
    await turn(1);
    await expect.poll(state).toEqual([1, 1, false]);
    // turned back, he is as dead as he was
    await turn(0);
    await expect.poll(state).toEqual([0, 6, true]);
    // out of Morale he only gave up, and nothing rises
    await change({ "system.resources.health.value": 9, "system.resources.morale.value": 0 });
    await turn(1);
    await expect.poll(async () => (await state())[2]).toBe(true);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a hero calls on a friend's true name, once an adventure for that friend", { tag: "@antagonist.sorcery.16" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} friend`, [{ key: "hero", name: "Bram", type: "pc", own: true }, { key: "friend", name: "Cy", type: "pc" }, foe("Thug")]);
  const friend = () => gm.evaluate((id) => {
    const actor = /** @type {any} */ (game).actors.get(id);
    const { used, tokens } = actor.getFlag("sots-extras", "names");
    return { used: Boolean(used), tokens: tokens ?? 0, possessed: actor.effects.some((/** @type {any} */ e) => e.getFlag("sots-extras", "effect") === "possessed") };
  }, ids.actors.friend);
  /** @type {(() => Promise<void>)|undefined} */
  let back;
  try {
    back = await asParty(gm, [ids.actors.hero, ids.actors.friend]);
    await setRules(gm, { trueNameTokens: 5 });
    await gm.evaluate(async ([hero, other]) => {
      const { actors } = /** @type {any} */ (game);
      await actors.get(other).setFlag("sots-extras", "names", { own: "Made-up Heron" });
      await actors.get(hero).setFlag("sots-extras", "names", { known: "Cy is Made-up Heron" });
      const { kindOf, putOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      await putOn(actors.get(other), kindOf("possessed"), { item: "A made-up well" });
    }, /** @type {const} */ ([ids.actors.hero, ids.actors.friend]));
    await openSheet(player, ids.actors.hero);
    await toTab(player.locator(".sots-hero:not(.sots-foe)"), "journal");
    const call = player.locator(".sots-hero [data-application-part=names] [data-friend]");
    await call.click();
    const dialog = player.locator(".sots-roll-dialog");
    await expect(dialog).toContainText(`${NAME} friend friend is possessed.`);
    await dialog.screenshot({ path: "aia-tmp/shots/names/friend.png" });
    await dialog.locator("[name=what][value=mind]").check();
    await dialog.locator("button[data-action=ok]").click();
    // the player cannot write the friend's sheet: the GM's seat does
    await expect.poll(friend).toEqual({ used: true, tokens: 0, possessed: false });
  } finally {
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id)?.sheet.close(), ids.actors.hero);
    await back?.();
    await strikeFight(gm, player, ids);
  }
});

test("a friendly bout defeats nobody, gives no tokens, and gives the points back once", { tag: "@antagonist.adv-pbos-b.11" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} bout`, [{ key: "hero", name: "Bram", type: "pc", own: true, abilities: { Warfare: 8, Athletics: 4 } }, foe("Partner", { flags: { "sots-extras": { foe: { refresh: 3 } } } })]);
  const pools = () => gm.evaluate((id) => ["Warfare", "Athletics"].map((n) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool), ids.actors.hero);
  try {
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Warfare").update({ "system.pool": 6 }), ids.actors.hero);
    await sidebar(gm, "combat");
    await gm.locator("#sidebar #combat .sots-fight-bout input").check();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "had")?.length ?? 0, ids.combat)).toBeGreaterThan(0);
    await gm.evaluate(async ([hero, partner]) => {
      const actor = /** @type {any} */ (game).actors.get(hero);
      await actor.items.getName("Warfare").update({ "system.pool": 3 });
      await actor.items.getName("Athletics").update({ "system.pool": 2 });
      await /** @type {any} */ (foundry).utils.fromUuidSync(partner).actor.update({ "system.resources.health.value": 0 });
    }, /** @type {const} */ ([ids.actors.hero, ids.tokens.Partner]));
    await gm.waitForTimeout(1000);
    expect(await gm.evaluate(([id, turn]) => {
      const c = /** @type {any} */ (game).combats.get(id).combatants.get(turn);
      return [Boolean(c.isDefeated), Boolean(c.actor.getFlag("sots-extras", "foe").refreshed)];
    }, /** @type {const} */ ([ids.combat, ids.turns.Partner]))).toEqual([false, false]);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete().then(() => undefined), ids.combat);
    const over = gm.locator(".sots-roll-dialog", { hasText: "The bout is over" });
    await expect(over.locator("tbody tr")).toHaveCount(2);
    await expect(over).toContainText("3 of 8 left");
    await over.locator("tr", { hasText: "Athletics" }).locator("[data-stack='-1']").click();
    await expect(over.locator("button[data-action=ok]")).toHaveText("Give 4 points back");
    // long names wrap, and nothing lies past the window's edge
    expect(await over.locator(".window-content, form, .dialog-content").evaluateAll((all) => all.map((el) => el.scrollWidth - el.clientWidth).filter((n) => n > 0))).toEqual([]);
    await over.screenshot({ path: "aia-tmp/shots/bout.png" });
    await over.locator("button[data-action=ok]").click();
    // back at what they had as it began, not at the rating
    await expect.poll(pools).toEqual([6, 3]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
