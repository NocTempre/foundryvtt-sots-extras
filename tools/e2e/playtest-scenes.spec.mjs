/**
 * Where the table is, said once: Foundry's active scene. However the GM moves
 * (Foundry's navigation, its Activate, another adventure, a battle map, a
 * reload), the scene screen and the navigation say
 * the same. On two small adventures made up here, deleted after.
 */
import { expect, quiet, test } from "./fixtures.mjs";
import { activate as menuActivate } from "./lf.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const [ONE, TWO, BOARD] = ["sots-extras scenes one", "sots-extras scenes two", "sots-extras battle map"];
const HOW = "To bring it here, right-click this scene in the scene bar and choose Activate.";

test("the scene screen and Foundry's navigation agree on where the table is", async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id };
  });
  const scene = (/** @type {number} */ n, /** @type {string} */ title) => ({ n, title, clues: [] });
  const activate = (/** @type {string} */ id) => gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).activate(), id);
  // Foundry changes no scene while it still draws one: each move waits for the last
  const settled = (/** @type {string} */ id) => gm.waitForFunction((x) => {
    const c = /** @type {any} */ (globalThis).canvas;
    return c.ready && !c.loading && c.scene?.id === x;
  }, id);
  const says = () => gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    const prep = document.querySelector(".sots-dashboard .sots-scene-prep");
    return { active: g.scenes.active?.name, viewed: g.scenes.viewed?.name, table: g.settings.get("sots-extras", "stage").scene, apart: prep?.querySelector("span")?.textContent ?? "" };
  });
  try {
    await clearMade(gm, ONE);
    await clearMade(gm, TWO);
    // an adventure made while no scene is active puts the table nowhere yet
    await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.update({ active: false }));
    const one = await makeAdventure(gm, ONE, [scene(1, "Made-up quay"), scene(2, "Made-up attic")]);
    const two = await makeAdventure(gm, TWO, [scene(1, "Made-up garden")]);
    expect(await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.name ?? null)).toBeNull();
    const board = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Scene.create({ name, active: false, width: 1000, height: 800, tokenVision: false })).id, BOARD);
    // the bar takes the story's order, and a scene given another number moves with it
    const order = () => gm.evaluate((ids) => ids.map((id) => /** @type {any} */ (game).scenes.get(id).navOrder), one.scenes);
    await gm.evaluate((id) => /** @type {any} */ (game).settings.set("sots-extras", "stage", { ...(/** @type {any} */ (game).settings.get("sots-extras", "stage")), adventure: id }), one.journal);
    await expect.poll(async () => {
      const [a, b] = await order();
      return a > 0 && a < b;
    }).toBe(true);
    const renumber = (/** @type {number} */ n) => gm.evaluate(([id, k]) => /** @type {any} */ (game).scenes.get(id).setFlag("sots-extras", "adventure.n", k), /** @type {const} */ ([one.scenes[0], n]));
    await renumber(3);
    await expect.poll(async () => {
      const [a, b] = await order();
      return a > b;
    }).toBe(true);
    await renumber(1);
    await expect.poll(async () => {
      const [a, b] = await order();
      return a < b;
    }).toBe(true);
    // Foundry's Activate moves the screen
    await activate(one.scenes[0]);
    await expect.poll(says).toEqual({ active: "Made-up quay", viewed: "Made-up quay", table: "Scene 1", apart: "" });
    await settled(one.scenes[0]);
    // a click in the navigation only looks: the screen says where the table still is, and Activate moves it
    // the bar folds to the scenes in play; its own arrow unfolds it
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.nav.toggleExpanded(true));
    await gm.locator(`#scene-navigation [data-scene-id="${one.scenes[1]}"]`).first().click();
    await expect.poll(says).toEqual({ active: "Made-up quay", viewed: "Made-up attic", table: "Scene 1", apart: `Preparing, not current. The table is in Made-up quay. ${HOW}` });
    await settled(one.scenes[1]);
    await gm.screenshot({ path: "aia-tmp/shots/scene-apart.png" });
    await menuActivate(gm, one.scenes[1]);
    await expect.poll(says).toEqual({ active: "Made-up attic", viewed: "Made-up attic", table: "Scene 2", apart: "" });
    await settled(one.scenes[1]);
    // another adventure's scene, activated, runs that adventure
    await activate(two.scenes[0]);
    await expect.poll(says).toEqual({ active: "Made-up garden", viewed: "Made-up garden", table: "Scene 1", apart: "" });
    await settled(two.scenes[0]);
    // the first adventure picked again while the table is in the second: the screen says so
    await gm.locator(".sots-nav-tools select[name=adventure]").selectOption(one.journal);
    await expect.poll(async () => (await says()).apart).toBe(`Preparing, not current. The table is in Made-up garden. ${HOW}`);
    // and a reload does not undo the pick
    await gm.reload();
    await gm.waitForFunction(() => /** @type {any} */ (globalThis).game?.ready && document.querySelector(".sots-dashboard"));
    await expect.poll(async () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").adventure)).toBe(one.journal);
    await gm.waitForFunction(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c.ready && !c.loading;
    });
    // a battle map in play: back on the screen, Activate returns the table to its scene
    await activate(one.scenes[0]);
    await settled(one.scenes[0]);
    await activate(board);
    await expect.poll(async () => (await says()).active).toBe(BOARD);
    await settled(board);
    await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).view(), one.scenes[0]);
    await expect.poll(async () => (await says()).apart).toBe(`Preparing, not current. The table is in ${BOARD}. ${HOW}`);
    await settled(one.scenes[0]);
    await menuActivate(gm, one.scenes[0]);
    await expect.poll(says).toEqual({ active: "Made-up quay", viewed: "Made-up quay", table: "Scene 1", apart: "" });
    // what lasts "this scene" lasts through a battle map, though nobody ever picked the adventure; before it starts, the map is its own scene
    await settled(one.scenes[0]);
    await activate(board);
    await settled(board);
    const unpicked = await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const { running, sceneInPlay } = await import(new URL("/modules/sots-extras/scripts/dashboard/table-record.mjs", location.href).href);
      const { idOf } = await import(new URL("/modules/sots-extras/scripts/adventure/scenes.mjs", location.href).href);
      const kept = g.settings.get("sots-extras", "dashboard");
      const rest = { ...g.settings.get("sots-extras", "stage") };
      delete rest.adventure;
      await g.settings.set("sots-extras", "stage", rest);
      const key = idOf(running());
      const others = { ...kept };
      Reflect.deleteProperty(others, key);
      await g.settings.set("sots-extras", "dashboard", { ...others, [key]: { found: {}, scene: 1 } });
      const under = sceneInPlay() === `${running().id}.1`;
      await g.settings.set("sots-extras", "dashboard", others);
      const before = sceneInPlay() === g.scenes.active.id;
      await g.settings.set("sots-extras", "dashboard", kept);
      return { picked: g.settings.get("sots-extras", "stage").adventure ?? null, under, before };
    });
    expect(unpicked).toEqual({ picked: null, under: true, before: true });
  } finally {
    await gm.evaluate(async ([name, w]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
    }, /** @type {const} */ ([BOARD, was]));
    await clearMade(gm, ONE);
    await clearMade(gm, TWO);
    await gm.evaluate((w) => /** @type {any} */ (game).settings.set("sots-extras", "stage", w.stage), was);
  }
});

test("a scene opened while the table's move is still being saved stays the one being prepared", async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), kept: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  const scene = (/** @type {number} */ n, /** @type {string} */ title) => ({ n, title, clues: [] });
  const settled = (/** @type {string} */ id) => gm.waitForFunction((x) => {
    const c = /** @type {any} */ (globalThis).canvas;
    return c.ready && !c.loading && c.scene?.id === x;
  }, id);
  const banner = gm.locator(".sots-dashboard .sots-scene-prep");
  try {
    await clearMade(gm, ONE);
    await clearMade(gm, TWO);
    const one = await makeAdventure(gm, ONE, [scene(1, "Made-up quay"), scene(2, "Made-up attic")]);
    const two = await makeAdventure(gm, TWO, [scene(1, "Made-up garden"), scene(2, "Made-up cellar")]);
    const move = (/** @type {string} */ id) => gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).activate(), id);
    await move(one.scenes[0]);
    await settled(one.scenes[0]);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").scene)).toBe("Scene 1");
    // a slow server: every save of this module's gets there late
    await gm.evaluate(() => {
      const w = /** @type {any} */ (globalThis);
      const save = w.game.settings.set;
      w.sotsSaving = 0;
      w.game.settings.set = async function set(/** @type {any[]} */ ...args) {
        if (args[0] === "sots-extras") {
          w.sotsSaving++;
          await new Promise((r) => {
            setTimeout(r, 1500);
          });
          w.sotsSaving--;
        }
        return save.apply(this, args);
      };
      w.sotsPutBack = () => {
        w.game.settings.set = save;
      };
      // what the screen says, draw by draw, while the GM looks at the cellar
      w.sotsSaid = [];
      w.Hooks.on("renderDashboardApp", () => {
        if (w.canvas.ready && w.canvas.scene?.name === "Made-up cellar") w.sotsSaid.push(document.querySelector(".sots-dashboard .sots-scene-prep span")?.textContent ?? "");
      });
    });
    await move(two.scenes[0]);
    await settled(two.scenes[0]);
    await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).view(), two.scenes[1]);
    await settled(two.scenes[1]);
    // the move is recorded, and whatever was still to be saved and drawn is
    await expect.poll(() => gm.evaluate(([id]) => {
      const g = /** @type {any} */ (game);
      return { scene: g.settings.get("sots-extras", "dashboard")[id]?.scene, trail: g.settings.get("sots-extras", "stage").trail?.map((/** @type {any} */ x) => x.n) };
    }, [two.journal]), { timeout: 30_000 }).toEqual({ scene: 1, trail: [1] });
    await expect.poll(async () => {
      await quiet();
      return gm.evaluate(() => /** @type {any} */ (globalThis).sotsSaving);
    }, { timeout: 30_000 }).toBe(0);
    const right = `Preparing, not current. The table is in Made-up garden. ${HOW}`;
    const said = await gm.evaluate(() => /** @type {any} */ (globalThis).sotsSaid);
    await expect(banner).toHaveText(right);
    // once there it never went away, and it never named another scene
    expect(said.slice(said.findIndex(Boolean)).filter((/** @type {string} */ x) => x !== right)).toEqual([]);
    await gm.evaluate(() => /** @type {any} */ (globalThis).sotsPutBack());
    // the table on a map of neither adventure: the banner names the map, not the scene the table left
    await gm.evaluate(async (name) => {
      const s = await /** @type {any} */ (foundry).documents.Scene.create({ name, active: false, width: 1000, height: 800, tokenVision: false });
      await s.activate();
    }, BOARD);
    await expect.poll(() => gm.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c.ready && !c.loading ? c.scene?.name : "";
    })).toBe(BOARD);
    await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).view(), two.scenes[1]);
    await settled(two.scenes[1]);
    await expect(banner).toHaveText(`Preparing, not current. The table is in ${BOARD}. ${HOW}`);
  } finally {
    await gm.evaluate(async ([w, board]) => {
      /** @type {any} */ (globalThis).sotsPutBack?.();
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.scenes.getName(board)?.delete();
    }, /** @type {const} */ ([was, BOARD]));
    await clearMade(gm, ONE);
    await clearMade(gm, TWO);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.kept);
    }, was);
  }
});

test("the first adventure stays the table's when another that sorts before it is made", async ({ gm }) => {
  const [ONLY, BEFORE] = ["sots-extras only adventure", "sots-extras adventure before it"];
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id };
  });
  const runs = () => gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/dashboard/table-record.mjs", location.href).href)).running()?.id);
  try {
    for (const name of [ONLY, BEFORE]) await clearMade(gm, name);
    await makeAdventure(gm, ONLY, [{ n: 1, title: "Made-up pier", clues: [] }]);
    // no adventure was ever picked: the world's first runs, the made-up one where there is no other
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const rest = { ...g.settings.get("sots-extras", "stage") };
      delete rest.adventure;
      await g.settings.set("sots-extras", "stage", rest);
      await g.scenes.active?.update({ active: false });
    });
    const first = await runs();
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === id).activate(), first);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").adventure)).toBe(first);
    // the world lists its journals by id once it is loaded again: this one comes before any other
    await gm.evaluate(async (name) => {
      const d = /** @type {any} */ (foundry).documents;
      const id = "0".repeat(16);
      await d.JournalEntry.create({ _id: id, name, ownership: { default: 0 }, flags: { "sots-extras": { adventure: id } } }, { keepId: true });
      await d.Scene.create({ name: "Made-up shed", tokenVision: false, journal: id, flags: { "sots-extras": { adventure: { journal: id, book: id, n: 1, from: 0, page: "", sections: [], readaloud: [], outs: [], ins: [], leads: false, kind: "" } } } });
    }, BEFORE);
    await gm.reload();
    await gm.waitForFunction(() => {
      const [g, c] = [/** @type {any} */ (globalThis).game, /** @type {any} */ (globalThis).canvas];
      return g?.ready && document.querySelector(".sots-dashboard") && c.ready && !c.loading;
    });
    expect(await runs()).toBe(first);
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.activate(), was.active);
    for (const name of [ONLY, BEFORE]) await clearMade(gm, name);
    await gm.evaluate((stage) => /** @type {any} */ (game).settings.set("sots-extras", "stage", stage), was.stage);
  }
});
