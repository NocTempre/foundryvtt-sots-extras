/**
 * The GM looks ahead at a scene while the table stays where it is: nothing of
 * the scene looked at reaches the players' seat, and what the table finds
 * still does. On a small adventure made up here, deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras look ahead";

test("looking ahead at a scene shows the players nothing of it, and their own scene goes on", async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), kept: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  /** What the player's own client holds of the stage. */
  const reads = () => player.evaluate(() => {
    const s = /** @type {any} */ (game).settings.get("sots-extras", "stage");
    return { n: s.n, trail: s.trail.map((/** @type {any} */ x) => x.n), picture: s.picture?.src ?? null, speaker: s.speaker?.name ?? null, known: s.leads.known.length };
  });
  const viewed = () => gm.evaluate(() => {
    const c = /** @type {any} */ (globalThis).canvas;
    return c.ready && !c.loading ? { scene: c.scene?.id, prep: Boolean(document.querySelector(".sots-dashboard .is-prep")) } : null;
  });
  const clue = (/** @type {string} */ key) => ({ key, text: `Made-up answer ${key}`, abilities: [] });
  const middle = (/** @type {string} */ mode) => gm.evaluate(async (m) => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: m });
  }, mode);
  /** @type {string} */
  let who = "";
  try {
    await clearMade(gm, NAME);
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [clue("lookone")] }, { n: 2, title: "Made-up attic", clues: [clue("looktwo")] }]);
    who = await gm.evaluate(async ([a, b]) => {
      const d = /** @type {any} */ (foundry).documents;
      const g = /** @type {any} */ (game);
      const actor = await d.Actor.create({ name: "sots-extras lurker", type: "npc" });
      await g.scenes.get(a).update({ "flags.sots-extras.picture": { src: "icons/svg/house.svg", spots: [] }, "flags.sots-extras.adventure.outs": [2] });
      await g.scenes.get(b).update({ "flags.sots-extras.picture": { src: "icons/svg/ruins.svg", spots: [] }, "flags.sots-extras.adventure.ins": [1] });
      await g.scenes.get(b).createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ hidden: true })).toObject()]);
      return actor.id;
    }, made.scenes);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    const here = { n: 1, trail: [1], picture: "icons/svg/house.svg", speaker: null, known: 0 };
    await expect.poll(reads).toEqual(here);
    await expect.poll(viewed).toEqual({ scene: made.scenes[0], prep: false });

    // the GM looks at the next scene in Foundry's bar
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.nav.toggleExpanded(true));
    await gm.locator(`#scene-navigation [data-scene-id="${made.scenes[1]}"]`).first().click();
    await expect.poll(viewed).toEqual({ scene: made.scenes[1], prep: true });
    await gm.waitForTimeout(1500);
    expect(await reads()).toEqual(here);
    // one of its people cannot be put before the players from here
    const face = gm.locator(`.sots-dashboard [data-actor="Actor.${who}"] [data-action=speak]`).first();
    await expect(face).toBeDisabled();
    // a clue of the table's scene is found meanwhile, and reaches the players
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const all = g.settings.get("sots-extras", "dashboard");
      const item = g.items.find((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === id && x.system.key === "lookone");
      await g.settings.set("sots-extras", "dashboard", { ...all, [id]: { ...all[id], found: { [item.system.key]: {} } } });
    }, made.journal);
    await expect.poll(reads).toEqual({ ...here, known: 1 });
    // the player's Map draws the table's picture, and the scenes' map has the one scene
    await middle("map");
    await expect(player.locator('.sots-dashboard img[src*="house.svg"]').first()).toBeAttached();
    expect(await player.locator('.sots-dashboard img[src*="ruins.svg"]').count()).toBe(0);
    await player.evaluate(() => {
      for (const w of /** @type {any} */ (foundry).applications.instances.values()) if (w.id.startsWith("UserConfig") || w.constructor.name === "UserConfig") void w.close();
    });
    await player.waitForTimeout(800);
    await player.screenshot({ path: "aia-tmp/shots/look-ahead-player.png" });
    await gm.screenshot({ path: "aia-tmp/shots/look-ahead-gm.png" });
    expect(await reads()).toEqual({ ...here, known: 1 });

    // Activate brings the table along, and the players get the scene
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[1]);
    await expect.poll(reads).toEqual({ n: 2, trail: [1, 2], picture: "icons/svg/ruins.svg", speaker: null, known: 0 });
    await middle("stage");
    await expect(face).toBeEnabled();
  } finally {
    await gm.evaluate(async ([w, id]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.actors.get(id)?.delete();
    }, /** @type {const} */ ([was, who]));
    await clearMade(gm, NAME);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.kept);
    }, was);
  }
});
