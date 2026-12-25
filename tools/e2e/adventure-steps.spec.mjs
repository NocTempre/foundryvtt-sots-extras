/**
 * What Losing Face and the core book's adventure ask for beside their clues
 * and fights, walked on a real import of the user's own PDFs (SOTS_PDF_CORE and SOTS_PDF_LF; skipped
 * without them): ranges and surprise before the first turn, a wave, a refill,
 * montages, a test made together, harder tests, a spend shared by two heroes,
 * a foe's set loss, an ambush, a chase that ends in blows and the rewards.
 * People are found by what the import gave them, never by name. The walks use
 * up the import's saved fights, so they run only in a world without the books,
 * and take the books out again.
 */
import fs from "node:fs";
import { dragCoin, giveFirst } from "./fight-stage.mjs";
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook, moveTo } from "./lf.mjs";
import { collapse, sidebar, useSums } from "./play.mjs";
import { poolsBack, poolsNow, setPools, tokensNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const PDF = { core: process.env.SOTS_PDF_CORE, lf: process.env.SOTS_PDF_LF };
const LABEL = { core: "Swords of the Serpentine", lf: "Losing Face" };
const SHOTS = "aia-tmp/shots/adventure-steps";
const [ONE, TWO] = ["sots-extras steps one", "sots-extras steps two"];
const RANKS = { Health: 10, Morale: 10, Warfare: 12, Stealth: 8, Athletics: 8, Burglary: 6, Charm: 2, Trustworthy: 2 };

const shot = async (/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {string} */ name) => {
  for (const [seat, page] of /** @type {const} */ ([["gm", gm], ["player", player]])) await page.screenshot({ path: `${SHOTS}/${name}-${seat}.png` });
};
/** Made-up values and ranges for what Losing Face leaves to the core book: without them a fight has no steps before its first turn, and there is no Chase. */
const RULES = { piggyback: 3, chaseTest: 4, chaseAction: 2, chaseMalus: 10, malusGeneral: 2, generalSpendBonus: 3 };
const RANGES = ["Nose", "Room", "Street"].map((name) => ({ name, distance: null }));
/** Sets rules values and the ranges, and answers what they were; a value of null is blank. */
const setRules = (/** @type {Page} */ gm, /** @type {Record<string, any>} */ values, /** @type {any} */ ranges) => gm.evaluate(async ([to, rows]) => {
  const { rulesValues, setRules: set } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
  const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
  const [now, had] = [rulesValues(), getTable("ranges")];
  await set(to, { ranges: rows });
  return { values: Object.fromEntries(Object.keys(to).map((k) => [k, now[k] ?? null])), ranges: had };
}, /** @type {const} */ ([values, ranges]));
const pool = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {string} */ name) => gm.evaluate(([i, n]) => /** @type {any} */ (game).actors.get(i).items.getName(n).system.pool, [id, name]);
const last = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message").last();

/** What a montage of three players asks first, in the book's words as the import left them in the world. */
const askedFirst = async (/** @type {Page} */ gm) => {
  const asks = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables?.montage?.find((/** @type {any} */ r) => r.key === "montage1")?.parts[0].asks ?? "");
  expect(asks, "the import brought the montage's questions").not.toBe("");
  return asks;
};
/** Opens a test's window for a hero, as a click on the ability with the board asked for does. */
const board = (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ name) =>
  page.evaluate(([i, n]) => { void import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href).then((m) => m.rollTest(/** @type {any} */ (game).actors.get(i).items.getName(n), { board: true })); }, [id, name]);
const spend = (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ name) =>
  page.evaluate(([i, n]) => { void import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href).then((m) => m.spendInvestigative(/** @type {any} */ (game).actors.get(i).items.getName(n), { board: false })); }, [id, name]);
const press = (/** @type {Page} */ gm, /** @type {string} */ label) => gm.locator(`#scene-controls-tools button[aria-label="${label}"]`).click();

/** @type {(() => Promise<void>)|undefined} puts the world's pools back, and the Party gone that a walk's tokens made */
let restore;

/**
 * The book in, two heroes made, its adventure on the screen.
 * @param {Page} gm
 * @param {Page} player
 * @param {"core"|"lf"} book
 */
async function begin(gm, player, book) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.document?.documentName === "User").map((app) => app.close())));
  await importBook(gm, { id: book, label: LABEL[book], file: String(PDF[book]) });
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await poolsNow(gm);
  restore = () => poolsBack(gm, was);
  await setPools(gm, [{ id: "party", value: 0 }]);
  return gm.evaluate(async ([id, key, names, ranks]) => {
    const g = /** @type {any} */ (game);
    const ids = [];
    for (const [i, name] of names.entries()) {
      const owner = i ? g.users.find((/** @type {any} */ u) => !u.isGM && u.id !== id) : g.users.get(id);
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [owner.id]: 3 } });
      for (let n = 0; n < 100 && pc.items.size < 35; n++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.updateEmbeddedDocuments("Item", Object.entries(ranks).map(([k, v]) => ({ "_id": pc.items.getName(k).id, "system.rating": v, "system.pool": v })));
      await owner.update({ character: pc.id });
      ids.push(String(pc.id));
    }
    const { DashboardApp } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
    const app = new DashboardApp();
    await app.runAdventure(g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") && j.getFlag("sots-extras", "import")?.book === key).id);
    await app.render({ force: true });
    return ids;
  }, /** @type {const} */ ([user, book, [ONE, TWO], RANKS]));
}

/**
 * Takes out all of it: the fights, the heroes and the book.
 * @param {Page} gm
 * @param {"core"|"lf"} book
 */
async function end(gm, book) {
  await gm.evaluate(async (names) => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "contest", {});
    for (const c of [...g.combats]) await c.delete();
    // each seat draws its tokens again without their turn marks: core breaks if the scene goes first
    await new Promise((r) => {
      setTimeout(r, 1000);
    });
    for (const a of g.actors.filter((/** @type {any} */ x) => names.includes(x.name))) await a.delete();
    await /** @type {any} */ (foundry).documents.ChatMessage.deleteDocuments([], { deleteAll: true });
  }, [ONE, TWO]);
  await restore?.();
  await cleanup(gm, book);
}

/** The table on a scene, on both seats. */
async function to(/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {number} */ n) {
  await moveTo(gm, n);
  await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", String(n));
  // Foundry draws its scene tools again once the scene is up, on the GM's seat as well: a click before that is lost
  for (const page of [gm, player]) {
    await expect.poll(() => page.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c.ready && !c.loading ? c.scene?.getFlag("sots-extras", "adventure")?.n : 0;
    })).toBe(n);
  }
}

const holds = (/** @type {Page} */ gm) => gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure")));

test("the core book's adventure: what its scenes ask beside clues and fights", { tag: ["@core.161.1.4", "@core.337.1", "@core.347.1"] }, async ({ gm, player }) => {
  test.skip(!PDF.core, "SOTS_PDF_CORE names the user's own core book PDF");
  test.skip(await holds(gm), "the world holds a book: these walks use its fights up");
  test.setTimeout(1_200_000);
  const [one, two] = await begin(gm, player, "core");
  const bar = gm.locator("#sots-extras-carousel");
  const steps = bar.locator(".sots-opening");
  const dialog = player.locator(".sots-roll-dialog");
  const tokens = () => tokensNow(gm);
  try {
    await test.step("scene 1: a saved fight starts with its steps, and with them alone", async () => {
      await to(gm, player, 1);
      await sidebar(gm, "combat");
      await gm.locator("#sidebar #combat").getByRole("button", { name: "Start Combat" }).click();
      await useSums(gm);
      await expect(steps).toBeVisible();
      // three Mooks for each of the two heroes
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat.combatants.filter((/** @type {any} */ c) => /\(Mooks?\)/u.test(c.name)).length)).toBe(6);
      await gm.waitForTimeout(1500);
      await expect(gm.locator("#sidebar .sots-pass-card"), "the first turn is given in one place").toHaveCount(0);
      await shot(gm, player, "core-1-start");
    });
    await test.step("scene 1: how far the foes start, and one of them moved", async () => {
      await collapse(gm);
      // near enough for one strong hit to take more than one of them
      await gm.locator("[data-range-do=apart]", { hasText: "Close" }).click();
      const map = bar.locator("[data-map]").first();
      const foe = await gm.evaluate(() => String(/** @type {any} */ (game).combat.combatants.find((/** @type {any} */ c) => c.actor.type === "npc" && !/\(Mooks?\)/u.test(c.name)).id));
      const coin = (/** @type {number} */ n) => map.locator(`[data-map-zone][data-n='${n}'] [data-map-coin]`).filter({ has: gm.locator(`[data-combatant-id="${foe}"]`) }).or(map.locator(`[data-map-zone][data-n='${n}'] [data-map-coin][data-combatant-id="${foe}"]`));
      await expect(coin(2)).toHaveCount(1);
      await dragCoin(gm, coin(2), map.locator("[data-map-zone][data-n='3']"));
      await expect(coin(3)).toHaveCount(1);
      await shot(gm, player, "core-1-ranges");
    });
    await test.step("scene 1: a hero's Stealth catches the foes unaware", async () => {
      await steps.locator("[data-open-do=step][data-n='3']").first().click();
      await steps.locator("[data-open-do=side][data-id=foes]").click();
      await steps.locator("[data-lead]").selectOption({ label: ONE });
      const his = player.locator("#sots-extras-carousel .sots-opening");
      for (let i = 0; i < 6; i++) await his.locator(".sots-stack [data-stack='1']").first().click();
      await his.locator(".sots-opening-who > [data-open-do=roll]").first().click();
      await expect.poll(() => steps.locator("[data-caught]").evaluateAll((all) => all.length > 0 && all.every((e) => /** @type {HTMLInputElement} */ (e).checked))).toBe(true);
      await shot(gm, player, "core-1-surprise");
    });
    await test.step("scene 1: one strong hit takes two Mooks, a token for each, and more come", async () => {
      await sidebar(gm, "chat");
      await giveFirst(gm, ONE);
      await collapse(gm);
      const had = await tokens();
      const mooks = () => gm.evaluate(() => /** @type {any} */ (game).combat.combatants.filter((/** @type {any} */ c) => /\(Mooks?\)/u.test(c.name) && !c.defeated).map((/** @type {any} */ c) => String(c.id)));
      const theirs = player.locator("#sots-extras-carousel");
      await expect(theirs.locator(".is-card.is-now")).toContainText(ONE);
      await theirs.locator(`[data-combatant-id="${(await mooks())[0]}"]:not(.is-card) .sots-carousel-face`).first().click();
      await theirs.locator(".is-card.is-now [data-action=act]", { hasText: "Warfare" }).click({ button: "right" });
      await dialog.locator("[name=spend]").fill("12");
      await dialog.locator("button[data-action=ok]").click();
      await sidebar(player, "chat");
      const card = player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-card-target") }).last();
      await card.locator("[data-sots-also]").first().click();
      const hits = card.locator("[data-sots-apply=health]:not([data-plain])");
      await expect(hits).toHaveCount(2);
      for (let n = 1; n < 3; n++) {
        await card.locator("[data-sots-apply=health]:not([data-plain]):enabled").first().click();
        await expect.poll(tokens).toBe(had + n);
      }
      await collapse(gm);
      const before = await mooks();
      await bar.locator(`[data-combatant-id="${before[0]}"]:not(.is-card) .sots-carousel-face`).first().click();
      await bar.locator("[data-action=wave]").click();
      const wave = gm.locator(".application").filter({ has: gm.locator("[name=n]") }).last();
      const n = Number(await wave.locator("[name=n]").inputValue());
      expect(n).toBeGreaterThan(0);
      await wave.locator("button[data-action=ok]").click();
      await expect.poll(async () => (await mooks()).length).toBe(before.length + n);
      await shot(gm, player, "core-1-wave");
      await gm.evaluate(() => /** @type {any} */ (game).combat.delete());
      await gm.waitForTimeout(1200);
    });
    await test.step("before scene 3: a refill leaves spent Investigative points spent", async () => {
      await gm.evaluate((id) => {
        const a = /** @type {any} */ (game).actors.get(id);
        return a.updateEmbeddedDocuments("Item", [["Charm", 1], ["Health", 3]].map(([k, n]) => ({ "_id": a.items.getName(k).id, "system.pool": n })));
      }, one);
      await press(gm, "GM grants");
      const window = gm.locator(".sots-grants");
      await window.locator("[name=reason]").selectOption("refill");
      await window.getByRole("button", { name: "Give", exact: true }).click();
      await expect.poll(async () => [await pool(gm, one, "Health"), await pool(gm, one, "Warfare"), await pool(gm, one, "Charm")]).toEqual([10, 12, 1]);
    });
    for (const n of [2, 4]) {
      await test.step(`scene ${n}: a montage goes round the table`, async () => {
        await to(gm, player, n);
        const dash = gm.locator("#sots-extras-dashboard");
        const add = dash.getByRole("button", { name: "Add a round" });
        if (await dash.locator("[data-pane=notes].is-folded").count()) await press(gm, "Notes"); // it may still be open from the scene before
        await add.click();
        await gm.locator("#sots-extras-dashboard").getByRole("button", { name: "Ask in the chat" }).first().click();
        await sidebar(player, "chat");
        await expect(last(player)).toContainText(await askedFirst(gm));
      });
    }
    await test.step("scene 4: one hero leads the Stealth test, the other goes along", async () => {
      const window = gm.locator(".sots-roll-dialog");
      await board(gm, two, "Stealth");
      await window.locator("button", { hasText: "Ask the others in" }).click();
      const had = await pool(gm, one, "Stealth");
      await expect(last(player)).toContainText("leads a test of Stealth");
      await last(player).locator("[data-sots-assist=along]").click();
      await expect(last(player)).toContainText("goes along");
      expect(await pool(gm, one, "Stealth")).toBe(had - 1);
      await sidebar(gm, "chat");
      await last(gm).locator("[data-sots-assist=roll]").click();
      await expect(last(player)).toContainText("Difficulty 4");
    });
    await to(gm, player, 5);
    for (const [name, n] of /** @type {[string, number][]} */ ([["Athletics", 5], ["Burglary", 6], ["Stealth", 6], ["Stealth", 8]])) {
      await test.step(`scene 5: ${name} at Difficulty ${n}`, async () => {
        await expect(dialog).toHaveCount(0);
        await board(player, one, name);
        const start = dialog.locator("[name=difficulty]");
        await start.fill(String(n));
        await start.press("Tab");
        await dialog.locator("button[data-action=ok]").click();
        await expect(last(player)).toContainText(`Difficulty ${n}`);
      });
    }
    await test.step("scene 5: two heroes each give a point to win someone over", async () => {
      const had = [await pool(gm, one, "Charm"), await pool(gm, two, "Trustworthy")];
      await spend(player, one, "Charm");
      await spend(gm, two, "Trustworthy");
      await expect.poll(async () => [await pool(gm, one, "Charm"), await pool(gm, two, "Trustworthy")]).toEqual(had.map((x) => x - 1));
    });
    await test.step("scene 5: a foe's special takes a set number of Morale, before any fight", async () => {
      // the import gave one foe a special that takes a set number of points
      const foe = await gm.evaluate(async (heroes) => {
        const g = /** @type {any} */ (game);
        const takes = (/** @type {any} */ i) => i.system?.kind === "special" && i.system.does?.find((/** @type {any} */ d) => d.stat === "loseMorale" && d.n);
        const a = g.actors.find((/** @type {any} */ x) => x.type === "npc" && x.items.some(takes));
        const scene = /** @type {any} */ (globalThis).canvas.scene;
        const made = await scene.createEmbeddedDocuments("Token", heroes.map((id, i) => ({ actorId: id, actorLink: true, name: g.actors.get(id).name, x: 200 + 150 * i, y: 200 })));
        await new Promise((r) => {
          setTimeout(r, 500);
        });
        /** @type {any} */ (globalThis).canvas.tokens.setTargets(made.map((/** @type {any} */ t) => t.id));
        await a.sheet.render({ force: true });
        const special = a.items.find(takes);
        return { id: String(a.id), special: String(special.id), fixed: Number(takes(special).n), cost: Number(special.system.cost), had: Number(a.getFlag("sots-extras", "foe").pools[0].value) };
      }, [one, two]);
      await sidebar(gm, "chat");
      await gm.locator(`.sots-foe [data-entry="${foe.special}"] [data-action=special]`).click();
      await expect(last(gm).locator(".sots-card-target")).toHaveCount(2);
      expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, foe.id)).toBe(foe.had - foe.cost);
      await shot(gm, player, "core-5-loss");
      await last(gm).locator(".sots-card-target", { hasText: ONE }).locator("button").first().click();
      await expect.poll(() => pool(gm, one, "Morale")).toBe(10 - foe.fixed);
      // the other believes it instead, and loses nothing
      expect(await pool(gm, two, "Morale")).toBe(10);
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), foe.id);
    });
    await test.step("the end: Wealth for each hero", async () => {
      await reward(gm, one, 3);
    });
  } finally {
    await end(gm, "core");
  }
});

/** The adventure ends, and a hero has the Wealth given. */
async function reward(/** @type {Page} */ gm, /** @type {string} */ id, /** @type {number} */ n) {
  const wealth = () => gm.evaluate((i) => Number(/** @type {any} */ (game).actors.get(i).getFlag("sots-extras", "sheet")?.wealth ?? 0), id);
  const had = await wealth();
  await press(gm, "GM grants");
  const window = gm.locator(".sots-grants");
  await window.locator("[name=reason]").selectOption("end");
  await window.locator("[data-grant-more]").click();
  const given = window.locator(".sots-grant").last();
  await given.locator("[data-g=kind]").selectOption("wealth");
  await given.locator("[data-g=n]").fill(String(n));
  await window.getByRole("button", { name: "Give", exact: true }).click();
  await expect.poll(wealth).toBe(had + n);
}

test("Losing Face: what its scenes ask beside clues and fights", { tag: ["@lf.14.1", "@lf.21.1", "@lf.28.1"] }, async ({ gm, player }) => {
  test.skip(!PDF.lf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.skip(await holds(gm), "the world holds a book: these walks use its fights up");
  test.setTimeout(1_200_000);
  const [one, two] = await begin(gm, player, "lf");
  const steps = gm.locator("#sots-extras-carousel .sots-opening");
  const had = await setRules(gm, RULES, RANGES);
  try {
    for (const n of [2, 3]) {
      await test.step(`scene ${n}: its travel beat is a montage`, async () => {
        await to(gm, player, n);
        const dash = gm.locator("#sots-extras-dashboard");
        await dash.locator("button", { hasText: new RegExp(`^\\W*${n}\\.2 `, "u") }).first().click();
        const add = dash.getByRole("button", { name: "Add a round" });
        if (await dash.locator("[data-pane=notes].is-folded").count()) await press(gm, "Notes"); // it may still be open from the scene before
        await add.click();
        await dash.getByRole("button", { name: "Ask in the chat" }).first().click();
        await sidebar(player, "chat");
        await expect(last(player)).toContainText(await askedFirst(gm));
        await shot(gm, player, `lf-${n}-montage`);
      });
    }
    await test.step("scene 3: the travel beat as an ambush, its foes scaled to the heroes", async () => {
      const leader = await gm.evaluate(async (heroes) => {
        const g = /** @type {any} */ (game);
        const scene = /** @type {any} */ (globalThis).canvas.scene;
        const free = g.actors.filter((/** @type {any} */ a) => a.type === "npc" && a.getFlag("sots-extras", "import")?.book === "lf" && /\(GM.s choice\)/u.test(a.name));
        const made = await scene.createEmbeddedDocuments("Token", [...free.map((/** @type {any} */ a) => a.id), ...heroes].map((id, i) => ({ ...g.actors.get(id).prototypeToken.toObject(), actorId: id, x: 200 + 130 * i, y: 200 })));
        // a new encounter: the scene may hold one of its own
        const combat = await /** @type {any} */ (foundry).documents.Combat.implementation.create({ scene: scene.id });
        await combat.activate();
        await combat.createEmbeddedDocuments("Combatant", made.map((/** @type {any} */ t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
        return free.length;
      }, [one, two]);
      expect(leader).toBeGreaterThan(1);
      await sidebar(gm, "combat");
      await gm.locator("#sidebar #combat").getByRole("button", { name: "Start Combat" }).click();
      await useSums(gm);
      await expect(steps).toBeVisible();
      // the leader's Health goes by the number of heroes, and the GM is told so
      await sidebar(gm, "chat");
      await expect(gm.locator("#sidebar .chat-message", { hasText: "for each hero, 10 in all" })).toHaveCount(1);
      await giveFirst(gm, ONE);
      await expect(player.locator("#sots-extras-carousel .is-card.is-now")).toContainText(ONE);
      await shot(gm, player, "lf-3-ambush");
      await gm.evaluate(() => /** @type {any} */ (game).combat.delete());
      await gm.waitForTimeout(1200);
    });
    await test.step("scene 4: a chase run until the one who runs is caught, then blows", async () => {
      await to(gm, player, 4);
      const runner = await gm.evaluate(async (heroes) => {
        const g = /** @type {any} */ (game);
        const scene = /** @type {any} */ (globalThis).canvas.scene;
        await scene.createEmbeddedDocuments("Token", heroes.map((id, i) => ({ actorId: id, actorLink: true, name: g.actors.get(id).name, x: 200 + 150 * i, y: 400 })));
        const saved = g.combats.find((/** @type {any} */ c) => c.scene?.id === scene.id && c.getFlag("sots-extras", "import"));
        return String(saved.combatants.contents[0].name);
      }, [one, two]);
      await press(gm, "Chase");
      const chase = gm.locator("#sots-extras-chase");
      await expect(chase.locator(".sots-pursuit-who", { hasText: runner })).toHaveCount(1);
      await chase.locator("[data-action=begin]").click();
      await expect(chase.locator(".sots-pursuit-board")).toBeVisible();
      await shot(gm, player, "lf-4-chase");
      const kept = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));
      for (let i = 0; i < 12; i++) {
        const now = await kept();
        if (now.over || now.ask || !now.up) break;
        // the heroes keep up; the runner does for two rounds, then stumbles
        const passes = now.rows.find((/** @type {any} */ r) => r.id === now.up).name !== runner || now.round < 3;
        const start = chase.locator(".sots-pursuit-turn [name=difficulty]");
        await start.fill(passes ? "1" : "40");
        await start.press("Tab");
        await expect.poll(async () => (await kept()).rows.find((/** @type {any} */ r) => r.id === now.up).difficulty).toBe(passes ? 1 : 40);
        await chase.locator(".sots-odds [data-action=roll]").click();
        await expect.poll(async () => {
          const then = await kept();
          return then.up !== now.up || then.round !== now.round || Boolean(then.ask) || Boolean(then.over);
        }).toBe(true);
      }
      if (await chase.locator("[data-action=stay]").count()) await chase.locator("[data-action=stay]").first().click();
      await expect(chase.locator(".sots-pursuit-sheet h3")).toContainText("Caught");
      await chase.locator("[data-action=choose][data-k=fight]").click();
      await chase.locator("[data-action=fight]").click();
      // one fight in the scene, with all three in it, and the GM looks at it
      const seen = () => gm.evaluate(() => {
        const g = /** @type {any} */ (game);
        const here = g.combats.filter((/** @type {any} */ c) => c.scene?.id === /** @type {any} */ (globalThis).canvas.scene.id);
        return [here.length, here[0] === g.combat, g.combat?.combatants.size];
      });
      await expect.poll(seen).toEqual([1, true, 3]);
      await shot(gm, player, "lf-4-fight");
    });
    await test.step("the end: Wealth for each hero", async () => {
      await reward(gm, one, 5);
    });
  } finally {
    await setRules(gm, had.values, had.ranges);
    await end(gm, "lf");
  }
});
