/**
 * What the GM gives, with made-up values: a rest, a refill in the middle of an adventure, the end of an adventure,
 * another land and the start of the next, each for one hero and each undone, with the hero's journal read back; the
 * GM's share of Allies; then the hero spends Advancement points from the sheet. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras grants check";
const RULES = { restHeals: 3, restClears: 4, restTokens: 2, advancePoints: 5, advanceMomentous: 2, allyLifestyle: "plain", allyGrudge: 1, advanceGeneral: 1, advanceTrack: 2, advanceAlly: 4, advanceEnemy: 90, thresholdRank: 9, thresholdHigh: 6, thresholdLow: 5, tables: { lifestyle: [{ name: "Plain", cost: 2, repute: 0 }, { name: "Grand", cost: 4, repute: 1 }] } };

test("a party rests, ends an adventure and begins the next, and a hero advances", { tag: ["@core.18.9", "@core.34.13", "@core.86.19", "@core.97.17", "@core.98.7", "@core.98.8", "@core.98.14", "@core.98.15", "@core.98.17", "@core.99.7", "@core.130.5", "@core.219.2", "@core.220.9"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/grants", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const got = await gm.evaluate(async ([name, user, rules]) => {
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), setups: g.settings.get("sots-extras", "grantSetups"), pools: g.settings.get("sots-extras", "partyPools") };
    await g.settings.set("sots-extras", "rules", rules);
    await g.settings.set("sots-extras", "partyPools", [{ id: "party", name: "", value: 0, max: 0 }]);
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
    for (let i = 0; i < 100 && actor.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    const set = (/** @type {string} */ n, /** @type {number} */ rating, /** @type {number} */ pool) => actor.items.getName(n).update({ "system.rating": rating, "system.pool": pool });
    await set("Health", 8, 1);
    await set("Morale", 8, 8);
    await set("Burglary", 6, 2);
    await set("Charm", 3, 1);
    await actor.update({ "system.stats.hitThreshold": 5, "flags.sots-extras": { lasting: { health: 1 }, sheet: { wealth: 9, best: [{ id: "b", text: "Rope", mark: true }], allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 2, pool: 0 }] } } });
    await actor.createEmbeddedDocuments("Item", ["day", "adventure"].map((moves) => ({ name: `The ${moves} cough`, type: "equipment", system: { categoryId: "disease", fields: { difficulty: 4, resist: "Health", stage1: "You cough.", moves } }, flags: { "sots-extras": { stage: 1 } } })));
    return { id: actor.id, was };
  }, /** @type {const} */ ([NAME, playerId, RULES]));
  const now = () => gm.evaluate((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    const s = a.getFlag("sots-extras", "sheet");
    const pool = (/** @type {string} */ n) => a.items.getName(n).system.pool;
    return { health: pool("Health"), burglary: pool("Burglary"), charm: pool("Charm"), lasting: a.getFlag("sots-extras", "lasting")?.health, wealth: Number(s.wealth), ally: s.allegiances[0].pool, best: s.best[0].mark, earned: Number(s.advanceEarned ?? 0), level: Number(s.lifestyleLevel ?? 0), tokens: /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value };
  }, got.id);
  const dialog = gm.locator(".sots-grants");
  /**
   * @param {string} kind
   * @param {number} [at]
   */
  const given = (kind, at = 0) => dialog.locator(`.sots-grant[data-kind="${kind}"]`).nth(at);
  /** Adds a row of a kind, for the hero the window is open for. */
  const more = async (/** @type {string} */ kind) => {
    const n = await dialog.locator(".sots-grant").count();
    await dialog.locator("[data-grant-more]").click();
    await dialog.locator(".sots-grant").nth(n).locator("[data-g=kind]").selectOption(kind);
    return dialog.locator(".sots-grant").nth(n);
  };
  const open = () => gm.evaluate(async (id) => {
    const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
    void openGrants({ who: [/** @type {any} */ (game).actors.get(id)] });
  }, got.id);
  /**
   * @param {string} reason
   * @param {() => Promise<unknown>} [change]
   */
  const pass = async (reason, change) => {
    await open();
    await dialog.locator("[name=reason]").selectOption(reason);
    await change?.();
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const undos = gm.locator("#sidebar .sots-band-card").getByRole("button", { name: "Undo" });
  const undo = async () => {
    await expect(undos.last()).toBeVisible();
    const held = await undos.count();
    await undos.last().click();
    await expect(undos).toHaveCount(held - 1);
  };
  /** The lines of the hero's page of grants, without their dates. */
  const noted = () => gm.evaluate(async (id) => {
    const entry = await /** @type {any} */ (foundry).utils.fromUuid(String(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "journal") ?? ""));
    const page = entry?.pages.find((/** @type {any} */ x) => x.getFlag("sots-extras", "granted"));
    const body = document.createElement("div");
    body.innerHTML = page?.text.content ?? "";
    return [...body.querySelectorAll("li")].map((li) => [String(li.querySelector("strong")?.textContent).split(", ").at(-1), li.lastChild?.textContent]);
  }, got.id);
  try {
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    const before = await now();
    const due = (/** @type {string} */ what) => gm.locator("#sidebar .chat-message", { hasText: `tests to resist The ${what} cough` });
    const coughs = { day: await due("day").count(), adventure: await due("adventure").count() };
    expect(before).toEqual({ health: 1, burglary: 2, charm: 1, lasting: 1, wealth: 9, ally: 0, best: true, earned: 0, level: 0, tokens: 0 });
    await pass("rest", async () => {
      await given("days").locator("[data-g=n]").fill("2");
      await gm.screenshot({ path: "aia-tmp/shots/grants/rest.png" });
    });
    await expect.poll(now).toEqual({ ...before, health: 7, tokens: 2 });
    // a disease that moves in days is tested for each, one that moves in adventures waits for the end of one
    await expect(due("day")).toHaveCount(coughs.day + 1);
    await expect(due("day").last()).toContainText("2 times");
    await expect(due("adventure")).toHaveCount(coughs.adventure);
    await undo();
    await expect.poll(now).toEqual(before);
    await pass("rest", () => given("days").locator("[data-g=n]").fill("4"));
    await expect.poll(now).toEqual({ ...before, health: 8, lasting: 0, tokens: 2 });
    await undo();
    await expect.poll(now).toEqual(before);
    // a refill fills Health and the General pools alone: what is spent of the rest stays spent, and too few days leave the lasting penalty
    await pass("refill", async () => {
      await expect(dialog.locator(".sots-grant")).toHaveCount(3);
      await gm.screenshot({ path: "aia-tmp/shots/grants/refill.png" });
    });
    await expect.poll(now).toEqual({ ...before, health: 8, burglary: 6 });
    // what is spent since stays spent when the refill is taken back, and no pool goes below empty
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Burglary").update({ "system.pool": 1 }), got.id);
    await undo();
    await expect.poll(now).toEqual({ ...before, burglary: 0 });
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Burglary").update({ "system.pool": 2 }), got.id);
    await pass("refill", async () => {
      await given("days").locator("[data-g=n]").fill("4");
      await (await more("refill")).locator("[data-g=pick]").selectOption("investigative");
    });
    await expect.poll(now).toEqual({ ...before, health: 8, burglary: 6, charm: 3, ally: 2, lasting: 0 });
    await undo();
    await expect.poll(now).toEqual(before);
    expect(await noted()).toEqual([]);
    await pass("end", async () => {
      await dialog.locator("[name=reason]").selectOption("momentous");
      await expect(given("advance").locator("[data-g=n]")).toHaveValue("7");
      await dialog.locator("[name=reason]").selectOption("end");
      // of no adventure the world holds, whose own rewards would come along
      const which = dialog.locator("[name=adventure]");
      if (await which.count()) await which.selectOption("");
      await expect(given("advance").locator("[data-g=n]")).toHaveValue("5");
      const wealth = await more("wealth");
      await wealth.locator("[data-treasure]").selectOption({ index: 2 });
      await expect(wealth.locator("[data-g=n]")).toHaveValue("4");
      await wealth.locator("[data-stack='1']").click();
      await wealth.locator("[data-g=n]").fill("6");
      await expect(wealth.locator(".sots-grant-says")).toHaveText("Wealth in all: 6.");
      // a Favor with a faction the hero has, a Grudge with one they have not, and a rank that lasts
      await (await more("favor")).locator("[data-g=name]").fill("Rope makers");
      const grudge = await more("grudge");
      await grudge.locator("[data-g=name]").fill("Lamp wardens");
      await grudge.locator("[data-g=n]").fill("2");
      await (await more("ally")).locator("[data-g=name]").fill("Rope makers");
      await (await more("ability:Burglary")).locator("[data-g=n]").fill("1");
      // all heroes ticks each name and holds it; without it each is picked alone
      await grudge.locator("[data-g=all]").check();
      for (const box of await grudge.locator("[data-g=who]").all()) {
        await expect(box).toBeChecked();
        await expect(box).toBeDisabled();
      }
      await grudge.locator("[data-g=all]").uncheck();
      for (const label of await grudge.locator(".sots-grant-who label").all()) await label.locator("input").setChecked((await label.innerText()).includes(NAME));
      // however many lines there are, the window stays on the screen
      const box = await dialog.boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(gm.viewportSize()?.height ?? 0);
      await gm.screenshot({ path: "aia-tmp/shots/grants/end.png" });
    });
    const ended = { ...before, health: 8, burglary: 7, lasting: 0, earned: 5, wealth: 15, ally: 1 };
    await expect.poll(now).toEqual(ended);
    const owed = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").allegiances.map((/** @type {any} */ a) => [a.name, a.side, a.rating, a.unranked]), got.id);
    expect(await owed()).toEqual([["Rope makers", "for", 3, 1], ["Lamp wardens", "against", 0, 2]]);
    await expect(gm.locator("#sidebar .chat-message", { hasText: "An adventure ends" }).last()).toContainText(`Favor, Rope makers: 1. ${NAME}.`);
    await expect(due("adventure")).toHaveCount(coughs.adventure + 1);
    const line = ["An adventure ends", "Advancement points: 5; Wealth: 6; Favor, Rope makers: 1; Grudge, Lamp wardens: 2; Ally rank, Rope makers: 1; Burglary: +1"];
    expect(await noted()).toEqual([line]);
    // the journal's page is one of the hero's own, as Foundry shows any other
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), got.id);
    await player.locator(".sots-hero [data-tab=journal]").first().click();
    await expect(player.locator(".sots-hero .sots-journal-page", { hasText: "Granted" })).toContainText("Lamp wardens");
    await player.locator(".sots-hero").screenshot({ path: "aia-tmp/shots/grants/journal.png" });
    await player.locator(".sots-hero [data-tab=abilities]").first().click();
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), got.id);
    // another land: what the hero had is out of reach until a later grant, and the sheet says how many ranks to place
    const land = () => gm.evaluate((id) => {
      const s = /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet");
      return [s.land ?? "", s.allegiances.length];
    }, got.id);
    await pass("travel", async () => {
      await given("aside").locator("[data-g=name]").fill("The coast");
      await gm.screenshot({ path: "aia-tmp/shots/grants/travel.png" });
    });
    await expect.poll(land).toEqual(["The coast", 0]);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), got.id);
    await expect(player.locator(".sots-lands")).toContainText("Ally ranks to place here: 3");
    await expect(player.locator(".sots-lands")).toContainText("Rope makers +3");
    await player.locator(".sots-hero").screenshot({ path: "aia-tmp/shots/grants/lands.png" });
    await pass("home");
    await expect.poll(land).toEqual(["", 2]);
    expect(await noted()).toEqual([line, ["In another land", "Allegiances set aside, in: The coast"], ["Home from another land", "Allegiances back in reach"]]);
    // a line goes with its grant, whatever was noted after it
    await undos.nth(-2).click();
    await expect.poll(noted).toEqual([line, ["In another land", "Allegiances set aside, in: The coast"], ["Home from another land", "Allegiances back in reach"]]);
    await undo();
    await expect.poll(noted).toEqual([line, ["In another land", "Allegiances set aside, in: The coast"]]);
    await pass("home");
    await expect.poll(land).toEqual(["", 2]);
    await expect.poll(now).toEqual(ended);

    // the GM's share of Allies: set up once, then a click gives it to whoever has not had it
    await gm.evaluate(async () => {
      const { openShares } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
      void openShares();
    });
    const shares = gm.locator(".sots-grant-shares");
    await shares.locator("[name=gmAllies]").fill("1");
    await gm.screenshot({ path: "aia-tmp/shots/grants/shares.png" });
    await shares.locator("[data-grant-side=ally]").click({ button: "right" });
    await given("ally").locator("[data-g=name]").fill("Kite flyers");
    await given("ally").locator("[data-g=all]").uncheck();
    for (const label of await given("ally").locator(".sots-grant-who label").all()) await label.locator("input").setChecked((await label.innerText()).includes(NAME));
    await gm.screenshot({ path: "aia-tmp/shots/grants/setup.png" });
    await dialog.locator("button[data-action=keep]").click();
    await expect(dialog).toHaveCount(0);
    expect((await owed())).toHaveLength(2);
    await shares.locator("[data-grant-side=ally]").click();
    await expect.poll(owed).toEqual([["Rope makers", "for", 3, 1], ["Lamp wardens", "against", 0, 2], ["Kite flyers", "for", 1, 0]]);
    await expect(gm.locator("#sidebar .chat-message").last()).toContainText("Kite flyers");
    const cards = await gm.locator("#sidebar .chat-message").count();
    await shares.locator("[data-grant-side=ally]").click();
    await expect(gm.locator("#notifications")).toContainText("Every hero already has what this button gives.");
    expect(await gm.locator("#sidebar .chat-message").count()).toBe(cards);
    await undo();
    await expect.poll(async () => (await owed()).length).toBe(2);
    await shares.locator("button[data-action=ok]").click();

    await pass("begin");
    await expect.poll(now).toEqual({ ...ended, charm: 3, ally: 3, best: false });
    // what the GM gave is the GM's to take back
    await expect(player.locator("#sidebar .sots-band-card").getByRole("button", { name: "Undo" })).toHaveCount(0);

    // the hero's player spends 2 on Health, which reaches the next Threshold, then 1 on Burglary
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 20, width: 900, height: 900 } }), got.id);
    const sheet = player.locator(".sots-hero");
    const board = player.locator(".sots-roll-dialog");
    const spend = async (/** @type {string} */ name, /** @type {number} */ rank, /** @type {number} */ price) => {
      await toPageOf(sheet.locator("[data-action=spendAdvance]"));
      await sheet.locator("[data-action=spendAdvance]").click();
      const line = board.locator(".sots-rise", { hasText: name });
      await line.locator("[data-stack='1']").click();
      await expect(line.locator(".sots-rise-now")).toHaveText(`${rank} → ${rank + 1}`);
      await expect(line.locator("[name^='c:']")).toHaveValue(String(price));
      await player.screenshot({ path: "aia-tmp/shots/grants/spend.png" });
      await board.locator("button[data-action=ok]").click();
      await expect(board).toHaveCount(0);
    };
    // folded, the row says what the points left come to in Investigative ranks, by the rules' own cost
    const fold = sheet.locator(".sots-advance");
    await expect(fold.locator(".sots-advance-says")).toHaveCount(0);
    await expect(fold.locator(".sots-pip-row .sots-pip.filled")).toHaveCount(5);
    const cost = (/** @type {number} */ n) => gm.evaluate(async (to) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), advanceInvestigative: to });
    }, n);
    await cost(4);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(), got.id);
    await expect(fold.locator(".sots-advance-says")).toHaveText("1 Investigative rank ready");
    await expect(fold.locator(".sots-pip-group.is-full .sots-pip.filled")).toHaveCount(4);
    await expect(fold.locator(".sots-pip-group:not(.is-full) .sots-pip.staged")).toHaveCount(3);
    await toPageOf(fold);
    await sheet.locator(".sots-ident").screenshot({ path: "aia-tmp/shots/grants/advance-folded.png" });
    await cost(90);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(), got.id);
    await expect(fold.locator(".sots-advance-says")).toHaveText("85 more for an Investigative rank");
    await fold.locator("summary").click();
    await spend("Health", 8, 2);
    await expect(sheet.locator(".sots-advance-left")).toHaveText("3");
    await expect.poll(() => gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return [a.items.getName("Health").system.rating, a.items.getName("Health").system.pool, a.system.stats.hitThreshold];
    }, got.id)).toEqual([9, 9, 6]);
    await spend("Burglary", 7, 1);
    await expect(sheet.locator(".sots-advance-left")).toHaveText("2");
    // it stays open while the sheet redraws
    await expect(sheet.locator(".sots-advance-row")).toHaveCount(2);
    await expect(sheet.locator(".sots-advance-row").first()).toBeVisible();
    await cost(4);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(), got.id);
    await expect(fold.locator(".sots-advance-says")).toHaveText("2 more for an Investigative rank");
    await sheet.locator(".sots-ident").screenshot({ path: "aia-tmp/shots/grants/advance.png" });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), got.id);
  } finally {
    await gm.evaluate(async ({ id, was }) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", was.rules);
      await g.settings.set("sots-extras", "partyPools", was.pools);
      await g.settings.set("sots-extras", "grantSetups", was.setups);
      await (await /** @type {any} */ (foundry).utils.fromUuid(String(g.actors.get(id)?.getFlag("sots-extras", "journal") ?? "")))?.delete();
      await g.actors.get(id)?.delete();
    }, got);
  }
});
