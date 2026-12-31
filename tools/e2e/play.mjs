/**
 * An imported adventure played scene by scene on both seats, for the specs of
 * each book: what each scene shows is shown, its people speak, its beats are
 * stepped through and what they ask is answered, its clues found, its rooms
 * walked and its foes fought.
 */
import { closeReferences, expect, openReference, toPageOf } from "./fixtures.mjs";
import { giveFirst } from "./fight-stage.mjs";
import { drawer, goPart, moveTo, navTo, rail } from "./lf.mjs";
import { closeParty, tokensNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{id: string, kind: string, ready: boolean}} Ask ready: it says all a card needs */
/** @typedef {{id: string, place: boolean, either: boolean, out: boolean, asks: Ask[]}} Beat */
/** @typedef {{id: string, fact: string, meant: string[]}} SceneClue meant: the heroes it is for, by id */
/** @typedef {{n: number, beats: Beat[], clues: SceneClue[], questions: number, rooms: number, fights: number}} Played a scene as the module's own list has it */
/** @typedef {{shots: string, bands: boolean}} FightHow shots: the folder its pictures go to; bands: the world has the Health bands to read */
/** Points on the hero's Warfare each fight, so that no die can miss. */
export const SURE = 8;
/** What the table answers to a question, made up. */
const ANSWER = "They owe the captain a favour";
/** Rolls and payments after which an ask that is still open is stuck. */
const MANY = 60;

/**
 * @param {Page} page
 * @param {string} tab
 */
export const sidebar = (page, tab) => page.evaluate((name) => {
  const bar = /** @type {any} */ (globalThis).ui.sidebar;
  bar.changeTab(name, "primary");
  bar.expand();
}, tab);
/**
 * Waits until nothing floats or moves on the canvas: core breaks when the scene
 * goes while a lost status still floats off its token.
 * @param {Page} page
 */
export const stillCanvas = (page) => page.waitForFunction(() => !Reflect.ownKeys(/** @type {any} */ (foundry).canvas.animation.CanvasAnimation.animations).length);
/**
 * Takes the sums a fight offers for foes whose numbers are per Hero, once it has begun.
 * @param {import("@playwright/test").Page} gm
 */
export async function useSums(gm) {
  await expect.poll(() => gm.evaluate(() => Boolean(/** @type {any} */ (game).combat?.getFlag("sots-extras", "begun")))).toBe(true);
  const perHero = await gm.evaluate(() => /** @type {any} */ (game).combat.combatants.some((/** @type {any} */ c) => Object.values(c.actor?.getFlag("sots-extras", "foe")?.perHero ?? {}).some(Boolean)));
  if (!perHero) return;
  const offer = gm.locator(".sots-roll-dialog", { hasText: "In this fight" });
  await offer.locator("button[data-action=ok]").click();
  await expect(offer).toHaveCount(0);
}

/** @param {Page} page */
export const collapse = (page) => page.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
/**
 * The fight the scene the GM is on brings, not begun: the one the import saved
 * there, or else the foes who stand on it, added the way Foundry's own right
 * click adds them.
 * @param {Page} gm
 */
export async function savedFight(gm) {
  await gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    const scene = /** @type {any} */ (globalThis).canvas.scene;
    if (g.combat?.combatants.size) return;
    // with the scene's first fight over, the tracker may show none of the others until one is picked
    const saved = g.combats.find((/** @type {any} */ c) => c.scene?.id === scene.id && c.combatants.size && !c.started);
    if (saved) {
      await saved.activate();
      return;
    }
    const foes = scene.tokens.filter((/** @type {any} */ x) => x.actor?.type === "npc" && x.disposition === -1);
    await /** @type {any} */ (globalThis).CONFIG.Token.documentClass.createCombatants(foes);
  });
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat?.combatants.size ?? 0)).toBeGreaterThanOrEqual(1);
}
/**
 * Shows every handout and line of the scene, and has each of its people speak.
 * @param {Page} gm
 * @param {Page} player
 */
export async function present(gm, player) {
  const dash = gm.locator("#sots-extras-dashboard");
  const shown = player.locator("#sots-extras-dashboard .sots-screen-presented");
  await drawer(gm, "handouts");
  const pane = dash.locator('[data-pane="handouts"]');
  const pages = await pane.locator("[data-action=show]").evaluateAll((all) => all.map((b) => String(b.getAttribute("data-page"))));
  for (const page of pages) {
    await pane.locator(`[data-action=show][data-page="${page}"]`).click();
    await expect(shown.locator("img")).toBeVisible();
    await expect.poll(() => shown.locator("img").evaluate((i) => /** @type {HTMLImageElement} */ (i).naturalWidth)).toBeGreaterThan(0);
    // the journal's page itself, not a copy: a change to it shows on the player's stage, and back again
    const rename = (/** @type {string} */ add) => gm.evaluate(([id, more]) => {
      const p = /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.pages.has(id)).pages.get(id);
      return p.update({ name: more ? `${p.name}${more}` : p.name.slice(0, -1) });
    }, /** @type {const} */ ([page, add]));
    await rename("*");
    try {
      await expect(shown.locator("h3")).toHaveText(/\*$/u);
    } finally {
      await rename("");
    }
    await expect(shown.locator("h3")).not.toHaveText(/\*$/u);
  }
  const lines = await pane.locator("[data-action=say]").evaluateAll((all) => all.map((b) => String(b.getAttribute("data-line"))));
  for (const line of lines) {
    await pane.locator(`[data-action=say][data-line="${line}"]`).click();
    await expect(pane.locator(`[data-action=unshow][data-line="${line}"]`)).toBeVisible();
    // the words stand with whoever says them, not under a handout still on the stage
    await expect(async () => {
      const words = (await dash.locator(".sots-screen-speaker textarea[name=line]").inputValue()).trim();
      expect(words).not.toBe("");
      await expect(player.locator("#sots-extras-dashboard .sots-screen-speaker p")).toHaveText(words, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
  }
  for (const uuid of await dash.locator(".sots-screen-tile:not(.is-hero)[data-actor]").evaluateAll((all) => all.map((e) => String(e.getAttribute("data-actor"))))) {
    const tile = dash.locator(`.sots-screen-tile[data-actor="${uuid}"]`);
    // a line read aloud already put its speaker on the stage; a second click would
    // take them off; the line can reach the tile just after it was looked at, so a click that took them off is put right
    await expect(async () => {
      if (!(await tile.evaluate((e) => e.classList.contains("is-speaking")))) await tile.locator("[data-action=speak]").click();
      await expect(tile).toHaveClass(/is-speaking/u, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await expect(player.locator("#sots-extras-dashboard .sots-screen-speaker b")).not.toBeEmpty();
  }
  return pages.length + lines.length;
}

/**
 * Answers the first of a scene's questions, and the player reads it.
 * @param {import("@playwright/test").Locator} asks where the GM has them
 * @param {import("@playwright/test").Locator} seen where the player has them
 * @param {number} count how many the scene has
 */
export async function answer(asks, seen, count) {
  await expect(asks.locator(".sots-screen-questions li")).toHaveCount(count);
  if (!count) return;
  const first = (/** @type {import("@playwright/test").Locator} */ list) => list.locator(".sots-screen-questions li").first().locator("textarea[data-answer]");
  const field = first(asks);
  await toPageOf(field);
  await field.fill(ANSWER);
  await field.blur();
  await expect(first(seen)).toHaveValue(ANSWER);
}

/**
 * Finds every clue of the scene, whichever beat it is in: one meant for some
 * of the heroes by the first of them, the others by the hero.
 * @param {Page} gm
 * @param {string} hero
 * @param {SceneClue[]} clues
 */
export async function investigate(gm, hero, clues) {
  const dash = gm.locator("#sots-extras-dashboard");
  await drawer(gm, "clues");
  const keys = await dash.locator(".sots-dashboard-section li[data-clue]").evaluateAll((all) => all.map((e) => String(e.getAttribute("data-clue"))));
  const faceOf = (/** @type {string} */ id) => dash.locator(`button.sots-screen-face[data-action="look"][data-hero="${id}"]`);
  let looking = "";
  // the drawer may stand on its page for the table, where the questions are
  await toPageOf(dash.locator("[data-pane=clues] .tab[data-tab=clues]"));
  const isFound = (/** @type {string} */ key) => gm.evaluate((k) => Object.values(/** @type {Record<string, any>} */ (/** @type {any} */ (game).settings.get("sots-extras", "dashboard"))).some((x) => k in (x.found ?? {})), key);
  for (const key of keys) {
    if (await isFound(key)) continue;
    const finder = clues.find((c) => c.id === key)?.meant[0] ?? hero;
    if (finder !== looking) {
      await faceOf(finder).click();
      await expect(faceOf(finder)).toHaveAttribute("aria-pressed", "true");
      looking = finder;
    }
    // one that is all lead has no answer to find
    const row = dash.locator(`.sots-dashboard-section li[data-clue="${key}"]`).first();
    await row.locator((await row.locator("[data-state=clue]").isEnabled()) ? "[data-state=clue]" : "[data-state=lead]").click();
    await expect.poll(() => isFound(key)).toBe(true);
  }
  if (looking) {
    await faceOf(looking).click();
    await expect(faceOf(looking)).toHaveAttribute("aria-pressed", "false");
  }
  await expect(dash.locator(".sots-dashboard-owed")).toHaveCount(0);
  return keys.length;
}

/**
 * Puts what the beat on show asks to the heroes, and has them answer until the
 * card wants nothing more: the player for their hero, the GM for the rest.
 * What a failure left on a hero is taken off again, as a rest would.
 * @param {Page} gm
 * @param {Page} player
 * @param {Ask[]} asks
 * @param {string} shot where a picture of each card goes, without its ending
 */
async function answerAsks(gm, player, asks, shot) {
  await drawer(gm, "notes");
  for (const page of [gm, player]) await sidebar(page, "chat");
  const effects = () => gm.evaluate(() => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.type === "pc").flatMap((/** @type {any} */ a) => a.effects.map((/** @type {any} */ e) => String(e.uuid))));
  const had = await effects();
  for (const [i, ask] of asks.entries()) {
    const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "groupAsk")).map((/** @type {any} */ m) => String(m.id)));
    const before = await cards();
    await gm.locator(`#sots-extras-dashboard [data-pane=notes] [data-ask-do=post][data-ask="${ask.id}"]`).click();
    if (ask.kind === "chase") {
      // a chase posts no card: its window opens, filled in from the beat
      const setup = gm.locator("#sots-extras-chase");
      await expect(setup).toContainText("Filled in from");
      expect(await cards()).toEqual(before);
      await setup.screenshot({ path: `${shot}-${i}.png` });
      await setup.locator(".window-header [data-action=close]").click();
      await expect(setup).toHaveCount(0);
      continue;
    }
    if (!ask.ready) {
      // the book gives no Difficulty: the GM is told to type one, and nothing is posted
      await expect(gm.locator("#notifications .notification").last()).toBeVisible();
      expect(await cards()).toEqual(before);
      continue;
    }
    await expect.poll(async () => (await cards()).length).toBe(before.length + 1);
    const id = String((await cards()).find((x) => !before.includes(x)));
    const on = (/** @type {Page} */ page) => page.locator(`#sidebar #chat .chat-message[data-message-id="${id}"]`);
    const done = () => gm.evaluate((m) => {
      const call = /** @type {any} */ (game).messages.get(m).getFlag("sots-extras", "groupAsk");
      return JSON.stringify([Object.keys(call.tries ?? {}).length, Object.keys(call.paid ?? {}).length, call.round ?? 1]);
    }, id);
    await expect(on(player).locator("[data-sots-group-ask]").first()).toBeVisible();
    for (let n = 0; n < MANY; n++) {
      const open = (/** @type {Page} */ page) => on(page).locator("[data-sots-group-ask]").or(on(page).locator("[data-sots-group-round]")).first();
      if (!(await open(gm).count())) break;
      const was = await done();
      // the card is drawn again after each answer, so a press on the one before is made again
      await expect(async () => {
        const page = (await open(player).count()) ? player : gm;
        // a test that adds up can be out of a bare die's reach: its hero spends on it, on the roll's own window
        await open(page).click({ timeout: 2000, ...(ask.kind === "sum" ? { button: "right" } : {}) });
        if (ask.kind === "sum") {
          const dialog = page.locator(".sots-roll-dialog");
          const spend = dialog.locator("[name=spend]");
          await spend.fill(await spend.evaluate((el, most) => String(Math.min(most, Number(/** @type {HTMLInputElement} */ (el).max || most))), SURE));
          await dialog.locator("button[data-action=ok]").click();
          await expect(dialog).toHaveCount(0);
        }
        await expect.poll(done, { timeout: 3000 }).not.toBe(was);
      }).toPass({ timeout: 15_000 });
    }
    for (const page of [gm, player]) await expect(on(page).locator("[data-sots-group-ask]")).toHaveCount(0);
    if (ask.kind === "sum" || ask.kind === "points") await expect(on(player).locator(".sots-ask-count")).toContainText("Done");
    // points for an effect of the hero's own: it is on them
    if (ask.kind === "buy") expect((await effects()).filter((/** @type {string} */ x) => !had.includes(x))).not.toEqual([]);
    await on(player).screenshot({ path: `${shot}-${i}.png` });
  }
  const left = (await effects()).filter((/** @type {string} */ x) => !had.includes(x));
  await gm.evaluate(async (uuids) => {
    for (const uuid of uuids) await /** @type {any} */ (foundry).utils.fromUuidSync(uuid)?.delete();
  }, left);
  for (const page of [gm, player]) await collapse(page);
}

/**
 * Steps through the scene's beats, and answers what each asks: every step in
 * turn, each place by its name, and both of two endings.
 * @param {Page} gm
 * @param {Page} player
 * @param {Played} scene
 * @param {string} shots
 */
async function stepThrough(gm, player, { n, beats }, shots) {
  if (!beats.length) return;
  const dash = gm.locator("#sots-extras-dashboard");
  const at = () => dash.locator("[data-pane=clues]").getAttribute("data-beat");
  const chip = (/** @type {number} */ beat) => dash.locator(`.sots-screen-beats [data-table-row="${beat}"] button[data-part]`);
  // the screen opens on the first beat with a clue to find; the run goes through them all
  await goPart(gm, 0);
  for (const [beat, b] of beats.entries()) {
    if (b.out) continue;
    // places are gone to by name; everything else is the next step
    if (beat && b.place) await goPart(gm, beat);
    else if (beat) await dash.locator("[data-action=beatNext]").click();
    await expect.poll(at).toBe(b.id);
    if (b.asks.length) await answerAsks(gm, player, b.asks, `${shots}/scene-${n}-beat-${beat}-ask`);
  }
  // the ending that does not happen is picked, then the one the book has first again
  const out = beats.findIndex((b) => b.out);
  if (out < 0) return;
  const first = beats.findLastIndex((b, i) => i < out && !b.either);
  for (const [to, other] of [[out, first], [first, out]]) {
    await goPart(gm, to);
    await expect(chip(to)).not.toHaveClass(/is-out/u);
    await expect(chip(other)).toHaveClass(/is-out/u);
    await expect.poll(at).toBe(beats[to].id);
  }
}

/**
 * Walks the party through every room of the scene's map, by its paths where
 * there are any: the players learn a room as the party comes to it, and
 * nothing of a closed path before the GM opens it.
 * @param {Page} gm
 * @param {Page} player
 * @param {number} count how many rooms the map has
 * @param {string} shot the pictures of both seats, without their ending
 */
async function walkRooms(gm, player, count, shot) {
  await rail(gm, "map");
  const dash = gm.locator("#sots-extras-dashboard");
  const picture = dash.locator("[data-action=mapKind][data-kind=picture]");
  await expect(dash.locator(".sots-screen-map")).toBeVisible();
  if ((await picture.count()) && (await picture.getAttribute("aria-pressed")) !== "true") await picture.click();
  const pins = dash.locator(".sots-room-pin");
  await expect(pins).toHaveCount(count);
  const ids = await pins.evaluateAll((all) => all.map((x) => String(/** @type {HTMLElement} */ (x).dataset.part)));
  const told = () => player.evaluate(() => {
    const r = /** @type {any} */ (game).settings.get("sots-extras", "stage").places;
    return { here: String(r?.here ?? ""), known: /** @type {string[]} */ ((r?.list ?? []).map((/** @type {any} */ x) => x.id)), ways: /** @type {string[][]} */ ((r?.ways ?? []).map((/** @type {any} */ w) => [w.a, w.b])) };
  });
  const joined = async (/** @type {string} */ a, /** @type {string} */ b) => (await told()).ways.some((ends) => ends.includes(a) && ends.includes(b));
  const been = /** @type {string[]} */ ([]);
  let here = "";
  while (been.length < ids.length) {
    const from = here;
    const left = ids.filter((id) => !been.includes(id));
    // the card of where the party is lists its paths
    const paths = dash.locator(".sots-beat-paths [data-path]");
    const near = from ? await paths.evaluateAll((all) => all.map((x) => String(/** @type {HTMLElement} */ (x).dataset.path))) : [];
    const next = left.find((id) => near.includes(id)) ?? left[0];
    const open = dash.locator(`.sots-beat-paths [data-path="${next}"] [data-action=pathOpen]`);
    if (near.includes(next) && await open.count()) {
      expect(await joined(from, next), "a player is told nothing of a closed path").toBe(false);
      await open.click();
      await expect(open).toHaveCount(0);
    }
    // read from its pin, then gone to
    await pins.and(dash.locator(`[data-part="${next}"]`)).click();
    await expect(dash.locator("[data-action=beatShow]")).toBeVisible();
    if (await dash.locator("[data-action=beatGo]").count()) await dash.locator("[data-action=beatGo]").click();
    been.push(next);
    await expect.poll(async () => (await told()).here).toBe(next);
    expect((await told()).known).toEqual(expect.arrayContaining(been));
    if (near.includes(next)) expect(await joined(from, next), "the path just walked is on the player's map").toBe(true);
    here = next;
  }
  await expect(player.locator("#sots-extras-dashboard .sots-screen-beats")).toBeVisible();
  for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) await page.screenshot({ path: `${shot}-${who}.png` });
  await rail(gm, "stage");
  for (const page of [gm, player]) await expect(page.locator("#sots-extras-dashboard .sots-screen-map")).toHaveCount(0);
}

/**
 * The live buttons on the card of the turn that is on. The card comes a moment
 * after the turn does, and an ended fight's last card still looks live.
 * @param {Page} gm
 * @param {Page} page the seat to press them on
 */
async function turnButtons(gm, page) {
  let id = "";
  await expect.poll(async () => {
    id = await gm.evaluate(() => {
      const c = /** @type {any} */ (game).combat;
      return String(/** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => {
        const turn = m.getFlag("sots-extras", "pass");
        return turn?.combat === c.id && turn.round === c.round && turn.from === c.combatant?.id;
      })?.id ?? "");
    });
    return id;
  }, { message: "the card of the turn that is on" }).not.toBe("");
  const buttons = page.locator(`#sidebar #chat .chat-message[data-message-id="${id}"] .sots-pass-card [data-sots-pass]:enabled`);
  await expect(buttons.first()).toBeVisible();
  return buttons;
}

/**
 * Plays the scene's fight, from the Cast drawer to the tracker's End Combat.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} heroName
 * @param {number} n
 * @param {FightHow} how
 */
export async function fight(gm, player, heroName, n, { shots, bands }) {
  await savedFight(gm);
  const picked = await gm.evaluate(async () => {
    // one who comes later stays hidden from the player as the fight begins
    const foes = /** @type {any} */ (game).combat.combatants.filter((/** @type {any} */ x) => x.actor?.type !== "pc" && !x.token?.getFlag("sots-extras", "waits"));
    // one who fell in an earlier scene stands here whole again, as the GM sets it
    for (const { actor } of foes) {
      const down = /** @type {any} */ (globalThis).CONFIG.specialStatusEffects.DEFEATED;
      if (actor.statuses.has(down)) await actor.toggleStatusEffect(down, { active: false });
      // a foe the core book prints has no tracks without it
      const { value, max } = actor.system.resources?.health ?? {};
      if (value < max) await actor.update({ "system.resources.health.value": max });
    }
    const does = (/** @type {any} */ { actor }) => Number(Boolean(actor.system.stats.hitThreshold)) * 4 + Number(actor.items.some((/** @type {any} */ i) => i.system.kind === "attack")) * 2 + Number(Boolean(Object.keys(actor.getFlag("sots-extras", "foe")?.forms ?? {}).length));
    // one that can be hit and hits back, and has a second form if any has; the last of the row, which goes by name: the quick reference opened below covers the row's first ones
    const c = foes.sort((/** @type {any} */ a, /** @type {any} */ b) => does(b) - does(a) || b.name.localeCompare(a.name))[0];
    // a foe the core book prints is blank without it, and the GM fights it on paper
    return { fight: c.parent.id, combatant: c.id, token: c.tokenId, name: c.name, blank: !c.actor.system.stats.hitThreshold };
  });
  const health = () => gm.evaluate((id) => /** @type {any} */ (game).combat.combatants.get(id).actor.system.resources.health.value, picked.combatant);
  const pool = await tokensNow(gm);
  // over the tracker a Party sheet left open would be in the way
  await closeParty(gm);
  await expect(gm.locator(".sots-party")).toHaveCount(0);
  await sidebar(gm, "combat");
  const tracker = gm.locator("#sidebar #combat");
  const offers = gm.locator("#sidebar #chat .chat-message .sots-pass-card", { hasText: "Who goes first?" });
  const had = await offers.count();
  await tracker.getByRole("button", { name: "Start Combat" }).click();
  // the heroes join as it begins
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat?.combatants.some((/** @type {any} */ c) => c.actor?.type === "pc") ?? false)).toBe(true);
  await useSums(gm);
  for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();
  // the first turn is given in one place: the screen's own steps, or the chat's card where no book has named the ranges
  const opening = gm.locator("#sots-extras-carousel .sots-opening");
  await expect.poll(async () => (await offers.count()) - had + (await opening.count())).toBeGreaterThan(0);
  await gm.waitForTimeout(500);
  expect(await offers.count()).toBe(had + ((await gm.locator("#sots-extras-carousel .sots-opening").count()) ? 0 : 1));

  // the GM gives the hero the first turn, and the player aims and attacks from the hero's card
  const pass = async (/** @type {Page} */ page, /** @type {string} */ to) => {
    await sidebar(page, "chat");
    await (await turnButtons(gm, page)).filter({ hasText: to }).last().click();
  };
  await sidebar(gm, "chat");
  await giveFirst(gm, heroName);
  await collapse(gm);
  const ours = player.locator("#sots-extras-carousel");
  // as it is now that the heroes are there: a book may give its Health per Hero, and its tokens go to the party once
  const foe = { ...picked, ...(await gm.evaluate((id) => {
    const { actor } = /** @type {any} */ (game).combat.combatants.get(id);
    const { value, min } = actor.system.resources?.health ?? {};
    const { refresh, refreshed } = actor.getFlag("sots-extras", "foe") ?? {};
    return { health: value, least: Number(min ?? 0), refresh: refreshed ? 0 : Number(refresh ?? 0) };
  }, picked.combatant)) };
  const card = ours.locator(".is-card.is-now");
  await expect(card).toContainText(heroName);
  // drawn, not only listed: the canvas may still be drawing the token just placed
  await expect.poll(() => player.evaluate((id) => Boolean(/** @type {any} */ (globalThis).canvas?.tokens?.get(id)?.targetArrows), foe.token)).toBe(true);
  // a quick reference read, its tools still picked: the row still aims
  if (bands) {
    await player.locator('#scene-controls [data-control="sotsReferences"]').click();
    const reference = await openReference(player, "healthBands");
    await expect(reference.locator(".sots-reference-names th")).toHaveCount(4);
    await closeReferences(player);
    await expect(reference).toHaveCount(0);
  }
  await ours.locator(`[data-combatant-id="${foe.combatant}"]:not(.is-card) .sots-carousel-face`).click();
  await expect(card.locator(".sots-carousel-aim")).toContainText(foe.blank ? foe.name : "Health Threshold");
  await player.screenshot({ path: `${shots}/scene-${n}-fight-player.png` });
  await gm.screenshot({ path: `${shots}/scene-${n}-fight-gm.png` });
  if (!foe.blank) {
    await card.locator("[data-action=act]", { hasText: "Warfare" }).click({ button: "right" });
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=spend]").fill(String(SURE));
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await sidebar(player, "chat");
    const attack = player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-card-target") }).last();
    await expect(attack.locator(".is-hit")).toHaveCount(1);
    await attack.locator("[data-sots-apply=health]:not([data-plain])").click();
    await expect(attack.locator(".sots-card-done")).toBeVisible();
    // what its Armor left of the damage, which can be nothing
    const said = async () => gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).getFlag("sots-extras", "card").applied?.["0-health"], String(await attack.getAttribute("data-message-id")));
    // the player's own screen can have it before the GM's
    await expect.poll(said).toBeDefined();
    const took = Number(await said());
    await expect.poll(health).toBe(Math.max(foe.least, foe.health - took));
    // one the hit felled is offered no turn: the GM gives it a point back, and it stands again with its tokens its own
    if ((await health()) <= 0) {
      const felled = () => gm.evaluate((id) => Boolean(/** @type {any} */ (game).combat.combatants.get(id).isDefeated), picked.combatant);
      await expect.poll(felled).toBe(true);
      await expect.poll(() => tokensNow(gm)).toBe(pool + foe.refresh);
      await gm.evaluate((id) => /** @type {any} */ (game).combat.combatants.get(id).actor.update({ "system.resources.health.value": 1 }), picked.combatant);
      await expect.poll(felled).toBe(false);
      await expect.poll(() => tokensNow(gm)).toBe(pool);
    }
  }

  // the turn passes to the foe, which attacks from its card, and the last to act opens the next round
  await pass(player, foe.name);
  const theirs = gm.locator("#sots-extras-carousel .is-card.is-now.is-foe");
  await expect(theirs).toHaveCount(1);
  // a foe with a second form turns to it on its card, and back
  const forms = theirs.locator(".sots-foe-forms [data-action=form]");
  if (await forms.count()) {
    const ids = await forms.evaluateAll((all) => all.sort((a, b) => Number(a.getAttribute("aria-pressed") === "true") - Number(b.getAttribute("aria-pressed") === "true")).map((b) => String(b.getAttribute("data-form"))));
    for (const id of ids) {
      const form = theirs.locator(`.sots-foe-forms [data-form="${id}"]`);
      await form.click();
      await expect(form).toHaveAttribute("aria-pressed", "true");
      // the switch shows before the form's own attacks have come, and a press on one of the last form's does nothing
      await expect.poll(() => gm.evaluate(async () => {
        const { inTurn } = await import(new URL("/modules/sots-extras/scripts/sheet/writes.mjs", location.href).href);
        const { actor } = /** @type {any} */ (game).combat.combatant;
        await inTurn(actor, () => null);
        const shown = [...document.querySelectorAll("#sots-extras-carousel .is-card.is-now.is-foe [data-action=attack]")];
        return shown.every((el) => actor.items.has(el.closest("[data-entry]")?.getAttribute("data-entry") ?? ""));
      })).toBe(true);
    }
  }
  const posted = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
  const was = await posted();
  const attacks = theirs.locator("[data-action=attack]");
  if (!foe.blank) await expect(attacks.first()).toBeVisible();
  if (await attacks.count()) {
    await attacks.first().click({ button: "right" });
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect.poll(posted).toBeGreaterThan(was);
  }
  // the foes after it pass on in turn, and the last to act opens the next round with the hero
  const round = () => gm.evaluate(() => /** @type {any} */ (game).combat.round);
  const turn = () => gm.evaluate(() => /** @type {any} */ (game).combat.combatant?.id ?? "");
  await sidebar(gm, "chat");
  while ((await round()) === 1) {
    const now = await turn();
    const offered = await turnButtons(gm, gm);
    const names = await offered.allInnerTexts();
    await offered.nth(Math.max(0, names.findIndex((x) => x.includes(heroName)))).click();
    await expect.poll(async () => `${await round()} ${await turn()}`).not.toBe(`1 ${now}`);
  }
  expect(await round()).toBe(2);

  // the GM marks the foe defeated in the tracker, its tokens reach the party, and the tracker ends the fight
  await sidebar(gm, "combat");
  const entry = tracker.locator(`.combatant[data-combatant-id="${foe.combatant}"]`);
  await entry.hover();
  await entry.locator("[data-action=toggleDefeated]").click();
  await expect.poll(() => tokensNow(gm)).toBe(pool + foe.refresh);
  await tracker.locator('button[title="End Combat"]').click();
  await gm.locator("dialog.application button[data-action=yes]").click();
  // the scene's other fights stay, not begun
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.has(id) || Boolean(/** @type {any} */ (game).combat?.started), foe.fight)).toBe(false);
  for (const page of [gm, player]) {
    await collapse(page);
    await expect(page.locator("#sots-extras-carousel")).toBeHidden();
    await expect(page.locator("#sots-extras-dashboard .sots-screen-foot")).toBeVisible();
    await stillCanvas(page);
  }
  return foe.refresh;
}

/**
 * Waits until both seats' canvas show a scene of the adventure, and the screen is on it.
 * @param {Page} gm
 * @param {Page} player
 * @param {number} n
 */
async function shows(gm, player, n) {
  for (const page of [gm, player]) {
    await expect.poll(() => page.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c?.ready && !c.loading ? Number(c.scene?.getFlag("sots-extras", "adventure")?.n) : -1;
    }), { timeout: 30_000 }).toBe(n);
  }
  await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", String(n));
  await expect(player.locator("#sots-extras-dashboard .sots-screen")).toBeVisible();
}

/**
 * Puts the table on a scene without its navigation, for a step whose way there was not played.
 * @param {Page} gm
 * @param {Page} player
 * @param {number} n
 */
async function jumpTo(gm, player, n) {
  for (const page of [gm, player]) await page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading));
  await gm.evaluate(async (k) => {
    const { running } = await import(new URL("/modules/sots-extras/scripts/dashboard/table-record.mjs", location.href).href);
    const at = (/** @type {any} */ s) => s.getFlag("sots-extras", "adventure");
    const scene = /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => at(s)?.journal === running()?.id && Number(at(s).n) === k);
    // both seats follow where the table goes, and Foundry warns of a second change while it draws the first; only where it is there already may the GM be looking at another
    if (!scene.active) await scene.activate();
    else if (/** @type {any} */ (globalThis).canvas.scene?.id !== scene.id) await scene.view();
  }, n);
  await shows(gm, player, n);
}

/**
 * Lists the steps that play the scenes in order, the table moving along the
 * book's own leads: what each shows, its beats, clues, rooms and fights.
 * @param {{gm: Page, player: Page, steps: import("./steps.mjs").Steps}} table
 * @param {{id: string, name: string}} hero
 * @param {Played[]} scenes
 * @param {FightHow & {opening: (gm: Page, player: Page, questions: number) => Promise<void>}} how opening: what the book's title scene asks
 */
export function playScenes({ gm, player, steps }, hero, scenes, { opening, shots, bands }) {
  const played = { clues: 0, shown: 0, fights: 0, refresh: 0 };
  const dash = gm.locator("#sots-extras-dashboard");
  const theirs = player.locator("#sots-extras-dashboard");

  for (const [i, scene] of scenes.entries()) {
    const how = { arrive: () => jumpTo(gm, player, scene.n) };
    steps.step(`scene ${scene.n}: the table comes to it`, async () => {
      // viewed first, as a GM prepares it, then activated: both in Foundry's navigation
      if (i) await navTo(gm, scene.n);
      await moveTo(gm, scene.n);
      await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", String(scene.n));
      await expect(dash.locator(".sots-scene-prep")).toHaveCount(0);
      // both seats' canvas follow the table to its scene
      if (i) await shows(gm, player, scene.n);
      await expect(theirs.locator(".sots-screen")).toBeVisible();
      if (scene.n === 0) await opening(gm, player, scene.questions);
    });
    if (scene.n === 0) continue;

    steps.step(`scene ${scene.n}: what it shows and who speaks`, async () => {
      played.shown += await present(gm, player);
    }, how);
    if (scene.questions) {
      steps.step(`scene ${scene.n}: its questions`, async () => {
        for (const page of [gm, player]) await drawer(page, "clues");
        await answer(dash.locator(".sots-screen-asks"), theirs.locator(".sots-screen-asks"), scene.questions);
      }, how);
    }
    if (scene.beats.length) steps.step(`scene ${scene.n}: its beats`, () => stepThrough(gm, player, scene, shots), how);
    steps.step(`scene ${scene.n}: its clues`, async () => {
      const found = await investigate(gm, hero.id, scene.clues);
      expect(found, "every clue the book gives the scene is on the screen").toBe(scene.clues.length);
      played.clues += found;
      await drawer(player, "clues");
      // one meant for some of the heroes is on their own sheets, and a thing two clues tell is learned once
      const shared = new Set(scene.clues.filter((c) => !c.meant.length).map((c) => c.fact || c.id)).size;
      if (shared) await expect.poll(() => theirs.locator(".sots-screen-leads li:not(.sots-dashboard-sub)").count()).toBeGreaterThanOrEqual(shared);
      for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) {
        await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
        await page.screenshot({ path: `${shots}/scene-${scene.n}-${who}.png` });
      }
    }, how);
    if (scene.rooms) steps.step(`scene ${scene.n}: its rooms`, () => walkRooms(gm, player, scene.rooms, `${shots}/scene-${scene.n}-rooms`), how);
    for (let k = 0; k < scene.fights; k++) {
      steps.step(`scene ${scene.n}: ${scene.fights > 1 ? `fight ${k + 1}` : "its fight"}`, async () => {
        played.refresh += await fight(gm, player, hero.name, scene.n, { shots, bands });
        played.fights++;
      }, how);
    }
  }
  return played;
}
