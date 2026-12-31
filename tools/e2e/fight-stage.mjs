/**
 * A fight on an adventure's own scene, for the specs of the fight screen: the
 * actors a spec names, each with a token and a place in the combat, the first
 * one up, and both seats looking at it with nothing over it. `strike` deletes
 * all of it and puts the settings back.
 */
import { expect, quiet } from "./fixtures.mjs";
import { poolsBack, poolsNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{key: string, name: string, type: "pc"|"npc", own?: boolean, system?: any, flags?: any, abilities?: Record<string, number>, items?: any[]}} Who own: the player's; abilities: each printed name's rating, its pool full */

/**
 * @param {Page} gm
 * @param {Page} player
 * @param {string} name every document's
 * @param {Who[]} people
 * @returns {Promise<{scene: string, book: string, combat: string, actors: Record<string, string>, turns: Record<string, string>, tokens: Record<string, string>, was: any, pools: any}>} ids by key
 */
export async function stageFight(gm, player, name, people) {
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const pools = await poolsNow(gm);
  const was = await gm.evaluate(() => ({ scene: /** @type {any} */ (game).scenes.active?.id ?? null, settings: Object.fromEntries(["rules", "stage", "dashboard", "foeSeen"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])) }));
  const ids = await gm.evaluate(async ([name, user, people]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "rules", {});
    // what these specs read is the numbers; unseen.spec.mjs has what a player is not shown
    await g.settings.set("sots-extras", "foeSeen", "all");
    // a table left on its map or its board would have that over the fight
    await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: "stage" });
    const actors = /** @type {Record<string, string>} */ ({});
    for (const p of /** @type {any[]} */ (people)) {
      const actor = await F.documents.Actor.create({ name: `${name} ${p.key}`, type: p.type, system: p.system ?? {}, flags: p.flags ?? {}, ownership: { default: 0, ...(p.own ? { [String(user)]: 3 } : {}) }, items: p.type === "npc" ? p.items ?? [] : [] });
      if (p.type === "pc") {
        // a hero's own items arrive after it does
        for (let i = 0; i < 100 && actor.items.size < 35; i++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        if (p.items) await actor.createEmbeddedDocuments("Item", p.items);
        await actor.updateEmbeddedDocuments("Item", Object.entries(p.abilities ?? {}).map(([k, n]) => ({ "_id": actor.items.find((/** @type {any} */ i) => i.name === k && i.type.endsWith("Ability")).id, "system.rating": n, "system.pool": n, "system.max": Math.max(15, Number(n)) })));
        if (p.system) await actor.update({ system: p.system });
      }
      actors[p.key] = actor.id;
    }
    // an adventure's scene, so the fight stands over the stage
    const book = await F.documents.JournalEntry.create({ name, flags: { "sots-extras": { adventure: true } } });
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book.id, book: book.id, n: 1, title: name, kind: "", ins: [], outs: [], clues: [], lines: [], sections: {} } } } });
    const tokens = await scene.createEmbeddedDocuments("Token", /** @type {any[]} */ (people).map((p, i) => ({ actorId: actors[p.key], actorLink: p.type === "pc", name: p.name, x: 100 + 150 * i, y: 100 })));
    await scene.activate();
    return { scene: scene.id, book: book.id, actors, tokens: Object.fromEntries(/** @type {any[]} */ (people).map((p) => [p.key, tokens.find((/** @type {any} */ x) => x.actorId === actors[p.key]).uuid])) };
  }, /** @type {const} */ ([name, playerId, people]));
  const made = { ...ids, combat: "", turns: /** @type {Record<string, string>} */ ({}), was, pools };
  try {
    // a turn given while a seat is still on its way to the scene finds no fight in that seat's tracker, and Foundry's own code breaks there
    for (const page of [gm, player]) await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, made.scene);
    Object.assign(made, await gm.evaluate(async ([scene, tokens]) => {
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene, active: true });
      const of = Object.fromEntries(Object.entries(tokens).map(([key, uuid]) => [key, /** @type {any} */ (foundry).utils.fromUuidSync(uuid)]));
      const turns = await combat.createEmbeddedDocuments("Combatant", Object.values(of).map((t) => ({ tokenId: t.id, sceneId: scene, actorId: t.actorId })));
      // the server gives new documents back in no set order: each is found by its actor
      return { combat: combat.id, turns: Object.fromEntries(Object.entries(of).map(([key, t]) => [key, turns.find((/** @type {any} */ c) => c.actorId === t.actorId).id])) };
    }, /** @type {const} */ ([made.scene, ids.tokens])));
    for (const page of [gm, player]) await page.waitForFunction((id) => /** @type {any} */ (globalThis).ui.combat.viewed?.id === id, made.combat);
    await gm.evaluate(async ([id, first]) => {
      const combat = /** @type {any} */ (game).combats.get(id);
      await combat.startCombat();
      const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
      await giveTurn(combat, first);
    }, /** @type {const} */ ([made.combat, made.turns[people[0].key]]));
    await seeFight(gm, player, made.scene, people.length);
  } catch (error) {
    // a fight that never came on screen is not left for the next spec to find
    await strikeFight(gm, player, made).catch(() => undefined);
    throw error;
  }
  return made;
}

/**
 * The GM gives a fight's first turn: from its steps, or from the card where there are none.
 * @param {Page} gm
 * @param {string} name
 */
export async function giveFirst(gm, name) {
  const steps = gm.locator("#sots-extras-carousel .sots-opening");
  const card = gm.locator("#sidebar #chat .chat-message .sots-pass-card [data-sots-pass]:enabled", { hasText: name }).last();
  await expect(steps.or(card).first()).toBeAttached();
  // the card may come before the steps
  await quiet();
  if (!(await steps.count())) {
    await card.click();
    return;
  }
  await steps.locator("[data-open-do=step][data-n='2']").first().click();
  await steps.locator("[data-open-do=first]", { hasText: name }).first().click();
  await steps.locator("[data-open-do=start]").click();
  await expect(steps).toHaveCount(0);
}

/**
 * Both seats look at the fight, with nothing over it.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} scene
 * @param {number} turns
 */
async function seeFight(gm, player, scene, turns) {
  for (const page of [gm, player]) {
    // what Foundry and the system ask of a new world is not over the fight
    await page.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app instanceof F.applications.api.DialogV2) await app.close();
    });
    await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, scene);
    await expect(page.locator("#sots-extras-carousel .sots-carousel-turn")).toHaveCount(turns);
    await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();
    // with tokens left over, the question comes after the scene: they are kept, or it asks again at the next one earned
    if (await page.evaluate(async () => Boolean(/** @type {any} */ (game).user.isGM && (await import(new URL("/modules/sots-extras/scripts/rules/refresh.mjs", location.href).href)).unused()))) {
      await page.locator("#sots-extras-refresh .sots-refresh-ask").waitFor({ timeout: 3000 }).then(() => page.evaluate(async () => {
        await (await import(new URL("/modules/sots-extras/scripts/rules/refresh.mjs", location.href).href)).endScene(true);
      })).catch(() => undefined);
    }
    await page.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
  }
}

/**
 * Deletes all a fight was made of.
 * @param {Page} gm
 * @param {Page} player
 * @param {Awaited<ReturnType<typeof stageFight>>} ids
 */
export async function strikeFight(gm, player, ids) {
  await player.evaluate(() => {
    for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
  });
  await poolsBack(gm, ids.pools);
  await gm.evaluate(async (got) => {
    const g = /** @type {any} */ (game);
    for (const [k, v] of Object.entries(got.was.settings)) await g.settings.set("sots-extras", k, v);
    await g.combats.get(got.combat)?.delete();
    // each seat draws its tokens again without their turn marks: core breaks if the scene goes first
    await /** @type {any} */ (globalThis).__sotsQuiet();
    if (got.was.scene) await g.scenes.get(got.was.scene)?.activate();
    else await g.scenes.active?.update({ active: false });
  }, ids);
  for (const page of [gm, player]) {
    await page.waitForFunction(([id, had]) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return had ? c.ready && c.scene?.id !== id : !c.ready && !c.scene;
    }, [ids.scene, ids.was.scene]);
  }
  await gm.evaluate(async (got) => {
    const g = /** @type {any} */ (game);
    await g.scenes.get(got.scene)?.delete();
    await g.journal.get(got.book)?.delete();
    for (const id of Object.values(got.actors)) {
      const actor = g.actors.get(id);
      // a hero who was given something has a journal that says so
      await g.journal.find((/** @type {any} */ j) => j.uuid === actor?.getFlag("sots-extras", "journal"))?.delete();
      await actor?.delete();
    }
  }, ids);
}

/**
 * Drags a coin of the range maps onto a column or another coin.
 * @param {Page} page
 * @param {import("@playwright/test").Locator} coin
 * @param {import("@playwright/test").Locator} to
 */
export async function dragCoin(page, coin, to) {
  // the maps are drawn again as the rules arrive, which takes the coin from under the pointer
  await expect(() => coin.scrollIntoViewIfNeeded({ timeout: 2000 })).toPass({ timeout: 15_000 });
  const face = coin.locator(".sots-carousel-face");
  await face.hover();
  await page.mouse.down();
  // a column by its name, or by a free place in it once a tall map has scrolled the name away: whoever stands in it is a place to drop a coin too
  const at = await to.evaluate((el) => {
    const middle = (/** @type {Element} */ x) => {
      const b = x.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    if (el.hasAttribute("data-map-coin")) return middle(el.querySelector(".sots-carousel-face") ?? el);
    const name = el.querySelector("h4");
    const box = el.getBoundingClientRect();
    const free = (/** @type {{x: number, y: number}} */ p) => {
      const on = document.elementFromPoint(p.x, p.y);
      return Boolean(on && el.contains(on) && !on.closest("[data-map-coin]"));
    };
    const places = [...(name ? [middle(name)] : []), ...Array.from({ length: Math.floor(box.height / 10) }, (_, i) => ({ x: box.x + box.width / 2, y: box.y + 10 * i + 5 }))];
    return places.find(free) ?? null;
  });
  if (!at) throw new Error("nowhere to drop the coin");
  await page.mouse.move(at.x, at.y, { steps: 6 });
  await page.mouse.up();
}

/**
 * Aims a seat at one actor's token, by the fight's key. Core breaks on a
 * target it has not drawn yet, which no click could reach: each is drawn first.
 * @param {Page} page
 * @param {string} uuid the token's
 */
export const aimAt = async (page, uuid) => {
  await page.waitForFunction(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.every((/** @type {any} */ x) => x.targetArrows));
  await page.evaluate((id) => {
    for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === id, { releaseOthers: false });
  }, uuid);
};

/** What is Best in Life?, four made-up answers for a hero, and what one adds to a roll. */
export const giveBest = (/** @type {import("@playwright/test").Page} */ gm, /** @type {string} */ hero) =>
  gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { best: ["Plum brandy", "A quiet stair", "Fresh ink", "Old maps"].map((text, i) => ({ id: `best${i}`, text, mark: false })) }), hero);

/**
 * The results a hero rolled whose card lacks the one icon for What is Best in Life?, the cards with no die that offer it, and all that were looked at.
 * @param {import("@playwright/test").Page} page a seat that owns the hero
 */
export const withoutBest = (page) =>
  page.evaluate(() => {
    const rolled = /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.rolls[0]?.dice.length && m.isOwner && m.speakerActor?.type === "pc");
    const bare = rolled.filter((/** @type {any} */ m) => document.querySelectorAll(`#sidebar .chat-message[data-message-id="${m.id}"] .sots-best-icon`).length !== 1);
    const dry = /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => !m.rolls[0]?.dice.length && document.querySelector(`#sidebar .chat-message[data-message-id="${m.id}"] .sots-best-icon`));
    const say = (/** @type {any} */ m) => m.system?.abilityName || m.flavor || m.id;
    return { seen: rolled.map(say), bare: bare.map(say), dry: dry.map(say) };
  });
