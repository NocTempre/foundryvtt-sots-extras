/**
 * What the antagonist found on foes: a change of form that healed the foe and
 * an Undo of it that mixed the two forms up, a special paid twice by a double
 * click, a hit an ally helped with that did not break what binds the foe, rows
 * that could not be reordered, and what a tip left out. And the largest foe on
 * the smallest screen. Made-up names and values; all it made is deleted.
 */
import { cardsIn, expect, test, toPageOf } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras antagonist foe";
const special = (/** @type {string} */ name, /** @type {any} */ system) => ({ name, type: "sots-extras.ability", system: { kind: "special", pool: "m", ...system } });
const attack = (/** @type {string} */ name) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 1, tracks: ["health"], damage: { modifier: 1, fixed: 0 } } });
const track = (/** @type {number} */ n) => ({ min: 0, value: n, max: n });
const said = (/** @type {Page} */ page, /** @type {string} */ text) => page.locator("#sidebar #chat .chat-message", { hasText: text });
const live = (/** @type {Page} */ page) => page.locator("#sots-extras-carousel .is-card .sots-foe-card");
/** Gives the foe of a staged fight its turn, and waits for its card. */
const itsTurn = async (/** @type {Page} */ gm, /** @type {Awaited<ReturnType<typeof stageFight>>} */ { combat, turns }) => {
  await gm.evaluate(([id, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(id), turn)), /** @type {const} */ ([combat, turns.foe]));
  await expect(live(gm).locator(".sots-foe-live.is-up")).toBeVisible();
};

test("a foe that turns and turns back is not healed, and an Undo later on puts back all that was there before", { tag: "@antagonist.foes.7" }, async ({ gm }) => {
  const id = await gm.evaluate(async ([name, health, morale, wild, cudgel]) => {
    const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", items: [cudgel, wild], system: { resources: { health, morale }, stats: { hitThreshold: 3, armor: 0 } }, flags: { "sots-extras": { foe: { pools: [{ id: "m", name: "Malus", value: 10, max: 10 }] } } } });
    const { addForm, formsOf, nameForm, turnTo } = await import(new URL("/modules/sots-extras/scripts/rules/foe-forms.mjs", location.href).href);
    await addForm(a);
    const [first, second] = formsOf(a).map((/** @type {any} */ f) => f.id);
    await nameForm(a, first, "Miller");
    await nameForm(a, second, "Wild boar");
    await turnTo(a, second);
    await a.update({ "system.resources.health": { min: 0, value: 20, max: 20 }, "system.stats.hitThreshold": 4 });
    await a.items.getName("Cudgel").update({ name: "Tusks" });
    await turnTo(a, first);
    await a.setFlag("sots-extras", "foe", { locked: true });
    void a.sheet.render({ force: true, position: { left: 40, top: 40 } });
    const bar = /** @type {any} */ (globalThis).ui.sidebar;
    bar.expand();
    bar.changeTab("chat", "primary");
    return String(a.id);
  }, /** @type {const} */ ([NAME, track(8), track(8), special("Turn wild", { cost: 6, does: [{ stat: "form", n: null, lasts: "", of: "" }] }), attack("Cudgel")]));
  const foe = () => gm.evaluate((x) => {
    const a = /** @type {any} */ (game).actors.get(x);
    const { health } = a.system.resources;
    return { health: `${health.value}/${health.max}`, hit: a.system.stats.hitThreshold, malus: a.getFlag("sots-extras", "foe").pools[0].value, items: a.items.map((/** @type {any} */ i) => i.name).sort() };
  }, id);
  const sheet = gm.locator(`#FoeSheet-Actor-${id}`);
  const form = (/** @type {string} */ name) => sheet.locator(".sots-foe-head .sots-foe-forms").getByRole("button", { name });
  const miller = { hit: 3, items: ["Cudgel", "Turn wild"] };
  const boar = { hit: 4, items: ["Turn wild", "Tusks"] };
  try {
    await sheet.locator("[data-action=special]").click();
    await expect.poll(foe).toEqual({ ...boar, health: "20/20", malus: 4 });
    // more than the other form has: turned there and back, it has lost no less
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).update({ "system.resources.health.value": 5 }), id);
    await form("Miller").click();
    await expect.poll(foe).toEqual({ ...miller, health: "0/8", malus: 4 });
    await form("Wild boar").click();
    await expect.poll(foe).toEqual({ ...boar, health: "5/20", malus: 4 });
    // healed and with a point spent since, the special's Undo turns it back to what it was before it, whole
    await gm.evaluate((x) => {
      const a = /** @type {any} */ (game).actors.get(x);
      return a.update({ "system.resources.health.value": 17, "flags.sots-extras.foe.pools": a.getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => ({ ...p, value: 3 })) });
    }, id);
    await said(gm, "Turn wild").last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(foe).toEqual({ ...miller, health: "8/8", malus: 10 });
    await expect(form("Miller")).toHaveAttribute("aria-pressed", "true");
    await expect(form("Wild boar")).toHaveAttribute("aria-pressed", "false");
  } finally {
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x)?.delete(), id);
  }
});

test("a double click pays a special once, a cost of 0 is said, an ally's help counts on what binds the foe, and the eye says what a click does", { tag: ["@antagonist.foes.13", "@antagonist.foes.15", "@antagonist.foes.18"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} played`, [
    { key: "hero", name: "Bram", type: "pc", own: true },
    { key: "foe", name: "Haunt", type: "npc", items: [special("Made-up leap", { cost: 3 }), special("Made-up whim", { asks: true })], system: { stats: { hitThreshold: 3, armor: 0, moraleThreshold: 3, grit: 0 }, resources: { health: track(40), morale: track(40) } },
      flags: { "sots-extras": { foe: { locked: true, pools: [{ id: "m", name: "Malus", value: 20, max: 20 }], ends: { name: "made-up tether", hit: 9, maneuver: false, found: true } } } } },
  ]);
  const malus = () => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.getFlag("sots-extras", "foe").pools[0].value, ids.tokens.foe);
  try {
    await itsTurn(gm, ids);
    const act = (/** @type {string} */ name) => live(gm).locator("[data-action=special]", { hasText: name });
    await act("Made-up leap").dblclick();
    await expect(said(gm, "Made-up leap")).toHaveCount(1);
    await cardsIn(gm);
    await expect(said(gm, "Made-up leap")).toHaveCount(1);
    expect(await malus()).toBe(17);

    // nobody typed what it costs this time: its line says so
    const board = gm.locator(".sots-roll-dialog");
    await act("Made-up whim").click();
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(said(gm, "Made-up whim").last()).toContainText("0 from Malus");
    expect(await malus()).toBe(17);

    // a hit of 8 breaks nothing; with 1 more from an ally it is one of 9
    const strike = async (/** @type {any} */ aid) => {
      const id = await player.evaluate(async ([uuid, hero, more]) => {
        const F = /** @type {any} */ (foundry);
        const roll = await new F.dice.Roll("4").evaluate();
        const card = { kind: "attack", ability: "warfare", tracks: ["health"], rating: 0, targets: [{ uuid, name: "Haunt" }], damage: { formula: "8", total: 8 }, ...more };
        return (await roll.toMessage({ speaker: F.documents.ChatMessage.getSpeaker({ actor: /** @type {any} */ (game).actors.get(hero) }), flavor: "Blow", flags: { "sots-extras": { card } } })).id;
      }, /** @type {const} */ ([ids.tokens.foe, ids.actors.hero, aid]));
      return gm.locator(`#sidebar #chat .chat-message[data-message-id="${id}"]`);
    };
    const alone = await strike({});
    await expect(alone.locator("[data-sots-apply=health]")).toContainText("8");
    await expect(alone.locator("[data-sots-ends]")).toHaveCount(0);
    const helped = await strike({ aid: { 0: { n: 1, dice: 1, by: "Isolde" } } });
    await expect(helped.locator("[data-sots-apply=health]")).toContainText("9");
    await expect(helped.locator("[data-sots-ends]")).toHaveCount(1);

    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", "tracks"));
    const eye = live(gm).locator("[data-action=seen]");
    await expect(eye).toHaveAttribute("aria-label", "What players see of a foe: Health and Morale. Click to change it to: Everything.");
    await eye.click();
    await expect(eye).toHaveAttribute("aria-label", "What players see of a foe: Everything. Click to change it to: Nothing.");
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a foe's rows are put in another order, its numbers say what they are, and a special without its pool is not free", { tag: ["@antagonist.foes.13", "@antagonist.foes.16", "@antagonist.foes.17", "@antagonist.foes.19"] }, async ({ gm }) => {
  const id = await gm.evaluate(async ([name, items]) => {
    const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", items: items.map((/** @type {any} */ x, /** @type {number} */ i) => ({ ...x, sort: (i + 1) * 1000 })), system: { stats: { hitThreshold: 4, armor: 2, moraleThreshold: 3, grit: 1 } }, flags: { "sots-extras": { foe: { pools: [{ id: "m", name: "Malus", value: 9, max: 9 }, { id: "r", name: "Reserve", value: 5, max: 5 }] } } } });
    await a.sheet.render({ force: true, position: { left: 40, top: 10, height: 740 } });
    return String(a.id);
  }, /** @type {const} */ ([NAME, /** @type {any[]} */ ([attack("Hook"), attack("Net"), attack("Oar"), special("Made-up hop", { cost: 1 }), special("Made-up skip", { cost: 2, pool: "r" }), special("Made-up jump", { cost: 3 })])]));
  const sheet = gm.locator(`#FoeSheet-Actor-${id}`);
  const pools = () => gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => `${p.name} ${p.value}`), id);
  const names = (/** @type {string} */ row) => sheet.locator(`${row} [data-item-field=name]`).evaluateAll((all) => all.map((el) => /** @type {HTMLInputElement} */ (el).value));
  try {
    // which row of the box is whose, to the eye and to a screen reader
    const box = sheet.locator(".sots-statbox input");
    expect(await box.evaluateAll((all) => all.map((el) => el.getAttribute("aria-label")))).toEqual(["Health Threshold", "Armor", "Morale Threshold", "Grit"]);
    await box.nth(2).hover();
    await expect(gm.locator("#tooltip")).toHaveText("Morale Threshold");
    await expect(sheet.locator("[data-what=health] .sots-track-floor")).toHaveAttribute("data-tooltip", /out of the fight/u);
    await expect(sheet.locator(".sots-foe-ends label", { hasText: "One hit of" })).toHaveAttribute("data-tooltip", /before Armor/u);

    const toTop = async (/** @type {string} */ row) => {
      const rows = sheet.locator(row);
      await rows.last().scrollIntoViewIfNeeded();
      await rows.last().locator(".sots-handle").dragTo(rows.first());
    };
    await toPageOf(sheet.locator(".sots-specials"));
    await toTop(".sots-foe-attack");
    await expect.poll(() => names(".sots-foe-attack")).toEqual(["Oar", "Hook", "Net"]);
    await toTop(".sots-special");
    await expect.poll(() => names(".sots-special")).toEqual(["Made-up jump", "Made-up hop", "Made-up skip"]);
    await toPageOf(sheet.locator(".sots-foe-pools"));
    await toTop(".sots-foe-pools [data-entry]");
    await expect.poll(pools).toEqual(["Reserve 5", "Malus 9"]);
    await toPageOf(sheet.locator(".sots-specials"));
    // a row dropped on a list of another kind stays where it is
    await sheet.locator(".sots-foe-attack").first().locator(".sots-handle").dragTo(sheet.locator(".sots-special").last());
    await gm.evaluate(async (x) => {
      const { sheet: app } = /** @type {any} */ (game).actors.get(x);
      await app.close();
      await app.render({ force: true });
    }, id);
    await expect.poll(() => names(".sots-foe-attack")).toEqual(["Oar", "Hook", "Net"]);
    expect(await names(".sots-special")).toEqual(["Made-up jump", "Made-up hop", "Made-up skip"]);

    // the pool that paid is gone: the special says it has none, and is not used for nothing
    await toPageOf(sheet.locator(".sots-foe-pools"));
    await sheet.locator(".sots-foe-pools [data-entry=r]").hover();
    await sheet.locator(".sots-foe-pools [data-entry=r] [data-action=removePool]").click();
    await expect.poll(pools).toEqual(["Malus 9"]);
    await expect(sheet.locator(".sots-special").last().locator("[data-item-field=pool]")).toHaveValue("");
    await sheet.locator("[data-action=toggleLock]").click();
    await sheet.locator("[data-action=special]", { hasText: "Made-up skip" }).click();
    await expect(gm.locator("#notifications .notification", { hasText: "pick the pool that pays it" })).toBeVisible();
    await expect(said(gm, "Made-up skip")).toHaveCount(0);
    expect(await pools()).toEqual(["Malus 9"]);
  } finally {
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x)?.delete(), id);
  }
});

test("the largest foe can be played on the smallest screen", { tag: "@antagonist.foes.20" }, async ({ gm, player }) => {
  const size = gm.viewportSize();
  const ids = await stageFight(gm, player, `${NAME} large`, [
    { key: "hero", name: "Bram", type: "pc", own: true },
    { key: "foe", name: "Monster", type: "npc", items: [...["Hook", "Net", "Oar"].map(attack), ...Array.from({ length: 10 }, (_, i) => special(`Made-up trick ${i + 1}`, { cost: 3 }))], system: { resources: { health: track(120), morale: track(120) } },
      flags: { "sots-extras": { foe: { locked: true, refresh: 7, pools: [{ id: "m", name: "Malus", value: 30, max: 30 }] } } } },
  ]);
  try {
    await gm.setViewportSize({ width: 1366, height: 768 });
    await gm.evaluate(async (u) => {
      const { putOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      const { actor } = /** @type {any} */ (globalThis).fromUuidSync(u);
      await actor.update({ name: "The Long and Rather Winding Name of a Made-up Harbour Monster" });
      for (const n of [1, 2, 3, 4]) await putOn(actor, { id: `made-up-${n}`, name: `Made-up mood ${n}`, icon: "icons/svg/daze.svg", stat: "note", how: "least", n: null, lasts: "removed" });
    }, ids.tokens.foe);
    await itsTurn(gm, ids);
    await expect(live(gm).locator(".sots-in-effect [data-entry]")).toHaveCount(4);
    // each can be brought on the screen, with nothing of Foundry's or ours over it
    for (const action of ["notes", "seen", "toggleLock", "defeated"]) {
      const button = live(gm).locator(`[data-action=${action}]`);
      await button.scrollIntoViewIfNeeded();
      await expect.poll(() => button.evaluate((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      }), action).toBe(true);
      await button.focus();
      await expect(button).toBeFocused();
    }
    const over = await live(gm).evaluate((el) => {
      const [name, box] = [".sots-foe-name", ".sots-statbox"].map((q) => /** @type {Element} */ (el.querySelector(q)).getBoundingClientRect());
      return name.right > box.left + 1 && name.bottom > box.top + 1 && name.left < box.right;
    });
    expect(over, "the name lies over the box").toBe(false);
  } finally {
    if (size) await gm.setViewportSize(size);
    await strikeFight(gm, player, ids);
  }
});
