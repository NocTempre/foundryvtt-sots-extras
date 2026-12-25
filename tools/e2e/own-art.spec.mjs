/**
 * Pictures of someone's own, and what becomes of the world's pictures when a
 * media optimizer gives them another type or size. A player uploads one with
 * no more rights than Foundry gives a player; it goes in the world's folder.
 * Made-up pictures, no book. What it made is deleted after; the files stay,
 * since Foundry deletes none.
 */
import fs from "node:fs";
import { expect, penOn, test } from "./fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const NAME = "sots-extras own art";
const SHOTS = "aia-tmp/shots/own-art";

/**
 * A plain picture as a file, drawn by the browser.
 * @param {Page} page
 * @param {number} width
 * @param {number} height
 */
const drawn = async (page, width, height) => {
  const text = await page.evaluate(([w, h]) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const on = canvas.getContext("2d");
    if (on) {
      on.fillStyle = "teal";
      on.fillRect(0, 0, w, h);
    }
    return canvas.toDataURL("image/png").split(",")[1];
  }, [width, height]);
  return { name: "mine.png", mimeType: "image/png", buffer: Buffer.from(text, "base64") };
};

/**
 * The size of a picture as a seat loads it.
 * @param {Page} page
 * @param {string} src
 */
const sizeOf = (page, src) => page.evaluate(async (path) => {
  const img = new Image();
  img.src = new URL(path, document.baseURI).href;
  await img.decode();
  return [img.naturalWidth, img.naturalHeight];
}, src);

const clear = (/** @type {Page} */ gm) => gm.evaluate(async (name) => {
  const g = /** @type {any} */ (game);
  for (const doc of [...g.scenes, ...g.actors, ...g.items, ...g.journal].filter((d) => d.name === name)) await doc.delete();
}, NAME);

test("a player uploads a portrait and a picture for their gear, into the world's folder, and every seat sees them", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await clear(gm);
  try {
    const user = await player.evaluate(() => {
      const { user: me } = /** @type {any} */ (game);
      return { id: String(me.id), upload: me.can("FILES_UPLOAD") };
    });
    expect(user.upload, "a plain player, who may write no file").toBe(false);
    const made = await gm.evaluate(async ([name, id]) => {
      const hero = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { [id]: 3 } });
      const [item] = await hero.createEmbeddedDocuments("Item", [{ name, type: "sots-extras.ability", system: { kind: "attack" } }]);
      return { hero: String(hero.uuid), item: String(item.uuid), folder: `worlds/${/** @type {any} */ (game).world.id}/sots-extras/portraits/` };
    }, /** @type {const} */ ([NAME, user.id]));
    const img = (/** @type {Page} */ page, /** @type {string} */ uuid) => page.evaluate((id) => String(/** @type {any} */ (foundry).utils.fromUuidSync(id)?.img ?? ""), uuid);
    const picker = player.locator(".sots-picker");
    const upload = async (/** @type {number} */ width, /** @type {number} */ height) => {
      const choosing = player.waitForEvent("filechooser");
      await picker.locator("[data-action=upload]").click();
      await (await choosing).setFiles(await drawn(player, width, height));
    };

    await expect.poll(() => img(player, made.hero)).not.toBe("");
    await player.evaluate(async (uuid) => {
      const { pickPortrait } = await import(new URL("/modules/sots-extras/scripts/sheet/art-picker.mjs", location.href).href);
      await pickPortrait(/** @type {any} */ (foundry).utils.fromUuidSync(uuid));
    }, made.hero);
    await player.screenshot({ path: `${SHOTS}/player-picker.png` });
    await upload(600, 900);
    await expect(picker.locator("input[name=size]")).toHaveAttribute("max", "600");
    await player.screenshot({ path: `${SHOTS}/player-cut.png` });
    await picker.locator("[data-action=use]").click();
    for (const page of [gm, player]) {
      await expect.poll(() => img(page, made.hero)).toContain(made.folder);
      expect(await sizeOf(page, await img(page, made.hero))).toEqual([400, 400]);
    }
    await expect(picker).toHaveCount(0);

    // gear keeps its whole picture, no larger than it needs to be
    await player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).sheet.render({ force: true }), made.item);
    await penOn(player.locator(".sots-ability-sheet"));
    await player.locator(".sots-ability-sheet [data-action=picture]").click();
    await upload(1600, 400);
    for (const page of [gm, player]) {
      await expect.poll(() => img(page, made.item)).toContain(made.folder);
      expect(await sizeOf(page, await img(page, made.item))).toEqual([800, 200]);
    }
  } finally {
    await player.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.id?.startsWith?.("sots-extras-picker") || app.document) await app.close();
    });
    await clear(gm);
  }
});

test("Browse opens on the world's folder for a picture that ships with a module or the system", async ({ gm }) => {
  const opened = await gm.evaluate(async () => {
    const { browseArt } = await import(new URL("/modules/sots-extras/scripts/sheet/art.mjs", location.href).href);
    const at = [];
    for (const current of ["modules/sots-extras/art/none.webp", `systems/${/** @type {any} */ (game).system.id}/none.webp`, "icons/svg/mystery-man.svg", ""]) {
      await browseArt(current, () => null);
      const app = [.../** @type {any} */ (foundry).applications.instances.values()].find((a) => a instanceof /** @type {any} */ (foundry).applications.apps.FilePicker);
      at.push([app.activeSource, app.target.startsWith(`worlds/${/** @type {any} */ (game).world.id}`)]);
      // Foundry sizes this window once more a moment after it opens, closed or not
      await new Promise((r) => {
        setTimeout(r, 500);
      });
      await app.close();
    }
    return at;
  });
  expect(opened).toEqual(Array.from({ length: 4 }, () => ["data", true]));
});

test("a picture an optimizer gave another type and size shows wherever it was, its spots in place, and an import knows it", async ({ gm, player }) => {
  const world = await gm.evaluate(() => String(/** @type {any} */ (game).world.id));
  const was = `worlds/${world}/sots-extras/own-art-test.png`;
  const now = `worlds/${world}/sots-extras/own-art-test.webp`;
  // Foundry deletes no file, so the first one was never there: until it is followed, both seats are given one
  const { buffer } = await drawn(gm, 1200, 800);
  for (const page of [gm, player]) await page.route(/own-art-test\.png/u, (route) => route.fulfill({ body: buffer, contentType: "image/png" }));
  const settings = await gm.evaluate(() => Object.fromEntries(["art", "library", "rules"].map((key) => [key, /** @type {any} */ (game).settings.get("sots-extras", key)])));
  const spots = [{ clue: "one", x: 10, y: 20, w: 30, h: 40 }];
  await clear(gm);
  try {
    const made = await gm.evaluate(async ([name, src, boxes]) => {
      const g = /** @type {any} */ (game);
      const { Actor, Item, JournalEntry, Scene } = /** @type {any} */ (foundry).documents;
      const { addToLibrary, setSheetArt, sheetArt } = await import(new URL("/modules/sots-extras/scripts/sheet/art.mjs", location.href).href);
      await addToLibrary({ path: src, book: "test", label: "Test", use: "foe" });
      await setSheetArt({ ...sheetArt(), spirit: src });
      const rules = g.settings.get("sots-extras", "rules");
      await g.settings.set("sots-extras", "rules", { ...rules, tables: { ...rules.tables, dangerLevels: [{ name: "One", img: src }] } });
      const actor = await Actor.create({ name, type: "npc", img: src, prototypeToken: { texture: { src } }, items: [{ name, type: "sots-extras.ability", img: src }] });
      const item = await Item.create({ name, type: "sots-extras.ability", img: src });
      const journal = await JournalEntry.create({ name, flags: { "sots-extras": { ribbon: src } }, pages: [{ name, type: "image", src }, { name, type: "text", text: { content: `<p><img src="${src}"></p>` } }] });
      const scene = await Scene.create({ name, width: 1200, height: 800, padding: 0, tokenVision: false, flags: { "sots-extras": { picture: { src, spots: boxes } } } });
      for (const level of scene.levels) await level.update({ "background.src": src });
      await scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x: 100, y: 100 })).toObject()]);
      return [actor, item, journal, scene].map((d) => String(d.uuid));
    }, /** @type {const} */ ([NAME, was, spots]));

    // the optimizer: the same picture, smaller and of another type, and no word to anyone
    const all = () => gm.evaluate(async (uuids) => {
      const docs = await Promise.all(uuids.map((u) => /** @type {any} */ (foundry).utils.fromUuid(u)));
      const kept = Object.fromEntries(["art", "library", "rules"].map((key) => [key, /** @type {any} */ (game).settings.get("sots-extras", key)]));
      return JSON.stringify([docs.map((d) => d.toObject()), kept]);
    }, made);
    const times = (await all()).split(was).length;
    expect(times).toBeGreaterThan(12);
    await gm.evaluate(async () => {
      const { upload } = await import(new URL("/modules/sots-extras/scripts/sheet/art.mjs", location.href).href);
      const canvas = Object.assign(document.createElement("canvas"), { width: 300, height: 200 });
      canvas.getContext("2d")?.fillRect(0, 0, 300, 200);
      const blob = await new Promise((done) => {
        canvas.toBlob(done, "image/webp");
      });
      await upload("own-art-test.webp", blob, "image/webp");
      // as the world does when the GM opens it
      const { followArt } = await import(new URL("/modules/sots-extras/scripts/sheet/art-follow.mjs", location.href).href);
      await followArt();
    });
    const after = await all();
    expect(after).not.toContain(was);
    expect(after.split(now)).toHaveLength(times);
    for (const page of [gm, player]) expect(await sizeOf(page, now)).toEqual([300, 200]);
    const scene = await gm.evaluate(async (uuid) => {
      const s = await /** @type {any} */ (foundry).utils.fromUuid(uuid);
      return { spots: s.getFlag("sots-extras", "picture").spots, size: [s.width, s.height] };
    }, made[3]);
    expect(scene).toEqual({ spots, size: [1200, 800] });

    // an import that left the first file there takes the second for its own, and lists nothing as changed by hand
    const again = await gm.evaluate(async ([uuid, before, src]) => {
      const { fieldsOf, Keeper } = await import(new URL("/modules/sots-extras/scripts/importer/keep.mjs", location.href).href);
      const doc = await /** @type {any} */ (foundry).utils.fromUuid(uuid);
      const bring = async (/** @type {string} */ img, fresh = false) => {
        const keeper = new Keeper();
        await keeper.keep([{ doc, fresh, fields: fieldsOf({ img }) }]);
        return [keeper.kept.length, doc.img === img];
      };
      const first = await bring(before, true);
      // nor does taking the book out leave it for someone's own work
      const { markOf } = await import(new URL("/modules/sots-extras/scripts/importer/take-out.mjs", location.href).href);
      const looks = markOf(doc);
      await doc.update({ img: src });
      return [first, [0, markOf(doc) === looks], await bring(before), await bring(src)];
    }, /** @type {const} */ ([made[1], was, now]));
    expect(again).toEqual([[0, true], [0, true], [0, true], [0, true]]);

    // one that changes the type on the way in says where the file went
    const told = await gm.evaluate(async () => {
      const picker = /** @type {any} */ (foundry).applications.apps.FilePicker.implementation;
      const own = Object.getOwnPropertyDescriptor(picker, "upload");
      picker.upload = (/** @type {string} */ _source, /** @type {string} */ folder, /** @type {File} */ file) => Promise.resolve({ status: "success", path: `${folder}/${file.name.replace(/\w+$/u, "avif")}` });
      try {
        const { upload } = await import(new URL("/modules/sots-extras/scripts/sheet/art.mjs", location.href).href);
        return String(await upload("own-art-test.webp", "", "image/webp"));
      } finally {
        if (own) Object.defineProperty(picker, "upload", own);
        else Reflect.deleteProperty(picker, "upload");
      }
    });
    expect(told).toBe(now.replace("webp", "avif"));
  } finally {
    await gm.evaluate(async (list) => {
      for (const [key, value] of Object.entries(list)) await /** @type {any} */ (game).settings.set("sots-extras", key, value);
    }, settings);
    await clear(gm);
    for (const page of [gm, player]) await page.unroute(/own-art-test\.png/u);
  }
});
