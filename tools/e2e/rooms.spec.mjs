/**
 * A map with rooms: the GM makes them as parts of the scene, puts them in
 * order and sets the paths between them by hand; a path waits for its clue,
 * and the players see only what they were shown. On a small adventure made up
 * here, deleted after.
 */
import { expect, stagePen, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras rooms check";
const SHOTS = "aia-tmp/shots/rooms";
const PLAN = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="#cbbf9f"/><path d="M60 60h780v380H60zM60 260h460M400 60v200M520 60v380" fill="#efe5d0" stroke="#5b4a3a" stroke-width="8"/></svg>')}`;

test("rooms stand in the row and on the map, and a path waits for its clue", { tag: ["@pbos.23.1", "@pbos.59.1", "@pbos.89.1", "@pbos.107.1", "@pbos.115.1", "@pbos.128.1", "@pbos.151.1", "@pbos.167.1", "@antagonist.scene-parts.5", "@antagonist.scene-parts.6", "@antagonist.scene-parts.7", "@antagonist.scene-parts.8", "@antagonist.scene-parts.9", "@antagonist.scene-parts.11", "@antagonist.scene-parts.15", "@antagonist.scene-parts.19"] }, async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), kept: g.settings.get("sots-extras", "dashboard"), active: g.scenes.active?.id };
  });
  const dash = gm.locator("#sots-extras-dashboard");
  const map = dash.locator(".sots-screen-map");
  const card = dash.locator("[data-pane=notes]");
  const pin = (/** @type {number} */ n) => map.locator(".sots-room-pin").nth(n - 1);
  const path = (/** @type {string} */ name) => card.locator(".sots-beat-paths li", { hasText: name });
  const mine = player.locator(".sots-dashboard");
  const told = () => player.evaluate(() => {
    const r = /** @type {any} */ (game).settings.get("sots-extras", "stage").places;
    return !r ? null : { here: r.list.find((/** @type {any} */ x) => x.id === r.here)?.title ?? "", names: r.list.map((/** @type {any} */ x) => x.title), ways: r.ways.length };
  });
  try {
    await clearMade(gm, NAME);
    // a player with no hero is asked for one, over the map
    await player.evaluate(() => {
      for (const a of /** @type {any} */ (foundry).applications.instances.values()) if (a.constructor.name === "UserConfig") void a.close({ animate: false });
    });
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up mill", clues: [{ key: "roomhatch", text: "Made-up hatch", abilities: [] }] }]);
    const [scene] = made.scenes;
    const kept = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure"), scene);
    const places = async () => (await kept()).sections.slice(1);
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

    // the rooms are made by hand on the picture, named, given their key, and dragged to their place
    await expect(dash.locator("[data-action=beatAdd]")).toHaveCount(0);
    await expect(map.locator(".sots-screen-picture-frame")).toBeVisible();
    await stagePen(gm);
    await drawer(gm, "notes");
    // a first part with no name of its own says so: the scene's name is not the one changed here
    const title = dash.locator("[data-beat-field=title]");
    await expect(title).toHaveValue("");
    await expect(title).toHaveAttribute("placeholder", "Opening");
    for (const [i, [name, x, y]] of /** @type {[string, number, number][]} */ ([["Example hall", 0.3, 0.7], ["Example store room", 0.25, 0.3], ["Example cellar", 0.5, 0.3], ["Example workshop", 0.76, 0.5]]).entries()) {
      await card.getByRole("button", { name: "Add one after" }).click();
      await expect.poll(async () => (await places()).length).toBe(i + 1);
      await expect(title).toHaveValue("");
      await title.fill(name);
      await title.press("Tab");
      const key = card.locator("[data-beat-field=n]");
      await key.fill(String(i + 1));
      await key.press("Tab");
      await expect(pin(i + 1)).toHaveAttribute("aria-label", `${i + 1}. ${name}`);
      const box = await map.locator(".sots-screen-picture-frame").boundingBox();
      if (!box) throw new Error("no picture");
      await pin(i + 1).hover();
      await gm.mouse.down();
      await gm.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 4 });
      await gm.mouse.up();
      await expect.poll(async () => Math.abs((await places())[i].spot.x - x * 100)).toBeLessThan(1);
    }
    // a page, a clue or a foe dropped on the card is in the room
    await gm.evaluate((book) => {
      const g = /** @type {any} */ (game);
      const item = g.items.find((/** @type {any} */ i) => i.system.book === book);
      const data = new DataTransfer();
      data.setData("text/plain", JSON.stringify({ type: "Item", uuid: item.uuid }));
      document.querySelector(".sots-dashboard .sots-beat-holds")?.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
    }, made.journal);
    await expect.poll(async () => (await places())[3].holds?.length).toBe(1);

    // a part of the row is put in another place by its handle, or by the arrows
    const order = async () => (await places()).map((/** @type {any} */ x) => x.n).join("");
    const row = dash.locator(".sots-screen-beats");
    await row.locator('[data-table-row="4"] .sots-table-grip').dragTo(row.locator('[data-table-row="2"]'));
    await expect.poll(order).toBe("1423");
    await card.locator("[data-action=beatMove][data-by='1']").click();
    await expect.poll(order).toBe("1243");
    await card.locator("[data-action=beatMove][data-by='1']").click();
    await expect.poll(order).toBe("1234");

    // the paths: one open, one that needs a clue
    await pin(1).click();
    const add = card.locator("[data-path-set=add]");
    await add.selectOption({ label: "2. Example store room" });
    await expect(path("Example store room")).toHaveCount(1);
    await add.selectOption({ label: "3. Example cellar" });
    const note = path("Example cellar").locator("[data-path-set=note]");
    await note.fill("Behind the shelves");
    await note.press("Tab");
    await path("Example cellar").locator("[data-path-set=need]").selectOption({ index: 1 });
    await expect(path("Example cellar").locator(".sots-path-need")).toHaveCount(1);
    expect((await kept()).ways.map((/** @type {any} */ w) => [w.note, w.needs])).toEqual([["", []], ["Behind the shelves", ["roomhatch"]]]);
    // each path, and each clue one needs, has its cross in sight
    await expect(path("Example cellar").getByRole("button", { name: "No longer needs" })).toBeVisible();
    await path("Example store room").getByRole("button", { name: "Remove the path to" }).click();
    await expect(path("Example store room")).toHaveCount(0);
    await expect.poll(async () => (await kept()).ways.length).toBe(1);
    await add.selectOption({ label: "2. Example store room" });
    await expect(path("Example store room")).toHaveCount(1);
    await expect(card.getByRole("button", { name: "Take off the map" })).toBeVisible();
    await gm.screenshot({ path: `${SHOTS}/paths-gm.png` });
    // with the pen on the arrows by the name open the part beside this one, and take nobody anywhere
    await dash.getByRole("button", { name: "Open the one after" }).click();
    await expect(title).toHaveValue("Example store room");
    await dash.getByRole("button", { name: "Open the one before" }).click();
    await expect(title).toHaveValue("Example hall");
    await stagePen(gm, false);

    // no player knows a place before the party comes to it or the GM shows it
    expect(await told()).toBeNull();
    await expect(mine.locator(".sots-screen-beats")).toHaveCount(0);
    await expect(pin(1)).toHaveClass(/is-secret/u);
    await card.getByRole("button", { name: "Go here" }).click();
    await expect.poll(told).toEqual({ here: "Example hall", names: ["Example hall"], ways: 0 });
    await expect(pin(1)).toHaveClass(/is-current/u);
    // where the party is looks the same in the row and on the map, and as the players see it
    const paint = (/** @type {import("@playwright/test").Locator} */ el) => el.evaluate((x) => getComputedStyle(x).backgroundColor);
    const now = row.locator("[aria-current=step]");
    await expect(now.locator(".fa-location-dot")).toHaveCount(1);
    expect(await paint(now.locator(".."))).toBe(await paint(pin(1)));
    expect(await paint(mine.locator(".sots-screen-beats [aria-current=location]"))).toBe(await paint(pin(1)));
    await expect(path("Example cellar")).toContainText("Behind the shelves");
    await expect(path("Example cellar")).toContainText("Needs:");
    for (const n of [2, 3]) {
      await pin(n).click();
      await card.getByRole("button", { name: "Show", exact: true }).click();
      await expect(card.getByRole("button", { name: "Shown" })).toHaveAttribute("aria-pressed", "true");
    }

    // the players know the three rooms, and are told nothing of the closed path between them
    await expect.poll(told).toEqual({ here: "Example hall", names: ["Example hall", "Example store room", "Example cellar"], ways: 1 });
    expect(await player.evaluate(() => JSON.stringify(/** @type {any} */ (game).settings.get("sots-extras", "stage").places))).not.toContain("shelves");
    await expect(mine.locator(".sots-room-pin")).toHaveCount(3);
    await expect(mine.locator(".sots-room-lines line")).toHaveCount(1);
    await expect(mine.locator(".sots-screen-beats .sots-screen-part")).toHaveCount(3);
    await expect(mine.locator(".sots-screen-beats button, button.sots-room-pin")).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/closed-gm.png` });
    await player.screenshot({ path: `${SHOTS}/closed-player.png` });

    // a look at a room moves nobody
    await pin(4).click();
    await expect(card.locator("h4").first()).toHaveText("4. Example workshop");
    await expect(dash.locator(".sots-screen-beat b")).toHaveText("1. Example hall");
    await expect(card.locator("[data-action=holdRead]")).toHaveCount(1);
    expect((await told())?.here).toBe("Example hall");

    // the clue is found: the path opens on both seats
    const find = (/** @type {any} */ found) => gm.evaluate(async ([id, now]) => {
      const g = /** @type {any} */ (game);
      const all = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...all, [id]: { ...all[id], found: now } });
    }, /** @type {const} */ ([made.journal, found]));
    await pin(1).click();
    await find({ roomhatch: {} });
    await expect(path("Example cellar").locator("[data-action=pathOpen]")).toHaveCount(0);
    await expect.poll(async () => (await told())?.ways).toBe(2);
    await expect(mine.locator(".sots-room-lines line")).toHaveCount(2);
    // not found after all, the GM opens it by hand
    await find({});
    await expect.poll(async () => (await told())?.ways).toBe(1);
    await path("Example cellar").locator("[data-action=pathOpen]").click();
    await expect.poll(async () => (await told())?.ways).toBe(2);
    // and closes it by the same button
    await path("Example cellar").locator("[data-action=pathClose]").click();
    await expect.poll(async () => (await told())?.ways).toBe(1);
    await path("Example cellar").locator("[data-action=pathOpen]").click();
    await expect.poll(async () => (await told())?.ways).toBe(2);
    await path("Example cellar").locator("[data-action=beatRead]").click();
    await card.getByRole("button", { name: "Go here" }).click();
    await expect.poll(async () => (await told())?.here).toBe("Example cellar");
    await gm.screenshot({ path: `${SHOTS}/moved-gm.png` });
    await player.screenshot({ path: `${SHOTS}/moved-player.png` });

    // a house with no picture has the row alone, and it still says where the party is
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.picture.src": "" }), scene);
    await expect(map.locator(".sots-screen-picture")).toHaveCount(0);
    await expect(mine.locator(".sots-screen-beats [aria-current=location]")).toContainText("Example cellar");
    await gm.screenshot({ path: `${SHOTS}/no-picture-gm.png` });
    // a room removed takes its paths, and the party moves to the one before it
    await stagePen(gm);
    // a note half typed stays with its part, though another GM moves the party meanwhile
    const move = (/** @type {string} */ to) => gm.evaluate(async ([id, part]) => {
      const { progressOf, saveProgress } = await import(new URL("/modules/sots-extras/scripts/dashboard/table-record.mjs", location.href).href);
      const progress = progressOf(id);
      await saveProgress(id, { ...progress, focus: { ...progress.focus, 1: part } });
    }, /** @type {const} */ ([made.journal, to]));
    const [hall, , cellar] = (await places()).map((/** @type {any} */ x) => x.id);
    await card.locator("[data-beat-field=note]").pressSequentially("Damp");
    await move(hall);
    await expect(row.locator(`[data-part="${hall}"]`)).toHaveAttribute("aria-current", "step");
    await expect(title).toHaveValue("Example cellar");
    await card.locator("[data-beat-field=note]").press("Tab");
    await expect.poll(async () => (await places()).map((/** @type {any} */ x) => x.note).join("|")).toBe("||Damp|");
    await move(cellar);
    // one that holds more than its clues asks first
    await card.getByRole("button", { name: "Remove", exact: true }).click();
    const sure = gm.locator("dialog.sots-board, .sots-board.dialog").filter({ hasText: "Example cellar goes for good" });
    await expect(sure).toBeVisible();
    await sure.locator("[data-action=yes]").click();
    await expect.poll(async () => (await places()).length).toBe(3);
    await expect.poll(async () => (await told())?.here).toBe("Example store room");
    await expect.poll(async () => (await told())?.ways).toBe(1);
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
