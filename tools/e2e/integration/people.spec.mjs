/**
 * Whom an import puts in a scene stands there as if the GM had added them by
 * hand, and one the GM took out does not come back. Made-up people, no book.
 */
import { expect, test } from "./page.mjs";
import { quiet } from "../quiet.mjs";

const NAME = "sots-extras stood";

test("an import's people stand in a scene as those added by hand do, and leave for good", async ({ gm }) => {
  const clear = () =>
    gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const d of [...g.scenes.contents, ...g.actors.contents]) if (d.name.startsWith(name)) await d.delete();
    }, NAME);
  const was = await gm.evaluate(() => /** @type {any} */ (game).scenes.viewed?.id ?? "");
  try {
    await clear();
    // another scene stays in view: Foundry logs an error when a token goes while it is still drawn
    const held = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Scene.create({ name: `${name} in view`, tokenVision: false, navigation: false })).id, NAME);
    // with none in view Foundry opens it itself, and warns of a second ask
    await quiet();
    await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
    await gm.evaluate((id) => {
      const scene = /** @type {any} */ (game).scenes.get(id);
      return scene.isView ? null : scene.view();
    }, held);
    await gm.waitForFunction((name) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c.ready && !c.loading && c.scene?.name === `${name} in view`;
    }, NAME);
    const got = await gm.evaluate(async (name) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const { bringIn, peopleIn, writePeople } = await at("adventure/who.mjs");
      const { leave, place, turnEye } = await at("dashboard/cast-bar.mjs");
      const { Actor, Scene } = /** @type {any} */ (foundry).documents;
      // one at a time: those made together come back in any order
      const foe = await Actor.create({ name: `${name} foe`, type: "npc" });
      const porter = await Actor.create({ name: `${name} porter`, type: "npc", prototypeToken: { disposition: 0 } });
      const book = await Scene.create({ name: `${name} by the book`, tokenVision: false, navigation: false });
      const hand = await Scene.create({ name: `${name} by hand`, tokenVision: false, navigation: false });
      const seen = (/** @type {any} */ scene) => peopleIn(scene).map((/** @type {any} */ p) => ({ id: p.id, hidden: p.hidden, foe: p.foe, many: p.many, at: p.tokens.map((/** @type {any} */ x) => [x.x, x.y]) }));
      const brings = () => writePeople([{ scene: book, foes: [foe.uuid], cast: [porter.uuid] }]);
      await brings();
      await place(hand, foe);
      await place(hand, porter);
      const same = [seen(book), seen(hand)];
      // another import adds nobody twice, nor whoever was taken out
      await brings();
      const twice = seen(book).length;
      await leave(book, porter);
      await brings();
      const out = seen(book).map((/** @type {any} */ p) => p.id === foe.id);
      // several tokens of one sort are one card: shown, moved and taken out together
      await bringIn(hand, [foe, foe]);
      await turnEye(hand, foe, false);
      await place(hand, foe, "");
      const several = peopleIn(hand).map((/** @type {any} */ p) => [p.id === foe.id, p.many, p.tokens.every((/** @type {any} */ x) => x.hidden)]);
      await leave(hand, foe);
      return { same, twice, out, several, left: hand.tokens.size };
    }, NAME);
    expect(got.same[0]).toEqual(got.same[1]);
    expect(got.same[0]).toEqual([expect.objectContaining({ hidden: true, foe: true, many: 1 }), expect.objectContaining({ hidden: true, foe: false, many: 1 })]);
    expect(got).toMatchObject({ twice: 2, out: [true], several: [[false, 1, true], [true, 3, false]], left: 1 });
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.view(), was);
    await clear();
  }
});
