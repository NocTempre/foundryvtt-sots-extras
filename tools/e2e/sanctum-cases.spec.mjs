/**
 * What the antagonist thought would break where a party holds several
 * sanctums, and what of a disease that its test only holds reads wrongly.
 * Every name and number is made up.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

const NAME = "sots-extras sanctum cases";
const RULES = { sanctumAdventure: 1, sanctumLife: 1, sanctumWealth: 6, sanctumGeneral: 1, sanctumGeneralMost: 4, sanctumRank: 3, sanctumRankMost: 2, sanctumRaise: 1, sanctumMost: 1 };
const athletics = (/** @type {string} */ id, /** @type {string} */ at, /** @type {number} */ ranks, /** @type {number} */ pool) => ({ id, key: "athletics", name: "Athletics", kind: "general", ranks, pool, paid: ranks, at });
const TWO = { points: 4, sites: [{ id: "cistern", name: "The Dry Cistern" }, { id: "loft", name: "The Lamp Loft" }], abilities: [athletics("a1", "cistern", 3, 1), athletics("a2", "loft", 2, 0)] };

/** @typedef {{flag: Record<string, any>, body: (at: {tab: import("@playwright/test").Locator, dialog: import("@playwright/test").Locator, held: () => Promise<any>}) => Promise<void>}} Case */

/**
 * Runs with a party of one poor hero who holds what the case says.
 * @param {import("@playwright/test").Page} gm
 * @param {Case} how
 */
async function holding(gm, { flag, body }) {
  const was = await gm.evaluate(() => Object.fromEntries(["rules", "sanctum"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])));
  /** @type {(() => Promise<void>)|undefined} */
  let leave;
  const hero = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" })).id, NAME);
  try {
    await gm.evaluate(async (rules) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.settings.set("sots-extras", "sanctum", true);
    }, RULES);
    leave = await asParty(gm, [hero]);
    await gm.evaluate(async (stored) => {
      const g = /** @type {any} */ (game);
      const party = g.actors.get(g.settings.get("sots-extras", "party"));
      await party.setFlag("sots-extras", "sanctum", stored);
      await party.sheet.render({ force: true });
    }, flag);
    await gm.locator('.sots-party [data-action=tab][data-tab="sanctum"]').click();
    const held = () => gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "sanctum");
    });
    await body({ tab: gm.locator(".sots-party .sots-party-sanctum"), dialog: gm.locator(".sots-roll-dialog"), held });
  } finally {
    await gm.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (/sots-(?:party|roll-dialog)/u.test(app.element?.className ?? "")) await app.close();
    });
    await leave?.();
    await gm.evaluate(async ([set, id]) => {
      const g = /** @type {any} */ (game);
      for (const [k, v] of Object.entries(set)) await g.settings.set("sots-extras", k, v);
      await g.actors.get(id)?.delete();
    }, /** @type {const} */ ([was, hero]));
  }
}

test("a sanctum gone while its board is open takes no other along", { tag: ["@antagonist.sanctums.3"] }, async ({ gm }) => {
  await holding(gm, { flag: TWO, body: async ({ tab, dialog, held }) => {
    await tab.locator("[data-action=openSanctum]", { hasText: "The Lamp Loft" }).click();
    await tab.locator("[data-action=moveSanctum]").click();
    await dialog.locator("[name=name]").fill("The Net Shed");
    await gm.evaluate(async (left) => {
      const g = /** @type {any} */ (game);
      await g.actors.get(g.settings.get("sots-extras", "party")).setFlag("sots-extras", "sanctum", left);
    }, { ...TWO, sites: [TWO.sites[0]], abilities: [TWO.abilities[0]] });
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    // the GM's client makes its changes one after the other: this one comes after the claim
    await tab.locator(".sots-hall-points [data-action=stepSanctum]").click({ button: "right" });
    await expect.poll(async () => (await held()).points).toBe(5);
    expect((await held()).sites.map((/** @type {any} */ s) => s.name)).toEqual(["The Dry Cistern"]);
    expect((await held()).abilities).toHaveLength(1);
  } });
});

test("the only sanctum can be given up, and the points it gives back are seen", { tag: ["@antagonist.sanctums.12"] }, async ({ gm }) => {
  await holding(gm, { flag: { ...TWO, sites: [TWO.sites[0]], abilities: [TWO.abilities[0]] }, body: async ({ tab, dialog, held }) => {
    await tab.locator("[data-action=giveUpSanctum]").click();
    await dialog.locator("button[data-action=yes]").click();
    await expect.poll(async () => (await held()).sites).toEqual([]);
    expect((await held()).points).toBe(7);
    await expect(tab.locator("[data-action=claimSanctum]")).toBeVisible();
    await expect(tab).toContainText("Sanctum points: 7");
  } });
});

test("before the GM passes the rule on points that come back, the board says so", { tag: ["@antagonist.sanctums.13"] }, async ({ gm }) => {
  await holding(gm, { flag: TWO, body: async ({ tab, dialog, held }) => {
    await tab.locator("[data-action=giveUpSanctum]").click();
    await expect(dialog).toContainText("The Dry Cistern goes");
    await expect(dialog).toContainText("The GM may go past this.");
    await dialog.locator("button[data-action=no]").click();
    await expect(dialog).toHaveCount(0);
    // a second or third one is claimed with nothing taken out, poor as they are
    await tab.locator("[data-action=moveSanctum]").click();
    await dialog.locator("[name=name]").fill("The Net Shed");
    await dialog.locator("[name=open][value=keep]").check();
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await held()).sites.length).toBe(3);
    expect((await held()).points).toBe(4);
  } });
});

test("taking a person out says how points do come back", { tag: ["@antagonist.sanctums.14"] }, async ({ gm }) => {
  const charm = { id: "c1", key: "charm", name: "Charm", kind: "investigative", pool: 1, at: "cistern", places: [{ id: "p1", name: "Old Marrow", person: true, paid: 3 }] };
  await holding(gm, { flag: { ...TWO, abilities: [charm] }, body: async ({ tab, dialog, held }) => {
    await tab.locator("[data-action=dropPlace]").click();
    await expect(dialog).toContainText("Its points are lost.");
    await expect(dialog).toContainText("give the sanctum up or claim a new one");
    await dialog.locator("button[data-action=yes]").click();
    await expect.poll(async () => (await held()).abilities).toEqual([]);
    expect((await held()).points).toBe(4);
  } });
});

test("a full sanctum leaves the buttons of a new one's board on the smallest screen", { tag: ["@antagonist.sanctums.20"] }, async ({ gm }, info) => {
  const full = ["charm", "command", "corruption", "leechcraft", "nobility", "prophecy", "scurrilous", "wilderness"].map((key) => ({ id: `e-${key}`, key, name: `Made-up ${key}`, kind: "investigative", pool: 5, at: "cistern", places: Array.from({ length: 5 }, (_, i) => ({ id: `${key}${i}`, name: i ? `room ${i}` : "the long gallery over the old water stairs behind the kitchens", person: false, paid: 3 })) }));
  await gm.setViewportSize({ width: 1366, height: 768 });
  try {
    await holding(gm, { flag: { ...TWO, abilities: [...full, TWO.abilities[0]] }, body: async ({ tab, dialog }) => {
      await tab.locator("[data-action=moveSanctum]").click();
      await dialog.locator("[name=open][value=keep]").check();
      await gm.screenshot({ path: info.outputPath("full.png") });
      const box = await dialog.locator("button[data-action=ok]").boundingBox();
      expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(768);
      // the last row is reached without the mouse
      await dialog.locator(".sots-out input").last().focus();
      await gm.keyboard.press("ArrowUp");
      await expect(dialog.locator(".sots-hall-cost")).toContainText("come back: 1.");
      await expect(dialog.locator(".sots-out input").last()).toBeInViewport();
    } });
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
  }
});

test("an adventure's end gives the party its points once, and refills every sanctum", async ({ gm }) => {
  await holding(gm, { flag: TWO, body: async ({ held }) => {
    await gm.evaluate(async () => {
      const { gain, givePoints, renewHall } = await import(new URL("/modules/sots-extras/scripts/rules/sanctum.mjs", location.href).href);
      await givePoints(gain().n);
      await renewHall();
    });
    await expect.poll(async () => (await held()).points).toBe(5);
    expect((await held()).abilities.map((/** @type {any} */ e) => e.pool)).toEqual([3, 2]);
  } });
});

test("a disease its test only holds says for how long", { tag: ["@antagonist.sanctums.8"] }, async ({ gm, player }) => {
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const hero = await gm.evaluate(async ([name, owner]) => {
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
    await actor.createEmbeddedDocuments("Item", [{ name: "The wheezes", type: "equipment", flags: { "sots-extras": { stage: 1 } }, system: { categoryId: "disease", fields: { difficulty: 5, resist: "Health", holds: true, stage1: "You squeak.", stage2: "You whistle." } } }]);
    return actor.id;
  }, /** @type {const} */ ([NAME, user]));
  try {
    await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id)?.items.getName("The wheezes"), hero);
    await player.evaluate(async (id) => {
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render(true);
      s.changeTab("inventory", "primary");
    }, hero);
    await expect(player.locator(".sots-hero .sots-ail")).toContainText("until the next test");
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id)?.delete(), hero);
  }
});
