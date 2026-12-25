/**
 * What each seat may see of a foe under each step of the GM's setting, and the
 * foe's own pool read and spent by its place, never its name; and the colour of
 * a foe from the style in use on both seats.
 */
import { expect, test } from "./fixtures.mjs";

const FOE = "Sees test foe";

test("the GM picks what players see of a foe", async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const s = /** @type {any} */ (game).settings;
    return { seen: s.get("sots-extras", "foeSeen"), style: s.get("sots-extras", "style") };
  });
  try {
    await gm.evaluate(async (name) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      const pools = [{ id: "p0", name: "Made up", key: "warfare", value: 2, max: 2 }, { id: "p1", name: "Made up too", value: 5, max: 5 }];
      await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", ownership: { default: 1 }, flags: { "sots-extras": { foe: { pools } } } });
    }, FOE);
    await expect.poll(() => player.evaluate((name) => Boolean(/** @type {any} */ (game).actors.getName(name)), FOE)).toBe(true);
    const seen = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(async (name) => {
      const { seesFoe } = await import(new URL("/modules/sots-extras/scripts/rules/sees.mjs", location.href).href);
      return ["health", "morale", "malus", "threshold", "armor", "grit"].filter((k) => seesFoe(/** @type {any} */ (game).actors.getName(name), k));
    }, FOE);
    const all = ["health", "morale", "malus", "threshold", "armor", "grit"];
    for (const [step, sees] of /** @type {[string, string[]][]} */ ([["none", []], ["tracks", ["health", "morale"]], ["all", all]])) {
      await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", v), step);
      await expect.poll(() => seen(player)).toEqual(sees);
      expect(await seen(gm)).toEqual(all);
    }
    const spent = await gm.evaluate(async (name) => {
      const { malusOf, spendMalus } = await import(new URL("/modules/sots-extras/scripts/rules/malus.mjs", location.href).href);
      const actor = /** @type {any} */ (game).actors.getName(name);
      const first = await spendMalus(actor, 3);
      const rest = await spendMalus(actor, 9);
      return { first: first.spent, changed: first.changes.length, rest: rest.spent, left: malusOf(actor).value, other: actor.getFlag("sots-extras", "foe").pools[0].value };
    }, FOE);
    expect(spent).toEqual({ first: 3, changed: 1, rest: 2, left: 0, other: 2 });

    const color = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => document.documentElement.style.getPropertyValue("--sots-extras-c-foe").trim());
    await gm.evaluate(async (name) => {
      const { lookOf, useStyle, writeStyle } = await import(new URL("/modules/sots-extras/scripts/style/style-doc.mjs", location.href).href);
      const look = lookOf("");
      await useStyle(await writeStyle({ ...look, values: { ...look.values, foe: "#123456" } }, { name, from: "" }));
    }, FOE);
    for (const page of [gm, player]) await expect.poll(() => color(page)).toBe("#123456");
  } finally {
    await gm.evaluate(async ([name, before]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "foeSeen", before.seen);
      await g.settings.set("sots-extras", "style", before.style);
      for (const made of g.tables.filter((/** @type {any} */ x) => x.name === name)) await made.delete();
      await g.actors.getName(name)?.delete();
    }, /** @type {const} */ ([FOE, was]));
  }
});
