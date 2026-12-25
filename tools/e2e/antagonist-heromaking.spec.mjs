/**
 * What the antagonist found in Making a hero: where the points come from and
 * go, what stands in the way of being done, what the boxes keep of odd input,
 * two people at one hero, and the window on the smallest screen. Made-up
 * numbers and names; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { openWalk, stepRows } from "./walk.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras antagonist making";
const STEPS = ["investigative", "allegiances", "general", "tracks", "thresholds", "sorcery", "heroName"];
const RULES = {
  buildPlayers: 3, buildBonus: 1, buildAllies: 2, buildEnemies: 1, buildGeneral: 9, buildTopTimes: 3, buildTracks: 12, buildTrackMin: 2, buildSpheres: 1, investigativeCap: 4, languageBorn: 6, languageRanks: 2,
  thresholdRank: 7, thresholdHigh: 6, thresholdLow: 5,
  tables: { heroSteps: stepRows(...STEPS), buildPoints: [{ players: "3", points: 6 }, { players: "5", points: 3 }], languages: [{ name: "Old hymns", ranks: 2, ability: "Forgotten Lore" }] },
};
const stepOf = (/** @type {string} */ check) => STEPS.indexOf(check) + 1;

/** @type {any} the rules, and the actors there were before */
let was = null;

test.beforeEach(async ({ gm }) => {
  was = await gm.evaluate(async (rules) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    const before = { rules: g.settings.get("sots-extras", "rules"), actors: g.actors.map((/** @type {any} */ a) => a.id) };
    await g.settings.set("sots-extras", "rules", rules);
    return before;
  }, RULES);
});

test.afterEach(async ({ gm, player }) => {
  for (const page of [gm, player]) {
    await page.evaluate(async () => {
      for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    });
  }
  await gm.evaluate(async ({ rules, actors }) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => !actors.includes(x.id))) {
      await /** @type {any} */ (foundry).utils.fromUuidSync(a.getFlag("sots-extras", "journal") ?? "")?.delete();
      await a.delete();
    }
    await g.settings.set("sots-extras", "rules", rules);
  }, was);
});

/** A hero anyone may change, once its abilities are on it. */
const hero = (/** @type {Page} */ gm, /** @type {Record<string, number>} */ ranks = {}, sheet = {}) => gm.evaluate(async ([name, has, flags]) => {
  const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 3 }, flags: { "sots-extras": { sheet: flags } } });
  for (let i = 0; i < 100 && pc.items.size < 35; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  await pc.updateEmbeddedDocuments("Item", Object.entries(has).map(([k, n]) => ({ "_id": pc.items.getName(k).id, "system.rating": n, "system.pool": n })));
  return String(pc.id);
}, /** @type {const} */ ([NAME, ranks, sheet]));

const rank = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {Record<string, number>} */ ranks) => gm.evaluate(async ([a, all]) => {
  const pc = /** @type {any} */ (game).actors.get(a);
  await pc.updateEmbeddedDocuments("Item", Object.entries(all).map(([k, n]) => ({ "_id": pc.items.getName(k).id, "system.rating": n, "system.pool": n })));
}, /** @type {const} */ ([id, ranks]));

const rating = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {string} */ name) => gm.evaluate(([a, n]) => Number(/** @type {any} */ (game).actors.get(a).items.getName(n).system.rating), /** @type {const} */ ([id, name]));

/** The window on a hero, with no sheet open, and the ways about it. */
async function making(/** @type {Page} */ page, /** @type {string} */ id) {
  await page.waitForFunction((a) => /** @type {any} */ (game).actors.get(a)?.items.size >= 35, id);
  const { walk } = await openWalk(page);
  await expect(walk).toBeVisible();
  if (await walk.locator("[name=who]").count()) {
    await walk.locator("[name=who]").selectOption(id);
    await walk.locator("[data-action=pickWho]").click();
  }
  const here = walk.locator("tr.is-here");
  await expect(here).toHaveCount(1);
  return {
    walk,
    here,
    to: async (/** @type {string} */ check) => {
      const n = String(stepOf(check));
      if (await here.getAttribute("data-step") !== n) await walk.locator(`tr[data-step="${n}"] .sots-walk-line`).click();
      await expect(here).toHaveAttribute("data-step", n);
    },
    state: (/** @type {string} */ check, /** @type {string} */ says) => expect(walk.locator(`tr[data-step="${stepOf(check)}"] .sots-walk-mark [data-state]`)).toHaveAttribute("data-state", says),
    box: (/** @type {string} */ name) => here.locator("label", { has: page.locator("span", { hasText: new RegExp(`^${name}$`, "u") }) }).locator("input[type=number]"),
  };
}

test("the points say where one more comes from, go to a third Ally too, and follow the number of players at once", { tag: ["@antagonist.heromaking.1", "@antagonist.heromaking.2", "@antagonist.heromaking.12"] }, async ({ gm }) => {
  const side = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ to) => ({ id, name, side: to, rating: 1, pool: 1 });
  const id = await hero(gm, { Charm: 5, Skulduggery: 1 }, { allegiances: [side("a", "Made-up lamps", "for"), side("b", "Made-up wicks", "for"), side("c", "Made-up moths", "against")] });
  const { here, to, state } = await making(gm, id);
  await to("investigative");
  const points = here.locator("[data-line=investigative]");
  await expect(points).toContainText("6 / 7");
  await expect(points).toContainText("for 3 players and 1 for keeping to one Profession");
  await rank(gm, id, { Vigilance: 1 });
  await expect(points).toContainText("7 / 6");
  await expect(points).not.toContainText("one Profession");
  await rank(gm, id, { Vigilance: 0 });

  // the point left goes to an Ally the hero does not have yet
  await to("allegiances");
  await expect(here.locator('[name="allegiance.new.against"]')).toHaveCount(0);
  await here.locator('[name="allegiance.new.for"]').selectOption({ label: "Custom" });
  await here.locator('[name="allegiance.new.for.own"]').fill("Made-up ladders");
  await gm.keyboard.press("Tab");
  await expect(here.locator("[data-line=allies]")).toContainText("3 / 3");
  await expect(here.locator('[name="allegiance.new.for"]')).toHaveCount(0);
  for (const check of ["investigative", "allegiances"]) await state(check, "done");
  // one more is over, on the step whose points it takes
  await here.locator('[name$=".rating"]').first().fill("2");
  await gm.keyboard.press("Tab");
  await state("investigative", "over");
  await state("allegiances", "done");

  await to("investigative");
  await expect(points).toContainText("6 / 5");
  await gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), buildPlayers: 5 });
  });
  await expect(points).toContainText("6 / 2 Investigative for 5 players");
});

test("what is missing is named with how it stands, and a second Done finishes with points left", { tag: ["@antagonist.heromaking.3", "@antagonist.heromaking.8"] }, async ({ gm }) => {
  const id = await hero(gm, { Charm: 5 });
  const { walk, to, state } = await making(gm, id);
  await state("thresholds", "fill");
  await to("heroName");
  await walk.locator("[data-action=endWalk]").click();
  const missing = walk.locator(".sots-walk-missing");
  await expect(missing).toContainText("press Done again");
  await expect(missing.locator(`[data-to="${stepOf("thresholds")}"]`)).toContainText("to fill in");
  await expect(missing.locator(`[data-to="${stepOf("investigative")}"]`)).toContainText("2 left");
  // the ranks bring the Thresholds
  await rank(gm, id, { Health: 8, Morale: 4 });
  await state("thresholds", "done");
  await expect(missing.locator(`[data-to="${stepOf("thresholds")}"]`)).toHaveCount(0);
  await walk.locator("[data-action=endWalk]").click();
  await expect(walk).toHaveCount(0);
  expect(await rating(gm, id, "Charm")).toBe(5);
});

test("Sorcery without Corruption is marked, and Spheres left behind can be taken off", { tag: ["@antagonist.heromaking.6", "@antagonist.heromaking.7"] }, async ({ gm }) => {
  const id = await hero(gm, { Sorcery: 3, Athletics: 3, Sway: 3 });
  const { here, to, state } = await making(gm, id);
  await to("sorcery");
  await state("sorcery", "unmet");
  await expect(here).toContainText("Sorcery takes at least 1 rank of Corruption");
  await rank(gm, id, { Corruption: 1 });
  await state("sorcery", "left");
  await expect(here).not.toContainText("Sorcery takes at least");
  await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).setFlag("sots-extras", "sheet", { spheres: ["Made-up fog", "Made-up soot"].map((name, i) => ({ id: `s${i}`, name })) }), id);
  await rank(gm, id, { Corruption: 0, Sorcery: 0 });
  await state("sorcery", "over");
  await expect(here.locator("[data-line=spheres]")).toContainText("2 / 0");
  for (const left of [1, 0]) {
    await here.locator('select[name^="sphere."]').first().selectOption({ label: "—" });
    await expect(here.locator('select[name^="sphere."]')).toHaveCount(left);
  }
  await state("sorcery", "done");
});

test("a box shows what was kept of odd input, and a warning says why in the window itself", { tag: ["@antagonist.heromaking.10", "@antagonist.heromaking.14", "@antagonist.heromaking.15", "@antagonist.heromaking.17"] }, async ({ gm }) => {
  const id = await hero(gm, {}, { languages: [{ id: "l", name: "Old hymns" }] });
  const { walk, here, to, state, box } = await making(gm, id);
  await to("investigative");
  await expect(walk.locator("[data-action=resetStep]")).toHaveAttribute("data-tooltip", /template/u);
  // the language's reason stands in full, and its mark is not cut off
  await state("investigative", "unmet");
  await expect(here.getByText("Takes 2 ranks in Forgotten Lore; this hero has 0")).toBeVisible();
  const [mark, room] = await walk.locator(`tr[data-step="${stepOf("investigative")}"] [data-state]`).evaluate((el) => [el.getBoundingClientRect().right, /** @type {HTMLElement} */ (el.closest(".sots-walk-steps")).getBoundingClientRect().right]);
  expect(mark).toBeLessThanOrEqual(room);

  const type = async (/** @type {string} */ name, /** @type {string} */ n) => {
    await box(name).fill(n);
    await gm.keyboard.press("Tab");
  };
  await type("Charm", "5");
  await expect(here.locator(".sots-over")).toHaveText("over 4, ask the GM");
  expect(await rating(gm, id, "Charm")).toBe(5);
  for (const [name, n, kept] of /** @type {const} */ ([["Command", "-2", "0"], ["Command", "1.5", "1"], ["Charm", "", "0"]])) {
    await type(name, n);
    await expect(box(name)).toHaveValue(kept);
    await expect.poll(() => rating(gm, id, name)).toBe(Number(kept));
  }
  await expect(here.locator(".sots-over")).toHaveCount(0);

  await to("heroName");
  const name = here.locator("input[name=name]");
  await name.fill("");
  await gm.keyboard.press("Tab");
  await expect(name).toHaveValue(NAME);
});

test("a player types in one box while the GM changes another, and all of it stands", { tag: ["@antagonist.heromaking.13"] }, async ({ gm, player }) => {
  const id = await hero(gm, {}, { languages: [{ id: "l", name: "Made-up cant" }] });
  const { here, to, box } = await making(player, id);
  await to("investigative");
  await box("Command").click();
  await box("Command").fill("2");
  await rank(gm, id, { Charm: 3 });
  await expect(box("Charm")).toHaveValue("3");
  await expect(box("Command")).toHaveValue("2");
  await expect(box("Command")).toBeFocused();
  await player.keyboard.press("Tab");
  await expect.poll(() => rating(gm, id, "Command")).toBe(2);
  // the next box is the one the focus went to
  await player.keyboard.type("1");
  await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).setFlag("sots-extras", "sheet", { languages: [] }), id);
  await expect(here.locator('[name="language.l"]')).toHaveCount(0);
  await player.keyboard.press("Tab");
  await expect(here.locator("[data-line=investigative]")).toContainText("6 / 7");
  expect([await rating(gm, id, "Charm"), await rating(gm, id, "Command")]).toEqual([3, 2]);
});

test("on the smallest screen the longest step scrolls between its buttons, and keeps its place", { tag: ["@antagonist.heromaking.16"] }, async ({ gm }) => {
  const size = gm.viewportSize();
  try {
    await gm.setViewportSize({ width: 1366, height: 768 });
    const id = await hero(gm, {}, { languages: ["one", "two", "three", "four", "five"].map((n) => ({ id: n, name: `Made-up ${n}` })) });
    const { walk, here, to } = await making(gm, id);
    await to("investigative");
    await expect(here.locator('select[name^="language."]')).toHaveCount(6);
    const inside = async () => {
      const b = await walk.boundingBox();
      expect(Number(b?.y)).toBeGreaterThanOrEqual(0);
      expect(Number(b?.y) + Number(b?.height)).toBeLessThanOrEqual(768);
      await expect(walk.locator(".sots-walk-nav")).toBeInViewport({ ratio: 1 });
      await expect(walk.locator("[data-action=resetStep]")).toBeInViewport({ ratio: 1 });
    };
    await inside();
    const last = walk.locator(`tr[data-step="${STEPS.length}"] .sots-walk-line`);
    await last.focus();
    await expect(last).toBeInViewport({ ratio: 1 });
    await inside();
    // a change low in the list leaves it where it was scrolled to
    const steps = walk.locator(".sots-walk-steps");
    const at = await steps.evaluate((el) => el.scrollTop);
    expect(at).toBeGreaterThan(0);
    await here.locator('select[name="language.new"]').selectOption({ label: "Old hymns" });
    await expect(here.locator('select[name="language.new"]')).toHaveCount(0);
    await expect.poll(() => steps.evaluate((el) => el.scrollTop)).toBeGreaterThanOrEqual(at - 1);
  } finally {
    if (size) await gm.setViewportSize(size);
  }
});

test("a new hero has no name of its own yet, and one deleted meanwhile leaves the window asking for another", { tag: ["@antagonist.heromaking.17", "@antagonist.heromaking.19"] }, async ({ gm }) => {
  const { walk } = await openWalk(gm);
  await walk.locator("[name=who]").selectOption("new");
  await walk.locator("[data-action=pickWho]").click();
  await expect(walk.locator("tr.is-here")).toHaveAttribute("data-step", "0");
  await expect(walk.locator(`tr[data-step="${stepOf("heroName")}"] [data-state]`)).toHaveAttribute("data-state", "empty");
  await expect.poll(() => gm.evaluate((had) => /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.type === "pc" && !had.includes(a.id))?.items.size ?? 0, was.actors)).toBeGreaterThan(30);
  await walk.locator("[aria-label=Next]").click();
  await gm.evaluate((had) => /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.type === "pc" && !had.includes(a.id)).delete(), was.actors);
  await expect(walk.locator("[name=who]")).toBeVisible();
  await expect(walk.locator("tr[data-step]")).toHaveCount(0);
});
