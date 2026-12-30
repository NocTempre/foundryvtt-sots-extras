/**
 * The foe sheet's hand controls for what the importer writes: a track's typed
 * low end survives a circle click, its per-Hero mark is a checkbox, and a
 * pool is picked as one of the foe's General abilities (its rank the pool's
 * most). Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const FOE = "sots-extras foe sheet foe";

test("the GM sets a foe's low end, per-Hero mark and ranked General ability by hand", { tag: ["@core.81.6", "@core.155.6", "@core.157.4"] }, async ({ gm }) => {
  try {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      const foe = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", system: { resources: { health: { min: -5, value: 6, max: 6 } } } });
      await foe.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 680 } });
    }, FOE);
    const sheet = gm.locator(".sots-foe");
    const health = () => gm.evaluate((n) => ({ ...(/** @type {any} */ (game).actors.getName(n).system.resources.health) }), FOE);

    // in play a pip's click marks the value and keeps the typed low end; Edit turns the fields on again
    const edit = sheet.locator("[data-action=toggleLock]");
    await edit.click();
    await sheet.locator("[data-what=health] [data-action=track][data-n='3']").click();
    await expect.poll(health).toMatchObject({ value: 3, min: -5 });
    await edit.click();

    // per Hero is a checkbox
    await sheet.locator("input[name='flags.sots-extras.foe.perHero.health']").check();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "foe")?.perHero?.health, FOE)).toBe(true);
    // and the sheet says so when it is only read
    await edit.click();
    await expect(sheet.locator("[data-what=health]")).toContainText("per Hero");
    await expect(sheet.locator("[data-what=morale]")).not.toContainText("per Hero");
    await sheet.locator("[data-what=health]").screenshot({ path: "aia-tmp/shots/foe-sheet-per-hero.png" });
    await edit.click();
    // made whole for the players' heroes, once
    const heroes = await gm.evaluate(async (/** @type {string} */ name) => {
      const g = /** @type {any} */ (game);
      const user = g.users.find((/** @type {any} */ u) => !u.isGM).id;
      for (const n of [1, 2]) await /** @type {any} */ (foundry).documents.Actor.create({ name: `${name} hero ${n}`, type: "pc", ownership: { default: 0, [user]: 3 } });
      const count = g.actors.filter((/** @type {any} */ a) => a.type === "pc" && a.hasPlayerOwner).length;
      await g.actors.getName(name).sheet.render({ force: true });
      return count;
    }, FOE);
    const whole = sheet.locator("[data-what=health] [data-action=scale]");
    await expect(whole).toHaveText(`×${heroes}`);
    await sheet.screenshot({ path: "aia-tmp/shots/foe-sheet-controls.png" });
    const most = (await health()).max;
    await whole.click();
    await expect.poll(health).toMatchObject({ value: most * heroes, max: most * heroes, min: -5 });
    await expect(whole).toHaveCount(0);
    await gm.evaluate(async ([name, max]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(`${name} hero`))) await a.delete();
      await g.actors.getName(name).update({ "system.resources.health": { min: -5, value: 3, max } });
    }, /** @type {const} */ ([FOE, most]));

    // a foe with no Morale at all: its numbers step away, and come back
    const none = sheet.locator("input[name='flags.sots-extras.foe.none.morale']");
    const morale = sheet.locator("[name='system.resources.morale.max']");
    await none.check();
    await expect(morale).toHaveCount(0);
    await expect(sheet.locator("input[name='system.stats.moraleThreshold']")).toBeDisabled();
    await sheet.screenshot({ path: "aia-tmp/shots/foe-sheet-none.png" });
    await none.uncheck();
    await expect(morale).not.toHaveCount(0);

    // at the size it opens, nothing runs past the paper
    expect(await sheet.evaluate((el) => [el, ...el.querySelectorAll(".window-content, .window-content *")].filter((x) => getComputedStyle(x).overflowX === "auto" && x.scrollWidth > x.clientWidth + 1).map((x) => x.getAttribute("class")))).toEqual([]);

    // a new pool picked as Burglary takes its name; its most is the rank
    await sheet.locator("[data-action=addPool]").click();
    const pool = sheet.locator(".sots-foe-pools [data-entry]").last();
    await pool.locator("select[data-pool-field=key]").selectOption("burglary");
    await expect(pool.locator("input[data-pool-field=name]")).toHaveValue("Burglary");
    await pool.locator("input[data-pool-field=max]").fill("10");
    await pool.locator("input[data-pool-field=max]").press("Tab");
    await expect
      .poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => ({ key: p.key, name: p.name, value: p.value, max: p.max })), FOE))
      .toEqual([{ key: "burglary", name: "Burglary", value: 10, max: 10 }]);
    await sheet.locator(".sots-foe-pools").screenshot({ path: "aia-tmp/shots/foe-pools.png" });
  } finally {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, FOE);
  }
});

test("quick work on a foe's sheet is all kept", async ({ gm }) => {
  const name = "sots-extras quick foe";
  const id = await gm.evaluate(async (n) => {
    const npc = await /** @type {any} */ (foundry.documents.Actor).create({ name: n, type: "npc" });
    await npc.sheet.render({ force: true });
    return npc.id;
  }, name);
  try {
    const foe = gm.locator(".sots-foe");
    const pool = () => gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "foe")?.pools?.[0], id);
    await foe.locator("[data-action=addPool]").click();
    await expect.poll(pool).toBeTruthy();
    // a most and a count typed at once: neither undoes the other
    await foe.locator("[data-pool-field=max]").evaluate((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      const count = /** @type {HTMLInputElement} */ (input.closest("[data-entry]")?.querySelector("[data-pool-field=value]"));
      for (const [field, n] of /** @type {const} */ ([[input, "3"], [count, "2"]])) {
        field.value = n;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await expect.poll(async () => {
      const p = await pool();
      return [p.value, p.max];
    }).toEqual([2, 3]);
    // a Threshold half typed while the sheet redraws is still there, and is saved on leaving the field
    const field = foe.locator("[name='system.stats.hitThreshold']");
    await field.fill("4");
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).sheet.render(), id);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("4");
    await field.blur();
    await expect.poll(() => gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).system.stats.hitThreshold, id)).toBe(4);
    // the same number typed again changes nothing; the next field, entered just before a redraw, still takes what is typed
    await field.fill("4");
    const armor = foe.locator("[name='system.stats.armor']");
    await armor.focus();
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).update({ "system.stats.moraleThreshold": 5 }), id);
    await expect(foe.locator("[name='system.stats.moraleThreshold']")).toHaveValue("5");
    await expect(armor).toBeFocused();
    await gm.keyboard.type("2");
    await armor.blur();
    await expect.poll(() => gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).system.stats.armor, id)).toBe(2);
  } finally {
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x)?.delete(), id);
  }
});

test("without Edit pressed a foe is only played, and still written to", async ({ gm }) => {
  const name = "sots-extras locked foe";
  const id = await gm.evaluate(async (n) => {
    const npc = await /** @type {any} */ (foundry.documents.Actor).create({
      name: n, type: "npc",
      system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: 0, value: 9, max: 9 }, morale: { min: 0, value: 6, max: 6 } } },
      flags: { "sots-extras": { foe: { reward: 2, pools: [{ id: "p", name: "Made-up dread", value: 3, max: 3 }], alt: { armor: { n: 5, when: "in a made-up shell", on: false } } } } },
      items: [{ name: "Made-up howl", type: "sots-extras.ability", system: { kind: "special", cost: 1, pool: "p" } }, { name: "Made-up claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 2 } }],
    });
    await npc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 760 } });
    return npc.id;
  }, name);
  try {
    const foe = gm.locator(`#FoeSheet-Actor-${id}`);
    const actor = () => gm.evaluate((x) => {
      const a = /** @type {any} */ (game).actors.get(x);
      return { health: a.system.resources.health.value, pool: a.getFlag("sots-extras", "foe").pools[0].value, reward: a.getFlag("sots-extras", "foe").reward, alt: a.getFlag("sots-extras", "foe").alt.armor.on };
    }, id);
    const turn = () => foe.locator("[data-action=toggleLock]").click();
    const setup = foe.locator(".sots-track-floor, .sots-per-hero, .sots-add, .sots-add-attack, .sots-pool-key, .sots-special-pool, .sots-remove:not([data-action=endEffect])").filter({ visible: true });
    await expect(setup).not.toHaveCount(0);
    await foe.screenshot({ path: "aia-tmp/shots/foe-unlocked.png" });
    await turn();
    await expect(foe).toHaveClass(/is-locked/u);
    await expect(setup).toHaveCount(0);
    await expect(foe.locator("[name^='system.'], [name=name], [data-item-field], [data-pool-field=max]")).toHaveCount(0);
    await expect(foe.locator("[data-stat=hitThreshold]")).toHaveText("4");
    await foe.screenshot({ path: "aia-tmp/shots/foe-locked.png" });
    // played on: a pip of a track and of a pool, a number it has at times, and what is in effect
    await foe.locator("[data-what=health] [data-action=track][data-n='7']").click();
    await foe.locator("[data-action=pool][data-n='2']").click();
    await foe.locator("[data-alt-field=on]").check();
    await foe.locator(".sots-in-effect [data-entry]").hover();
    await foe.locator(".sots-in-effect [data-action=endEffect]").click();
    await expect.poll(actor).toMatchObject({ health: 7, pool: 2, alt: true });
    await expect(foe.locator(".sots-in-effect [data-action=endEffect]")).toHaveCount(0);
    // damage, and a number changed by what is not the sheet
    await gm.evaluate(async (x) => {
      const { hurt } = await import(new URL("/modules/sots-extras/scripts/sheet/track-test.mjs", location.href).href);
      const a = /** @type {any} */ (game).actors.get(x);
      await hurt(a, "health", 3);
      await a.update({ "system.stats.hitThreshold": 6 });
    }, id);
    await expect(foe.locator("[data-stat=hitThreshold]")).toHaveText("6");
    await expect.poll(async () => (await actor()).health).toBe(4);
    await turn();
    await expect(foe).not.toHaveClass(/is-locked/u);
    await expect(setup).not.toHaveCount(0);
    await expect(foe.locator("[name='system.stats.hitThreshold']")).toHaveValue("6");
  } finally {
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x)?.delete(), id);
  }
});
