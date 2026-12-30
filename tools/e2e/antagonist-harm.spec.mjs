/**
 * What the antagonist found in harm and healing: a bad wound that heals slower
 * until the hero is back at 0, one hit asked for twice, a poison that adds to
 * a fire, a hazard with nobody in it, a broken Morale taken back, a traitor
 * who fights on, a disease that is over, and a ghost with few ranks. Made-up
 * values; all it made is deleted.
 */
import { cardsIn, each, expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const bands = (/** @type {string} */ a) => [{ name: `${a} whole` }, { name: `${a} sore`, edge: 2, penalty: 1 }, { name: `${a} bad`, edge: 5, penalty: 2 }, { name: `${a} gone`, edge: 9 }];
const card = (/** @type {Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
const rules = (/** @type {Page} */ gm, /** @type {any} */ values) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), values);
/** Sets a hero's Health or Morale. */
const setTrack = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {string} */ name, /** @type {number} */ n) => gm.evaluate(([a, k, to]) => /** @type {any} */ (game).actors.get(a).items.find((/** @type {any} */ i) => i.name === k && i.system.linkToResource).update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([id, name, n]));
const poolOf = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {string} */ name) => gm.evaluate(([a, k]) => /** @type {any} */ (game).actors.get(a).items.getName(k).system.pool, /** @type {const} */ ([id, name]));

test("a bad wound heals slower until the hero is back at 0, and no longer", { tag: ["@antagonist.harm.1", "@antagonist.harm.2"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras slow healing", [
    { key: "healer", name: "Mira", type: "pc", own: true, abilities: { "Bind Wounds": 12, "Health": 10 } },
    { key: "bad", name: "Oren", type: "pc", own: true, abilities: { Health: 10 } },
    { key: "sore", name: "Tamsin", type: "pc", own: true, abilities: { Health: 10 } },
  ]);
  const { healer, bad, sore } = ids.actors;
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [healer, bad, sore]);
    await rules(gm, { healOther: 3, healSelf: 1, healDivisor: 3, tables: { healthBands: bands("Health") } });
    const band = (/** @type {Page} */ page, /** @type {string} */ id) => page.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "bands")?.find((/** @type {any} */ b) => b.track === "health")?.band, id);
    // one was badly wounded and is on the way back, the other never was: both stand at -4
    await setTrack(gm, bad, "Health", -6);
    await expect.poll(() => band(gm, bad)).toBe(2);
    await setTrack(gm, bad, "Health", -4);
    await setTrack(gm, sore, "Health", -4);
    await expect.poll(() => band(player, sore)).toBe(1);
    await expect.poll(() => poolOf(player, bad, "Health")).toBe(-4);
    const rises = await gm.evaluate(async (all) => {
      const { heroPenalty } = await import(new URL("/modules/sots-extras/scripts/rules/hero-bands.mjs", location.href).href);
      return all.map((id) => heroPenalty(/** @type {any} */ (game).actors.get(id)).map((/** @type {any} */ r) => r.n));
    }, [bad, sore]);
    expect(rises).toEqual([[2], [1]]);

    const dialog = player.locator(".sots-roll-dialog");
    const open = async () => {
      await expect(dialog).toHaveCount(0);
      await player.evaluate(async (id) => {
        const { healWith } = await import(new URL("/modules/sots-extras/scripts/rules/healing.mjs", location.href).href);
        void healWith(/** @type {any} */ (game).actors.get(id).items.getName("Bind Wounds"));
      }, healer);
      await expect(dialog).toBeVisible();
    };
    await open();
    await dialog.locator("[name=patient]").selectOption(`Actor.${bad}`);
    await dialog.locator("[name=points]").fill("2");
    await expect(dialog.locator("[name=amount]")).toHaveValue("2");
    await expect(dialog.locator(".sots-heal-works")).toContainText("until Health is back at 0");
    await dialog.locator("[name=patient]").selectOption(`Actor.${sore}`);
    await expect(dialog.locator("[name=amount]")).toHaveValue("6");
    // four points bring the first to 0, and each of the next two restores in full
    await dialog.locator("[name=patient]").selectOption(`Actor.${bad}`);
    await dialog.locator("[name=points]").fill("6");
    await expect(dialog.locator("[name=amount]")).toHaveValue("10");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => poolOf(gm, bad, "Health")).toBe(6);
    await expect.poll(() => band(gm, bad)).toBe(0);

    // a fall that never was: its Undo takes the slow healing back too
    await setTrack(gm, sore, "Health", -6);
    await expect.poll(() => band(gm, sore)).toBe(2);
    await card(gm, "is Health bad.").locator("[data-sots-band-undo]").click();
    await expect.poll(() => poolOf(gm, sore, "Health")).toBe(-4);
    await expect.poll(() => band(gm, sore)).toBe(1);
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});

test("a hit lands once, a poison adds to a fire, and a hazard says when nobody is in it", { tag: ["@antagonist.harm.5", "@antagonist.harm.17", "@antagonist.harm.18"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras hit once", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Health: 10 } },
    { key: "foe", name: "Shade", type: "npc", system: { resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const { hero } = ids.actors;
  try {
    await rules(gm, { tables: { hazards: [{ kind: "Tumble", each: 4 }] } });

    // a second request for a hit comes in while the first is still being written
    await gm.evaluate(async (id) => {
      const { postHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm.mjs", location.href).href);
      await postHarm({ name: "A made-up slate", formula: "3", on: /** @type {any} */ (game).actors.get(id), track: "health", bare: true });
    }, hero);
    const slate = card(gm, "A made-up slate");
    await expect(slate.locator("[data-sots-apply=health]")).toBeEnabled();
    await slate.locator("[data-sots-apply=health]").evaluate((el) => {
      const button = /** @type {HTMLButtonElement} */ (el);
      Hooks.once("updateItem", () => {
        button.disabled = false;
        button.click();
      });
      button.click();
    });
    await expect(slate.locator(".sots-card-done")).toHaveText("3 applied to Health");
    await cardsIn(gm);
    expect(await poolOf(gm, hero, "Health")).toBe(7);

    // a poison that makes the rest worse, and a fire, which is not that poison
    await gm.evaluate(async (uuid) => {
      const { kindOf, putOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      const { putHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm-effect.mjs", location.href).href);
      const { actor } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
      await putOn(actor, kindOf("poisonMore", 2), { ability: "leechcraft" });
      await putHarm(actor, { from: "burns", name: "A made-up fire", harm: { formula: "3", rounds: 2, more: 0, lower: [], adds: 0, long: false }, bare: true });
      await /** @type {any} */ (game).combat.nextRound();
    }, ids.tokens.foe);
    await expect(card(gm, "A made-up fire").locator("[data-sots-apply]")).toContainText("5 to Health");

    const dialog = gm.locator(".sots-hazard-dialog");
    const open = async () => {
      await expect(dialog).toHaveCount(0);
      await gm.evaluate(() => {
        /** @type {any} */ (globalThis).ui.controls.controls.sotsRun.tools.hazards.onChange(new Event("x"));
      });
      await expect(dialog).toBeVisible();
    };
    await open();
    for (const box of await each(dialog.locator("[name=who]:checked"))) await box.uncheck();
    await dialog.locator("button[data-action=ok]").click();
    await expect(gm.locator("#notifications .notification", { hasText: "Nobody was chosen" })).toBeVisible();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "Damage: Tumble" })).toHaveCount(0);
    // by the keys alone
    await open();
    const who = dialog.locator("label.checkbox", { hasText: "Mira" }).locator("input");
    if (await who.isChecked()) await who.uncheck();
    await who.focus();
    await gm.keyboard.press("Space");
    await expect(who).toBeChecked();
    await dialog.locator("button[data-action=ok]").click();
    await expect(card(gm, "Damage: Tumble").locator("[data-sots-apply]")).toHaveCount(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a break can be taken back, and a traitor stays in the fight", { tag: ["@antagonist.harm.15"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras broken twice", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Health: 10, Morale: 10 } },
    { key: "foe", name: "Shade", type: "npc" },
  ]);
  const { hero } = ids.actors;
  const morale = (/** @type {number} */ n) => setTrack(gm, hero, "Morale", n);
  const state = () => gm.evaluate(async ([id, combat, turn]) => {
    const { isPastLast } = await import(new URL("/modules/sots-extras/scripts/rules/hero-bands.mjs", location.href).href);
    const g = /** @type {any} */ (game);
    const actor = g.actors.get(id);
    return { broken: actor.getFlag("sots-extras", "sheet")?.broken ?? 0, struck: g.combats.get(combat).combatants.get(turn).defeated, past: isPastLast(actor) };
  }, /** @type {const} */ ([hero, ids.combat, ids.turns.hero]));
  const choices = gm.locator("#sidebar .chat-message [data-sots-broken=yes]");
  try {
    await rules(gm, { brokenBonus: 1, tables: { moraleBands: bands("Morale") } });
    await morale(-10);
    await expect.poll(state).toEqual({ broken: 0, struck: true, past: true });
    // further down, already past the last band: nothing more to choose
    await morale(-12);
    await expect(choices).toHaveCount(1);
    await card(player, "Their player chooses how").locator("[data-sots-broken=yes]").click();
    await expect(card(player, "Times broken: 1.")).toBeVisible();
    await expect.poll(async () => (await state()).broken).toBe(1);
    await card(gm, "Times broken: 1.").getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await state()).broken).toBe(0);

    await morale(2);
    await expect.poll(state).toEqual({ broken: 0, struck: false, past: false });
    await morale(-10);
    await expect.poll(async () => (await state()).struck).toBe(true);
    await card(player, "Their player chooses how").locator("[data-sots-broken=no]").click();
    await expect.poll(state).toEqual({ broken: 0, struck: false, past: false });

    // another time is another choice
    await morale(2);
    await morale(-10);
    await expect.poll(state).toEqual({ broken: 0, struck: true, past: true });
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a disease that is over asks no more, and a ghost gives up no more ranks than it has", { tag: ["@antagonist.harm.7", "@antagonist.harm.19"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras cured early", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Athletics: 6, Health: 10 }, items: [{ name: "The hiccups", type: "equipment", system: { categoryId: "disease", fields: { difficulty: 5, resist: "Health", moves: "day", stage1: "You hiccup.", stage2: "You hiccup loudly." } }, flags: { "sots-extras": { stage: 1 } } }] },
    { key: "foe", name: "Shade", type: "npc" },
  ]);
  const { hero } = ids.actors;
  const stage = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("The hiccups").getFlag("sots-extras", "stage"), hero);
  const days = (/** @type {number} */ n) => gm.evaluate(async ([id, times]) => {
    const { askResist } = await import(new URL("/modules/sots-extras/scripts/rules/diseases.mjs", location.href).href);
    await askResist([/** @type {any} */ (game).actors.get(id)], "day", times);
  }, /** @type {const} */ ([hero, n]));
  try {
    // two days at once: the first test cures it, and the second has nothing left to test
    await days(2);
    const due = card(player, "tests to resist The hiccups, 2 times");
    const dialog = player.locator(".sots-roll-dialog");
    await due.locator("[data-sots-disease=test]").click({ button: "right" });
    await dialog.locator("[name=difficulty]").fill("1");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(stage).toBe(0);
    await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id).items.getName("The hiccups").getFlag("sots-extras", "stage") === 0, hero);
    await expect(dialog).toHaveCount(0);
    await due.locator("[data-sots-disease=test]").click();
    await expect(player.locator("#notifications .notification", { hasText: "They have nothing left to resist." })).toBeVisible();
    await expect(due.locator("[data-sots-disease=test]")).toBeDisabled();
    expect(await stage()).toBe(0);
    await days(1);
    await expect(gm.locator("#sidebar .chat-message", { hasText: "tests to resist The hiccups" })).toHaveCount(1);

    // the rules ask for more ranks than the hero ever had
    await rules(gm, { ghostRanks: 500 });
    await gm.evaluate(async (id) => {
      const { playGhost } = await import(new URL("/modules/sots-extras/scripts/rules/fate.mjs", location.href).href);
      void playGhost(/** @type {any} */ (game).actors.get(id));
    }, hero);
    const parting = gm.locator(".sots-ghost-board");
    await expect(parting).toBeVisible();
    for (const slider of await each(parting.locator("input[type=range]:enabled"))) await slider.fill("0");
    await expect(parting.locator(".sots-soul-count")).toHaveText(/^(?<n>\d+) \/ \k<n> General ranks lost for good\.$/u);
    await parting.locator("[data-action=close]").click();
    await expect(parting).toHaveCount(0);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
