/**
 * What the antagonist found on the stage: a scene's printed name on the cards
 * of what a beat asks, someone hidden speaking as Hidden, a line read aloud
 * that nothing took down, a montage's turn of someone who left the scene, and
 * a picture's boxes that ran off it. And points paid at one moment, and a full
 * row of people at the smallest screen. Made-up names and values; all it made
 * is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { onFaces } from "./layout.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, makeAdventure, PARTS } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras antagonist stage";
const PRINTED = "Made-up murder attic";
const HEROES = ["sots-extras stage Ada", "sots-extras stage Bo"];
const PORTER = "sots-extras stage porter";
const LONG = "Unbrokenname".repeat(5);
const PLAIN = { name: "", difficulty: 0, damage: "", track: "health", leaves: "", endsKey: "", endsAt: 0, need: 1, most: 0, orCount: 0, orKey: "" };
const ASKS = [
  { ...PLAIN, id: "test", kind: "each", keys: ["athletics"], difficulty: 1 },
  { ...PLAIN, id: "rounds", kind: "points", keys: ["charm"], need: 2, most: 1 },
  { ...PLAIN, id: "last", kind: "points", keys: ["charm"], need: 1 },
];
const dash = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard");

/**
 * The table on a made-up scene, whose beat has the scene's own name, with two heroes of the player's.
 * @param {Page} gm
 * @param {Page} player
 * @param {any} flag what else the scene's adventure flag holds
 * @param {(at: {scene: string, heroes: string[]}) => Promise<void>} work
 */
async function onStage(gm, player, flag, work) {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  const sizes = [gm.viewportSize(), player.viewportSize()];
  const clean = async () => {
    for (const h of HEROES) await clearMade(gm, NAME, h);
    await gm.evaluate(async (names) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => names.some((n) => x.name.startsWith(n)))) await a.delete();
    }, [PORTER, LONG]);
  };
  let leave = () => Promise.resolve();
  try {
    await clean();
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: PRINTED, clues: [{ key: "rope", text: "A made-up rope.", abilities: ["charm"] }] }]);
    const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
    const heroes = await gm.evaluate(async ([names, owner, scene, more]) => {
      const g = /** @type {any} */ (game);
      const ids = [];
      for (const name of names) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [owner]: 3 } });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        for (const ability of ["Charm", "Athletics"]) await pc.items.getName(ability).update({ "system.rating": 1, "system.pool": 1 });
        ids.push(pc.id);
      }
      await g.scenes.get(scene).setFlag("sots-extras", "adventure", more);
      return ids;
    }, /** @type {const} */ ([HEROES, user, made.scenes[0], flag]));
    leave = await asParty(gm, heroes);
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: "stage" });
      await g.scenes.get(id).activate();
    }, made.scenes[0]);
    await expect(dash(gm).locator(".sots-screen")).toHaveAttribute("data-n", "1");
    await expect(dash(player).locator(".sots-screen-tile.is-hero")).toHaveCount(2);
    await work({ scene: made.scenes[0], heroes });
  } finally {
    for (const [i, page] of [gm, player].entries()) {
      const size = sizes[i];
      if (size) await page.setViewportSize(size);
    }
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.activate(), was.active);
    await leave();
    await clean();
    await gm.evaluate(async (w) => {
      for (const [key, value] of w.set) await /** @type {any} */ (game).settings.set("sots-extras", key, value);
    }, was);
  }
}

test("a beat's cards never say the scene's printed name, and what several pay is counted once", { tag: ["@antagonist.stage.1", "@antagonist.stage.8", "@antagonist.stage.9"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  const sections = [{ id: "beat1", title: PRINTED, clues: ["rope"], note: "", asks: ASKS }];
  await onStage(gm, player, { sections }, async ({ heroes }) => {
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const { sidebar } = /** @type {any} */ (globalThis).ui;
        sidebar.changeTab("chat", "primary");
        sidebar.expand();
      });
    }
    await drawer(gm, "notes");
    const card = (/** @type {Page} */ page) => page.locator("#sidebar #chat .chat-message:has(.sots-ask-head)").last();
    const button = (/** @type {Page} */ page, /** @type {number} */ at) => card(page).locator(`[data-sots-group-ask="${at}"]`);
    const post = async (/** @type {string} */ id) => {
      const before = await player.evaluate(() => /** @type {any} */ (game).messages.size);
      await dash(gm).locator(`[data-pane=notes] [data-ask="${id}"][data-ask-do=post]`).click();
      await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.size)).toBeGreaterThan(before);
    };
    const charm = () => gm.evaluate((ids) => ids.map((/** @type {string} */ id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").system.pool), heroes);

    await post("test");
    await expect(card(player).locator(".sots-ask-head")).toHaveText("Scene 1");
    await button(player, 0).click();
    await expect(button(player, 0)).toHaveCount(0);

    // a payment taken back: one point, once, and the card asks for it again
    await post("rounds");
    await button(player, 0).click();
    await expect(card(player)).toContainText("1/2 paid");
    const undo = gm.locator("#sidebar #chat .chat-message", { hasText: `${HEROES[0]} ` }).last().getByRole("button", { name: "Undo" });
    await card(gm).locator("[data-sots-group-round]").click();
    await button(player, 1).click();
    await expect(card(player).locator(".sots-ask-count")).toContainText("Done");
    expect(await charm()).toEqual([0, 0]);
    await undo.click();
    await expect(card(player)).toContainText("1/2 paid");
    await expect.poll(charm).toEqual([1, 0]);
    await expect(undo).toHaveCount(0);
    await card(gm).locator("[data-sots-group-round]").click();
    await button(player, 0).click();
    await expect(card(player).locator(".sots-ask-count")).toContainText("Done");
    expect(await charm()).toEqual([0, 0]);

    // two seats pay the last point at one moment: one of them keeps theirs
    await gm.evaluate(async (ids) => {
      for (const id of ids) await /** @type {any} */ (game).actors.get(id).items.getName("Charm").update({ "system.pool": 1 });
    }, heroes);
    await post("last");
    await Promise.all([expect(button(player, 0)).toBeVisible(), expect(button(gm, 1)).toBeVisible()]);
    await Promise.all([button(player, 0).dispatchEvent("click"), button(gm, 1).dispatchEvent("click")]);
    await expect(card(player).locator(".sots-ask-count")).toContainText("Done");
    await expect(card(gm).locator("[data-sots-group-ask]")).toHaveCount(0);
    await gm.waitForTimeout(500);
    expect((await charm()).reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0)).toBe(1);

    const said = await player.evaluate(() => [...document.querySelectorAll("#sidebar #chat .chat-message")].map((el) => el.outerHTML).join(""));
    expect(said.toLowerCase()).not.toContain(PRINTED.toLowerCase());
  });
});

test("the GM reads that someone hidden speaks as Hidden, takes a line down, and reaches a full row of people", { tag: ["@antagonist.stage.3", "@antagonist.stage.12", "@antagonist.stage.13", "@antagonist.stage.18"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  const readaloud = [{ key: "line", text: "A made-up storm rises.", speaker: "" }];
  await onStage(gm, player, { readaloud }, async ({ scene }) => {
    for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
    await gm.evaluate(async ([id, porter, long]) => {
      const names = [porter, ...[1, 2, 3, 4, 5, 6].map((n) => `${porter} ${n}`), long];
      const people = await /** @type {any} */ (foundry).documents.Actor.createDocuments(names.map((name) => ({ name, type: "npc" })));
      people.sort((/** @type {any} */ a, /** @type {any} */ b) => names.indexOf(a.name) - names.indexOf(b.name));
      const { bringIn } = await import(new URL("/modules/sots-extras/scripts/adventure/who.mjs", location.href).href);
      await bringIn(/** @type {any} */ (game).scenes.get(id), people);
    }, /** @type {const} */ ([scene, PORTER, LONG]));
    const tile = (/** @type {Page} */ page, /** @type {string} */ name) => dash(page).locator(".sots-screen-tile", { has: page.locator(`.sots-screen-name[data-tooltip="${name}"]`) });
    await expect(dash(gm).locator(".sots-screen-tile")).toHaveCount(10);
    await expect(dash(player).locator(".sots-screen-tile")).toHaveCount(2);

    // the ghost and the mist say how long each lasts, before they are pressed
    await expect(tile(gm, HEROES[0]).locator(".sots-screen-spirit")).toHaveAttribute("aria-label", /every scene/u);
    await expect(tile(gm, HEROES[0]).locator(".sots-screen-tools .sots-screen-cross")).toHaveAttribute("aria-label", /Lasts: the scene/u);

    // someone hidden speaks as Hidden, which their button says, and the eye stays shut
    const porter = tile(gm, PORTER);
    await expect(porter.locator("[data-action=speak]")).toHaveAttribute("aria-label", /they speak as Hidden/u);
    await porter.locator("[data-action=speak]").click();
    await expect(dash(player).locator(".sots-screen-speaker")).toContainText("Hidden");
    await expect(dash(player).locator(".sots-screen-speaker")).not.toContainText(PORTER);
    await expect(porter.locator("[data-action=eye]")).toHaveAttribute("aria-label", /is hidden from the players/u);
    await expect(tile(player, PORTER)).toHaveCount(0);
    await porter.locator("[data-action=speak]").click();
    await expect(dash(player).locator(".sots-screen-speaker")).toHaveCount(0);
    await expect(porter.locator("[data-action=eye]")).toHaveAttribute("aria-label", /is hidden from the players/u);

    // a line nobody on the row says comes down where it was put up
    await drawer(gm, "handouts");
    const line = dash(gm).locator("[data-pane=handouts] li", { hasText: "Read aloud" });
    await line.getByRole("button", { name: "Present" }).click();
    await expect(dash(player).locator(".sots-screen-speaker")).toContainText("made-up storm");
    await line.getByRole("button", { name: "Take down" }).click();
    await expect(dash(player).locator(".sots-screen-speaker")).toHaveCount(0);

    // the whole row at the smallest screen: the last card and the plus are reached, and a long name stays in its card
    const inView = (/** @type {import("@playwright/test").Locator} */ at) => at.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(hit && el.contains(hit));
    });
    const last = tile(gm, LONG);
    for (const action of ["unseat", "spirit", "cross", "eye"]) {
      await last.locator(`[data-action=${action}]`).focus();
      await expect.poll(() => inView(last.locator(`[data-action=${action}]`)), action).toBe(true);
    }
    expect(await inView(dash(gm).locator("[data-action=castOpen]"))).toBe(true);
    await last.locator("[data-action=eye]").press("Enter");
    await expect(tile(player, LONG)).toHaveCount(1);
    for (const page of [gm, player]) {
      expect(await onFaces(page)).toEqual([]);
      expect(await tile(page, LONG).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
    await gm.screenshot({ path: "aia-tmp/shots/antagonist-stage-row.png" });
  });
});

test("a montage keeps the turn of someone who left, and a picture's box stays on it", { tag: ["@antagonist.stage.15", "@antagonist.stage.19"] }, async ({ gm, player }) => {
  await onStage(gm, player, { montage: "custom", montageParts: PARTS }, async ({ scene, heroes }) => {
    await drawer(gm, "notes");
    const montage = dash(gm).locator(".sots-montage");
    for (const n of [1, 2, 3]) {
      await montage.locator("[data-action=montageAdd]").click();
      await expect(montage.locator("fieldset")).toHaveCount(n);
    }
    const turn = (/** @type {number} */ round, /** @type {number} */ i) => montage.locator("fieldset").nth(round).locator("[data-montage=who]").nth(i);
    await turn(2, 0).selectOption({ label: HEROES[1] });
    const said = montage.locator("fieldset").nth(2).locator("textarea").first();
    await said.fill("The made-up bridge is out.");
    await said.press("Tab");
    // out of the scene, the hero still has the turn the chat would ask of them
    await dash(gm).locator(`.sots-screen-tile[data-id="${heroes[1]}"] [data-action=unseat]`).click();
    await expect(dash(gm).locator(".sots-screen-tile.is-hero")).toHaveCount(1);
    await expect(turn(2, 0).locator("option:checked")).toHaveText(HEROES[1]);
    // the round before it gone, what was said stays with its own
    await montage.locator("[data-action=montageRemove]").nth(1).click();
    await expect(montage.locator("fieldset")).toHaveCount(2);
    await expect(montage.locator("fieldset").nth(1).locator("legend")).toContainText("Round 2");
    await expect(montage.locator("fieldset").nth(1).locator("textarea").first()).toHaveValue("The made-up bridge is out.");
    await turn(1, 0).selectOption({ label: "The GM" });
    await expect(turn(1, 0).locator("option:checked")).toHaveText("The GM");

    await gm.evaluate(async (id) => {
      const s = /** @type {any} */ (game).scenes.get(id);
      await s.update({ "flags.sots-extras.picture": { src: "icons/svg/mystery-man.svg", spots: [{ clue: "rope", x: 20, y: 20, w: 30, h: 40 }] } });
      await s.sheet.render({ force: true });
    }, scene);
    const config = gm.locator(".application:has(.sots-scene-picture)");
    const box = (/** @type {string} */ k) => config.locator(`input[name$="spots.0.${k}"]`);
    // each number says over it what it sets
    await expect(config.locator(".sots-scene-spot-heads")).toHaveText(/Left %\s*Top %\s*Wide %\s*High %/u);
    await box("x").fill("90");
    await box("y").fill("80");
    const drawn = config.locator(".sots-scene-picture-boxes span");
    const at = () => drawn.evaluate((el) => ["left", "top", "width", "height"].map((k) => /** @type {any} */ (el).style[k]));
    await expect.poll(at).toEqual(["70%", "60%", "30%", "40%"]);
    await config.locator("button[type=submit]").last().click();
    await expect(config).toHaveCount(0);
    expect(await gm.evaluate((id) => Object.values(/** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "picture").spots)[0], scene)).toMatchObject({ x: 70, y: 60, w: 30, h: 40 });
  });
});
