/**
 * What a beat asks of the heroes, typed by hand on the GM's drawer to what an
 * import writes: a test from each with what a failure costs, tests that add
 * up, points everyone pays a round at a time, points each pays for an effect
 * of their own, against one foe, and a chase that opens its window filled in;
 * all in a world that needs no book. And a beat that is another
 * ending: one of the two happens. Made up here, and deleted after.
 */
import fs from "node:fs";
import { away, begin, light, names, openBoard, pen as edits, put, rowOf, rule, say, toTab } from "./chase-board.mjs";
import { expect, stagePen, test } from "./fixtures.mjs";
import { drawer, goPart } from "./lf.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const SHOTS = "aia-tmp/shots/beat-asks";
const NAME = "sots-extras beat asks";
const FOE = "sots-extras asks foe";
/** Two made-up effects of the rules values: one a failure leaves, one a point buys. */
const EFFECTS = [
  { key: "", name: "Made-up dread", icon: "icons/svg/terror.svg", stat: "moreMorale", how: "add", n: 3, rule: null, lasts: "scene", by: null, points: null, ends: null, asks: false, open: false, foe: false },
  { key: "", name: "Made-up insight", icon: "icons/svg/eye.svg", stat: "opensFoe", how: null, n: 2, rule: null, lasts: "adventure", by: null, points: null, ends: null, asks: false, open: false, foe: false },
];
const HEROES = ["sots-extras asks Ada", "sots-extras asks Bo"];
const SCENES = [{ n: 1, title: "Made-up kitchen", clues: [{ key: "a", text: "A made-up clue.", abilities: ["charm"] }] }];
/** What an import would write for the same three, but for their ids. */
const PLAIN = { name: "", difficulty: 0, damage: "", track: "health", leaves: "", against: "", endsKey: "", endsAt: 0, need: 1, most: 0, orCount: 0, orKey: "" };
/** A rule of a chase as it is stored, and someone in it. */
const ruled = (/** @type {string} */ rule, /** @type {string} */ on, says = {}) => ({ rule, on, n: null, tests: null, times: null, key: "", of: "test", join: "", since: 1, was: null, hand: false, ...says });
const stands = (/** @type {string} */ who, /** @type {string} */ side, marks = {}) => ({ id: expect.any(String), who, side, ride: "", aboard: "", lit: false, skull: false, bolt: false, key: "", difficulty: null, ...marks });
const USUAL = [ruled("key", "all", { key: "burglary" }), ruled("diff", "all", { n: 4 })];
const WANT = [
  { ...PLAIN, name: "Made-up steam", kind: "each", keys: ["athletics", "health"], difficulty: 40, damage: "d+1", leaves: "stunned", endsKey: "morale", endsAt: 1 },
  { ...PLAIN, kind: "sum", keys: ["athletics"], difficulty: 1, need: 2 },
  { ...PLAIN, kind: "points", keys: ["charm"], need: 2, most: 1, orCount: 3, orKey: "preparedness" },
  { ...PLAIN, name: "Made-up hush", kind: "each", keys: ["athletics"], difficulty: 40, track: "morale", leaves: "Made-up dread" },
  { ...PLAIN, name: "Made-up dream", kind: "buy", keys: ["charm"], leaves: "Made-up insight", against: FOE },
  { ...PLAIN, kind: "chase", keys: [], chase: { one: false, rules: [...USUAL, ruled("fail", "all"), ruled("beat", "b", { n: 3 })], people: [stands("party", "b")] } },
  { ...PLAIN, name: "Made-up flight", kind: "chase", keys: [], chase: { one: false, rules: [...USUAL, ruled("lead", "a", { n: 12 }), ruled("pool", "b"), ruled("foe", "b", { n: 1 }), ruled("back", "a", { n: 8, tests: 6, times: 1 })], people: [stands("party", "b"), stands(FOE, "a", { skull: true })] } },
];
test("a beat asks the heroes for tests and points, and one of two endings happens", { tag: ["@pbos.69.18", "@pbos.84.3", "@pbos.84.23", "@pbos.107.41", "@pbos.109.6", "@pbos.110.20", "@pbos.144.13", "@pbos.159.16", "@pbos.169.25", "@pbos.56.16", "@pbos.159.29", "@antagonist.chase-on-beat.1", "@antagonist.chase-on-beat.13", "@antagonist.chase-on-beat.19"] }, async ({ gm, player, steps }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => ({ stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), active: /** @type {any} */ (game).scenes.active?.id }));
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  /** @type {(() => Promise<void>)|undefined} */
  let back;
  try {
    for (const h of [...HEROES, FOE]) await clearMade(gm, NAME, h);
    // the effects' ids and the foe's stand where the made-up names do
    const known = await gm.evaluate(async ([effects, foe]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}`, location.href).href);
      const [{ setTable }, { getTable }] = await Promise.all([at("rules.mjs"), at("table-store.mjs")]);
      const { readyMades } = await at("effects.mjs");
      await setTable("effects", [...getTable("effects"), ...effects]);
      const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name: foe, type: "npc", system: { stats: { hitThreshold: 5, moraleThreshold: 4 } } });
      return /** @type {Record<string, string>} */ (Object.fromEntries([[foe, actor.uuid], ...readyMades().map((/** @type {any} */ r) => [r.name, r.id])]));
    }, /** @type {const} */ ([EFFECTS, FOE]));
    const wanted = WANT.map((w) => ({ ...w, leaves: known[w.leaves] ?? w.leaves, against: known[w.against] ?? "", ...("chase" in w ? { chase: { ...w.chase, people: w.chase.people.map((p) => ({ ...p, who: known[p.who] ?? p.who })) } } : {}) }));
    const made = await makeAdventure(gm, NAME, SCENES);
    const ids = await gm.evaluate(async ([names, owner]) => {
      const out = [];
      for (const name of names) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [owner]: 3 } });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        for (const [ability, n] of Object.entries({ Athletics: 4, Health: 9, Morale: 9, Charm: 1, Preparedness: 3 })) await pc.items.getName(ability).update({ "system.max": 15, "system.rating": n, "system.pool": n });
        out.push(pc.id);
      }
      return out;
    }, /** @type {const} */ ([HEROES, user]));
    back = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await gm.evaluate(async ([id, name]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(id).createEmbeddedDocuments("Token", [{ actorId: g.actors.getName(name).id, actorLink: false, name, x: 100, y: 100, disposition: -1 }]);
    }, /** @type {const} */ ([made.scenes[0], FOE]));
    const app = gm.locator("#sots-extras-chase");
    /** Sets a beat's chase up by hand, and saves it to the beat. */
    const onBoard = async (/** @type {import("@playwright/test").Locator} */ box, /** @type {any} */ want) => {
      await box.locator("[data-ask-do=board]").click();
      await expect(app).toBeVisible();
      for (const { rule: id, on, ...says } of want.rules) await rule(app, id, on, Object.fromEntries(["key", "n", "tests", "times"].filter((k) => says[k]).map((k) => [k, says[k]])));
      for (const { who, side, skull } of want.people) {
        for (const name of who === "party" ? HEROES : [FOE]) await put(app, name, side);
        if (skull) await light(app, FOE, "skull");
      }
      await app.locator("[data-action=saveBeat]").click();
      await expect(app).toHaveCount(0);
    };
    const sections = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").sections), made.scenes[0]);
    /** What Ada has left of the two that pay, together. */
    const left = () => gm.evaluate((id) => ["Charm", "Preparedness"].reduce((n, name) => n + Number(/** @type {any} */ (game).actors.get(id).items.getName(name).system.pool), 0), ids[0]);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const { sidebar } = /** @type {any} */ (globalThis).ui;
        sidebar.changeTab("chat", "primary");
        sidebar.expand();
      });
    }
    await drawer(gm, "notes");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=notes]");

    const typed = "typed by hand, the asks are what an import writes";
    steps.step(typed, async () => {
      await stagePen(gm);
      for (const [i, want] of wanted.entries()) {
        await pane.locator("[data-ask-do=add]").click();
        const box = pane.locator("fieldset[data-ask]").nth(i);
        const field = (/** @type {string} */ name) => box.locator(`[data-ask-set="${name}"]`);
        const at = () => sections().then((/** @type {any[]} */ all) => all[0].asks?.[i] ?? {});
        await expect.poll(async () => (await at()).kind).toBe("each");
        const set = async (/** @type {string} */ name, /** @type {any} */ value) => {
          if (await field(name).evaluate((el) => el.localName === "select")) await field(name).selectOption(String(value));
          else {
            await field(name).fill(String(value));
            await field(name).press("Tab");
          }
          await expect.poll(async () => name.split(".").reduce((o, k) => o?.[k], /** @type {any} */ (await at()))).toBe(value);
        };
        if (want.kind !== "each") await set("kind", want.kind);
        for (const [k, key] of want.keys.entries()) await set(`keys.${k}`, key);
        for (const [name, value] of Object.entries(want)) if (name in PLAIN && value !== /** @type {any} */ (PLAIN)[name]) await set(name, value);
        // a chase is set up on its own board, which keeps it here
        if ("chase" in want) await onBoard(box, want.chase);
      }
      expect((/** @type {any[]} */ (await sections()))[0].asks.map((/** @type {any} */ { id, ...ask }) => (id ? ask : null))).toEqual(wanted);
      expect(await pane.locator(".sots-beat-ask").evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > /** @type {Element} */ (el.closest(".sots-beat-asks")).getBoundingClientRect().right + 1).length), "the fields fit the drawer").toBe(0);
      await pane.screenshot({ path: `${SHOTS}/edit.png` });
      await stagePen(gm, false);
      await expect(pane.locator(".sots-beat-asks .sots-screen-go")).toHaveCount(WANT.length);
      await gm.screenshot({ path: `${SHOTS}/gm.png` });
    });

    const card = (/** @type {Page} */ page) => page.locator("#sidebar #chat .chat-message:has(.sots-ask-head)").last();
    const line = (/** @type {Page} */ page, /** @type {number} */ at) => card(page).locator(`[data-sots-group-ask="${at}"]`);
    const post = async (/** @type {number} */ i) => {
      const before = await gm.evaluate(() => /** @type {any} */ (game).messages.size);
      await pane.locator("[data-ask-do=post]").nth(i).click();
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.size)).toBeGreaterThan(before);
      await expect(line(player, 0)).toBeVisible();
    };

    steps.step("a failure costs damage and stuns until the test that ends it", async () => {
      await post(0);
      await line(player, 0).click();
      await expect(card(player)).toContainText("Health, stunned");
      const effects = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.size, ids[0]);
      await expect.poll(effects).toBe(1);
      await expect(gm.locator("#sidebar #chat .chat-message [data-sots-apply=health]").last()).toBeVisible();
      for (const page of [gm, player]) await card(page).screenshot({ path: `${SHOTS}/each-${page === gm ? "gm" : "player"}.png` });
      await card(player).locator("[data-sots-group-free]").click();
      await expect.poll(effects).toBe(0);
      await expect(card(player)).toContainText("over it now");
    }, { needs: [typed] });

    steps.step("tests add up, from whoever rolls them", async () => {
      await post(1);
      await line(player, 0).click();
      await expect(card(player)).toContainText("1/2 passed");
      await line(player, 1).click();
      await expect(card(player).locator(".sots-ask-count")).toContainText("Done");
      await expect(card(player).locator("[data-sots-group-ask]")).toHaveCount(0);
      await card(player).screenshot({ path: `${SHOTS}/sum.png` });
    }, { needs: [typed] });

    steps.step("points are paid a round at a time, another ability's at its own rate, and taken back", async () => {
      await post(2);
      await line(player, 0).click();
      await expect(card(player)).toContainText("1/2 paid");
      await expect.poll(left).toBe(3);
      await expect(card(player).locator("[data-sots-group-ask]"), "no more this round").toHaveCount(0);
      await card(gm).screenshot({ path: `${SHOTS}/points.png` });
      await card(gm).locator("[data-sots-group-round]").click();
      await line(player, 1).click();
      await expect(card(player).locator(".sots-ask-count")).toContainText("Done");
    }, { needs: [typed] });

    steps.step("a failure leaves an effect of the rules values, for as long as its row says", async () => {
      await post(3);
      await line(player, 0).click();
      await expect(card(player)).toContainText("Made-up dread");
      expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.map((/** @type {any} */ e) => [e.name, e.duration.expiry]), ids[0])).toEqual([["Made-up dread +3", "sotsextras.scene"]]);
      await card(player).screenshot({ path: `${SHOTS}/leaves.png` });
    }, { needs: [typed] });

    steps.step("a hero buys an effect against one foe, once, and an Undo takes both back", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").update({ "system.pool": 1 }), ids[0]);
      await post(4);
      await line(player, 0).click();
      await expect(card(player)).toContainText("1 Charm: Made-up insight");
      await expect(line(player, 0)).toHaveCount(0);
      await expect(card(player), "the foe is the GM's to know").not.toContainText(FOE);
      const lines = () => gm.evaluate(async ([hero, foe]) => {
        const { thresholdAgainst } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
        const g = /** @type {any} */ (game);
        return ["health", "morale"].map((track) => thresholdAgainst(g.actors.getName(foe), track, g.actors.get(hero), { ability: "warfare", reach: [] }).total);
      }, /** @type {const} */ ([ids[0], FOE]));
      await expect.poll(lines).toEqual([3, 2]);
      await card(player).screenshot({ path: `${SHOTS}/buys.png` });
      await gm.locator("#sidebar #chat .chat-message", { hasText: "pays 1 Charm: Made-up dream" }).last().getByRole("button", { name: "Undo" }).click();
      await expect.poll(lines).toEqual([5, 4]);
      await expect(line(player, 0)).toBeVisible();
    }, { needs: [typed] });

    steps.step("a chase opens its board filled in from the beat, and one from the rail is blank", async () => {
      const button = pane.getByRole("button", { name: "Open the chase" });
      const says = async (/** @type {any} */ values) => {
        for (const [name, value] of Object.entries(values)) await expect(app.locator(`[name="${name}"]`)).toHaveValue(value);
      };
      await button.first().click();
      await expect(app).toContainText("Filled in from Made-up kitchen");
      await expect(names(app, "b")).toHaveText(HEROES);
      await expect(names(app, "")).toHaveText([FOE]);
      await says({ "all.key.key": "burglary", "b.beat.n": "3", "all.diff.n": "4" });
      // a second one takes its place; the board is moved off its button first
      await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase").setPosition({ top: 620 }));
      await button.last().click();
      await expect(app).toContainText("Filled in from Made-up flight");
      await expect(names(app, "a")).toHaveText([FOE]);
      await expect(rowOf(app, FOE).locator("[data-mark=skull]")).toHaveAttribute("aria-pressed", "true");
      await expect(app.locator(".sots-pursuit-lead"), "no lead before it starts").toHaveCount(0);
      const BACK = { "a.lead.n": "12", "b.foe.n": "1", "a.back.n": "8", "a.back.tests": "6", "a.back.times": "1" };
      await says(BACK);
      // a value typed over keeps the way back to what the beat says
      await toTab(app, "rules");
      await say(app, "all.diff.n", 5);
      await app.locator("[data-rule=diff] [data-action=back]").click();
      await says({ "all.diff.n": "4" });
      await app.screenshot({ path: `${SHOTS}/chase-setup.png` });
      await begin(app);
      await expect(app.locator(".sots-pursuit-lead small").last()).toHaveText("12");
      await app.screenshot({ path: `${SHOTS}/chase-play.png` });
      // the pen opens what the beat filled in on the one under way
      await edits(app, true);
      await says(BACK);
      await edits(app, false);
      // with one under way it starts no other
      await button.first().click();
      await expect(app.locator("[data-action=begin]")).toHaveCount(0);
      await away(app);
      await openBoard(gm);
      await expect(app.locator("[data-rule][data-on=all], [data-rule][data-on=a], [data-rule][data-on=b]")).toHaveCount(0);
      await expect(app).not.toContainText("Filled in from");
      // a foe with no token here is in it all the same; one who is gone for good is said to be
      const gone = (/** @type {boolean} */ whole) => gm.evaluate(async ([id, name, all]) => {
        const g = /** @type {any} */ (game);
        const [scene, foe] = [g.scenes.get(id), g.actors.getName(name)];
        await scene.deleteEmbeddedDocuments("Token", scene.tokens.filter((/** @type {any} */ x) => x.actorId === foe.id).map((/** @type {any} */ x) => x.id));
        if (all) await foe.delete();
      }, /** @type {const} */ ([made.scenes[0], FOE, whole]));
      await gone(false);
      await button.last().click();
      await expect(names(app, "a")).toHaveText([FOE]);
      await gone(true);
      await button.last().click();
      await expect(app).toContainText("Gone from this world, so not in it: 1");
      await expect(names(app, "a")).toHaveCount(0);
      await app.locator(".window-header [data-action=close]").click();
      await expect(app).toHaveCount(0);
    }, { needs: [typed] });

    steps.step("a second ending happens in place of the first", async () => {
      await stagePen(gm);
      await pane.locator("[data-action=beatAdd]").click();
      await expect.poll(async () => (await sections()).length).toBe(2);
      await gm.locator("#sots-extras-dashboard [data-beat-field=title]").fill("Made-up dawn");
      await gm.locator("#sots-extras-dashboard [data-beat-field=title]").press("Tab");
      await pane.locator("[data-beat-field=comes]").selectOption("either");
      const strip = gm.locator("#sots-extras-dashboard .sots-screen-endings");
      await expect(strip.locator("[data-action=beatRead]")).toHaveCount(2);
      const outs = () => sections().then((/** @type {any[]} */ all) => all.map((b) => Boolean(b.out)));
      await expect.poll(outs).toEqual([true, false]);
      // read, the other ending is still the one that happens
      await strip.locator("[data-action=beatRead]").nth(1).click();
      expect(await outs()).toEqual([true, false]);
      await goPart(gm, 0);
      await expect.poll(outs).toEqual([false, true]);
      await expect(strip.locator("[data-action=beatRead]").nth(1)).toHaveClass(/is-out/u);
      await gm.screenshot({ path: `${SHOTS}/endings.png` });
    }, { needs: [typed] });
    await steps.play();
  } finally {
    await back?.();
    await gm.evaluate(async ([{ stage, active }, people]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", stage);
      await g.settings.set("sots-extras", "contest", {});
      // the heroes go first: a scene that changes ends their effects, and would write to someone gone
      for (const x of g.actors.filter((/** @type {any} */ y) => people.includes(y.name))) await x.delete();
      if (active) await g.scenes.get(active)?.activate();
    }, /** @type {const} */ ([was, [...HEROES, FOE]]));
    for (const h of [...HEROES, FOE]) await clearMade(gm, NAME, h);
    await gm.evaluate(async (names) => {
      const [{ setTable }, { getTable }] = await Promise.all(["rules", "table-store"].map((file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}.mjs`, location.href).href)));
      await setTable("effects", getTable("effects").filter((/** @type {any} */ r) => !names.includes(r.name)));
    }, EFFECTS.map((e) => e.name));
  }
});
