/**
 * Locked controls: what can't be changed now is greyed in its place with the
 * reason beside it, a player can go no further, and the GM's right click
 * changes it by hand, says so, and puts it back. Each window that locks
 * something is opened once: the optional rules (then every one of them forced
 * on in a world without its book), an attack, a ward, a clue, moved ranks, the
 * party's shared abilities, an Ancestry and a ghost. Made-up values; all it
 * made is deleted. Pictures go to aia-tmp/shots/locks.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";
import { openWalk, stepRows } from "./walk.mjs";

const SHOTS = "aia-tmp/shots/locks";
const NAME = "sots-extras locks check";
const RULES = {
  halfDivisor: 2, handRange: 2, swayRange: 2, wardDivisor: 2, ghostRanks: 2, advanceMove: 1, advancePoints: 1,
  tables: { heroSteps: stepRows("investigative"), wards: [1, 2, 3].map((n) => ({ uses: n, band: 1, most: null })), ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })) },
};

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

/** Runs a function of the module's on an actor or item, by uuid, and leaves the window it opens standing. */
const run = (/** @type {Page} */ page, /** @type {string} */ file, /** @type {string} */ name, /** @type {string} */ uuid) => page.evaluate(async ([at, what, of]) => {
  const module = await import(new URL(`/modules/sots-extras/scripts/${at}`, location.href).href);
  void module[what](of ? /** @type {any} */ (foundry).utils.fromUuidSync(of) : undefined);
}, /** @type {const} */ ([file, name, uuid]));

/** Nothing of a lock is cut off or squeezed: its reason and its key stand inside the window, and a pick list can be read. */
async function whole(/** @type {Locator} */ lock) {
  expect(await lock.evaluate((el) => {
    const edge = /** @type {Element} */ (el.closest(".window-content")).getBoundingClientRect();
    const lists = [...el.querySelectorAll("select")].filter((s) => s.offsetWidth < 90).map(() => "a pick list too narrow to read");
    const out = [...el.querySelectorAll(":scope > small, :scope > [data-lock-key]")].filter((x) => x.getBoundingClientRect().right > edge.right || x.scrollWidth > x.clientWidth + 1).map((x) => `${x.localName} cut off`);
    return [...lists, ...out];
  })).toEqual([]);
}

/** A locked control: greyed, its reason read, and opened by the GM's right click. */
async function opened(/** @type {Locator} */ lock, /** @type {string} */ why) {
  await expect(lock).toContainText(why);
  await whole(lock);
  await expect(lock.locator("input:not([type=hidden]), select").first()).toBeDisabled();
  await lock.click({ button: "right", force: true });
  await expect(lock).toContainText("by hand");
  await whole(lock);
  await expect(lock.locator("input:not([type=hidden]), select").first()).toBeEnabled();
}

const close = async (/** @type {Locator} */ window) => {
  await window.locator("[data-action=close]").first().click();
  await expect(window).toHaveCount(0);
};

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true });
});

test("an optional rule without its book is locked, and every one forced on breaks nothing", { tag: ["@antagonist.locks.3"] }, async ({ gm, player }) => {
  const all = await gm.evaluate(async () => {
    const { FROM } = await import(new URL("/modules/sots-extras/scripts/rules/option-on.mjs", location.href).href);
    return Object.fromEntries(FROM.flatMap((/** @type {any} */ f) => f.options).map((/** @type {string} */ k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)]));
  });
  const kept = (/** @type {string} */ key) => gm.evaluate((k) => /** @type {any} */ (game).settings.get("sots-extras", k), key);
  const window = gm.locator(".sots-options");
  /** @type {string|undefined} */
  let hero;
  try {
    await run(gm, "rules/options-app.mjs", "openOptions", "");
    await expect(window.locator(".sots-option").first()).toBeVisible();
    // every rule has its switch, with its book or without
    await expect(window.locator("[role=switch]")).toHaveCount(Object.keys(all).length);
    const locked = window.locator(".sots-lock");
    test.skip(await locked.count() === 0, "every book and article is imported in this world");
    await window.screenshot({ path: `${SHOTS}/options-locked.png` });
    const key = String(await locked.first().locator("[role=switch]").getAttribute("name"));
    const lock = window.locator(".sots-lock", { has: gm.locator(`[name=${key}]`) });
    await opened(lock, "not imported");
    await lock.locator("[role=switch]").check();
    await expect.poll(() => kept(key)).toBe(true);
    await window.screenshot({ path: `${SHOTS}/options-open.png` });
    // it still says so once the window is opened anew
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-options")?.close());
    await expect(window).toHaveCount(0);
    await run(gm, "rules/options-app.mjs", "openOptions", "");
    await expect(lock).toContainText("by hand");
    await lock.locator("[data-lock-key]").click();
    await expect.poll(() => kept(key)).toBe(false);
    await expect(lock).toContainText("not imported");
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-options")?.close());

    // all of them on, with no values from any book: the sheets and the rules open, for both seats
    const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
    hero = await gm.evaluate(async ([keys, owner]) => {
      for (const k of keys) await /** @type {any} */ (game).settings.set("sots-extras", k, true);
      const a = await /** @type {any} */ (foundry).documents.Actor.create({ name: "sots-extras locks hero", type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
      for (let i = 0; i < 100 && a.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      return a.id;
    }, /** @type {const} */ ([Object.keys(all), user]));
    for (const page of [gm, player]) {
      await page.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), hero);
      await expect(page.locator(".sots-hero").first()).toBeVisible();
      await page.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), hero);
      // a roll with every blank number in it comes to a number
      await page.evaluate(async (id) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
      }, hero);
      const board = page.locator(".sots-roll-dialog");
      await expect(board.locator("[name=difficulty]")).toBeVisible();
      expect(await board.innerText()).not.toMatch(/NaN|undefined|null/u);
      await board.locator("[name=difficulty]").fill("4");
      await board.locator("button[data-action=ok]").click();
      await expect(board).toHaveCount(0);
      expect(await page.locator("#sidebar .chat-message").last().innerText()).not.toMatch(/NaN|undefined|null/u);
    }
    await gm.evaluate(async () => {
      const { type: Rules } = /** @type {any} */ (game).settings.menus.get("sots-extras.rules");
      await new Rules().render({ force: true });
    });
    const rules = gm.locator(".sots-rules");
    await expect(rules).toBeVisible();
    // what the forced rules need stands there, blank for the GM to fill
    await expect(rules.locator("input[type=number]").first()).toBeAttached();
    await gm.screenshot({ path: `${SHOTS}/rules-forced.png` });
    await close(rules);
  } finally {
    await gm.evaluate(async ([was, id]) => {
      const g = /** @type {any} */ (game);
      for (const app of [...foundry.applications.instances.values()]) if (/^sots-extras-(?:options|rules)/u.test(app.id)) await app.close();
      for (const [k, v] of Object.entries(was)) await g.settings.set("sots-extras", k, v);
      await g.actors.get(id)?.delete();
    }, /** @type {const} */ ([all, hero ?? ""]));
  }
});

test("what a rule locks in a roll, a ward, a clue, moved ranks, the party, a new hero and a ghost, the GM may change by hand", { tag: ["@antagonist.locks.8", "@antagonist.locks.10", "@antagonist.locks.19"] }, async ({ gm, player }) => {
  test.slow();
  const weapon = { kind: "attack", ability: "warfare", tracks: ["health"], ranges: [1], damage: { modifier: 0, fixed: 0 } };
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 6, "Athletics": 6, "Charm": 2, "Forgotten Lore": 3, "Health": 8, "Morale": 8 }, items: [
      { name: "Bolt thrower", type: "sots-extras.ability", system: { ...weapon, tags: ["Reload 2"] }, flags: { "sots-extras": { unloaded: 2 } } },
      { name: "Letter opener", type: "sots-extras.ability", system: weapon },
    ] },
    { key: "friend", name: "Friend", type: "pc", abilities: { Health: 8, Morale: 8 } },
    { key: "foe", name: "Foe", type: "npc", system: { stats: { hitThreshold: 4, armor: 0 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const hero = `Actor.${ids.actors.hero}`;
  const leave = await asParty(gm, [ids.actors.hero, ids.actors.friend]);
  const ancestries = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "ancestries"));
  /** @type {string|undefined} */
  let clue;
  try {
    await gm.evaluate(async ([rules, combat, hero, friend]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      // the friend stands at the far end
      await g.combats.get(combat).setFlag("sots-extras", "field", { ranges: { [[hero, friend].sort().join("-")]: 5 } });
    }, /** @type {const} */ ([RULES, ids.combat, ids.turns.hero, ids.turns.friend]));

    // an attack: the weapon to load says so in its own line; a player can't pick it, and has no lock to press
    const attack = async (/** @type {Page} */ page) => {
      await aimAt(page, ids.tokens.foe);
      await page.evaluate(async (id) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
      }, ids.actors.hero);
      return page.locator(".sots-roll-dialog");
    };
    const theirs = await attack(player);
    await expect(theirs.locator("[name=weapon] option:disabled")).toHaveText("Bolt thrower (2 actions to reload)");
    await expect(theirs.locator("[data-lock-key]")).toHaveCount(0);
    await theirs.locator("[name=weapon]").click({ button: "right" });
    await expect(theirs.locator("[name=weapon] option:disabled")).toHaveCount(1);
    await close(theirs);
    const board = await attack(gm);
    const pick = board.locator("[name=weapon]");
    await expect(pick.locator("option:disabled")).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/attack-locked.png` });
    await pick.click({ button: "right" });
    await expect(pick.locator("option:disabled")).toHaveCount(0);
    await pick.selectOption({ label: "Bolt thrower (2 actions to reload)" });
    const after = board.locator(".sots-lock-after", { has: gm.locator("[name='forced.weapon']") });
    await expect(after).toContainText("by hand");
    await gm.screenshot({ path: `${SHOTS}/attack-open.png` });
    // put back, the loaded one is picked; opened again, the roll says what was changed
    await after.locator("[data-lock-key]").click();
    await expect(pick.locator("option:checked")).not.toContainText("to reload");
    await expect(pick.locator("option:disabled")).toHaveCount(1);
    await pick.click({ button: "right" });
    await pick.selectOption({ label: "Bolt thrower (2 actions to reload)" });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(gm.locator("#sidebar .chat-message").last()).toContainText("By hand, though locked: the weapon");

    // a ward: the friend is too far for it
    await run(gm, "rules/weave.mjs", "weaveWard", hero);
    const weave = gm.locator(".sots-ward-dialog");
    const far = weave.locator(".sots-lock");
    await expect(far).toHaveCount(1);
    await weave.screenshot({ path: `${SHOTS}/ward-locked.png` });
    await opened(far, "out of reach");
    await far.locator("input:not([type=hidden])").check({ force: true });
    await weave.screenshot({ path: `${SHOTS}/ward-open.png` });
    await far.locator("[data-lock-key]").click();
    await expect(far.locator("input:not([type=hidden])")).not.toBeChecked();
    // by the keyboard alone: the key keeps its place under the finger
    await far.locator("[data-lock-key]").focus();
    await gm.keyboard.press("Enter");
    await expect(far).toContainText("by hand");
    await expect(far.locator("[data-lock-key]")).toBeFocused();
    await far.locator("input:not([type=hidden])").check({ force: true });
    await weave.locator("button[data-action=ok]").click();
    await expect(weave).toHaveCount(0);
    const told = gm.locator("#sidebar .chat-message").last();
    await expect(told).toContainText("By hand, though locked: Friend");
    const over = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "wards") ?? {}).map((/** @type {any} */ w) => w.who.length), ids.actors.hero);
    await expect.poll(over).toEqual([2]);

    // a clue the hero has: unlocked and unticked, it is taken back
    clue = await gm.evaluate(async ([name, id]) => {
      const { giveClue } = await import(new URL("/modules/sots-extras/scripts/adventure/found.mjs", location.href).href);
      const item = await /** @type {any} */ (foundry).documents.Item.create({ name, type: "sots-extras.clue", system: { text: "A made-up clue." } });
      await giveClue(item, [/** @type {any} */ (game).actors.get(id)]);
      return String(item.uuid);
    }, /** @type {const} */ ([NAME, ids.actors.hero]));
    const has = () => gm.evaluate(async (uuid) => {
      const { findersOf } = await import(new URL("/modules/sots-extras/scripts/adventure/copies.mjs", location.href).href);
      return findersOf(/** @type {any} */ (foundry).utils.fromUuidSync(uuid)).map((/** @type {any} */ a) => a.id);
    }, String(clue));
    expect(await has()).toEqual([ids.actors.hero]);
    await run(gm, "adventure/found.mjs", "giveDialog", clue);
    const give = gm.locator(".sots-give");
    await expect(give.locator(".sots-lock")).toHaveCount(1);
    await expect(give).toContainText("unlock and untick one to take it back");
    await give.screenshot({ path: `${SHOTS}/clue-locked.png` });
    await opened(give.locator(".sots-lock"), "has it");
    await give.locator(".sots-lock input[type=checkbox]").uncheck();
    await give.screenshot({ path: `${SHOTS}/clue-open.png` });
    await give.locator("button[data-action=ok]").click();
    await expect.poll(has).toEqual([]);
    await expect(gm.locator("#notifications")).toContainText("taken back from");

    // moved ranks: an Investigative one goes to a General ability by hand alone
    const ranks = () => gm.evaluate((id) => Object.fromEntries(["Charm", "Athletics", "Health", "Morale"].map((n) => [n, /** @type {any} */ (game).actors.get(id).items.getName(n).system.rating])), ids.actors.hero);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "flags.sots-extras.sheet.advanceEarned": 9 }), ids.actors.hero);
    await run(gm, "sheet/advance.mjs", "spendAdvance", hero);
    const rise = gm.locator(".sots-roll-dialog");
    await rise.locator("summary", { hasText: /move/iu }).click();
    const line = rise.locator(".sots-move-line").first();
    /** Picks an ability by its name: the choices say its ranks too. */
    const choose = async (/** @type {Locator} */ list, /** @type {string} */ name) => list.selectOption(await list.locator("option", { hasText: name }).first().getAttribute("value"));
    await choose(line.locator("[name=moveFrom]"), "Charm");
    const to = line.locator("[name=moveTo]");
    await expect(to.locator("optgroup[label*='another kind']").first()).toBeAttached();
    await rise.screenshot({ path: `${SHOTS}/ranks-locked.png` });
    await to.click({ button: "right" });
    await choose(to, "Athletics");
    await line.locator("[name=moveStays]").fill("1");
    await rise.screenshot({ path: `${SHOTS}/ranks-open.png` });
    await rise.locator("button[data-action=ok]").click();
    await expect.poll(ranks).toMatchObject({ Charm: 1, Athletics: 7 });

    // the party's shared ability: its group is locked once a hero has ranks, and theirs goes along
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const party = g.actors.get(g.settings.get("sots-extras", "party"));
      const { takeTemporary } = await import(new URL("/modules/sots-extras/scripts/sheet/temporary.mjs", location.href).href);
      const entry = { id: "lockscheck0", name: "Raft steering", group: "General", ranks: 5 };
      await party.setFlag("sots-extras", "temporary", [entry]);
      await takeTemporary(g.actors.get(id), entry, 2);
      await party.sheet.render({ force: true, position: { left: 200, top: 20 } });
    }, ids.actors.hero);
    const party = gm.locator(".sots-party");
    const group = party.locator("[data-temporary] .sots-lock", { has: gm.locator("[data-field=group]") });
    await toPageOf(group);
    await group.scrollIntoViewIfNeeded();
    await party.screenshot({ path: `${SHOTS}/party-locked.png` });
    await opened(group, "ranks are taken");
    const raft = () => gm.evaluate((id) => {
      const i = /** @type {any} */ (game).actors.get(id).items.getName("Raft steering");
      return [i?.type, i?.system.categoryId, i?.system.rating, i?.system.pool];
    }, ids.actors.hero);
    await group.locator("select").selectOption("Sentinel");
    await expect.poll(raft).toEqual(["investigativeAbility", "Sentinel", 2, 2]);
    await expect(group).toContainText("by hand");
    await party.screenshot({ path: `${SHOTS}/party-open.png` });
    await group.locator("[data-lock-key]").click();
    await expect.poll(raft).toEqual(["generalAbility", "General", 2, 2]);
    await expect(group).toContainText("ranks are taken");
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.close();
    });

    // a new hero's Ancestry, while its optional rule is off
    await gm.evaluate(async ([id, name]) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "ancestries", false);
      await /** @type {any} */ (foundry).documents.Item.create({ name: `${name} Reedfolk`, type: "sots-extras.origin", system: { kind: "ancestry" } });
      await /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 10, top: 10 } });
    }, /** @type {const} */ ([ids.actors.friend, NAME]));
    const { walk, close: closeWalk } = await openWalk(gm);
    const ancestry = walk.locator(".sots-lock", { has: gm.locator("[name=ancestry]") });
    // a hero with ranks opens further on
    await walk.locator('tr[data-step="0"] .sots-walk-line').click();
    await expect(ancestry).toBeVisible();
    await walk.screenshot({ path: `${SHOTS}/ancestry-locked.png` });
    await opened(ancestry, "the rule is off");
    await ancestry.locator("select").selectOption({ label: `${NAME} Reedfolk` });
    const origins = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.filter((/** @type {any} */ i) => i.type === "sots-extras.origin").length, ids.actors.friend);
    await expect.poll(origins).toBe(1);
    await expect(ancestry).toContainText("by hand");
    await walk.screenshot({ path: `${SHOTS}/ancestry-open.png` });
    await ancestry.locator("[data-lock-key]").click();
    await expect.poll(origins).toBe(0);
    await expect(ancestry).toContainText("the rule is off");
    await closeWalk();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.friend);

    // a ghost: what all stays with it is locked, and what the GM takes by hand is told and undone
    await run(gm, "rules/fate.mjs", "playGhost", hero);
    const ghost = gm.locator(".sots-ghost-board");
    const locks = ghost.locator(".sots-lock");
    await expect(locks).toHaveCount(3);
    await ghost.screenshot({ path: `${SHOTS}/ghost-locked.png` });
    const morale = ghost.locator(".sots-lock", { hasText: "Morale" });
    await opened(morale, "all stay");
    await morale.locator("input[type=range]").fill("5");
    await expect(morale.locator("output")).toHaveText("5 / 8");
    // its ranks are not among those the rules take
    await expect(ghost.locator(".sots-soul-count")).toContainText("0 / 2");
    await opened(locks.first(), "all stay");
    await expect(locks.first().locator("input[type=range]").first()).toBeVisible();
    await ghost.screenshot({ path: `${SHOTS}/ghost-open.png` });
    await ghost.locator("button[data-action=ok]").click();
    await expect(ghost).toHaveCount(0);
    await expect.poll(ranks).toMatchObject({ Morale: 5, Health: 8, Charm: 1 });
    await expect(gm.locator("#sidebar .chat-message").last()).toContainText("By hand, though locked: Morale");
  } finally {
    await leave();
    await gm.evaluate(async ([uuid, name, on]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "ancestries", on);
      await g.items.find((/** @type {any} */ i) => i.uuid === uuid)?.delete();
      for (const i of g.items.filter((/** @type {any} */ x) => x.name === `${name} Reedfolk`)) await i.delete();
    }, /** @type {const} */ ([clue ?? "", NAME, ancestries]));
    await strikeFight(gm, player, ids);
  }
});
