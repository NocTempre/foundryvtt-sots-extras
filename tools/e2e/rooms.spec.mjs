/**
 * A map with rooms: the GM makes them and the paths between them by hand, a
 * path waits for its clue, and the players see only what they were shown. On
 * a small adventure made up here, deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras rooms check";
const SHOTS = "aia-tmp/shots/rooms";
const PLAN = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="#cbbf9f"/><path d="M60 60h780v380H60zM60 260h460M400 60v200M520 60v380" fill="#efe5d0" stroke="#5b4a3a" stroke-width="8"/></svg>')}`;

test("a map has a menu of its rooms, and a path that waits for its clue", { tag: ["@pbos.23.1", "@pbos.59.1", "@pbos.89.1", "@pbos.107.1", "@pbos.115.1", "@pbos.128.1", "@pbos.151.1", "@pbos.167.1"] }, async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), kept: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  const map = gm.locator(".sots-dashboard .sots-screen-map");
  const menu = gm.locator(".sots-dashboard .sots-room-menu");
  const mine = player.locator(".sots-dashboard");
  const row = (/** @type {string} */ name) => menu.locator("li", { hasText: name });
  const lead = (/** @type {string} */ name) => menu.locator(".sots-room-lead", { hasText: name });
  const told = () => player.evaluate(() => {
    const r = /** @type {any} */ (game).settings.get("sots-extras", "stage").rooms;
    return !r ? null : { here: r.list.find((/** @type {any} */ x) => x.id === r.here)?.name ?? "", names: r.list.map((/** @type {any} */ x) => x.name), ways: r.ways.length };
  });
  try {
    await clearMade(gm, NAME);
    // a player with no hero is asked for one, over the map
    await player.evaluate(() => {
      for (const a of /** @type {any} */ (foundry).applications.instances.values()) if (a.constructor.name === "UserConfig") void a.close({ animate: false });
    });
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up mill", clues: [{ key: "roomhatch", text: "Made-up hatch", abilities: [] }] }]);
    const [scene] = made.scenes;
    const kept = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "rooms") ?? null, scene);
    await gm.evaluate(async ([id, src]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(id).update({ "flags.sots-extras.picture": { src, spots: [] } });
      await g.scenes.get(id).activate();
    }, /** @type {const} */ ([scene, PLAN]));
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").n)).toBe(1);
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: "map" });
    });

    // the rooms are made by hand, named, and dragged to their place
    await map.getByRole("button", { name: "Add rooms" }).click();
    for (const [i, [name, x, y]] of /** @type {[string, number, number][]} */ ([["Example hall", 0.3, 0.7], ["Example store room", 0.25, 0.3], ["Example cellar", 0.5, 0.3], ["Example workshop", 0.76, 0.5]]).entries()) {
      if (i) await menu.getByRole("button", { name: "Another room" }).click();
      const field = menu.locator("[name=room-name]");
      await expect(field).toHaveValue("New room");
      await field.fill(name);
      await field.press("Tab");
      const pin = map.locator(".sots-room-pin").nth(i);
      await expect(pin).toHaveAttribute("aria-label", `${i + 1}. ${name}`);
      const box = await map.locator(".sots-screen-picture-frame").boundingBox();
      if (!box) throw new Error("no picture");
      await pin.hover();
      await gm.mouse.down();
      await gm.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 4 });
      await gm.mouse.up();
      await expect.poll(async () => Math.abs((await kept()).list[i].x - x * 100)).toBeLessThan(1);
    }
    // a page, a clue or a foe dropped on a room is in it
    await gm.evaluate((book) => {
      const g = /** @type {any} */ (game);
      const item = g.items.find((/** @type {any} */ i) => i.system.book === book);
      const data = new DataTransfer();
      data.setData("text/plain", JSON.stringify({ type: "Item", uuid: item.uuid }));
      document.querySelector(".sots-dashboard .sots-room-holds")?.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
    }, made.journal);
    await expect.poll(async () => (await kept()).list[3].holds.length).toBe(1);
    await menu.getByRole("button", { name: "Done" }).click();

    // before a path is set, every room is one Go away
    await expect(menu.locator("h4")).toHaveText(["All rooms"]);
    await expect(menu.getByRole("button", { name: "Go", exact: true })).toHaveCount(4);
    expect(await told()).toBeNull();
    await row("Example hall").getByRole("button", { name: "Go", exact: true }).click();
    await expect(menu.locator("h3")).toHaveText("1. Example hall");
    await expect(menu.getByRole("button", { name: "Go", exact: true })).toHaveCount(3);
    await expect.poll(told).toEqual({ here: "Example hall", names: ["Example hall"], ways: 0 });
    await gm.screenshot({ path: `${SHOTS}/no-paths-gm.png` });

    // the paths: one open, one that needs a clue
    await menu.getByRole("button", { name: "Set the paths" }).click();
    await lead("Example store room").getByRole("checkbox").check();
    await expect(lead("Example store room").locator("[data-room-set=note]")).toBeVisible();
    await lead("Example cellar").getByRole("checkbox").check();
    const note = lead("Example cellar").locator("[data-room-set=note]");
    await note.fill("Behind the shelves");
    await note.press("Tab");
    await lead("Example cellar").locator("select").selectOption({ index: 1 });
    await expect(lead("Example cellar").locator(".sots-room-held")).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/paths-gm.png` });
    await menu.getByRole("button", { name: "Done" }).click();
    await expect(menu.locator("h4")).toHaveText(["From here", "Other rooms"]);
    await expect(row("Example cellar")).toHaveClass(/is-closed/u);
    await expect(row("Example cellar")).toContainText("Closed until found");

    // the players know both rooms, and are told nothing of the closed path between them
    for (const name of ["Example store room", "Example cellar"]) await row(name).locator(".sots-room-num").click();
    await expect.poll(told).toEqual({ here: "Example hall", names: ["Example hall", "Example store room", "Example cellar"], ways: 1 });
    expect(await player.evaluate(() => JSON.stringify(/** @type {any} */ (game).settings.get("sots-extras", "stage").rooms))).not.toContain("shelves");
    await expect(mine.locator(".sots-room-pin")).toHaveCount(3);
    await expect(mine.locator(".sots-room-lines line")).toHaveCount(1);
    await expect(mine.locator(".sots-room-menu")).not.toContainText("Closed");
    await expect(mine.locator(".sots-room-menu button")).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/closed-gm.png` });
    await player.screenshot({ path: `${SHOTS}/closed-player.png` });

    // a look at a room moves nobody
    await map.locator(".sots-room-pin").nth(3).click();
    await expect(menu.locator("h3")).toHaveText("4. Example workshop");
    await expect(menu).toContainText("The party is in 1. Example hall");
    await expect(menu.locator(".sots-room-holds button")).toHaveCount(1);
    expect((await told())?.here).toBe("Example hall");

    // the clue is found: the path opens on both seats
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const all = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...all, [id]: { ...all[id], found: { roomhatch: {} } } });
    }, made.journal);
    await expect(row("Example cellar")).not.toHaveClass(/is-closed/u);
    await expect.poll(async () => (await told())?.ways).toBe(2);
    await expect(mine.locator(".sots-room-lines line")).toHaveCount(2);
    // not found after all, the GM opens it by hand
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const all = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...all, [id]: { ...all[id], found: {} } });
    }, made.journal);
    await expect.poll(async () => (await told())?.ways).toBe(1);
    await row("Example cellar").getByRole("button", { name: "Open", exact: true }).click();
    await expect.poll(async () => (await told())?.ways).toBe(2);
    await row("Example cellar").getByRole("button", { name: "Go", exact: true }).click();
    await expect.poll(async () => (await told())?.here).toBe("Example cellar");
    await player.screenshot({ path: `${SHOTS}/moved-player.png` });

    // a house with no picture has the menu alone
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.picture.src": "" }), scene);
    await expect(map.locator(".sots-screen-picture")).toHaveCount(0);
    await expect(menu).toBeVisible();
    await gm.screenshot({ path: `${SHOTS}/no-picture-gm.png` });
    // the last room removed, the scene has no rooms again
    await menu.getByRole("button", { name: "Set the paths" }).click();
    for (let left = 3; left >= 0; left--) {
      await menu.getByRole("button", { name: "Remove this room" }).click();
      await expect.poll(async () => (await kept()).list.length).toBe(left);
    }
    await expect(menu).toHaveCount(0);
    await expect.poll(told).toBeNull();
  } finally {
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id)?.activate(), was.active);
    await clearMade(gm, NAME);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.kept);
    }, was);
  }
});
