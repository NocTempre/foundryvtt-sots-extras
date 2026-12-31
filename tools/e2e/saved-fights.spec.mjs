/**
 * Fights saved before play. A fight the import writes and the same one made by
 * hand with Foundry's own tools hold the same, and Foundry's Begin brings the
 * same out of both: the heroes, the foes in their number, a track given per
 * Hero, all in sight. Until then a player's seat shows nothing of either. A
 * second import keeps what the GM changed, and a deleted fight stays away.
 */
import { expect, quiet, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";
import { rail } from "./lf.mjs";
import { collapse, sidebar } from "./play.mjs";

const NAME = "sots-extras saved fights";
const HERO = "Saved Fight Hero";
const SHOTS = "aia-tmp/shots/saved-fights";
/** @typedef {import("@playwright/test").Page} Page */

/** A fight as Foundry holds it, but for ids, places and where it came from. */
const shape = (/** @type {Page} */ gm, /** @type {string} */ id) =>
  gm.evaluate((c) => {
    const combat = /** @type {any} */ (game).combats.get(c);
    return {
      name: combat._source.name, type: combat.type, onScene: combat.scene === combat.combatants.contents[0]?.token?.parent, round: combat.round,
      foes: combat.combatants.filter((/** @type {any} */ x) => x.actor?.type !== "pc").map((/** @type {any} */ x) => {
        const many = x.token.getFlag("sots-extras", "many");
        const r = x.actor.system.resources;
        return { type: x.type, actor: x.actorId, name: x.name, hidden: x.hidden, unseen: x.token.hidden, linked: x.token.actorLink, many: many?.n ? `${many.n}${many.perHero ? " each" : ""}` : "", health: [r.health.value, r.health.max] };
      }).sort((/** @type {any} */ a, /** @type {any} */ b) => a.name.localeCompare(b.name, "en", { numeric: true })),
      heroes: combat.combatants.filter((/** @type {any} */ x) => x.actor?.type === "pc").map((/** @type {any} */ x) => `${x.name}${x.token ? "" : " (no token)"} ${x.system?.passingTurnsRemaining}`).sort(),
    };
  }, id);

/** Who acts at the same time in a fight: how many in each group of Foundry's, by the group's first name. */
const sharing = (/** @type {Page} */ gm, /** @type {string} */ id) =>
  gm.evaluate((c) => {
    /** @type {Partial<Record<string, string[]>>} */
    const all = {};
    for (const x of /** @type {any} */ (game).combats.get(c).combatants) {
      if (x.group) {
        const id = x.group.id ?? x.group;
        all[id] = [...(all[id] ?? []), x.name.replace(/ \d+$/u, "")];
      }
    }
    return Object.values(all).map((names = []) => `${[...new Set(names)].join(", ")}: ${names.length}`).sort((x, y) => (x < y ? -1 : Number(x > y)));
  }, id);

test("a saved fight waits unseen, and Foundry's Begin brings everyone in", async ({ gm, player }) => {
  test.setTimeout(240_000);
  await clearMade(gm, NAME, HERO);
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), kept: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id ?? "", fights: g.combats.map((/** @type {any} */ c) => c.id), users: g.users.map((/** @type {any} */ u) => [u.id, u.character?.id ?? null]) };
  });
  const pid = await player.evaluate(() => /** @type {any} */ (game).user.id);
  /** @type {Record<string, string>} */
  let ids = {};
  try {
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Quiet quay", clues: [] }, { n: 2, title: "Dusty attic", clues: [] }, { n: 3, title: "Empty yard", clues: [] }]);
    ids = await gm.evaluate(async ([hero, user]) => {
      const A = /** @type {any} */ (foundry).documents.Actor;
      const tracks = (/** @type {number} */ h) => ({ resources: { health: { min: 0, value: h, max: h }, morale: { min: 0, value: 1, max: 1 } } });
      const thug = await A.create({ name: "Saved Thug", type: "npc", system: tracks(1) });
      const boss = await A.create({ name: "Saved Boss", type: "npc", system: tracks(7), prototypeToken: { actorLink: true }, flags: { "sots-extras": { foe: { perHero: { health: true } } } } });
      const pc = await A.create({ name: hero, type: "pc", ownership: { [user]: 3 } });
      await /** @type {any} */ (game).users.get(user).update({ character: pc.id });
      return { thug: thug.id, boss: boss.id, hero: pc.id };
    }, /** @type {const} */ ([HERO, pid]));

    // the import's own writer, given what it would read from a book
    const write = () => gm.evaluate(async ([journal, thug, boss]) => {
      const { writeFights } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/importer/fights.mjs"));
      const { Keeper } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/importer/keep.mjs"));
      const keeper = new Keeper();
      const thugs = (/** @type {any} */ many) => ({ uuid: `Actor.${thug}`, name: "Saved Thug", many });
      const chief = { uuid: `Actor.${boss}`, name: "Saved Boss", many: null };
      await writeFights("made-up", /** @type {any} */ (game).journal.get(journal), [{ n: 1, fights: [{ key: "a", name: "On the quay", foes: [thugs({ n: 3, perHero: true }), chief] }, { key: "b", name: "Or six at once", foes: [thugs({ n: 6 })] }] }], new Set(), keeper);
      return keeper.kept.map((/** @type {any} */ k) => `${k.label}: ${k.yours} / ${k.book}`);
    }, [made.journal, ids.thug, ids.boss]);
    expect(await write()).toEqual([]);
    const fightOn = (/** @type {string} */ scene, /** @type {string} */ name) => gm.evaluate(([s, n]) => /** @type {any} */ (game).combats.find((/** @type {any} */ c) => c.scene?.id === s && c._source.name === n)?.id ?? "", [scene, name]);
    const [imported, other] = [await fightOn(made.scenes[0], "On the quay"), await fightOn(made.scenes[0], "Or six at once")];
    expect(imported && other).toBeTruthy();

    // every frame the player's map draws, and any token in it that the GM keeps hidden
    await player.evaluate(() => {
      const w = /** @type {any} */ (globalThis);
      w.sotsDrawn = { frames: 0, hidden: [], shown: [] };
      w.canvas.app.renderer.on("postrender", () => {
        w.sotsDrawn.frames += 1;
        for (const x of w.canvas.tokens?.placeables ?? []) if ([x, x.mesh].some((/** @type {any} */ o) => o?.worldVisible && o.renderable && o.worldAlpha > 0)) w.sotsDrawn[x.document.hidden ? "hidden" : "shown"].push(x.document.name);
      });
    });
    const goTo = async (/** @type {string} */ id) => {
      await gm.evaluate((s) => /** @type {any} */ (game).scenes.get(s).activate(), id);
      for (const p of [gm, player]) {
        await p.waitForFunction((s) => {
          const c = /** @type {any} */ (globalThis).canvas;
          return c.ready && !c.loading && c.scene?.id === s;
        }, id);
      }
    };
    // the map in front of the Stage Manager, for a right click on a token
    const map = async () => {
      if (!(await gm.locator("#sots-extras-dashboard.is-tucked").count())) await rail(gm, "canvas");
    };
    const head = gm.locator("#sidebar #combat .sots-extras-fight-head");
    /** An entry of Foundry's own menu for the fight, which the system's tracker has no button for. */
    const menu = async (/** @type {string} */ entry) => {
      await head.locator("button").click();
      await gm.locator("#context-menu .context-item, .context-menu .context-item", { hasText: entry }).first().click();
    };

    // the same fight by hand: tokens dragged out, how many set in a token's settings, hidden and added by right click, and named
    await goTo(made.scenes[1]);
    await sidebar(gm, "combat");
    const tokens = await gm.evaluate(async ([thug, boss]) => {
      const g = /** @type {any} */ (game);
      const scene = /** @type {any} */ (globalThis).canvas.scene;
      const data = await Promise.all([thug, boss].map(async (id, i) => (await g.actors.get(id).getTokenDocument({ x: 700 + 200 * i, y: 700 })).toObject()));
      const all = await scene.createEmbeddedDocuments("Token", data);
      // they come back in any order
      all.sort((/** @type {any} */ x) => (x.actorId === thug ? -1 : 1));
      all[0].sheet.render(true);
      return all.map((/** @type {any} */ x) => x.id);
    }, [ids.thug, ids.boss]);
    const config = gm.locator(".application.token-config");
    await config.locator(".sots-many input[type=number]").fill("3");
    await config.locator(".sots-many input[name$=perHero]").check();
    await config.screenshot({ path: `${SHOTS}/token-settings.png` });
    await config.locator("button[type=submit]").click();
    await expect(config).toHaveCount(0);
    await map();
    await gm.evaluate(async (all) => {
      const c = /** @type {any} */ (globalThis).canvas;
      c.tokens.activate();
      await c.animatePan({ ...c.tokens.get(all[0]).center, scale: 1, duration: 0 });
      for (const id of all) {
        c.tokens.get(id).control({ releaseOthers: false });
      }
      c.hud.token.bind(c.tokens.get(all[0]));
    }, tokens);
    const hud = gm.locator("#token-hud");
    await hud.locator("[data-action=visibility]").click();
    await expect.poll(() => gm.evaluate((all) => all.every((/** @type {string} */ id) => /** @type {any} */ (globalThis).canvas.scene.tokens.get(id).hidden), tokens)).toBe(true);
    await hud.locator("[data-action=combat]").click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat?.combatants.size ?? 0)).toBe(2);
    await menu("Link to Viewed Scene");
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat.scene?.id)).toBe(made.scenes[1]);
    await menu("Edit Name");
    const dialog = gm.locator("dialog.application, .application.dialog").last();
    await dialog.locator("input[type=text]").fill("On the quay");
    await dialog.locator("button[type=submit]").first().click();
    await expect.poll(() => fightOn(made.scenes[1], "On the quay")).not.toBe("");
    const byHand = await fightOn(made.scenes[1], "On the quay");
    expect(await shape(gm, byHand)).toEqual(await shape(gm, imported));

    // neither shows on a player's seat, looked at with the tracker open
    const unseen = async () => {
      await sidebar(player, "combat");
      await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).combat?.started)).toBe(false);
      await expect(player.locator("#sidebar #combat .combatant:visible, #sidebar #combat header:visible")).toHaveCount(0);
      expect(await player.evaluate(() => document.body.innerText.includes("Saved Thug") || document.body.innerText.includes("Saved Boss"))).toBe(false);
      // long enough for a token that is drawn late
      await quiet();
      const drawn = await player.evaluate(() => /** @type {any} */ (globalThis).sotsDrawn);
      expect(drawn.frames, "the player's map was drawn").toBeGreaterThan(0);
      expect(drawn.hidden, "hidden tokens in a frame the player's map drew").toEqual([]);
      expect(await player.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.every((/** @type {any} */ x) => x.document.hidden && !x.isVisible))).toBe(true);
    };
    await unseen();

    const count = await gm.evaluate(async () => (await import(/** @type {any} */ ("/modules/sots-extras/scripts/dashboard/table-heroes.mjs"))).heroes().length);
    /** Foundry's own Begin, and what stands once everyone is there. */
    const begin = async (/** @type {string} */ id) => {
      await sidebar(gm, "combat");
      await gm.locator("#sidebar #combat").getByRole("button", { name: "Start Combat" }).click();
      await expect.poll(() => gm.evaluate((c) => Boolean(/** @type {any} */ (game).combats.get(c).getFlag("sots-extras", "begun")), id)).toBe(true);
      // the fight's steps, or over the map the card, name the heroes too, who joined first
      const opens = () => gm.evaluate(() => {
        const steps = document.querySelector("#sots-extras-carousel:has(.sots-opening)");
        if (steps) return steps.textContent;
        // what the GM changes in the fight says so on a card after it
        return /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.content.includes("data-sots-pass"))?.content ?? "";
      });
      await expect.poll(opens).toContain(HERO);
      // what the sheet gives per Hero is offered, and nothing changes until the GM presses
      const offer = gm.locator(".sots-roll-dialog", { hasText: "In this fight" });
      await expect(offer.locator("input[type=number]")).toHaveValue(String(7 * count));
      await expect(offer).toContainText("7 per Hero");
      expect((await shape(gm, id)).foes.find((/** @type {any} */ f) => f.actor === ids.boss)?.health).toEqual([7, 7]);
      await offer.screenshot({ path: `${SHOTS}/per-hero.png` });
      await offer.locator("button[data-action=ok]").click();
      await expect.poll(async () => (await shape(gm, id)).foes.find((/** @type {any} */ f) => f.actor === ids.boss)?.health).toEqual([7 * count, 7 * count]);
      // the sheet keeps its number
      expect(await gm.evaluate((boss) => {
        const { system, flags } = /** @type {any} */ (game).actors.get(boss);
        return [system.resources.health.max, flags["sots-extras"].foe.perHero.health];
      }, ids.boss)).toEqual([7, true]);
      expect(await opens()).toContain("Saved Boss");
      return shape(gm, id);
    };
    // an ally hidden with the foes, on Foundry's Friendly side: shown with them, and comes as they stand
    await gm.evaluate(async ([on, thug]) => {
      const g = /** @type {any} */ (game);
      const [ally] = await g.scenes.active.createEmbeddedDocuments("Token", [{ ...(await g.actors.get(thug).getTokenDocument({ x: 1700, y: 700, name: "Saved Ally", hidden: true, disposition: 1 })).toObject(), flags: { "sots-extras": { many: { n: 2 } } } }]);
      await g.combats.get(on).createEmbeddedDocuments("Combatant", [{ actorId: thug, tokenId: ally.id, sceneId: g.scenes.active.id, hidden: true }]);
    }, [byHand, ids.thug]);
    const hand = await begin(byHand);
    // Mooks who come together share a turn; whoever leads them has their own
    const troops = `Saved Thug: ${3 * count}`;
    await expect.poll(() => sharing(gm, byHand)).toEqual([troops]);
    const isAlly = (/** @type {any} */ f) => f.name.startsWith("Saved Ally");
    expect(hand.foes.filter(isAlly)).toEqual([expect.objectContaining({ name: "Saved Ally", hidden: false, unseen: false })]);
    hand.foes = hand.foes.filter((/** @type {any} */ f) => !isAlly(f));
    // the same look at the player's frames finds the foes once they are out
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (globalThis).sotsDrawn.shown.includes("Saved Boss"))).toBe(true);
    expect(hand.foes).toHaveLength(3 * count + 1);
    expect(hand.foes.every((/** @type {any} */ f) => !f.hidden && !f.unseen)).toBe(true);
    expect(hand.foes.find((/** @type {any} */ f) => f.actor === ids.boss)?.health).toEqual([7 * count, 7 * count]);
    expect(hand.heroes).toHaveLength(count);
    expect(hand.heroes.every((/** @type {string} */ h) => h.endsWith(" 1") && !h.includes("no token"))).toBe(true);
    // off the tracker first: Foundry's own hover looks for the fight a row was in, which is gone
    await gm.mouse.move(700, 4);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete().then(() => undefined), byHand);

    // the imported ones, two on one scene, told apart by name with the tracker's own arrows
    await goTo(made.scenes[0]);
    await unseen();
    await sidebar(gm, "combat");
    await expect(head).toBeVisible();
    if ((await head.locator("span").textContent()) !== "On the quay") await gm.locator("#sidebar #combat [data-action=cycleCombat]:enabled").first().click();
    await expect(head.locator("span")).toHaveText("On the quay");
    await unseen();
    await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((a) => a.document?.documentName === "User").map((a) => a.close())));
    // no tooltip over the button in the picture
    await gm.mouse.move(700, 4);
    await expect(gm.locator("#tooltip.active")).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/gm-saved.png` });
    await player.screenshot({ path: `${SHOTS}/player-saved.png` });
    expect(await begin(imported)).toEqual(hand);
    await expect.poll(() => sharing(gm, imported)).toEqual([troops]);
    // the one not begun is as it was
    expect((await shape(gm, other)).foes).toEqual([expect.objectContaining({ name: "Saved Thug", hidden: true, unseen: true, many: "6" })]);

    // five more come late, standing by as one hidden token that joins by Foundry's own right click
    const before = (await shape(gm, imported)).foes.length;
    await map();
    await gm.evaluate(async (thug) => {
      const scene = /** @type {any} */ (globalThis).canvas.scene;
      const [late] = await scene.createEmbeddedDocuments("Token", [foundry.utils.mergeObject((await /** @type {any} */ (game).actors.get(thug).getTokenDocument({ x: 1500, y: 1500, name: "Late Thug", hidden: true })).toObject(), { flags: { "sots-extras": { many: { n: 5 } } } })]);
      const c = /** @type {any} */ (globalThis).canvas;
      c.tokens.releaseAll();
      await c.animatePan({ ...c.tokens.get(late.id).center, scale: 1, duration: 0 });
      c.tokens.get(late.id).control();
      c.hud.token.bind(c.tokens.get(late.id));
    }, ids.thug);
    await hud.locator("[data-action=combat]").click();
    await expect.poll(async () => (await shape(gm, imported)).foes.length).toBe(before + 5);
    await expect.poll(() => sharing(gm, imported)).toEqual(["Late Thug: 5", troops]);
    // hidden from the players' tracker, which lists the rest
    await sidebar(player, "combat");
    await expect(player.locator("#sidebar #combat .combatant:visible", { hasText: "Saved Boss" })).toHaveCount(1);
    await expect(player.locator("#sidebar #combat .combatant:visible", { hasText: "Late Thug" })).toHaveCount(0);
    // nor anywhere else on their screen, the row of faces over the stage included
    expect(await player.evaluate(() => [document.body.innerText.includes("Saved Boss"), document.body.innerText.includes("Late Thug")])).toEqual([true, false]);
    await gm.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      c.hud.token.close();
      c.tokens.releaseAll();
    });
    await gm.screenshot({ path: `${SHOTS}/gm-begun.png` });
    await player.screenshot({ path: `${SHOTS}/player-begun.png` });

    // a second import: the GM's number and name stay and are listed, a fight that is over stays over
    await gm.evaluate(async ([on, id]) => {
      const g = /** @type {any} */ (game);
      await g.combats.get(on).delete();
      const c = g.combats.get(id);
      await c.update({ name: "Seven at once" });
      await c.combatants.contents[0].token.update({ "flags.sots-extras.many.n": 7 });
    }, [imported, other]);
    const kept = await write();
    expect(kept).toHaveLength(2);
    expect(await gm.evaluate((s) => /** @type {any} */ (game).combats.filter((/** @type {any} */ c) => c.scene?.id === s).map((/** @type {any} */ c) => [c._source.name, c.combatants.contents[0].token.getFlag("sots-extras", "many").n]), made.scenes[0])).toEqual([["Seven at once", 7]]);
  } finally {
    // off the tracker, whose rows go
    for (const p of [gm, player]) await p.mouse.move(700, 4);
    await collapse(gm);
    await collapse(player);
    await gm.evaluate(async ([w, made]) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ x) => !w.fights.includes(x.id))) await c.delete();
      for (const [u, a] of w.users) if ((g.users.get(u).character?.id ?? null) !== a) await g.users.get(u).update({ character: a });
      await (g.scenes.get(w.active) ?? null)?.activate();
      for (const id of Object.values(made)) await g.actors.get(id)?.delete();
    }, /** @type {const} */ ([was, ids]));
    await clearMade(gm, NAME, HERO);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.kept);
    }, was);
  }
});

test("a fight deleted while Begin still brings its people leaves no error and no card behind", async ({ gm }) => {
  const name = `${NAME} cut short`;
  const hero = await gm.evaluate(async (n) => (await /** @type {any} */ (foundry).documents.Actor.create({ name: n, type: "pc" })).id, name);
  const giveBack = await asParty(gm, [hero]);
  try {
    const left = await gm.evaluate(async (n) => {
      const g = /** @type {any} */ (game);
      const later = (/** @type {number} */ ms) => new Promise((r) => {
        setTimeout(r, ms);
      });
      const scene = await /** @type {any} */ (foundry).documents.Scene.create({ name: n, active: false, tokenVision: false });
      // the hero's token takes its time, and the fight is deleted before it is there
      const make = scene.createEmbeddedDocuments;
      const seen = { made: false, over: false };
      scene.createEmbeddedDocuments = async function createEmbeddedDocuments(/** @type {any[]} */ ...args) {
        const docs = await make.apply(this, args);
        seen.made = true;
        await later(2000);
        seen.over = true;
        return docs;
      };
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ name: n, type: "turnPassing", scene: scene.id });
      await combat.startCombat();
      for (let i = 0; i < 100 && !seen.made; i++) await later(50);
      await combat.delete();
      for (let i = 0; i < 100 && !seen.over; i++) await later(50);
      await /** @type {any} */ (globalThis).__sotsQuiet();
      return { made: seen.made, there: g.combats.has(combat.id), cards: g.messages.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "pass")?.combat === combat.id).length };
    }, name);
    expect(left).toEqual({ made: true, there: false, cards: 0 });
  } finally {
    await giveBack();
    await gm.evaluate(async (n) => {
      const g = /** @type {any} */ (game);
      for (const list of [g.combats, g.scenes, g.actors]) for (const d of list.filter((/** @type {any} */ x) => x._source.name === n)) await d.delete();
    }, name);
  }
});

test("an import cut short between a scene's tokens and its fights makes neither twice, nor one brought again after a reset", async ({ gm }) => {
  const name = `${NAME} broken off`;
  await clearMade(gm, name);
  try {
    const { journal } = await makeAdventure(gm, name, [{ n: 1, title: "Broken quay", clues: [] }]);
    const got = await gm.evaluate(async ([n, j]) => {
      const g = /** @type {any} */ (game);
      const { writeFights } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/importer/fights.mjs"));
      const { Keeper } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/importer/keep.mjs"));
      const foe = await /** @type {any} */ (foundry).documents.Actor.create({ name: n, type: "npc" });
      const one = { uuid: foe.uuid, name: n, many: null };
      const write = () => writeFights("made-up", g.journal.get(j), [{ n: 1, fights: [{ key: "x", name: `${n} 1`, foes: [one, one] }, { key: "y", name: `${n} 2`, foes: [one] }] }], new Set(), new Keeper());
      const Combat = /** @type {any} */ (globalThis).CONFIG.Combat.documentClass;
      const make = Combat.createDocuments;
      Combat.createDocuments = () => Promise.reject(new Error("cut short"));
      const cut = () => write().then(() => "", (/** @type {Error} */ e) => e.message);
      const scene = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === j);
      const stands = (/** @type {string} */ said) => ({ said, tokens: scene.tokens.size, fights: g.combats.filter((/** @type {any} */ c) => c.scene === scene).map((/** @type {any} */ c) => `${c._source.name}: ${c.combatants.size}`).sort() });
      const first = await cut();
      Combat.createDocuments = make;
      await write();
      const once = stands(first);
      // both fights gone, the reset has the next import bring them again, and that one is cut short too
      for (const c of g.combats.filter((/** @type {any} */ x) => x.scene === scene)) await c.delete();
      const { resetFights } = await import(/** @type {any} */ ("/modules/sots-extras/scripts/adventure/fight-kept.mjs"));
      await resetFights(scene);
      Combat.createDocuments = () => Promise.reject(new Error("cut short"));
      const second = await cut();
      Combat.createDocuments = make;
      await write();
      return [once, stands(second)];
    }, /** @type {const} */ ([name, journal]));
    const whole = { said: "cut short", tokens: 3, fights: [`${name} 1: 2`, `${name} 2: 1`] };
    expect(got).toEqual([whole, whole]);
  } finally {
    await gm.evaluate(async (n) => {
      const g = /** @type {any} */ (game);
      for (const list of [g.combats, g.actors]) for (const d of list.filter((/** @type {any} */ x) => x._source.name.startsWith(n))) await d.delete();
    }, name);
    await clearMade(gm, name);
  }
});
