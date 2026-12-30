/**
 * The Party sheet's Pools tab where it is most easily wrong: what the
 * antagonist thought of (tests/antagonist/party-pools.json). Two made-up heroes
 * in a Party of the spec's own, and made-up rules values; all of it is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";
import { closeParty, poolsNow, setPools, tokensNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras pools check";
const HEROES = [`${NAME} one`, `${NAME} two`];
const SHOTS = "aia-tmp/shots/party-pools";
const tab = (/** @type {Page} */ page) => page.locator(".sots-party .sots-party-pools");
const first = async (/** @type {Page} */ gm) => (await poolsNow(gm)).pools[0];
const other = async (/** @type {Page} */ gm) => (await poolsNow(gm)).pools[1];

/** The Party sheet on its Pools tab, as the module opens it. */
const open = async (/** @type {Page} */ page) => {
  await page.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/sheet/party-sheet.mjs", location.href).href)).openParty("pools"));
  await expect(tab(page)).toBeVisible();
};

/** Puts the table on a new scene of the spec's. */
const newScene = (/** @type {Page} */ gm) => gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Scene.create({ name, tokenVision: false })).activate(), NAME);

/** Whether a chase of the two heroes is on. */
const chase = (/** @type {Page} */ gm, /** @type {string[]} */ ids, /** @type {boolean} */ on) => gm.evaluate(async ([list, runs]) => {
  const g = /** @type {any} */ (game);
  const rows = list.map((/** @type {string} */ id, /** @type {number} */ i) => ({ id, name: g.actors.get(id).name, uuid: g.actors.get(id).uuid, side: i ? "b" : "a", key: "athletics", difficulty: 4 }));
  await g.settings.set("sots-extras", "contest", runs ? { kind: "chase", both: true, round: 2, up: list[0], rows } : {});
}, /** @type {const} */ ([ids, on]));

/**
 * @param {Page} gm
 * @param {Page} player
 * @param {(ids: string[]) => Promise<void>} run
 */
async function staged(gm, player, run) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const { ids, was } = await gm.evaluate(async ([names, owner]) => {
    const g = /** @type {any} */ (game);
    const had = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? null, messages: g.messages.map((/** @type {any} */ m) => m.id) };
    await g.settings.set("sots-extras", "rules", { refreshRate: 1, awardSmall: 1, awardMiddling: 3, quietLeast: 2, quietMost: 3 });
    const made = [];
    for (const name of names) {
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [owner]: 3 } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.getName("Athletics").update({ "system.rating": 6, "system.pool": 1 });
      made.push(pc.id);
    }
    return { ids: made, was: had };
  }, /** @type {const} */ ([HEROES, user]));
  const leave = await asParty(gm, ids);
  try {
    await run(ids);
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
    for (const page of [gm, player]) await closeParty(page);
    await setPools(gm, []);
    await gm.evaluate(async ([made, had, name]) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ x) => x.combatants.some((/** @type {any} */ y) => made.includes(y.actorId)))) await c.delete();
      await g.settings.set("sots-extras", "contest", {});
      if (had.scene) await g.scenes.get(had.scene)?.activate();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
      for (const m of g.messages.filter((/** @type {any} */ x) => !had.messages.includes(x.id))) await m.delete();
      for (const id of made) await g.actors.get(id)?.delete();
      await g.settings.set("sots-extras", "rules", had.rules);
    }, /** @type {const} */ ([ids, was, NAME]));
    await leave();
  }
}

test("a new scene leaves what a chase holds, and asks of nothing once the tokens are used", { tag: ["@antagonist.party-pools.3", "@antagonist.party-pools.16"] }, async ({ gm, player }) => {
  await staged(gm, player, async (ids) => {
    const said = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
    await setPools(gm, [{ id: "party", value: 6 }]);
    // the chase opens its window; the Party sheet, opened after it, lies on top
    await chase(gm, ids, true);
    await expect(gm.locator("#sots-extras-chase")).toBeVisible();
    await open(gm);
    const start = await said();
    // the GM's own number is typed: none is suggested, and a press without one asks for it
    const own = tab(gm).locator("input:has(+ [data-do=solve])");
    await expect(own).toHaveValue("");
    await tab(gm).locator("[data-do=solve]:not([data-n])").click();
    await expect(own).toBeFocused();
    // both of the tab's awards wait for the end of the chase
    await tab(gm).locator("[data-do=solve][data-n='3']").click();
    await expect.poll(async () => (await first(gm)).held).toBe(3);
    await tab(gm).locator("[data-do=quiet][data-n='2']").click();
    await expect.poll(async () => (await first(gm)).held).toBe(7);
    expect(await tokensNow(gm)).toBe(6);
    await expect.poll(said).toBe(start + 2);
    // a new scene in the middle of it: only the six on the stack are at stake
    await newScene(gm);
    const asks = tab(gm).locator(".is-asking");
    await expect(asks).toBeVisible();
    await expect(tab(gm).locator(".is-waiting")).toBeVisible();
    await gm.screenshot({ path: `${SHOTS}/gm-chase-new-scene.png` });
    await expect(asks.locator(".is-main")).toHaveText("Discard 6");
    // it is there again when the sheet is, and counts down as a player takes some
    await closeParty(gm);
    await open(gm);
    await expect(asks).toBeVisible();
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids[0]);
    await player.locator(".sots-hero:not(.sots-foe) [data-action=tab][data-tab=general]").click();
    const take = player.locator(".sots-hero:not(.sots-foe) .sots-grow-row", { hasText: "Athletics" }).locator("[data-action=takeToken]");
    await take.click();
    await expect(asks.locator(".is-main")).toHaveText("Discard 5");
    await asks.locator(".is-main").click();
    await expect.poll(() => tokensNow(gm)).toBe(0);
    await expect(asks).toHaveCount(0);
    expect((await first(gm)).held).toBe(7);
    await chase(gm, ids, false);
    await expect.poll(async () => [await tokensNow(gm), (await first(gm)).held ?? 0]).toEqual([7, 0]);

    // the last token used answers the question, and the next one earned doesn't bring it back
    await setPools(gm, [{ id: "party", value: 1 }]);
    await newScene(gm);
    await expect(asks).toBeVisible();
    await take.click();
    await expect.poll(() => tokensNow(gm)).toBe(0);
    await expect(asks).toHaveCount(0);
    await tab(gm).locator("[data-do=solve][data-n='1']").click();
    await expect.poll(() => tokensNow(gm)).toBe(1);
    await expect(asks).toHaveCount(0);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids[0]);
  });
});

test("a pool holds what its fields say", { tag: ["@antagonist.party-pools.9", "@antagonist.party-pools.12", "@antagonist.party-pools.13"] }, async ({ gm, player }) => {
  await staged(gm, player, async () => {
    await setPools(gm, [{ id: "party", value: 9 }, { id: "a", name: "Example supplies", value: 4, max: 6 }, { id: "b", name: "Example favours", value: 2, max: 0 }]);
    await open(gm);
    const row = tab(gm).locator("[data-pool=a]");
    const field = (/** @type {string} */ name, of = row) => of.locator(`[data-pool-field=${name}]`);
    const type = async (/** @type {import("@playwright/test").Locator} */ input, /** @type {string} */ text) => {
      await input.fill(text);
      await input.press("Tab");
    };
    // nothing past the most, whichever is typed
    await type(field("value"), "9");
    await expect.poll(async () => (await other(gm)).value).toBe(6);
    await type(field("max"), "3");
    await expect.poll(async () => [(await other(gm)).value, (await other(gm)).max]).toEqual([3, 3]);
    const pips = row.locator("[data-do=spend]");
    await pips.click({ button: "right" });
    await pips.click();
    await expect.poll(async () => (await other(gm)).value).toBe(2);
    for (let i = 0; i < 3; i++) await pips.click();
    await expect.poll(async () => (await other(gm)).value).toBe(0);
    // a pool without a most says so, and at none left can still be given one back
    await expect(field("max", tab(gm).locator("[data-pool=b]"))).toHaveValue("");
    const free = tab(gm).locator("[data-pool=b] [data-do=spend]");
    await free.click();
    await free.click();
    await expect(free).toHaveText("0");
    await free.click({ button: "right" });
    await expect.poll(async () => (await poolsNow(gm)).pools[2].value).toBe(1);
    // an emptied field takes nothing away, a number below 0 is none
    const count = tab(gm).locator(".sots-pools-pile [data-pool-field=value]");
    await type(count, "");
    await expect(count).toHaveValue("9");
    expect(await tokensNow(gm)).toBe(9);
    await type(count, "200");
    await expect.poll(() => tokensNow(gm)).toBe(200);
    expect((await tab(gm).locator(".sots-pools-pile .sots-tower").boundingBox())?.height).toBeLessThan(200);
    // the chosen heroes say that they are chosen, and what a press does; with none, nothing can be added
    const heroes = tab(gm).locator("[data-action=idleHero]");
    await expect(heroes.first()).toHaveAttribute("data-tooltip", /./u);
    for (const i of [0, 1]) await heroes.nth(i).click();
    await expect(tab(gm).locator("[data-do=quiet]:enabled")).toHaveCount(0);
    await expect(heroes.first()).toHaveAttribute("aria-pressed", "false");
  });
});

test("a full tab stays on the smallest screen, and a new pool is ready to name", { tag: ["@antagonist.party-pools.18", "@antagonist.party-pools.19"] }, async ({ gm, player }) => {
  await staged(gm, player, async () => {
    await gm.setViewportSize({ width: 1366, height: 768 });
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: i === 3 ? "Example stores of lamp oil, rope and biscuit for a long winter at sea" : `Example pool ${i}`, value: i === 5 ? 40 : 2, max: i === 5 ? 40 : 3 }));
    await setPools(gm, [{ id: "party", value: 60 }, ...many]);
    await newScene(gm);
    await open(gm);
    await expect(tab(gm).locator(".is-asking")).toBeVisible();
    const sheet = gm.locator(".sots-party");
    const inside = async () => {
      const b = await sheet.boundingBox();
      return b ? b.y >= 0 && b.y + b.height <= 768 : false;
    };
    await expect.poll(inside).toBe(true);
    expect(await tab(gm).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await gm.screenshot({ path: `${SHOTS}/gm-full-small.png` });
    await tab(gm).locator(".sots-party-more").click();
    const name = tab(gm).locator("[data-pool]").nth(12).locator("[data-pool-field=name]");
    await expect(name).toBeFocused();
    await expect(name).toBeInViewport({ ratio: 0.99 });
    await gm.screenshot({ path: `${SHOTS}/gm-new-pool.png` });
    // half a name stays while tokens move
    await name.fill("Example ha");
    await setPools(gm, (await poolsNow(gm)).pools.map((p, i) => (i ? p : { ...p, value: 59 })));
    await expect(tab(gm).locator(".sots-pools-pile .sots-tower")).toContainText("59");
    await expect(name).toHaveValue("Example ha");
    await expect(name).toBeFocused();
    await name.pressSequentially("lf");
    await name.press("Tab");
    await expect.poll(async () => (await poolsNow(gm)).pools[13].name).toBe("Example half");
    expect(await tokensNow(gm)).toBe(59);
    // with no other pool, a player sees no heading over nothing
    await setPools(gm, [{ id: "party", value: 60 }]);
    await open(player);
    await expect(tab(player).locator("table")).toHaveCount(0);
  });
});

test("two at once, two Parties, and an Undo pressed late", async ({ gm, player }) => {
  await staged(gm, player, async (ids) => {
    // the last token goes to one hero alone
    await setPools(gm, [{ id: "party", value: 1 }]);
    await player.waitForFunction((id) => /** @type {any} */ (globalThis).game.actors.get(id), ids[1]);
    await player.evaluate(async (all) => {
      const { takeToken } = await import(new URL("/modules/sots-extras/scripts/rules/refresh.mjs", location.href).href);
      await Promise.all(all.map((id) => takeToken(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"), false)));
    }, ids);
    const points = () => gm.evaluate((all) => all.reduce((sum, id) => sum + /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, 0), ids);
    await expect.poll(points).toBe(3);
    await gm.waitForTimeout(500);
    expect([await points(), await tokensNow(gm)]).toEqual([3, 0]);

    // an award undone after some of it was used leaves the stack as before it
    await open(gm);
    const last = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1)?.id);
    const before = await last();
    await tab(gm).locator("[data-do=solve][data-n='3']").click();
    await expect.poll(() => tokensNow(gm)).toBe(3);
    // the award's card comes after its tokens
    await expect.poll(last).not.toBe(before);
    const card = await last();
    await tab(gm).locator("[data-do=step][data-step='-1']").click();
    await expect.poll(() => tokensNow(gm)).toBe(2);
    await gm.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    await gm.locator(`#sidebar .chat-message[data-message-id="${card}"]`).getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => tokensNow(gm)).toBe(0);

    // the Party that plays has the tab, and the stack follows it
    const [mine, theirs] = await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      const b = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "party", flags: { "sots-extras": { pools: [{ id: "party", name: "", value: 5, max: 0 }] } } });
      const a = g.settings.get("sots-extras", "party");
      await g.settings.set("sots-extras", "party", b.id);
      return [a, b.id];
    }, NAME);
    const top = gm.locator("#sots-extras-refresh .is-party .sots-tower i").last();
    await expect(top).toHaveText("5");
    await expect(tab(gm)).toHaveCount(0);
    await expect(gm.locator(".sots-party .sots-party-page.active")).toBeVisible();
    await gm.locator("#sots-extras-refresh button").click();
    await expect(tab(gm)).toHaveCount(1);
    await gm.evaluate(async ([a, b]) => {
      const g = /** @type {any} */ (game);
      await g.actors.get(b).delete();
      await g.settings.set("sots-extras", "party", a);
    }, [mine, theirs]);
    await expect(top).toHaveText("0");
  });
});
