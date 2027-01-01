/**
 * Making a hero, walked on a player's seat: the steps beside the sheet with
 * their arrows, each step's boxes marked on the sheet, what is picked here
 * written there and what is typed there shown here, the counts of every step,
 * the fixed values filled in, and a ready-made hero copied whole and undone.
 * Made-up rows and heroes; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras walk check";
const READY = "sots-extras walk ready";
const SCENE = "sots-extras walk scene";
const SHOTS = "aia-tmp/shots/hero-walk";
const STEPS = ["profession", "character", "investigative", "allegiances", "general", "tracks", "thresholds", "sorcery", "gear", "grit", "start", "heroName"];
const RULES = {
  buildPlayers: 3, buildGeneral: 6, buildTopTimes: 3, buildTracks: 12, buildTrackMin: 2, buildBonus: 1, buildAllies: 2, buildEnemies: 1, buildDrives: 2, buildGear: 2, buildGrit: 2, buildWealth: 1, buildRepute: 0, buildSpheres: 1, languageBorn: 1, languageRanks: 2,
  thresholdRank: 7, thresholdHigh: 6, thresholdLow: 5,
  tables: {
    buildPoints: [{ players: "3", points: 4 }],
    heroBoxes: Array.from({ length: 21 }, (_, i) => ({ text: `Made-up words for part ${i + 1}.` })),
    languages: [{ name: "Example cant", text: "Made-up words for a cant." }, { name: "Old hymns", ranks: 2, ability: "Forgotten Lore", ally: "Lamp Wardens" }],
    sorcerySources: [{ name: "A made-up well" }],
    heroSteps: STEPS.flatMap((check, i) => [{ step: `${i + 1}.`, text: `Made-up words for the ${i + 1}. step (${check}), long enough to run past the end of one line.`, check }, ...(i ? [] : [{ step: "a.", text: "A made-up line under the first." }])]),
    heroTemplates: [{ name: "Lamplighter", told: "Keeps the wicks trimmed.", tracks: "Health 8, Morale 4", allies: "Ally: Lamp Wardens 2, Enemy: Moths 1", abilities: "Social Abilities: Charm 2\nGeneral Abilities: Athletics 4" }],
  },
};

test("a hero is made a step at a time beside its sheet", { tag: ["@core.11.3", "@core.11.9", "@core.11.15", "@core.27.1", "@core.102.10"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const fonts = await player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "fonts"));
  const was = await gm.evaluate(() => ({ rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), scene: /** @type {any} */ (game).scenes.active?.id ?? "" }));
  const made = await gm.evaluate(async ([name, ready, scene, owner, rules]) => {
    const g = /** @type {any} */ (game);
    const { Actor, Item, Scene } = /** @type {any} */ (foundry).documents;
    await g.settings.set("sots-extras", "rules", rules);
    const s = await Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false });
    await s.activate();
    const full = async (/** @type {any} */ data) => {
      const a = await Actor.create({ type: "pc", ...data });
      for (let i = 0; i < 100 && a.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      return a;
    };
    const hero = await full({ name, ownership: { default: 0, [String(owner)]: 3 } });
    const pre = await full({ name: ready, ownership: { default: 2 }, flags: { "sots-extras": { import: { id: "check.hero", book: "check" }, sheet: { adjectives: "Bright, brisk", best: [{ id: "a", text: "Dry matches", mark: true }], allegiances: [{ id: "b", name: "Lamp Wardens", side: "for", rating: 2, pool: 0, unranked: 1 }] } } } });
    await pre.items.getName("Charm").update({ "system.rating": 3, "system.pool": 1 });
    await pre.createEmbeddedDocuments("Item", [{ type: "equipment", name: "A brass lamp", system: { categoryId: "general" } }]);
    const items = await Item.createDocuments([
      { name: `${name} trade`, type: "sots-extras.origin", ownership: { default: 2 }, system: { kind: "profession", abilities: ["charm"] } },
      { name: `${name} sphere`, type: "equipment", ownership: { default: 2 }, system: { categoryId: "sphere", fields: { morale: true } } },
    ]);
    return { hero: hero.id, ready: pre.id, items: ["trade", "sphere"].map((x) => items.find((/** @type {any} */ i) => i.name === `${name} ${x}`).id) };
  }, /** @type {const} */ ([NAME, READY, SCENE, user, RULES]));
  const of = (/** @type {string} */ id) => gm.evaluate((a) => {
    const { name, system, items, flags } = /** @type {any} */ (game).actors.get(a).toObject();
    const sheet = flags["sots-extras"]?.sheet ?? {};
    return {
      name,
      stats: Object.fromEntries(["hitThreshold", "moraleThreshold", "grit"].map((k) => [k, Number(system.stats[k] ?? 0)])),
      wealth: Number(sheet.wealth ?? 0),
      adjectives: sheet.adjectives ?? "",
      sides: (sheet.allegiances ?? []).map((/** @type {any} */ x) => [x.name, x.side, x.rating, x.pool]),
      spheres: (sheet.spheres ?? []).map((/** @type {any} */ x) => [x.name, x.health, x.morale]),
      languages: (sheet.languages ?? []).map((/** @type {any} */ x) => x.name),
      learned: sheet.learned ?? "",
      best: (sheet.best ?? []).map((/** @type {any} */ x) => [x.text, x.mark]),
      ranks: Object.fromEntries(items.filter((/** @type {any} */ i) => i.type.endsWith("Ability") && i.system.rating > 0).map((/** @type {any} */ i) => [i.name, [i.system.rating, i.system.pool]])),
      trade: items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1)?.name,
      origin: items.find((/** @type {any} */ i) => i.type === "sots-extras.origin")?.name ?? "",
      gear: items.filter((/** @type {any} */ i) => i.type === "equipment").map((/** @type {any} */ i) => i.name),
    };
  }, id);
  const rank = (/** @type {Record<string, number>} */ ranks) => gm.evaluate(async ([a, all]) => {
    const hero = /** @type {any} */ (game).actors.get(a);
    await hero.updateEmbeddedDocuments("Item", Object.entries(all).map(([n, r]) => ({ "_id": hero.items.getName(n).id, "system.rating": r, "system.pool": r })));
  }, /** @type {const} */ ([made.hero, ranks]));
  const walk = player.locator("#sots-extras-reference-heroSteps");
  const here = walk.locator("tr.is-here");
  const mark = (/** @type {number} */ n) => walk.locator(`tr[data-step="${n}"] .sots-walk-mark [data-state]`);
  // whatever the open step names, and says nothing of on hover
  const bare = () => here.locator(".sots-walk-in").evaluateAll((all) => all.flatMap((el) => [...el.querySelectorAll(".sots-walk-pick > span, .sots-walk-pick select, select:not([name=start]) option, .sots-walk-fields :is(h4, label), .sots-build-line, .sots-walk-gives li")]).filter((el) => !el.getAttribute("data-tooltip-html")).map((el) => el.outerHTML.slice(0, 120)));
  const state = (/** @type {number} */ n, /** @type {string} */ says) => expect(mark(n)).toHaveAttribute("data-state", says);
  const to = async (/** @type {number} */ n) => {
    if (await here.getAttribute("data-step") !== String(n)) await walk.locator(`tr[data-step="${n}"] .sots-walk-line`).click();
    await expect(here).toHaveAttribute("data-step", String(n));
  };
  try {
    await expect.poll(() => player.evaluate((name) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return Boolean(c.ready && !c.loading && c.scene?.name === name);
    }, SCENE), { timeout: 30_000 }).toBe(true);
    await player.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 130, top: 80, width: 900, height: 800 } }), made.hero);
    // Foundry's own window for a player with no character
    await player.evaluate(() => {
      for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app instanceof /** @type {any} */ (foundry).applications.sheets.UserConfig) void app.close({ animate: false });
    });
    const sheet = player.locator(".sots-hero").first();
    // the counts and the templates live in the walk alone
    await expect(sheet.locator("[data-line]")).toHaveCount(0);
    const group = player.locator('#scene-controls [data-control="sotsReferences"]');
    if (await group.getAttribute("aria-pressed") !== "true") await group.click();
    const tool = player.locator('#scene-controls-tools [data-tool="topic-making-a-hero"]');
    await tool.click();

    // a hero with nothing on the sheet starts at the ready-made ones
    await expect(here).toHaveAttribute("data-step", "0");
    // its sheet was open, so nothing was asked
    await expect(walk.locator("[name=who]")).toHaveCount(0);
    // three ways to start: a pregen and a template each open on their own list, and the one picked is told of below it
    await expect(walk.locator("[name=way]")).toHaveCount(3);
    // the Ancestry stands first, and is Human while the optional rule is off
    await expect(walk.locator("[name=ancestry]")).toBeDisabled();
    await expect(walk.locator("[name=ancestry]")).toHaveValue("");
    await expect(walk.locator("[name=way][value=on]")).toBeChecked();
    await expect(walk.locator("[name=start]")).toHaveCount(0);
    await walk.locator("[name=way][value=template]").check();
    await expect(walk.locator("[data-action=startWay]")).toBeDisabled();
    await walk.locator("[name=start]").selectOption("Lamplighter");
    await expect(walk.locator(".sots-walk-told")).toHaveText("Keeps the wicks trimmed.");
    await expect(walk.locator("[data-action=startWay]")).toBeEnabled();
    await player.screenshot({ path: `${SHOTS}/0-template.png` });
    await walk.locator("[name=way][value=pregen]").check();
    await walk.locator("[name=start]").selectOption({ label: READY });
    await expect(walk.locator(".sots-walk-told")).toContainText("Bright, brisk");
    // it stands beside the sheet, over none of it
    const [a, b] = [await sheet.boundingBox(), await walk.boundingBox()];
    expect(Number(b?.x)).toBeGreaterThanOrEqual(Number(a?.x) + Number(a?.width));
    await player.screenshot({ path: `${SHOTS}/0-ready-made.png` });

    // at the smallest screen the sheet moves over to make room, in either font
    const small = async (/** @type {string} */ font) => {
      await player.setViewportSize({ width: 1366, height: 768 });
      await player.evaluate((f) => /** @type {any} */ (game).settings.set("sots-extras", "fonts", { all: f }), font);
      await tool.dispatchEvent("click");
      await expect(walk).toHaveCount(0);
      await player.evaluate((a) => {
        const s = /** @type {any} */ (game).actors.get(a).sheet;
        s.setPosition({ left: 130, top: 4, height: 760 });
        s.bringToFront();
      }, made.hero);
      await tool.dispatchEvent("click");
      await expect(walk).toBeVisible();
      const [s, w] = [await sheet.boundingBox(), await walk.boundingBox()];
      expect(Number(w?.x)).toBeGreaterThanOrEqual(Number(s?.x) + Number(s?.width));
      expect(Number(w?.x) + Number(w?.width)).toBeLessThanOrEqual(1366);
      expect(Number(w?.y) + Number(w?.height)).toBeLessThanOrEqual(768);
      await player.screenshot({ path: `${SHOTS}/small-${font}.png` });
    };
    for (const font of ["foundry", "book"]) await small(font);
    await player.setViewportSize({ width: 1600, height: 1000 });

    // the arrow goes on; a Profession picked here stands on the sheet, one typed there stands here
    await walk.locator("[aria-label=Next]").click();
    await expect(here).toHaveAttribute("data-step", "1");
    await expect(here.locator("li")).toHaveCount(1);
    await state(1, "empty");
    await expect(sheet.locator(".sots-walk-here .sots-origin")).toHaveCount(1);
    // the sheet's own four are there from the start, each with its abilities below it; one's own come with the optional rule
    await expect(here.locator("optgroup").first().locator("option")).toHaveText(["Sentinel", "Thief", "Sorcerer", "Warrior"]);
    await expect(here.locator("option", { hasText: `${NAME} trade` })).toHaveCount(0);
    await here.locator("[name=profession]").selectOption({ label: "Thief" });
    await expect(sheet.locator(".sots-origin-item")).toContainText("Thief");
    await expect(here.locator(".sots-walk-gives li")).toHaveCount(4);
    await player.screenshot({ path: `${SHOTS}/1-printed.png` });
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "ownProfessions", true));
    await here.locator("[name=profession]").selectOption({ label: `${NAME} trade` });
    await expect(sheet.locator(".sots-origin-item")).toContainText(`${NAME} trade`);
    await state(1, "done");
    await player.screenshot({ path: `${SHOTS}/1-profession.png` });
    await here.locator("[name=profession]").selectOption({ label: "—" });
    await state(1, "empty");
    await expect.poll(async () => (await of(made.hero)).origin).toBe("");
    await sheet.locator("[data-list=profession]").fill("Baker");
    await sheet.locator("[data-list=profession]").blur();
    await expect(here.locator('[name="profession.own"]')).toHaveValue("Baker");
    await here.locator('[name="profession.own"]').fill("Candle maker");
    await here.locator('[name="profession.own"]').blur();
    await expect(sheet.locator("[data-list=profession]")).toHaveValue("Candle maker");

    // every step marks its own boxes on the sheet, on their tab
    for (const [i, check] of STEPS.entries()) {
      await to(i + 1);
      await expect(sheet.locator(".sots-walk-here").first(), check).toBeVisible();
      expect(await bare(), check).toEqual([]);
    }
    // on the last step Done names the steps to finish first, and goes to one
    await expect(walk.locator("[aria-label=Next]")).toBeDisabled();
    await walk.locator("[data-action=endWalk]").click();
    const missing = walk.locator(".sots-walk-missing [data-action=toStep]");
    await expect(missing).not.toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/12-missing.png` });
    await expect(walk.locator("[data-action=resetStep]")).toHaveCount(0);
    await missing.first().click();
    await expect(here).toHaveAttribute("data-step", "2");
    await expect(missing).toHaveCount(0);
    await expect(walk.locator("[data-action=endWalk]")).toHaveCount(0);
    await to(12);
    await walk.locator("[aria-label=Back]").click();
    await expect(here).toHaveAttribute("data-step", "11");

    await to(2);
    await state(2, "empty");
    await sheet.locator('[name$="sheet.adjectives"]').fill("Bright");
    await sheet.locator('[name$="sheet.adjectives"]').blur();
    await state(2, "left");

    // the points: left, all spent, too many, and one ability too far over the next
    await to(3);
    await rank({ Charm: 3 });
    await expect(here.locator("[data-line=investigative]")).toContainText("3 / ");
    await state(3, "left");
    // the languages a hero may have: one to begin with, two more for a rank of the ability that teaches them
    await expect(here.locator("[data-line=languages]")).toContainText("0 / 1");
    await rank({ "Forgotten Lore": 1 });
    await expect(here.locator("[data-line=languages]")).toContainText("0 / 3");
    // each choice says what it is while the mouse is on it, before it is picked
    await here.locator('[name="language.new"]').click();
    await here.locator('[name="language.new"] option', { hasText: "Example cant" }).hover();
    await expect(player.locator("#tooltip.sots-note-tip")).toHaveText("Made-up words for a cant.");
    await player.screenshot({ path: `${SHOTS}/3-choice.png` });
    await here.locator('[name="language.new"] option', { hasText: "Example cant" }).click();
    await expect.poll(async () => (await of(made.hero)).languages).toEqual(["Example cant"]);
    await here.locator('[name="language.new"]').selectOption({ label: "Custom" });
    await here.locator('[name="language.new.own"]').fill("Hill talk");
    await here.locator('[name="language.new.own"]').blur();
    await expect.poll(async () => (await of(made.hero)).languages).toEqual(["Example cant", "Hill talk"]);
    await player.screenshot({ path: `${SHOTS}/3-investigative.png` });
    // the last by hand on the sheet, which counts them too
    await sheet.locator(".sots-tabs [data-tab=abilities]").click();
    await sheet.locator("[data-action=addEntry][data-list=languages]").click();
    await sheet.locator("[data-list-name=languages] [data-entry]").nth(2).locator("input").fill("River signs");
    await sheet.locator("[data-list-name=languages] [data-entry]").nth(2).locator("input").press("Tab");
    await expect(sheet.locator(".sots-banner", { hasText: "Languages" })).toContainText("3 / 3");
    await expect(here.locator('[name="language.new"]')).toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/3-languages.png` });
    // one that takes ranks may be picked all the same, and is marked in both places until the hero has them
    await here.locator('[name^="language."]').nth(0).selectOption({ label: "Old hymns" });
    await state(3, "unmet");
    await expect(here.locator(".sots-short")).toHaveAttribute("aria-label", "Takes 2 ranks in Forgotten Lore + Lamp Wardens; this hero has 1");
    await expect(sheet.locator("[data-list-name=languages] .sots-short")).toHaveCount(1);
    await player.screenshot({ path: `${SHOTS}/3-unmet.png` });
    await gm.evaluate(async (a) => {
      const h = /** @type {any} */ (game).actors.get(a);
      await h.setFlag("sots-extras", "sheet", { allegiances: [{ id: "w", name: "The Lamp Wardens", side: "for", rating: 1, pool: 1 }] });
    }, made.hero);
    await expect(sheet.locator("[data-list-name=languages] .sots-short")).toHaveCount(0);
    await gm.evaluate(async (a) => {
      const h = /** @type {any} */ (game).actors.get(a);
      await h.setFlag("sots-extras", "sheet", { allegiances: [] });
    }, made.hero);
    await here.locator('[name^="language."]').nth(0).selectOption({ label: "Example cant" });
    await expect(here.locator(".sots-short")).toHaveCount(0);
    await rank({ "Forgotten Lore": 0 });
    await expect(sheet.locator(".sots-banner", { hasText: "Languages" }).locator(".is-over")).toHaveText("3 / 1");
    await state(3, "over");
    await sheet.locator(".sots-tabs [data-tab=abilities]").click();
    await to(5);
    await rank({ Athletics: 4 });
    await state(5, "left");
    await expect(mark(5)).toHaveText("2 left");
    await rank({ Athletics: 4, Sway: 2 });
    await state(5, "done");
    await player.screenshot({ path: `${SHOTS}/5-general.png` });
    await rank({ Athletics: 5, Sway: 1 });
    await state(5, "over");
    await rank({ Athletics: 5, Sway: 3 });
    await expect(mark(5)).toHaveText("2 over");
    await rank({ Athletics: 4, Sway: 2 });
    await to(6);
    await rank({ Health: 11, Morale: 1 });
    await state(6, "over");
    await rank({ Health: 8, Morale: 4 });
    await state(6, "done");

    // Allies and the Enemy: a line for each still to pick
    await to(4);
    await expect(here.locator(".sots-walk-pick")).toHaveCount(2);
    await here.locator('[name="allegiance.new.for"]').selectOption({ label: "Custom" });
    await here.locator('[name="allegiance.new.for.own"]').fill("Lamp Wardens");
    await here.locator('[name="allegiance.new.for.own"]').blur();
    await expect.poll(async () => (await of(made.hero)).sides).toEqual([["Lamp Wardens", "for", 1, 1]]);
    await expect(mark(4)).toHaveText("2 left");
    await here.locator('[name$=".rating"]').fill("2");
    await here.locator('[name$=".rating"]').blur();
    await expect.poll(async () => (await of(made.hero)).sides).toEqual([["Lamp Wardens", "for", 2, 2]]);
    // the Investigative points left may go to one more
    await expect(here.locator('[name="allegiance.new.for"]')).toHaveCount(1);
    // the mark outlives the sheet's own redraw
    await expect(sheet.locator(".sots-allegiances")).toHaveClass(/sots-walk-here/u);
    await player.screenshot({ path: `${SHOTS}/4-allegiances.png` });

    // the ranks have brought the Thresholds, and one typed on the sheet stays
    await expect.poll(async () => {
      const { hitThreshold, moraleThreshold } = (await of(made.hero)).stats;
      return [hitThreshold, moraleThreshold];
    }).toEqual([6, 5]);
    await to(7);
    await state(7, "done");
    const typed = sheet.locator('[name="system.stats.moraleThreshold"]');
    for (const n of ["9", "5"]) {
      await typed.fill(n);
      await typed.blur();
      await expect.poll(async () => (await of(made.hero)).stats.moraleThreshold).toBe(Number(n));
      await state(7, "done");
    }
    await player.screenshot({ path: `${SHOTS}/7-thresholds.png` });

    // what the rules fix is filled in by one press
    for (const n of [10, 11]) {
      await to(n);
      await state(n, "fill");
      await here.locator("[data-action=fillIn]").click();
      await state(n, "done");
    }
    await expect.poll(async () => {
      const { stats, wealth } = await of(made.hero);
      return { ...stats, wealth };
    }).toEqual({ hitThreshold: 6, moraleThreshold: 5, grit: 2, wealth: 1 });

    // Sorcery asks only a hero with Corruption
    await to(8);
    await state(8, "done");
    await rank({ Corruption: 1 });
    await expect(mark(8)).toHaveText("1 left");
    await here.locator("[name=hurts]").selectOption({ label: "Morale" });
    await here.locator('[name^="sphere."]').first().selectOption({ label: `${NAME} sphere` });
    await expect.poll(async () => (await of(made.hero)).spheres).toEqual([[`${NAME} sphere`, false, true]]);
    await state(8, "empty");
    await here.locator("[name=learned]").selectOption({ label: "A made-up well" });
    await expect.poll(async () => (await of(made.hero)).learned).toBe("A made-up well");
    await state(8, "done");
    expect(await bare()).toEqual([]);
    await player.screenshot({ path: `${SHOTS}/8-sorcery.png` });
    // what takes Corruption's place is ruled out beside it, what has a price of its own is not: its rank only asks for one more Sphere
    const vow = await gm.evaluate(async (id) => (await /** @type {any} */ (game).actors.get(id).createEmbeddedDocuments("Item", [{ name: "Made-up vow", type: "investigativeAbility", system: { categoryId: "Sorcerer", rating: 1, pool: 1, min: 0, max: 8 }, flags: { "sots-extras": { role: { opens: true } } } }]))[0].id, made.hero);
    const vowDoes = (/** @type {Record<string, boolean>} */ role) => gm.evaluate(([id, item, does]) => /** @type {any} */ (game).actors.get(id).items.get(item).update({ "flags.sots-extras.role": does }), /** @type {const} */ ([made.hero, vow, role]));
    await state(8, "over");
    await vowDoes({ wracks: true });
    await state(8, "left");
    await expect(mark(8)).toHaveText("1 left");
    await gm.evaluate(([id, item]) => /** @type {any} */ (game).actors.get(id).items.get(item).delete(), /** @type {const} */ ([made.hero, vow]));
    await state(8, "done");

    // a template fills in what it has and goes on to the first step still open
    await to(0);
    await here.locator("[name=way][value=template]").check();
    await here.locator("[name=start]").selectOption("Lamplighter");
    await walk.locator("[data-action=startWay]").click();
    await player.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(here).toHaveAttribute("data-step", "2");
    await expect.poll(async () => (await of(made.hero)).ranks).toEqual({ Charm: [2, 2], Athletics: [4, 4], Health: [8, 8], Morale: [4, 4] });

    // a ready-made hero is copied whole, over what stands there only when asked, and ends the walk
    const [before, pre] = [await of(made.hero), await of(made.ready)];
    await to(0);
    await here.locator("[name=way][value=pregen]").check();
    await here.locator("[name=start]").selectOption({ label: READY });
    await walk.locator("[data-action=startWay]").click();
    const sure = player.locator(".sots-roll-dialog");
    await expect(sure).toContainText(READY);
    await sure.locator("button[data-action=close]").click();
    await expect(sure).toHaveCount(0);
    expect(await of(made.hero)).toEqual(before);
    await walk.locator("[data-action=startWay]").click();
    await player.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(walk.locator(".sots-walk-body")).toHaveClass(/is-done/u);
    await expect.poll(async () => {
      const { trade, origin, ...all } = await of(made.hero);
      return [Boolean(trade || origin), all][1];
    })
      .toEqual({ name: READY, adjectives: "Bright, brisk", sides: [["Lamp Wardens", "for", 2, 2]], best: [["Dry matches", false]], ranks: { Charm: [3, 3] }, gear: ["A brass lamp"], spheres: [], languages: [], learned: "", stats: { hitThreshold: 5, moraleThreshold: 5, grit: 0 }, wealth: 0 });
    expect(await of(made.ready)).toEqual(pre);
    await player.screenshot({ path: `${SHOTS}/0-copied.png` });
    // the chat line puts the hero back as it was
    await gm.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ x) => x.getFlag("sots-extras", "undo"));
      /** @type {any} */ (globalThis).ui.sidebar.expand();
      /** @type {any} */ (globalThis).ui.sidebar.changeTab("chat", "primary");
      return m.id;
    });
    await gm.locator("#sidebar .chat-message .sots-band-card button").last().click();
    await expect.poll(() => of(made.hero)).toEqual(before);

    // closed, what was filled in stays, and the sheet has no marks
    await walk.locator(".window-header [data-action=close]").click();
    await expect(walk).toHaveCount(0);
    await expect(sheet.locator(".sots-walk-here")).toHaveCount(0);
    await expect(tool).toHaveAttribute("aria-pressed", "false");
  } finally {
    await player.evaluate(async (a) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close();
      await /** @type {any} */ (game).actors.get(a)?.sheet.close();
      if (/** @type {any} */ (globalThis).canvas.ready) await /** @type {any} */ (globalThis).ui.controls.activate({ control: "tokens" });
    }, made.hero);
    await player.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "fonts", v), fonts);
    await gm.evaluate(async ([ids, before, name]) => {
      const g = /** @type {any} */ (game);
      for (const id of [ids.hero, ids.ready]) await g.actors.get(id)?.delete();
      for (const id of ids.items) await g.items.get(id)?.delete();
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
      await g.settings.set("sots-extras", "rules", before.rules);
      await g.settings.set("sots-extras", "ownProfessions", false);
    }, /** @type {const} */ ([made, was, SCENE]));
  }
});

test("a hero is made in the walk from end to end, with no sheet open", async ({ gm }) => {
  const was = await gm.evaluate(async ([scene, rules]) => {
    const g = /** @type {any} */ (game);
    const before = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? "", actors: g.actors.map((/** @type {any} */ a) => a.id) };
    for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
    await g.settings.set("sots-extras", "rules", rules);
    await (await /** @type {any} */ (foundry).documents.Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false })).activate();
    return before;
  }, /** @type {const} */ ([SCENE, RULES]));
  const walk = gm.locator("#sots-extras-reference-heroSteps");
  try {
    await expect.poll(() => gm.evaluate((name) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return Boolean(c.ready && !c.loading && c.scene?.name === name);
    }, SCENE), { timeout: 30_000 }).toBe(true);
    const group = gm.locator('#scene-controls [data-control="sotsReferences"]');
    if (await group.getAttribute("aria-pressed") !== "true") await group.click();
    const tool = gm.locator('#scene-controls-tools [data-tool="topic-making-a-hero"]');
    await tool.click();
    await expect(walk.locator("tr[data-step]")).toHaveCount(0);
    await walk.locator("[name=who]").selectOption("new");
    await gm.screenshot({ path: `${SHOTS}/who.png` });
    await walk.locator("[data-action=pickWho]").click();
    const here = walk.locator("tr.is-here");
    await expect(here).toHaveAttribute("data-step", "0");
    const sheet = gm.locator(".sots-hero").first();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => gm.evaluate((ids) => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.type === "pc" && !ids.includes(a.id)).length, was.actors)).toBe(1);
    const hero = () => gm.evaluate((ids) => {
      const a = /** @type {any} */ (game).actors.find((/** @type {any} */ x) => x.type === "pc" && !ids.includes(x.id));
      const sheet = a.getFlag("sots-extras", "sheet") ?? {};
      const page = /** @type {any} */ (foundry).utils.fromUuidSync(a.getFlag("sots-extras", "journal") ?? "")?.pages.contents.find((/** @type {any} */ p) => p.getFlag("sots-extras", "granted"));
      return { name: a.name, items: a.items.size, adjectives: sheet.adjectives ?? "", best: (sheet.best ?? []).map((/** @type {any} */ b) => b.text), ranks: Object.fromEntries(a.items.filter((/** @type {any} */ i) => i.type.endsWith("Ability") && i.system.rating > 0).map((/** @type {any} */ i) => [i.name, [i.system.rating, i.system.pool]])), gear: a.items.filter((/** @type {any} */ i) => i.type === "equipment").map((/** @type {any} */ i) => [i.name, Boolean(i.getFlag("sots-extras", "iconic"))]), noted: page?.text.content.match(/<li/gu)?.length ?? 0 };
    }, was.actors);
    await expect.poll(async () => (await hero()).items).toBeGreaterThan(30);

    // the whole hero is made here, with no sheet open
    const to = async (/** @type {number} */ n) => {
      if (await here.getAttribute("data-step") !== String(n)) await walk.locator(`tr[data-step="${n}"] .sots-walk-line`).click();
      await expect(here).toHaveAttribute("data-step", String(n));
    };
    const done = (/** @type {number} */ n) => expect(walk.locator(`tr[data-step="${n}"] .sots-walk-mark [data-state]`)).toHaveAttribute("data-state", "done");
    const fill = async (/** @type {import("@playwright/test").Locator} */ box, /** @type {string} */ value) => {
      await box.fill(value);
      await gm.keyboard.press("Tab");
    };
    const rank = (/** @type {string} */ name, /** @type {number} */ n) => fill(here.locator("label", { has: gm.locator("span", { hasText: new RegExp(`^${name}$`, "u") }) }).locator("input"), String(n));
    await to(1);
    await here.locator("[name=profession]").selectOption({ label: "Custom" });
    await fill(here.locator('[name="profession.own"]'), "Candle maker");
    await done(1);
    await to(2);
    await fill(here.locator("[name=adjectives]"), "Bright");
    for (const [i, text] of ["Dry matches", "A long night"].entries()) {
      await fill(here.locator(`[name="best.new${i}"]`), text);
      await expect.poll(async () => (await hero()).best.length).toBe(i + 1);
      await expect(here.locator('[name^="best."]')).toHaveCount(Math.max(2, i + 2));
    }
    await done(2);
    await to(3);
    await rank("Charm", 5);
    await done(3);
    await gm.screenshot({ path: `${SHOTS}/3-in-the-builder.png` });
    await to(4);
    for (const [side, name, n] of /** @type {const} */ ([["for", "Lamp Wardens", 2], ["against", "Moths", 1]])) {
      await here.locator(`[name="allegiance.new.${side}"]`).selectOption({ label: "Custom" });
      // Custom waits for its name through a redraw
      await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps").render());
      await fill(here.locator(`[name="allegiance.new.${side}.own"]`), name);
      await expect(here.locator(`[name="allegiance.new.${side}.own"]`)).toHaveCount(side === "for" ? 1 : 0);
      if (n > 1) await fill(here.locator('[name$=".rating"]').first(), String(n));
    }
    await done(4);
    await to(5);
    for (const [name, n] of /** @type {const} */ ([["Sway", 2], ["Athletics", 4]])) await rank(name, n);
    await done(5);
    await to(6);
    for (const [name, n] of /** @type {const} */ ([["Health", 8], ["Morale", 4]])) await rank(name, n);
    for (const n of [6, 7, 8]) await done(n);
    await to(9);
    for (const [i, name] of ["A brass lamp", "A long wick"].entries()) {
      await fill(here.locator(`[name="gear.new${i}"]`), name);
      await expect.poll(async () => (await hero()).gear.length).toBe(i + 1);
    }
    await done(9);
    for (const n of [10, 11]) {
      await to(n);
      await here.locator("[data-action=fillIn]").click();
      await done(n);
    }
    await to(12);
    // the portrait stands beside the name, and opens the picker of every portrait
    await here.locator("[data-action=portrait]").click();
    const picker = gm.locator(".sots-picker");
    await expect(picker).toBeVisible();
    await gm.screenshot({ path: `${SHOTS}/12-portrait-picker.png` });
    await picker.locator(".window-header [data-action=close]").click();
    await gm.evaluate((ids) => /** @type {any} */ (game).actors.find((/** @type {any} */ x) => x.type === "pc" && !ids.includes(x.id)).update({ img: "icons/svg/angel.svg" }), was.actors);
    await expect(here.locator("[data-action=portrait] img")).toHaveAttribute("src", "icons/svg/angel.svg");
    await fill(here.locator("[name=name]"), `${NAME} made here`);
    await done(12);
    expect(await hero()).toMatchObject({ name: `${NAME} made here`, adjectives: "Bright", best: ["Dry matches", "A long night"], ranks: { Charm: [5, 5], Sway: [2, 2], Athletics: [4, 4], Health: [8, 8], Morale: [4, 4] }, gear: [["A brass lamp", true], ["A long wick", true]], noted: 0 });
    await expect(sheet).toHaveCount(0);

    // every step done: Done closes the walk, and notes in the journal what the hero starts with
    await gm.screenshot({ path: `${SHOTS}/done.png` });
    await walk.locator("[data-action=endWalk]").click();
    await expect(walk).toHaveCount(0);
    await expect.poll(async () => (await hero()).noted).toBe(1);

    // opened again on the same hero, each step can be put back by itself, and the chat line undoes it
    await tool.click();
    await walk.locator("[name=who]").selectOption({ label: `${NAME} made here` });
    await walk.locator("[data-action=pickWho]").click();
    await walk.locator("[data-action=openSheet]").click();
    await expect(sheet).toBeVisible();
    const [s, w] = [await sheet.boundingBox(), await walk.boundingBox()];
    expect(Number(w?.x)).toBeGreaterThanOrEqual(Number(s?.x) + Number(s?.width));
    const whole = await hero();
    const reset = walk.locator("[data-action=resetStep]");
    const undone = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "undo")?.done).length);
    const gone = /** @type {Record<number, object>} */ ({ 2: { adjectives: "", best: [] }, 3: { ranks: { Sway: [2, 2], Athletics: [4, 4], Health: [8, 8], Morale: [4, 4] } }, 5: { ranks: { Charm: [5, 5], Health: [8, 8], Morale: [4, 4] } }, 6: { ranks: { Charm: [5, 5], Sway: [2, 2], Athletics: [4, 4] } }, 9: { gear: [], items: whole.items - 2 } });
    for (const [n, left] of Object.entries(gone)) {
      await to(Number(n));
      await reset.click();
      await expect.poll(hero).toEqual({ ...whole, ...left });
      await expect(reset).toBeDisabled();
      if (n === "3") await gm.screenshot({ path: `${SHOTS}/3-reset.png` });
      const before = await undone();
      await gm.evaluate(() => {
        /** @type {any} */ (globalThis).ui.sidebar.expand();
        /** @type {any} */ (globalThis).ui.sidebar.changeTab("chat", "primary");
      });
      // the walk stands over the chat
      await gm.locator("#sidebar .chat-message .sots-band-card button").last().dispatchEvent("click");
      await expect.poll(undone).toBe(before + 1);
      await expect.poll(async () => {
        const h = await hero();
        return { ...h, gear: h.gear.toSorted() };
      }).toEqual({ ...whole, gear: whole.gear.toSorted() });
      await expect(reset).toBeEnabled();
    }
    for (const n of [1, 4, 10]) {
      await to(n);
      await reset.click();
      await expect(reset).toBeDisabled();
      await expect(walk.locator(`tr[data-step="${n}"] .sots-walk-mark [data-state]`)).not.toHaveAttribute("data-state", "done");
    }
    await to(0);
    // back asks again, on the hero just made
    await walk.locator("[aria-label=Back]").click();
    await expect(walk.locator("[name=who]")).not.toHaveValue("new");
  } finally {
    await gm.evaluate(async ([before, name]) => {
      const g = /** @type {any} */ (game);
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
      for (const a of g.actors.filter((/** @type {any} */ x) => !before.actors.includes(x.id))) {
        await /** @type {any} */ (foundry).utils.fromUuidSync(a.getFlag("sots-extras", "journal") ?? "")?.delete();
        await a.delete();
      }
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      for (const x of g.scenes.filter((/** @type {any} */ y) => y.name === name)) await x.delete();
      await g.settings.set("sots-extras", "rules", before.rules);
      if (/** @type {any} */ (globalThis).canvas.ready) await /** @type {any} */ (globalThis).ui.controls.activate({ control: "tokens" });
    }, /** @type {const} */ ([was, SCENE]));
  }
});
