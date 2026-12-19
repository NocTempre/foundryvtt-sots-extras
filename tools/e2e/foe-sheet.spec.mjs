/**
 * The foe sheet's hand controls for what the importer writes: a track's typed
 * low end survives a circle click, its per-Hero mark is a checkbox, and a
 * pool is picked as one of the foe's General abilities (its rank the pool's
 * most). Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const FOE = "sots-extras foe sheet foe";

test("the GM sets a foe's low end, per-Hero mark and ranked General ability by hand", async ({ gm }) => {
  try {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      const foe = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", system: { resources: { health: { min: -5, value: 6, max: 6 } } } });
      await foe.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 680 } });
    }, FOE);
    const sheet = gm.locator(".sots-foe");
    const health = () => gm.evaluate((n) => ({ ...(/** @type {any} */ (game).actors.getName(n).system.resources.health) }), FOE);

    // a circle click marks the value and keeps the typed low end
    await sheet.locator("[data-what=health] [data-action=track][data-n='3']").click();
    await expect.poll(health).toMatchObject({ value: 3, min: -5 });

    // per Hero is a checkbox
    await sheet.locator("input[name='flags.sots-extras.foe.perHero.health']").check();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).getFlag("sots-extras", "foe")?.perHero?.health, FOE)).toBe(true);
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

    // a foe with no Morale at all: its circles and numbers step away, and come back
    const none = sheet.locator("input[name='flags.sots-extras.foe.none.morale']");
    const morale = sheet.locator("[data-what=morale] [data-action=track]");
    await none.check();
    await expect(morale).toHaveCount(0);
    await expect(sheet.locator("input[name='system.stats.moraleThreshold']")).toBeDisabled();
    await sheet.screenshot({ path: "aia-tmp/shots/foe-sheet-none.png" });
    await none.uncheck();
    await expect(morale).not.toHaveCount(0);

    // at the size it opens, nothing runs past the paper
    expect(await sheet.evaluate((el) => [el, ...el.querySelectorAll(".window-content, .window-content *")].filter((x) => getComputedStyle(x).overflowX === "auto" && x.scrollWidth > x.clientWidth + 1).map((x) => x.className))).toEqual([]);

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
    await sheet.locator(".sots-toolbar").screenshot({ path: "aia-tmp/shots/foe-pools.png" });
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
    // a most typed and the count raised at once: neither undoes the other
    await foe.locator("[data-pool-field=max]").evaluate((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      const more = /** @type {HTMLElement} */ (input.closest("[data-entry]")?.querySelector("[data-action=pool][data-step='1']"));
      input.value = "3";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      for (let i = 0; i < 4; i++) more.click();
    });
    await expect.poll(async () => { const p = await pool(); return [p.value, p.max]; }).toEqual([3, 3]);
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
