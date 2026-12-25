/**
 * What an adventure may ask of the table beside its scenes, with made-up
 * people: rewards of its own at its end, points a place lends, a scene that
 * something else than a lead starts, a foe with two forms, and a battle as a
 * chase between two pools. All it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras adventure tools check";
const SHOTS = "aia-tmp/shots/adventure-tools";

/** @param {import("@playwright/test").Page} gm */
const chatOpen = (gm) => gm.evaluate(() => {
  const { ui } = /** @type {any} */ (globalThis);
  ui.sidebar.expand?.();
  ui.sidebar.changeTab("chat", "primary");
});
/** @param {import("@playwright/test").Page} gm */
const undo = async (gm) => {
  const buttons = gm.locator("#sidebar .sots-band-card").getByRole("button", { name: "Undo" });
  await expect(buttons.last()).toBeVisible();
  const held = await buttons.count();
  await buttons.last().click();
  await expect(buttons).toHaveCount(held - 1);
};

test("an adventure gives its own rewards, and lends points for one use", { tag: ["@pbos.38.13", "@pbos.72.3", "@pbos.96.7", "@pbos.130.16", "@pbos.172.16", "@pbos.61.7", "@pbos.127.10", "@pbos.146.5", "@pbos.148.5", "@pbos.163.20"] }, async ({ gm }) => {
  const { journal } = await makeAdventure(gm, NAME, [{ n: 1, title: "Mill yard", clues: [] }]);
  const ids = await gm.evaluate(async () => {
    const out = [];
    for (const name of ["Made-up Ana", "Made-up Berin"]) {
      const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", flags: { "sots-extras": { sheet: { wealth: 1 } } } });
      for (let i = 0; i < 100 && a.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      out.push(a.id);
    }
    return out;
  });
  const leave = await asParty(gm, ids);
  const has = () => gm.evaluate((list) => list.map((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    const s = a.getFlag("sots-extras", "sheet");
    return [Number(s.wealth), Number(s.advanceEarned ?? 0), a.items.getName("Mill songs")?.system.pool ?? null];
  }), ids);
  const grants = gm.locator(".sots-grants");
  const row = (/** @type {string} */ kind) => grants.locator(`.sots-grant[data-kind="${kind}"]`);
  const open = () => gm.evaluate(async () => {
    const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
    void openGrants();
  });
  const more = async (/** @type {string} */ kind) => {
    const n = await grants.locator(".sots-grant").count();
    await grants.locator("[data-grant-more]").click();
    await grants.locator(".sots-grant").nth(n).locator("[data-g=kind]").selectOption(kind);
    return grants.locator(".sots-grant").nth(n);
  };
  try {
    await chatOpen(gm);
    // typed by hand, the rewards stay on the adventure
    await open();
    await grants.locator("[name=reason]").selectOption("end");
    await grants.locator("[name=adventure]").selectOption(journal);
    await (await more("advance")).locator("[data-g=n]").fill("2");
    const pay = await more("wealth");
    await pay.locator("[data-g=name]").fill("Mill wages");
    await pay.locator("[data-g=n]").fill("3");
    await pay.locator("[data-g=when]").fill("the mill still stands");
    await grants.locator("[data-grant-keep]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).getFlag("sots-extras", "rewards")?.rows.length ?? 0, journal)).toBe(2);
    await gm.keyboard.press("Escape");
    await expect(grants).toHaveCount(0);
    // and come back: what has no If is ticked, and the rules' own Advancement makes way
    await open();
    await grants.locator("[name=reason]").selectOption("end");
    await grants.locator("[name=adventure]").selectOption(journal);
    await expect(row("advance")).toHaveCount(1);
    await expect(row("advance").locator("[data-g=on]")).toBeChecked();
    await expect(row("wealth").locator("[data-g=on]")).not.toBeChecked();
    await expect(row("wealth").locator("[data-g=when]")).toHaveValue("the mill still stands");
    await grants.screenshot({ path: `${SHOTS}/rewards.png` });
    await grants.locator("button[data-action=ok]").click();
    await expect.poll(has).toEqual([[1, 2, null], [1, 2, null]]);
    await expect(gm.locator("#sidebar .sots-band-card").last()).toContainText(NAME);
    await undo(gm);
    await expect.poll(has).toEqual([[1, 0, null], [1, 0, null]]);

    // points for each hero, and what they are good for
    await open();
    const lent = await more("temporary");
    await lent.locator("[data-g=name]").fill("Mill songs");
    await lent.locator("[data-g=pick]").selectOption("Sorcerer");
    await lent.locator("[data-g=n]").fill("3");
    await lent.locator("[data-g=good]").fill("wards at the mill");
    await lent.locator("[data-g=each]").selectOption("each");
    await expect(lent.locator("[data-g=good]")).toHaveValue("wards at the mill");
    await grants.screenshot({ path: `${SHOTS}/lent.png` });
    await grants.locator("button[data-action=ok]").click();
    await expect.poll(has).toEqual([[1, 0, 3], [1, 0, 3]]);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 20, width: 900, height: 900 } }), ids[0]);
    const sheet = gm.locator(".sots-hero");
    await expect(sheet.locator(".sots-good")).toHaveText("Good for: wards at the mill.");
    await sheet.locator(".sots-good").scrollIntoViewIfNeeded();
    await sheet.screenshot({ path: `${SHOTS}/lent-hero.png` });
    await gm.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Mill songs"), { board: true });
    }, ids[0]);
    const board = gm.locator(".sots-roll-dialog");
    await expect(board).toContainText("Good for: wards at the mill.");
    await board.screenshot({ path: `${SHOTS}/lent-board.png` });
    await gm.keyboard.press("Escape");
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids[0]);
    await undo(gm);
    await expect.poll(has).toEqual([[1, 0, null], [1, 0, null]]);
  } finally {
    await leave();
    await gm.evaluate(async (all) => {
      const g = /** @type {any} */ (game);
      for (const id of all) {
        const a = g.actors.get(id);
        await g.journal.find((/** @type {any} */ j) => j.uuid === a?.getFlag("sots-extras", "journal"))?.delete();
        await a?.delete();
      }
    }, ids);
    await clearMade(gm, NAME);
  }
});

test("a scene no lead goes to says what starts it", { tag: ["@pbos.63.1", "@pbos.121.13", "@pbos.160.20"] }, async ({ gm }) => {
  const made = await makeAdventure(gm, NAME, [1, 2, 3].map((n) => ({ n, title: `Mill scene ${n}`, clues: [] })));
  try {
    await gm.evaluate(async (ids) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(ids[0]).update({ "flags.sots-extras.adventure": { outs: [2], leads: true } });
      await g.scenes.get(ids[1]).update({ "flags.sots-extras.adventure": { ins: [1], leads: true } });
      void g.scenes.get(ids[2]).sheet.render({ force: true });
    }, made.scenes);
    const config = gm.locator(".application.scene-config, .application.scene-sheet").last();
    const field = config.locator('[name="flags.sots-extras.adventure.starts"]');
    await expect(field).toHaveCount(1);
    await field.evaluate((el) => {
      const tab = el.closest(".tab");
      if (tab) document.querySelector(`nav [data-tab="${tab.getAttribute("data-tab")}"]`)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await field.fill("The wheel stops turning");
    // the scene is written meanwhile, which draws its settings again: what was typed stays, and so does the place to type
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ navOrder: 700_000 }), made.scenes[2]);
    await expect.poll(() => gm.evaluate(() => document.activeElement?.getAttribute("name"))).toBe("flags.sots-extras.adventure.starts");
    await expect(field).toHaveValue("The wheel stops turning");
    await field.scrollIntoViewIfNeeded();
    await config.screenshot({ path: `${SHOTS}/starts-field.png` });
    await config.locator("button[type=submit]").last().click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").starts, made.scenes[2])).toBe("The wheel stops turning");
    const map = await gm.evaluate(async (id) => {
      const { liveMap } = await import(new URL("/modules/sots-extras/scripts/adventure/scenes.mjs", location.href).href);
      return String(liveMap(/** @type {any} */ (game).journal.get(id)));
    }, made.journal);
    expect(map).toContain("When you need them");
    expect(map).toContain("Starts when: The wheel stops turning");
    await gm.evaluate((svg) => {
      const box = Object.assign(document.createElement("div"), { id: "made-map", innerHTML: svg });
      Object.assign(box.style, { position: "fixed", inset: "20px auto auto 20px", width: "800px", zIndex: "9999" });
      document.body.append(box);
    }, map);
    await gm.locator("#made-map").screenshot({ path: `${SHOTS}/starts-map.png` });
  } finally {
    await gm.evaluate(() => document.getElementById("made-map")?.remove());
    await clearMade(gm, NAME);
  }
});

test("a foe turns to its other form and back, and its wounds go with it", { tag: ["@pbos.44.10", "@pbos.78.9", "@pbos.135.17", "@pbos.150.8"] }, async ({ gm }) => {
  const id = await gm.evaluate(async (name) => {
    const track = (/** @type {number} */ n) => ({ min: 0, value: n, max: n });
    const a = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", system: { resources: { health: track(10), morale: track(8) }, stats: { hitThreshold: 3, armor: 0 } }, flags: { "sots-extras": { foe: { pools: [{ id: "malus", name: "Malus", value: 10, max: 10 }] } } } });
    await a.createEmbeddedDocuments("Item", [
      { name: "Cudgel", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 1 } },
      { name: "Turn wild", type: "sots-extras.ability", system: { kind: "special", cost: 6, pool: "malus", does: [{ stat: "form", n: null, lasts: "", of: "" }] } },
    ]);
    void a.sheet.render({ force: true, position: { left: 40, top: 40 } });
    return a.id;
  }, NAME);
  const foe = () => gm.evaluate((x) => {
    const a = /** @type {any} */ (game).actors.get(x);
    const { health } = a.system.resources;
    return { health: `${health.value}/${health.max}`, hit: a.system.stats.hitThreshold, malus: a.getFlag("sots-extras", "foe").pools[0].value, items: a.items.map((/** @type {any} */ i) => i.name).sort() };
  }, id);
  const sheet = gm.locator(".sots-foe");
  const form = (/** @type {string} */ name) => sheet.locator(".sots-foe-head .sots-foe-forms").getByRole("button", { name });
  try {
    await chatOpen(gm);
    await sheet.locator("[data-action=addForm]").click();
    const names = sheet.locator("[data-form-name]");
    await expect(names).toHaveCount(2);
    for (const [i, name] of ["Miller", "Wild boar"].entries()) {
      await names.nth(i).fill(name);
      await names.nth(i).press("Tab");
      await expect(names.nth(i)).toHaveValue(name);
    }
    // the other form is edited by turning to it
    const cudgel = () => gm.evaluate((x) => String(/** @type {any} */ (game).actors.get(x).items.getName("Cudgel")?.id ?? ""), id);
    const first = await cudgel();
    await sheet.locator(".sots-foe-form [data-action=form]").nth(1).click();
    await expect(sheet.locator(".sots-foe-form [data-action=form]").nth(1)).toHaveAttribute("aria-pressed", "true");
    // its own items come after the first form's are gone, by the same names
    await expect.poll(async () => ["", first].includes(await cudgel())).toBe(false);
    await expect.poll(async () => (await foe()).items).toEqual(["Cudgel", "Turn wild"]);
    await gm.evaluate(async (x) => {
      const a = /** @type {any} */ (game).actors.get(x);
      await a.update({ "system.resources.health": { min: 0, value: 20, max: 20 }, "system.stats.hitThreshold": 4 });
      await a.items.getName("Cudgel").update({ name: "Tusks" });
    }, id);
    await sheet.screenshot({ path: `${SHOTS}/forms-edit.png` });
    await sheet.locator(".sots-foe-form [data-action=form]").first().click();
    await expect.poll(foe).toEqual({ health: "10/10", hit: 3, malus: 10, items: ["Cudgel", "Turn wild"] });
    await sheet.locator("[data-action=toggleLock]").click();
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).update({ "system.resources.health.value": 6 }), id);
    // the switch alone costs nothing, and four lost stay lost
    await form("Wild boar").click();
    await expect.poll(foe).toEqual({ health: "16/20", hit: 4, malus: 10, items: ["Turn wild", "Tusks"] });
    await form("Miller").click();
    await expect.poll(foe).toEqual({ health: "6/10", hit: 3, malus: 10, items: ["Cudgel", "Turn wild"] });
    // the special pays and turns it, and its Undo does both
    await sheet.locator("[data-action=special]").first().click();
    await expect.poll(foe).toEqual({ health: "16/20", hit: 4, malus: 4, items: ["Turn wild", "Tusks"] });
    await expect(form("Wild boar")).toHaveAttribute("aria-pressed", "true");
    await sheet.screenshot({ path: `${SHOTS}/forms-play.png` });
    await undo(gm);
    await expect.poll(foe).toEqual({ health: "6/10", hit: 3, malus: 10, items: ["Cudgel", "Turn wild"] });
    await expect(form("Miller")).toHaveAttribute("aria-pressed", "true");
  } finally {
    await gm.evaluate((x) => /** @type {any} */ (game).actors.get(x)?.delete(), id);
  }
});

test("a battle runs between two pools, with a lead and points that come back", { tag: ["@pbos.159.29", "@antagonist.adv-pbos-b.5"] }, async ({ gm }) => {
  const ids = await gm.evaluate(async (name) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false });
    const was = g.scenes.active?.id ?? null;
    const actors = [];
    for (const [who, value] of /** @type {[string, number][]} */ ([["Made-up barges", 20], ["Made-up raiders", 5]])) actors.push((await F.documents.Actor.create({ name: who, type: "npc", flags: { "sots-extras": { foe: { pools: [{ id: "malus", name: "Malus", value, max: 20 }] } } } })).id);
    await scene.createEmbeddedDocuments("Token", actors.map((id, i) => ({ actorId: id, actorLink: true, name: g.actors.get(id).name, x: 100 + 150 * i, y: 100, disposition: i ? -1 : 1 })));
    await scene.activate();
    return { scene: scene.id, was, actors };
  }, NAME);
  const app = gm.locator(".sots-pursuit");
  const kept = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));
  const malus = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, ids.actors[1]);
  const goes = async () => {
    const c = await kept();
    await app.locator(".sots-pursuit-turn .sots-odds [data-action=roll]").click();
    await expect.poll(async () => {
      const now = await kept();
      return now.up !== c.up || now.round !== c.round || Boolean(now.over);
    }).toBe(true);
  };
  try {
    await gm.evaluate(async () => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      await openPursuit("chase");
    });
    for (const [who, side] of [["Made-up barges", "a"], ["Made-up raiders", "b"]]) {
      const pair = app.locator(".sots-pursuit-caught .sots-pursuit-pair", { hasText: who });
      const put = app.locator(".sots-pursuit-who", { hasText: who });
      await (await pair.count() ? pair : put.locator("[data-action=pick]")).click();
      await expect(app.locator(".sots-pursuit-say b")).toHaveText(who);
      // whoever stands there already is offered the other side alone
      const place = app.locator(`[data-action=place][data-to=${side}]`);
      if (await place.count()) await place.click();
      await expect(app.locator(`.sots-pursuit-list[data-side=${side}] .sots-pursuit-who`, { hasText: who })).toBeVisible();
    }
    await app.locator("select[data-pools=a]").selectOption("empty");
    // it takes two things: their pool empty, and they themselves beaten
    await app.locator("select[name=beaten][data-pools=a]").selectOption({ label: "Made-up raiders" });
    await app.locator("select[data-pools=b]").selectOption("lead");
    await expect(app.locator("input[data-pools=b][name=at]")).toHaveValue("");
    await app.locator("input[data-pools=b][name=at]").fill("15");
    await app.locator("input[data-pools=b][name=at]").press("Tab");
    await app.screenshot({ path: `${SHOTS}/battle-setup.png` });
    await app.locator("[data-action=begin]").click();
    await expect(app.locator(".sots-pursuit-between")).toBeVisible();
    // the setup shows that part too, so what is typed waits until the battle itself is kept
    await expect.poll(async () => (await kept())?.rows?.length ?? 0).toBeGreaterThan(0);
    for (const [name, value] of [["after", "1"], ["n", "10"]]) {
      await app.locator(`input[data-pools=back][name=${name}]`).fill(value);
      await app.locator(`input[data-pools=back][name=${name}]`).press("Tab");
      await expect.poll(async () => String((await kept()).back[name])).toBe(value);
    }
    const before = await malus();
    await goes();
    await goes();
    // the raiders' first test brings their points back
    await expect.poll(malus).toBe(Math.min(20, Number(before) + 10));
    expect((await kept()).made).toEqual({ a: 1, b: 1 });
    expect((await kept()).over).toBeNull();
    await app.screenshot({ path: `${SHOTS}/battle.png` });
    // with the raiders' pool empty after a test, the barges win
    await gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return a.update({ "flags.sots-extras.foe.pools": a.getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => ({ ...p, value: 0 })) });
    }, ids.actors[1]);
    await goes();
    // the window says who still stands, and nobody has won yet
    await expect(app.locator(".sots-pursuit-sheet[role=status]")).toContainText("Made-up raiders");
    expect((await kept()).over).toBeNull();
    await app.screenshot({ path: `${SHOTS}/battle-stands.png` });
    await app.locator(".sots-pursuit-who", { hasText: "Made-up raiders" }).locator("[data-action=pick]").click();
    await app.getByRole("button", { name: "Is beaten" }).click();
    await expect.poll(async () => Boolean((await kept()).over)).toBe(true);
    await expect(app.locator(".sots-pursuit-sheet")).toContainText("Made-up barges");
  } finally {
    await gm.evaluate(async ({ scene, was, actors }) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "contest", {});
      await g.scenes.get(was)?.activate();
      await g.scenes.get(scene)?.delete();
      for (const id of actors) await g.actors.get(id)?.delete();
    }, ids);
  }
});
