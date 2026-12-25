/**
 * What the antagonist found in fights: turns passed twice at one moment, a
 * turn offered to the fallen, surprise and cover at the end of the round, and
 * what the fight screen lets a reader mistake. Made-up names and values; all
 * it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const RULES = { rangeRaise: 2, surpriseRaise: 3, surpriseTest: 5, coverExposed: 1, coverMost: 2, moveRanges: 1, tables: { ranges: ["Nose", "Room", "Street"].map((name) => ({ name, distance: null })) } };
const foe = (/** @type {string} */ key, name = key) => ({ key, name, type: /** @type {const} */ ("npc"), system: { resources: { health: { min: 0, value: 5, max: 5 } } } });

test("a turn goes once, and never to the fallen", { tag: ["@antagonist.fights.10", "@antagonist.fights.11"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras antagonist turns", [
    { key: "hero", name: "Bram", type: "pc", own: true },
    { key: "second", name: "Isolde", type: "pc", own: true },
    foe("thug", "Thug"),
    foe("archer", "Archer"),
  ]);
  const { turns } = ids;
  const fight = () => gm.evaluate((id) => {
    const c = /** @type {any} */ (game).combats.get(id);
    return { round: c.round, up: c.combatant?.id ?? "", left: Object.fromEntries(c.combatants.map((/** @type {any} */ x) => [x.id, x.system.passingTurnsRemaining])) };
  }, ids.combat);
  /** the card of the turn that is on, once it is there */
  const cardOf = async (/** @type {string} */ who, /** @type {number} */ round) => {
    const find = () => gm.evaluate(([combat, from, n]) => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => {
      const pass = m.getFlag("sots-extras", "pass");
      return pass?.combat === combat && pass.from === from && pass.round === n;
    })?.id ?? "", /** @type {const} */ ([ids.combat, turns[who], round]));
    await expect.poll(find).not.toBe("");
    return find();
  };
  const press = (/** @type {Page} */ page, /** @type {string} */ message, /** @type {string[]} */ to, round = false) => page.evaluate(async ([id, all, next]) => {
    const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
    await Promise.all(all.map((c) => relay("pass", { message: id, to: c, round: next })));
  }, /** @type {const} */ ([message, to.map((k) => turns[k]), round]));
  const health = (/** @type {string} */ key, /** @type {number} */ n) => gm.evaluate(([uuid, value]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.resources.health.value": value }), /** @type {const} */ ([ids.tokens[key], n]));
  const hide = (/** @type {string} */ key, /** @type {boolean} */ hidden) => gm.evaluate(([combat, id, on]) => /** @type {any} */ (game).combats.get(combat).combatants.get(id).update({ hidden: on }), /** @type {const} */ ([ids.combat, turns[key], hidden]));
  try {
    // two names pressed at the same moment: the first has the turn, and the other keeps theirs
    await press(gm, await cardOf("hero", 1), ["second", "thug"]);
    await expect.poll(async () => (await fight()).up).toBe(turns.second);
    const card = await cardOf("second", 1);
    expect((await fight()).left[turns.thug]).toBe(1);

    // the card of a turn follows who falls, stands up again, or is out of sight
    const offered = (/** @type {string} */ name) => player.locator(`#sidebar #chat [data-message-id="${card}"] [data-sots-pass]`, { hasText: name });
    await expect(offered("Thug")).toHaveCount(1);
    await health("thug", 0);
    await expect(offered("Thug")).toHaveCount(0);
    await health("thug", 5);
    await expect(offered("Thug")).toHaveCount(1);
    await hide("archer", true);
    await expect(offered("Archer")).toHaveCount(0);
    await hide("archer", false);
    await expect(offered("Archer")).toHaveCount(1);
    await health("thug", 0);
    await expect(offered("Thug")).toHaveCount(0);

    // a press that was on its way as the thug fell gives it nothing; the next one counts
    await press(player, card, ["thug"]);
    await press(player, card, ["archer"]);
    await expect.poll(async () => (await fight()).up).toBe(turns.archer);

    // the round's last turn, pressed twice at once: one round further, not two
    await press(gm, await cardOf("archer", 1), ["hero", "second"], true);
    await cardOf("hero", 2);
    const now = await fight();
    expect([now.round, now.up, now.left[turns.second]]).toEqual([2, turns.hero, 1]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("being surprised ends with the round, and cover does not", { tag: "@antagonist.fights.6" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras antagonist surprise", [{ key: "hero", name: "Bram", type: "pc", own: true }, foe("thug", "Thug")]);
  const now = () => gm.evaluate((uuid) => {
    const { surprised, cover } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.flags["sots-extras"]?.now ?? {};
    return [surprised ?? 0, cover?.health ?? 0];
  }, ids.tokens.hero);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const card = player.locator("#sots-extras-carousel .is-card");
    await card.locator("[data-field=surprised]").check();
    await expect.poll(now).toEqual([3, 0]);
    await card.locator("[data-field=cover][data-track=health]").selectOption("1");
    await expect.poll(now).toEqual([3, 1]);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), ids.combat);
    await expect.poll(now).toEqual([0, 1]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("foes of one name are told apart and aimed at with the keys, and the steps say who is caught", { tag: ["@antagonist.fights.7", "@antagonist.fights.20"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras antagonist names", [
    { key: "hero", name: "Bram", type: "pc", own: true },
    foe("three", "Longnamed Wharf Prowler 3"),
    foe("four", "Longnamed Wharf Prowler 4"),
  ]);
  const { turns } = ids;
  /** Whether the last letter of a name stands inside the room the name has. */
  const endShows = (/** @type {import("@playwright/test").Locator} */ name) => name.evaluate((el) => {
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let last = /** @type {Text|null} */ (null);
    while (texts.nextNode()) last = /** @type {Text} */ (texts.currentNode);
    if (!last) return false;
    const range = document.createRange();
    range.setStart(last, last.length - 1);
    range.setEnd(last, last.length);
    return range.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1;
  });
  const bar = (/** @type {Page} */ page) => page.locator("#sots-extras-carousel");
  try {
    // in the row of portraits, then under the coins
    const portrait = bar(player).locator(`.sots-carousel-turn[data-combatant-id="${turns.four}"] .sots-carousel-name`);
    await expect(portrait).toHaveText("Longnamed Wharf Prowler 4");
    await expect.poll(() => endShows(portrait)).toBe(true);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const coin = bar(player).locator(`[data-map="${turns.hero}"] [data-map-coin][data-combatant-id="${turns.four}"]`);
    await expect(coin.locator(".sots-carousel-name")).toHaveText("Longnamed Wharf Prowler 4");
    await expect.poll(() => endShows(coin.locator(".sots-carousel-name"))).toBe(true);

    // a coin is a button: Enter does what a click on it does. Core breaks on a target it has not drawn yet
    await player.waitForFunction(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.every((/** @type {any} */ x) => x.targetArrows));
    await expect(coin).not.toHaveClass(/is-targeted/u);
    await coin.focus();
    await player.keyboard.press("Enter");
    await expect(coin).toHaveClass(/is-targeted/u);

    // the third step's words name the side that may be caught, as the button pressed does
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).update({ turn: null }), ids.combat);
    const steps = bar(gm).locator(".sots-opening");
    await steps.locator("[data-open-do=step][data-n='3']").first().click();
    await steps.locator("[data-open-do=side][data-id=heroes]").click();
    await expect(steps).toContainText("The heroes might be caught off guard");
    await steps.locator("[data-open-do=side][data-id=foes]").click();
    await expect(steps).toContainText("The foes might be caught off guard");
  } finally {
    await strikeFight(gm, player, ids);
  }
});
