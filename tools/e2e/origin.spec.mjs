/**
 * The origin item in its designer: a GM makes an Ancestry from the pieces of
 * another and some of their own, with an ability of its own that comes with
 * it; dropped on a hero, the hero holds a linked copy, the system's occupation
 * takes its name, and the sheet shows it where the Profession is printed. A
 * hero in play may turn into one, and a new one begins with one in the walk.
 * Made-up names; all it made is deleted and every switch is put back.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";
import { hands } from "./hand/hands.mjs";
import { openWalk, stepRows } from "./walk.mjs";

const NAME = "sots-extras origin check";
const SHOTS = "aia-tmp/shots/origins";
const RULE = ["ancestries", "ownProfessions"];

/** Deletes what the checks made, and turns their optional rules off. */
const clean = (/** @type {import("@playwright/test").Page} */ gm, on = false) => gm.evaluate(async ([name, keys, to]) => {
  const g = /** @type {any} */ (game);
  for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close(/** @type {any} */ ({ animate: false }));
  for (const kind of ["actors", "items", "journal"]) for (const d of g[kind].filter((/** @type {any} */ x) => x.name.includes(name))) await d.delete();
  for (const key of keys) await g.settings.set("sots-extras", key, to);
}, /** @type {const} */ ([NAME, RULE, on]));

/** A new hero of the GM's, once its abilities are on it. */
const hero = (/** @type {import("@playwright/test").Page} */ gm, /** @type {string} */ name) => gm.evaluate(async (n) => {
  const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name: n, type: "pc" });
  for (let i = 0; i < 100 && pc.items.size < 35; i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  return pc.id;
}, name);

test("an Ancestry is designed from another's pieces, and comes with an ability of its own", async ({ gm }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await clean(gm, true);
  const { drop, open, type } = hands(gm);
  try {
    const made = await gm.evaluate(async (name) => {
      const { Item, JournalEntry } = /** @type {any} */ (foundry.documents);
      const attack = await Item.create({ name: `${name} claws`, type: "sots-extras.ability", system: { kind: "attack" } });
      const entry = await JournalEntry.create({ name: `${name} faction`, pages: [{ name: "About", type: "text", text: { content: "" } }] });
      const pieces = [["always", "Sees by starlight."], ["spend", "Climbs a wall no one could."], ["always", "Smells rain a day off."]].map(([is, text], i) => ({ is, text, cost: i + 1 }));
      const example = await Item.create({ name: `${name} example`, type: "sots-extras.origin", system: { kind: "ancestry", abilities: ["vigilance", "skulduggery"], stands: ["Ears that turn", ""], pieces, forbidden: ["servility"] } });
      const origin = await Item.create({ name: `${name} owlfolk`, type: "sots-extras.origin" });
      return { attack: attack.uuid, entry: entry.uuid, page: entry.pages.contents[0].uuid, example: example.uuid, origin: origin.uuid };
    }, NAME);
    const form = await open(made.origin);
    const system = () => gm.evaluate((u) => {
      const doc = /** @type {any} */ (foundry).utils.fromUuidSync(u);
      return { name: doc.name, open: doc.ownership.default, ...doc.toObject().system };
    }, made.origin);
    const check = (/** @type {string} */ key) => form.locator(`[data-check=${key}]`);
    await expect(check("Printed")).toHaveAttribute("data-state", "open");

    // three printed abilities, and what each stands for
    for (const [i, key] of ["vigilance", "skulduggery", "prophecy"].entries()) {
      await form.locator("[name='grant.new']").selectOption(key);
      await expect(form.locator("[data-grant]")).toHaveCount(i + 1);
    }
    await type(form.locator("[name='grant.0.stands']"), "A head that turns all the way");
    await expect(check("Printed")).toContainText("3 professions");

    // pieces of the example: put in, taken out, found by a word and by their kind
    const shelf = form.locator(".sots-design-shelf");
    await expect(shelf.locator("[data-offer]")).toHaveCount(4);
    await shelf.locator("[name='show.find']").fill("starlight");
    await expect(shelf.locator("[data-offer]:visible")).toHaveCount(1);
    await shelf.locator("[data-offer]:visible [data-action=offer]").click();
    await expect(form.locator("[data-piece]")).toHaveCount(1);
    await shelf.locator("[name='show.find']").fill("");
    await shelf.locator("[name='show.is']").selectOption("spend");
    await expect(shelf.locator("[data-offer]")).toHaveCount(1);
    await shelf.locator("[data-action=offer]").click();
    await expect(form.locator("[data-piece]")).toHaveCount(2);
    await expect(shelf.locator(".is-in")).toHaveCount(1);
    await shelf.locator("[data-action=offer]").click();
    await expect(form.locator("[data-piece]")).toHaveCount(1);
    await shelf.locator("[data-action=offer]").click();
    await shelf.locator("[name='show.is']").selectOption("");
    // and one of the GM's own
    await form.locator("[data-action=addPiece][data-is=spend]").click();
    await type(form.locator("[name='piece.2.text']"), "Lands without a sound.");
    // its cost is nobody's but the GM's to say
    await expect(form.locator("[name='piece.2.cost']")).toHaveValue("");
    await type(form.locator("[name='piece.2.cost']"), 2);
    // a row moves by its handle
    await form.locator("[data-piece='2'] .sots-design-handle").dragTo(form.locator("[data-piece='1']"));
    await expect(form.locator("[name='piece.1.text']")).toHaveValue("Lands without a sound.");

    // what is dropped joins the list it belongs to, and what has no place is refused
    const at = form.locator(".sots-design-made");
    await drop(at, { type: "Item", uuid: made.example });
    await expect(gm.locator("#notifications .notification", { hasText: "has no place" }).first()).toBeVisible();
    await drop(at, { type: "Item", uuid: made.attack });
    await expect(form.locator("[data-list=attacks]")).toHaveCount(1);
    await drop(at, { type: "JournalEntry", uuid: made.entry });
    await expect(form.locator("[data-list=factions]")).toHaveCount(1);
    await expect(check("Allegiances")).toHaveAttribute("data-state", "ok");
    await drop(at, { type: "JournalEntryPage", uuid: made.page });
    await expect(form.locator("[data-list=ref]")).toHaveCount(1);
    await type(form.locator("[name=armor]"), 2);
    await form.locator("[name=open]").check();
    expect((await system()).abilities, "nothing is written until it is saved").toEqual([]);

    // everything stands in the smallest window, in either font: only its lists scroll
    for (const font of ["foundry", "book"]) {
      await gm.setViewportSize({ width: 1366, height: 768 });
      await gm.evaluate(async ([f, u]) => {
        await /** @type {any} */ (game).settings.set("sots-extras", "fonts", { all: f });
        /** @type {any} */ (foundry).utils.fromUuidSync(u).sheet.setPosition({ left: 100, top: 30 });
      }, /** @type {const} */ ([font, made.origin]));
      const box = await form.boundingBox();
      expect(Number(box?.y) + Number(box?.height)).toBeLessThanOrEqual(768);
      const save = await form.locator("button[type=submit]").boundingBox();
      expect(Number(save?.y) + Number(save?.height)).toBeLessThanOrEqual(Number(box?.y) + Number(box?.height));
      const columns = form.locator(".window-content > :not(.sots-design-foot)");
      const tops = await columns.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(tops, "the three stand side by side").toEqual([tops[0], tops[0], tops[0]]);
      const wide = await columns.evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.classList.value));
      expect(wide, "nothing runs out of its column").toEqual([]);
      await form.screenshot({ path: `${SHOTS}/1-designer-${font}.png` });
    }
    await gm.setViewportSize({ width: 1600, height: 1000 });

    await form.locator("button[type=submit]").click();
    await expect.poll(async () => (await system()).abilities.length).toBe(4);
    const saved = await system();
    expect(saved).toMatchObject({ name: `${NAME} owlfolk`, open: 2, armor: 2, attacks: [made.attack], factions: [made.entry], ref: made.page });
    expect(saved.stands[1]).toBe("A head that turns all the way");
    expect(saved.pieces.map((/** @type {any} */ p) => [p.is, p.text, p.cost, Boolean(p.from)])).toEqual([["always", "Sees by starlight.", 1, true], ["spend", "Lands without a sound.", 2, false], ["spend", "Climbs a wall no one could.", 2, true]]);
    // its own ability is an item, called after it, with what it does
    const own = await gm.evaluate((u) => {
      const i = /** @type {any} */ (foundry).utils.fromUuidSync(u);
      return { name: i.name, type: i.type, group: i.system.categoryId, notes: i.system.notes };
    }, saved.abilities[0]);
    expect(own).toMatchObject({ name: `Ancestry (${NAME} owlfolk)`, type: "investigativeAbility", group: "Ancestry" });
    expect(own.notes).toContain("Lands without a sound.");

    // closed with something unsaved, it asks
    await type(form.locator("[name=note]"), "Never mind.");
    await form.locator(".window-header [data-action=close]").click();
    const asks = gm.locator("dialog.sots-roll-dialog, .sots-roll-dialog").last();
    await expect(asks).toContainText("not saved");
    await asks.locator("button[data-action=drop]").click();
    await expect(form).toHaveCount(0);
    expect((await system()).note).toBe("");
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "fonts", {}));
    await gm.setViewportSize({ width: 1600, height: 1000 });
    await clean(gm);
  }
});

test("a new hero begins with an Ancestry in the walk, and one in play turns into it", async ({ gm }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await clean(gm);
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    const uuid = await gm.evaluate(async (name) => {
      const { Item } = /** @type {any} */ (foundry.documents);
      const own = await Item.create({ name: `Ancestry (${name})`, type: "investigativeAbility", system: { categoryId: "Ancestry", min: 0, max: 5 } });
      return (await Item.create({ name, type: "sots-extras.origin", system: { kind: "ancestry", abilities: [own.uuid, "vigilance", "skulduggery", "prophecy"], forbidden: ["servility"] } })).uuid;
    }, NAME);
    await gm.evaluate((tables) => /** @type {any} */ (game).settings.set("sots-extras", "rules", { tables }), { heroSteps: stepRows("profession", "character") });
    const id = await hero(gm, `${NAME} new`);
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), id);
    const { walk, close } = await openWalk(gm);
    const pick = walk.locator("[name=ancestry]");
    await expect(pick).toBeDisabled();
    await expect(walk.locator("[data-action=editWalk]"), "nothing here to add to").toBeHidden();
    await gm.screenshot({ path: `${SHOTS}/2-start-human.png` });
    // the switch turned on, the walk offers them at once
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "ancestries", true));
    await expect(pick).toBeEnabled();
    await pick.selectOption({ label: NAME });
    await expect(walk.locator(".sots-walk-gives li")).toHaveCount(4);
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    await expect(sheet.locator(".sots-origin-item")).toContainText(NAME);
    await expect(sheet.locator('[data-category="Ancestry"] .sots-row')).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/3-start-ancestry.png` });
    await walk.locator("[aria-label=Next]").click();
    await expect(walk.locator("tr.is-here")).toContainText("stands in place of a Profession");
    await expect(walk.locator('tr[data-step="1"] .sots-walk-mark [data-state]')).toHaveAttribute("data-state", "done");
    await gm.screenshot({ path: `${SHOTS}/4-step-1-ancestry.png` });
    // and Human again
    await walk.locator('tr[data-step="0"] .sots-walk-line').click();
    await pick.selectOption("");
    await expect(sheet.locator(".sots-origin-item")).toHaveCount(0);
    await expect(sheet.locator('[data-category="Ancestry"]')).toHaveCount(0);
    // a new one is designed from here
    await expect(walk.locator("[data-action=design]")).toHaveCount(0);
    await walk.locator("[data-action=editWalk]").click();
    await gm.screenshot({ path: `${SHOTS}/3b-start-editing.png` });
    await walk.locator("[data-action=design]").click();
    await expect(gm.locator(".sots-design")).toBeVisible();
    await gm.evaluate(async () => {
      const s = /** @type {any} */ ([...foundry.applications.instances.values()].find((x) => /** @type {any} */ (x).document?.type === "sots-extras.origin"));
      const doc = s.document;
      await s.close();
      await doc.delete();
    });
    await close();
    await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.close(), id);

    // a hero in play keeps the Profession; the ranks of what is not allowed any more are placed again
    const old = await hero(gm, `${NAME} old`);
    await gm.evaluate(async (a) => {
      const pc = /** @type {any} */ (game).actors.get(a);
      const of = (/** @type {string} */ key) => pc.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === key);
      await pc.updateEmbeddedDocuments("Item", [["servility", 2], ["ridiculous-luck", 1]].map(([key, n]) => ({ "_id": of(String(key)).id, "system.rating": n, "system.pool": n })));
      const { giveOrigin } = await import(new URL("/modules/sots-extras/scripts/sheet/origin.mjs", location.href).href);
      const pack = /** @type {any} */ (game).packs.get("sots-extras.sheet-professions");
      await giveOrigin(pc, (await pack.getDocuments()).find((/** @type {any} */ d) => d.name === "Thief"));
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, old);
    const { drop } = hands(gm);
    await drop(sheet.locator(".sots-tracks").first(), { type: "Item", uuid });
    const board = gm.locator(".sots-give");
    await expect(board).toContainText("Changed in play");
    const bar = await board.locator(".window-header").evaluate((el) => [...el.querySelectorAll(".window-title, .sots-board-head > *")].map((part) => getComputedStyle(part).color));
    expect(new Set(bar).size, "everything on the title bar is of the one colour that reads on it").toBe(1);
    const ok = board.locator("button[data-action=ok]");
    await expect(board.locator("[data-left]")).toHaveText("2 left to place");
    await expect(ok).toBeDisabled();
    await board.locator("[name=way][value=begin]").check();
    await expect(ok).toBeEnabled();
    await board.locator("[name=way][value=play]").check();
    const more = board.locator(".sots-give-row").first().locator("[data-stack='1']");
    await more.click();
    await gm.screenshot({ path: `${SHOTS}/5-in-play.png` });
    await more.click();
    await expect(ok).toBeEnabled();
    await ok.click();
    await expect(sheet.locator(".sots-origin-item")).toHaveCount(2);
    await expect(sheet.locator(".sots-origin-item").first()).toContainText("Thief");
    await expect.poll(() => gm.evaluate((a) => Object.fromEntries(/** @type {any} */ (game).actors.get(a).items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && i.system.rating > 0).map((/** @type {any} */ i) => [i.name, [i.system.rating, i.system.pool]])), old)).toEqual({ [`Ancestry (${NAME})`]: [2, 2], "Ridiculous Luck": [1, 1] });
    await sheet.screenshot({ path: `${SHOTS}/6-changed.png` });

    // with the rule off, it is not given
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "ancestries", false));
    await drop(sheet.locator(".sots-tracks").first(), { type: "Item", uuid });
    await expect(gm.locator("#notifications .notification").last()).toContainText(NAME);
    await expect(board).toHaveCount(0);
  } finally {
    await gm.evaluate(async (rules) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, was);
    await clean(gm);
  }
});

test("an origin item stands on the hero sheet once dropped", async ({ gm }) => {
  await clean(gm, true);
  const first = "vigilance";
  const ids = await gm.evaluate(async ([name, key]) => ({ origin: (await /** @type {any} */ (foundry.documents.Item).create({ name: `${name} ancestry`, type: "sots-extras.origin", system: { kind: "ancestry", abilities: [key], armor: 2 } })).id }), /** @type {const} */ ([NAME, first]));

  // the hero sheet's drop gives the hero a linked copy
  await gm.evaluate(async ([name, id]) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc" });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 1000 } });
    await pc.sheet._onDropItem(new DragEvent("drop"), g.items.get(id));
  }, /** @type {const} */ ([NAME, ids.origin]));
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet.locator(".sots-origin-item")).toContainText(`${NAME} ancestry`);
  await expect(sheet.locator("select.sots-origin")).toHaveValue("ancestry");
  const held = await gm.evaluate(([name, id]) => {
    const pc = /** @type {any} */ (game).actors.getName(name);
    const copy = pc.items.find((/** @type {any} */ i) => i.type === "sots-extras.origin");
    const occupation = pc.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
    return { source: copy?.getFlag("sots-extras", "source"), def: /** @type {any} */ (game).items.get(id).uuid, armor: copy?.system.armor, occupation: occupation?.name };
  }, /** @type {const} */ ([NAME, ids.origin]));
  expect(held.source).toBe(held.def);
  expect(held.armor).toBe(2);
  expect(held.occupation).toBe(`${NAME} ancestry`);

  // the granted ability stays in its own group, its dots in the Ancestry's colour; an ability of the Ancestry's own has a small box under Social
  await gm.evaluate(async ([name, key]) => {
    const pc = /** @type {any} */ (game).actors.getName(name);
    const item = pc.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === key) ?? pc.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && !i.system.linkToResource);
    await pc.items.find((/** @type {any} */ i) => i.type === "sots-extras.origin").update({ "system.abilities": [key] });
    await item.update({ "system.rating": 2, "system.pool": 2 });
    await pc.createEmbeddedDocuments("Item", [{ name: `${name} gift`, type: "investigativeAbility", system: { categoryId: "Ancestry", rating: 1, pool: 1 } }]);
  }, /** @type {const} */ ([NAME, first]));
  const colour = (/** @type {import("@playwright/test").Locator} */ row) => row.evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-dot").trim());
  const ancestry = await gm.evaluate(() => getComputedStyle(/** @type {Element} */ (document.querySelector(".sots-hero:not(.sots-foe) .sots-tracks"))).getPropertyValue("--sots-extras-c-ancestry").trim());
  expect(ancestry).not.toBe("");
  const tinted = sheet.locator(".sots-row[style], .sots-grow-row[style]").filter({ hasNotText: "Corruption" });
  await expect(tinted).toHaveCount(1);
  expect(await colour(tinted)).toBe(ancestry);
  await expect(sheet.locator("[data-category=Social] + .sots-own .sots-row")).toHaveCount(1);
  expect(await colour(sheet.locator(".sots-own .sots-group"))).toBe(ancestry);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-ancestry.png" });

  await toPageOf(sheet.locator(".sots-origin-item"));
  await sheet.locator(".sots-origin-item").hover();
  await sheet.locator("[data-action=removeOrigin]").click();
  await expect(sheet.locator(".sots-origin-item")).toHaveCount(0);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-origin.png" });
  await clean(gm);
});
