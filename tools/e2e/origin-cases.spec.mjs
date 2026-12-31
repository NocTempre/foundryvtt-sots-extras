/**
 * What the antagonist broke in the Ancestry and Profession designers and in
 * the walk that gives them (tests/antagonist/designers.json), a test each.
 * Made-up names; all it made is deleted and every switch is put back.
 */
import { closeDetached, detached, expect, test } from "./fixtures.mjs";
import { hands } from "./hand/hands.mjs";
import { openWalk, stepRows } from "./walk.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras origin case";
const SWITCHES = ["ancestries", "ownProfessions", "divineMagic"];
/** The numbers the checks count with, made up. */
const RULES = { buildBonus: 1, buildPlayers: 3, originAbilities: 4, originLeast: 2, originBest: 3 };

/** @type {any} the world's rules values and switches, put back after each */
let was = null;

/** Closes what is open and deletes what the checks made. */
const clean = (/** @type {Page} */ gm, kinds = ["actors", "items"]) => gm.evaluate(async ([name, of]) => {
  const g = /** @type {any} */ (game);
  for (const app of [...foundry.applications.instances.values()]) {
    if (!(app instanceof foundry.applications.api.DocumentSheetV2)) continue;
    // a design a failed test left changed asks first: nothing of it is kept
    const answer = setInterval(() => /** @type {HTMLElement|null} */ (document.querySelector(".sots-roll-dialog button[data-action=drop]"))?.click(), 50);
    await app.close(/** @type {any} */ ({ animate: false }));
    clearInterval(answer);
  }
  await /** @type {any} */ (foundry.applications.instances.get("sots-extras-reference-heroSteps"))?.close();
  for (const kind of of) for (const d of g[kind].filter((/** @type {any} */ x) => x.name.includes(name))) await d.delete();
}, /** @type {const} */ ([NAME, kinds]));

test.beforeEach(async ({ gm }) => {
  await clean(gm);
  was = await gm.evaluate((keys) => {
    const { settings } = /** @type {any} */ (game);
    return { rules: settings.get("sots-extras", "rules"), on: Object.fromEntries(keys.map((k) => [k, settings.get("sots-extras", k)])) };
  }, SWITCHES);
  await gm.evaluate(async ([values, tables, keys]) => {
    const { settings } = /** @type {any} */ (game);
    await settings.set("sots-extras", "rules", { ...values, tables });
    for (const key of keys) await settings.set("sots-extras", key, key !== "divineMagic");
  }, /** @type {const} */ ([RULES, { heroSteps: stepRows("profession", "investigative"), buildPoints: [{ players: "3", points: 4 }] }, SWITCHES]));
});

test.afterEach(async ({ gm }) => {
  await clean(gm);
  await gm.evaluate(async ({ rules, on }) => {
    const { settings } = /** @type {any} */ (game);
    await settings.set("sots-extras", "rules", rules);
    for (const [key, to] of Object.entries(on)) await settings.set("sots-extras", key, to);
  }, was);
});

/** A new hero, once its abilities are on it. */
const hero = (/** @type {Page} */ gm, /** @type {Record<string, number>} */ ranks = {}, sheet = {}, owner = "") => gm.evaluate(async ([name, has, flags, user]) => {
  const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name: `${name} hero`, type: "pc", ownership: user ? { [user]: 3 } : {}, flags: { "sots-extras": { sheet: flags } } });
  for (let i = 0; i < 100 && pc.items.size < 35; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  const at = (/** @type {string} */ key) => pc.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === key).id;
  await pc.updateEmbeddedDocuments("Item", Object.entries(has).map(([key, n]) => ({ "_id": at(key), "system.rating": n, "system.pool": n })));
  return String(pc.id);
}, /** @type {const} */ ([NAME, ranks, sheet, owner]));

/** An Ancestry with an ability of its own, or a Profession. */
const origin = (/** @type {Page} */ gm, /** @type {string} */ called, /** @type {Record<string, unknown>} */ system) => gm.evaluate(async ([name, sys]) => {
  const { Item } = /** @type {any} */ (foundry.documents);
  const abilities = [...sys.abilities];
  if (sys.kind === "ancestry") abilities.unshift((await Item.create({ name: `Ancestry (${name})`, type: "investigativeAbility", ownership: { default: 2 }, system: { categoryId: "Ancestry", min: 0, max: 5 } })).uuid);
  return String((await Item.create({ name, type: "sots-extras.origin", ownership: { default: 2 }, system: { ...sys, abilities } })).uuid);
}, /** @type {const} */ ([`${NAME} ${called}`, /** @type {any} */ (system)]));

const ANCESTRY = { kind: "ancestry", abilities: ["vigilance", "skulduggery", "prophecy"], forbidden: ["servility"] };

/** What a hero has: its origins, its ranks by name, and its Investigative points. */
const held = (/** @type {Page} */ gm, /** @type {string} */ id) => gm.evaluate(async ([a, name]) => {
  const pc = /** @type {any} */ (game).actors.get(a);
  const { buildOf } = await import(new URL("/modules/sots-extras/scripts/sheet/hero-build.mjs", location.href).href);
  const short = (/** @type {any} */ i) => i.name.replace(`${name} `, "");
  const line = buildOf(pc)?.lines.find((/** @type {any} */ l) => l.key === "investigative");
  return {
    origins: pc.items.filter((/** @type {any} */ i) => i.type === "sots-extras.origin").map(short),
    ranks: Object.fromEntries(pc.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && i.system.rating > 0).map((/** @type {any} */ i) => [short(i), i.system.rating])),
    points: line ? [line.have, line.of] : null,
  };
}, /** @type {const} */ ([id, NAME]));

/** Its origins and ranks, and nothing beside them. */
const whole = async (/** @type {Page} */ gm, /** @type {string} */ id) => {
  const { origins, ranks } = await held(gm, id);
  return { origins, ranks };
};

/** Puts ranks in an ability a hero has, by a part of its name. */
const rank = async (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {string} */ part, /** @type {number} */ n) => {
  // an Ancestry's own ability comes after the Ancestry
  await gm.waitForFunction(([a, p]) => /** @type {any} */ (game).actors.get(a).items.some((/** @type {any} */ i) => i.type === "investigativeAbility" && i.name.includes(p)), [id, part]);
  await gm.evaluate(([a, p, to]) => /** @type {any} */ (game).actors.get(a).items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && i.name.includes(p)).update({ "system.rating": to, "system.pool": to }), /** @type {const} */ ([id, part, n]));
};

const show = (/** @type {Page} */ page, /** @type {string} */ id) => page.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), id);

/** The walk on a hero, at a step. */
async function walkAt(/** @type {Page} */ page, /** @type {string} */ id, /** @type {number} */ step) {
  await show(page, id);
  const { walk } = await openWalk(page);
  // the step it stands on has no line to press
  if (await walk.locator("tr.is-here").getAttribute("data-step") !== String(step)) await walk.locator(`tr[data-step="${step}"] .sots-walk-line`).click();
  return walk;
}

test("a Profession says which of its abilities waits for an optional rule", { tag: ["@antagonist.designers.2"] }, async ({ gm }) => {
  const made = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry);
    const had = g.packs.get("world.sots-web-pelgrane-equipment");
    const pack = had ?? await F.documents.collections.CompendiumCollection.createCompendium({ type: "Item", label: `${name} pack`, name: "sots-web-pelgrane-equipment" });
    const [item] = await F.documents.Item.createDocuments([{ name: `${name} miracles`, type: "investigativeAbility", system: { categoryId: "Sorcerer", min: 0, max: 5 }, flags: { "sots-extras": { import: { id: "web-pelgrane.houseAbility.ability1" } } } }], { pack: pack.collection });
    const { readItems } = await import(new URL("/modules/sots-extras/scripts/rules/option-items.mjs", location.href).href);
    await readItems();
    return { uuid: item.uuid, had: Boolean(had) };
  }, NAME);
  try {
    const priest = await origin(gm, "priest", { kind: "profession", abilities: [made.uuid, "leechcraft", "prophecy", "spirit-sight"] });
    const walk = await walkAt(gm, await hero(gm), 1);
    await walk.locator("[name=profession]").selectOption(priest);
    await expect(walk.locator(".sots-walk-gives li")).toHaveCount(4);
    await expect(walk.locator(".sots-walk-gives li", { hasText: "miracles" })).toContainText("rule is off");
    await expect(walk.locator(".sots-walk-gives li", { hasText: "Leechcraft" })).not.toContainText("rule is off");
  } finally {
    await gm.evaluate(async ([uuid, had]) => {
      const doc = await /** @type {any} */ (foundry).utils.fromUuid(uuid);
      if (had) await doc.delete();
      else await /** @type {any} */ (game).packs.get("world.sots-web-pelgrane-equipment").deleteCompendium();
    }, /** @type {const} */ ([made.uuid, made.had]));
  }
});

test("Human again, or another Ancestry, leaves nothing of the first on a new hero", { tag: ["@antagonist.designers.3"] }, async ({ gm }) => {
  const [owl, cat] = [await origin(gm, "owl", ANCESTRY), await origin(gm, "cat", ANCESTRY)];
  const id = await hero(gm, { vigilance: 1 });
  const walk = await walkAt(gm, id, 0);
  const pick = walk.locator("[name=ancestry]");
  await pick.selectOption(owl);
  await expect(walk.locator(".sots-walk-gives li")).toHaveCount(4);
  await rank(gm, id, "owl", 2);
  await pick.selectOption(cat);
  await expect.poll(() => whole(gm, id)).toEqual({ origins: ["cat"], ranks: { Vigilance: 1 } });
  await rank(gm, id, "cat", 2);
  await pick.selectOption("");
  await expect.poll(() => whole(gm, id)).toEqual({ origins: [], ranks: { Vigilance: 1 } });
  await walk.locator('tr[data-step="1"] .sots-walk-line').click();
  await expect(walk.locator("[name=profession]"), "it asks for a Profession again").toHaveValue("");
});

test("a hero who changes in play keeps the bonus point", { tag: ["@antagonist.designers.4"] }, async ({ gm }) => {
  const trade = await origin(gm, "trade", { kind: "profession", abilities: ["vigilance", "skulduggery", "prophecy", "leechcraft"] });
  const owl = await origin(gm, "owl", ANCESTRY);
  const id = await hero(gm, { vigilance: 3, skulduggery: 2 });
  await show(gm, id);
  const { drop } = hands(gm);
  const at = gm.locator(".sots-hero:not(.sots-foe) .sots-tracks").first();
  await gm.evaluate(async ([a, u]) => {
    const { giveOrigin } = await import(new URL("/modules/sots-extras/scripts/sheet/origin.mjs", location.href).href);
    await giveOrigin(/** @type {any} */ (game).actors.get(a), await /** @type {any} */ (foundry).utils.fromUuid(u));
  }, /** @type {const} */ ([id, trade]));
  expect((await held(gm, id)).points).toEqual([5, 5]);
  await drop(at, { type: "Item", uuid: owl });
  const board = gm.locator(".sots-give");
  // two of the ranks in Vigilance go to what it is now
  await board.locator(".sots-give-row", { hasText: "Vigilance" }).locator("[data-stack='-1']").click();
  await board.locator(".sots-give-row", { hasText: "owl" }).locator("[data-stack='1']").click();
  await board.locator("button[data-action=ok]").click();
  await expect.poll(() => held(gm, id)).toMatchObject({ origins: ["trade", "owl"], ranks: { "Ancestry (owl)": 1, "Vigilance": 2, "Skulduggery": 2 }, points: [5, 5] });
});

test("a player gives an own hero an Ancestry while it is made, and not in play", { tag: ["@antagonist.designers.6"] }, async ({ gm, player }) => {
  const owl = await origin(gm, "owl", ANCESTRY);
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const board = player.locator(".sots-give");
  const { drop } = hands(player);
  const at = player.locator(".sots-hero:not(.sots-foe) .sots-tracks").first();

  const fresh = await hero(gm, { vigilance: 1 }, {}, user);
  await player.waitForFunction((a) => /** @type {any} */ (game).actors.get(a)?.isOwner, fresh);
  await show(player, fresh);
  await drop(at, { type: "Item", uuid: owl });
  await expect(board).toContainText("Begin with it");
  await expect(board.locator("[name=way]"), "a change in play is the GM's to allow").toHaveCount(1);
  await board.locator("button[data-action=ok]").click();
  await expect.poll(async () => (await held(gm, fresh)).origins).toEqual(["owl"]);
  // the pen is there only for who may make an item of their own
  const making = (await openWalk(player)).walk;
  await making.locator('tr[data-step="0"] .sots-walk-line').click();
  await expect(making.locator("[name=ancestry]")).toBeEnabled();
  const may = await player.evaluate(() => Boolean(/** @type {any} */ (foundry).utils.getDocumentClass("Item").canUserCreate(/** @type {any} */ (game).user)));
  await expect(making.locator("[data-action=editWalk]")).toBeVisible({ visible: may });
  await player.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close());
  await player.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.close(), fresh);

  const old = await hero(gm, { vigilance: 1 }, { advanceEarned: 2 }, user);
  await player.waitForFunction((a) => /** @type {any} */ (game).actors.get(a)?.isOwner, old);
  await show(player, old);
  await drop(at, { type: "Item", uuid: owl });
  await expect(player.locator("#notifications .notification").last()).toContainText("the GM");
  await expect(board).toHaveCount(0);
  expect((await held(gm, old)).origins).toEqual([]);
  const { walk } = await openWalk(player);
  await walk.locator('tr[data-step="0"] .sots-walk-line').click();
  await expect(walk.locator("[name=ancestry]")).toBeDisabled();
  await player.evaluate(async (a) => {
    await /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close();
    await /** @type {any} */ (game).actors.get(a).sheet.close();
  }, old);
});

test("every ability whose ranks must move is in sight at once", { tag: ["@antagonist.designers.7"] }, async ({ gm }) => {
  const owl = await origin(gm, "owl", ANCESTRY);
  const id = await hero(gm, { "servility": 2, "ridiculous-luck": 1, "vigilance": 1 });
  await show(gm, id);
  await gm.setViewportSize({ width: 1366, height: 768 });
  try {
    await hands(gm).drop(gm.locator(".sots-hero:not(.sots-foe) .sots-tracks").first(), { type: "Item", uuid: owl });
    const board = gm.locator(".sots-give");
    await expect(board.locator(".sots-give-row")).toHaveCount(6);
    const names = await board.locator(".sots-give-row > b").allTextContents();
    expect(names.slice(0, 3).map((n) => n.replace(`${NAME} `, "")), "what is new, then what has to go").toEqual(["Ancestry (owl)", "Servility", "Vigilance"]);
    const list = await board.locator("fieldset").evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(list, "nothing hides below the edge").toBeLessThanOrEqual(1);
    const box = await board.boundingBox();
    expect(Number(box?.y) + Number(box?.height)).toBeLessThanOrEqual(768);
    await gm.screenshot({ path: "aia-tmp/shots/origins/7-ranks.png" });
    await board.locator(".window-header [data-action=close]").click();
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
  }
});

test("a hero has one Ancestry, also when another comes over them in play", { tag: ["@antagonist.designers.8"] }, async ({ gm }) => {
  const [owl, cat] = [await origin(gm, "owl", ANCESTRY), await origin(gm, "cat", ANCESTRY)];
  const id = await hero(gm);
  const walk = await walkAt(gm, id, 0);
  await walk.locator("[name=ancestry]").selectOption(owl);
  await expect(walk.locator(".sots-walk-gives li")).toHaveCount(4);
  await rank(gm, id, "owl", 2);
  await hands(gm).drop(gm.locator(".sots-hero:not(.sots-foe) .sots-tracks").first(), { type: "Item", uuid: cat });
  const board = gm.locator(".sots-give");
  for (const [who, by] of [["owl", "-1"], ["cat", "1"]]) for (let i = 0; i < 2; i++) await board.locator(".sots-give-row", { hasText: who }).locator(`[data-stack='${by}']`).click();
  await board.locator("button[data-action=ok]").click();
  await expect.poll(() => whole(gm, id)).toEqual({ origins: ["cat"], ranks: { "Ancestry (cat)": 2 } });
  await expect(gm.locator(".sots-hero:not(.sots-foe) [data-category=Ancestry] .sots-row"), "the first one's own ability is gone").toHaveCount(1);
});

test("a rule turned off, a new name and a deleted design leave a hero whole", async ({ gm }) => {
  const owl = await origin(gm, "owl", ANCESTRY);
  const id = await hero(gm);
  const walk = await walkAt(gm, id, 0);
  await walk.locator("[name=ancestry]").selectOption(owl);
  await expect(walk.locator(".sots-walk-gives li")).toHaveCount(4);
  // no rank in its own ability, and it can be raised later
  const row = gm.locator(".sots-hero:not(.sots-foe) [data-category=Ancestry] .sots-row");
  await expect(row).toHaveCount(1);
  await rank(gm, id, "owl", 2);
  const made = { origins: ["owl"], ranks: { "Ancestry (owl)": 2 }, points: [2, 5] };
  await expect.poll(() => held(gm, id)).toEqual(made);
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "ancestries", false));
  await expect(walk.locator("[name=ancestry]")).toBeDisabled();
  await expect(walk.locator("[name=ancestry]")).toHaveValue(owl);
  expect(await held(gm, id)).toEqual(made);
  // the design is called something else, its own ability with it, and then both are gone
  const { open, type } = hands(gm);
  const form = await open(owl);
  await type(form.locator("[name=name]"), `${NAME} heron`);
  await form.locator("button[type=submit]").click();
  await expect(gm.locator("#notifications .notification").last()).toContainText("is saved");
  expect(await held(gm, id)).toEqual(made);
  await clean(gm, ["items"]);
  await show(gm, id);
  await expect(row).toHaveCount(1);
  expect(await held(gm, id)).toEqual(made);
});

test("an example changed in the window is dragged only once it is saved as a copy", { tag: ["@antagonist.designers.14"] }, async ({ gm }) => {
  const { open, type } = hands(gm);
  const uuid = await gm.evaluate(async () => {
    const pack = /** @type {any} */ (game).packs.get("sots-extras.sheet-professions");
    return String((await pack.getDocuments())[0].uuid);
  });
  const form = await open(uuid);
  const drags = () => form.locator(".sots-design-drag").evaluate((el) => {
    const event = new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() });
    el.dispatchEvent(event);
    return !event.defaultPrevented && Boolean(event.dataTransfer?.getData("text/plain"));
  });
  expect(await drags()).toBe(true);
  await type(form.locator("[name=note]"), "Something new.");
  expect(await drags(), "it would bring the one without the change").toBe(false);
  await expect(gm.locator("#notifications .notification").last()).toContainText("copy");
  await form.locator(".window-header [data-action=close]").click();
  await gm.locator(".sots-roll-dialog button[data-action=drop]").last().click();
  await expect(form).toHaveCount(0);
});

test("a design left by closing its detached browser window comes back into the game with the question", async ({ gm }) => {
  const { open, type } = hands(gm);
  const uuid = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry.documents.Item).create({ name: `${name} apart`, type: "sots-extras.origin" })).uuid, NAME);
  const form = await open(uuid);
  await type(form.locator("[name=note]"), "Not saved yet.");
  const leave = async () => {
    const other = await detached(gm, (u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).sheet.detachWindow(), uuid);
    await expect(form).toHaveCount(0);
    return other;
  };
  await closeDetached(await leave());
  await expect(form.locator("[name=note]")).toHaveValue("Not saved yet.");
  const asked = gm.locator("dialog.sots-roll-dialog");
  await asked.locator("[data-action=close]").click();
  await expect(asked).toHaveCount(0);
  await expect(form, "the question left alone leaves the design open").toBeVisible();
  await expect(form.locator("[name=note]"), "with the pen still on").toBeEnabled();
  // half typed as the window goes, and saved from the question
  const other = await leave();
  await other.locator("[name=note]").fill("Half typed.");
  await closeDetached(other);
  await expect(form.locator("[name=note]")).toHaveValue("Half typed.");
  await asked.locator("button[data-action=save]").click();
  await expect(form).toHaveCount(0);
  await open(uuid);
  await expect(form.locator("[name=note]")).toHaveValue("Half typed.");
});

test("Social abilities are no profession an Ancestry draws from", { tag: ["@antagonist.designers.15"] }, async ({ gm }) => {
  const uuid = await origin(gm, "owl", { kind: "ancestry", abilities: ["vigilance", "laws-and-traditions", "charm"] });
  const form = await hands(gm).open(uuid);
  await expect(form.locator("[data-check=Printed]")).toContainText("from 1 professions");
  await expect(form.locator("[data-check=Printed]")).toHaveAttribute("data-state", "bad");
});

test("a design turned into the other kind and back keeps the ability of its own", { tag: ["@antagonist.designers.16"] }, async ({ gm }) => {
  const uuid = await origin(gm, "owl", ANCESTRY);
  const read = () => gm.evaluate((u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).system.toObject(), uuid);
  const before = await read();
  const form = await hands(gm).open(uuid);
  await form.locator("[name=kind]").selectOption("profession");
  await expect(form.locator("[data-own]")).toHaveCount(0);
  await form.locator("[name=kind]").selectOption("ancestry");
  await expect(form.locator("[name='own.name']")).toHaveValue(`Ancestry (${NAME} owl)`);
  await form.locator("button[type=submit]").click();
  await expect(gm.locator("#notifications .notification").last()).toContainText("is saved");
  expect((await read()).abilities).toEqual(before.abilities);
});

test("a swap a Profession allows keeps the bonus point", { tag: ["@antagonist.designers.17"] }, async ({ gm }) => {
  const trade = await origin(gm, "trade", { kind: "profession", abilities: ["vigilance", "skulduggery", "prophecy", "leechcraft"], pieces: [{ is: "swap", text: "For the studious.", abilities: ["prophecy", "forgotten-lore"] }] });
  const id = await hero(gm, { "vigilance": 2, "forgotten-lore": 2 });
  const walk = await walkAt(gm, id, 1);
  await walk.locator("[name=profession]").selectOption(trade);
  await expect(walk.locator(".sots-walk-gives li", { hasText: "in place of" })).toContainText("Forgotten Lore");
  await expect.poll(async () => (await held(gm, id)).points).toEqual([4, 5]);
  // both of them are more than the swap allows
  await rank(gm, id, "Prophecy", 1);
  await expect.poll(async () => (await held(gm, id)).points).toEqual([5, 4]);
});
