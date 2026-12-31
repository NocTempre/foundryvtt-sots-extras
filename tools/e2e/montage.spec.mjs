/**
 * The kinds of montage, all by hand: typed in Rules values as an import writes
 * them, their parts put in order, then picked on a scene and on a beat, told in
 * rounds and changed for one scene alone. Made-up words; all it made is deleted.
 */
import fs from "node:fs";
import { expect, stagePen, test, toPageOf } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";
import { asParty, clearMade, KINDS, makeAdventure, withKinds } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras montage";
const HEROES = ["sots-extras montage Ash", "sots-extras montage Birch"];
const WHO = /** @type {Record<string, string>} */ ({ nextPlayer: "Next player", samePlayer: "Same player", playerOrGm: "Player or GM" });

const tableNow = (/** @type {Page} */ gm) => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables?.montage ?? []);

/** Opens Rules values on the montage table. */
async function openTable(/** @type {Page} */ gm) {
  await gm.evaluate(async () => {
    const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
    await new RulesApp().render({ force: true });
  });
  const table = gm.locator("#sots-extras-rules .sots-table[data-table=montage]");
  await toPageOf(table);
  return table;
}

/** Types these kinds as rows of the empty table, and saves. */
async function typeKinds(/** @type {Page} */ gm, /** @type {typeof KINDS} */ kinds) {
  const table = await openTable(gm);
  for (const [r, kind] of kinds.entries()) {
    await table.locator("[data-action=addRow]").click();
    for (const key of /** @type {const} */ (["key", "name", "page"])) await table.locator(`[name="tables.montage.${r}.${key}"]`).fill(kind[key]);
    for (const [n, part] of kind.parts.entries()) {
      await table.locator(`[data-action=addEntry][data-row="${r}"]`).click();
      const cell = (/** @type {string} */ key) => table.locator(`[name="tables.montage.${r}.parts.${n}.${key}"]`);
      await cell("label").fill(part.label);
      await cell("asks").fill(part.asks);
      await cell("who").selectOption({ label: WHO[part.who] });
    }
  }
  fs.mkdirSync("aia-tmp/shots", { recursive: true });
  await gm.locator("#sots-extras-rules").screenshot({ path: "aia-tmp/shots/montage-table.png" });
  await gm.locator("#sots-extras-rules button[type=submit]").click();
  await expect(gm.locator("#sots-extras-rules")).toHaveCount(0);
}

const bare = (/** @type {any[]} */ rows) => rows.map((r) => ({ key: r.key, name: r.name, page: r.page ?? "", parts: r.parts.map((/** @type {any} */ p) => ({ label: p.label, asks: p.asks, who: p.who })) }));

const roundsNow = (/** @type {Page} */ gm, /** @type {string} */ scene) => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "montage") ?? [], scene);

/**
 * The GM's notes open on a made-up scene told as the made-up round, with two heroes as the whole party.
 * @param {Page} gm
 * @param {(at: {scene: string, heroes: string[], montage: import("@playwright/test").Locator, pick: import("@playwright/test").Locator}) => Promise<void>} work
 * @param {typeof KINDS} [kinds]
 */
async function onRoad(gm, work, kinds = KINDS) {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id ?? "" };
  });
  const clean = async () => {
    for (const h of HEROES) await clearMade(gm, NAME, h);
  };
  await clean();
  const putBack = await withKinds(gm, kinds);
  let leave = () => Promise.resolve();
  try {
    const { scenes: [scene] } = await makeAdventure(gm, NAME, [{ n: 1, title: "Example road", clues: [] }]);
    const heroes = await gm.evaluate(async ([id, names]) => {
      const made = [];
      for (const name of names) made.push((await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" })).id);
      const doc = /** @type {any} */ (game).scenes.get(id);
      await doc.setFlag("sots-extras", "adventure", { montage: "madeUpRound" });
      await doc.activate();
      return made;
    }, /** @type {const} */ ([scene, HEROES]));
    leave = await asParty(gm, heroes);
    const dash = gm.locator("#sots-extras-dashboard");
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1");
    await drawer(gm, "notes");
    await stagePen(gm);
    await work({ scene, heroes, montage: dash.locator(".sots-montage"), pick: dash.locator("[data-beat-field=montage]") });
  } finally {
    await leave();
    await putBack();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      await g.scenes.get(w.active)?.activate();
    }, was);
  }
}

test("a kind of montage typed by hand is what an import writes, and its parts are put in order", { tag: ["@core.215.6"] }, async ({ gm }) => {
  const theirs = await tableNow(gm);
  // the books' own kinds where the world has them, made-up ones where it has none
  const kinds = theirs.length ? bare(theirs) : KINDS;
  const putBack = await withKinds(gm, []);
  // each kind once, however many books brought it
  expect(new Set(kinds.map((k) => k.key)).size).toBe(kinds.length);
  try {
    await typeKinds(gm, kinds);
    expect(bare(await tableNow(gm))).toEqual(kinds);
    // the first part, moved down by its button; and a kind typed with no key gets one
    const table = await openTable(gm);
    await table.locator('[data-of="montage.0.parts"][data-table-row="0"] .sots-moves button').last().click();
    await expect(table.locator('[name="tables.montage.0.parts.0.label"]')).toHaveValue(kinds[0].parts[1].label);
    await table.locator('[name="tables.montage.0.key"]').fill("");
    await gm.locator("#sots-extras-rules button[type=submit]").click();
    await expect.poll(async () => (await tableNow(gm))[0].parts.map((/** @type {any} */ p) => p.label).slice(0, 2)).toEqual([kinds[0].parts[1].label, kinds[0].parts[0].label]);
    expect((await tableNow(gm))[0].key).not.toBe("");
  } finally {
    await putBack();
  }
});

test("a scene and a beat pick a kind, the same player solves, and Custom starts from the kind before", { tag: ["@core.215.6"] }, async ({ gm, steps }) => {
  const shot = (/** @type {string} */ name) => gm.screenshot({ path: `aia-tmp/shots/montage-${name}.png` });
  fs.mkdirSync("aia-tmp/shots", { recursive: true });
  await onRoad(gm, async ({ scene, montage, pick }) => {
    const flag = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure"), scene);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).setFlag("sots-extras", "adventure.montage", ""), scene);
    await expect(montage).toHaveCount(0);
    await shot("off");

    steps.step("each player's own challenge: the same player solves it, and the next round is the next player's", async () => {
      await pick.selectOption({ label: "Made-up pair" });
      await montage.locator("[data-action=montageAdd]").click();
      await montage.locator("[data-action=montageAdd]").click();
      await expect(montage.locator("fieldset")).toHaveCount(2);
      const who = montage.locator("[data-montage=who]");
      await expect(who).toHaveCount(2);
      // no GM on a part only players tell
      await expect(who.first().locator("option", { hasText: "The GM" })).toHaveCount(0);
      const names = await who.locator("option:checked").allTextContents();
      expect(new Set(names).size).toBe(2);
      await expect(montage.locator(".sots-montage-same")).toHaveText(names);
      await who.first().selectOption({ label: names[1] });
      await expect(montage.locator(".sots-montage-same").first()).toHaveText(names[1]);
      await shot("pair");
    });

    steps.step("Custom has the kind's parts to begin with; a round told keeps its own", async () => {
      await pick.selectOption({ label: "Custom" });
      const parts = montage.locator(".sots-montage-parts > li");
      await expect(parts).toHaveCount(2);
      await parts.first().locator("[data-montage-part=label]").fill("Bigger bother");
      await parts.first().locator("[data-montage-part=label]").press("Tab");
      await expect.poll(async () => (await flag()).sections[0].montageParts[0].label).toBe("Bigger bother");
      await montage.locator("[data-action=montagePart]").click();
      await expect(parts).toHaveCount(3);
      await parts.nth(1).locator(".sots-moves button").first().click();
      await expect(parts.first().locator("[data-montage-part=label]")).toHaveValue("Answer");
      // the keys go on from the button on the part that moved
      await expect(parts.first().locator(".sots-moves button:focus")).toHaveCount(1);
      await shot("custom");
      await parts.last().locator("[data-action=montagePartRemove]").click();
      await expect(parts).toHaveCount(2);
      await expect(montage.locator("fieldset").first().locator(".sots-montage-turn b")).toHaveText(["Bother", "Answer"]);
      // nothing of it runs out of the drawer
      expect(await montage.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }, { needs: ["each player's own challenge: the same player solves it, and the next round is the next player's"] });

    steps.step("a kind no longer in the table says so, and leads to the importer", async () => {
      await pick.selectOption({ label: "Made-up round" });
      await withKinds(gm, []);
      // the open drawer follows the rules
      await expect(pick.locator("option:checked")).toHaveText("Not in Rules values");
      await expect(montage.locator("[data-action=montageAdd]")).toHaveCount(0);
      await expect(montage.locator("[data-action=importer]")).toBeVisible();
      await shot("lost");
      // with no kind in the table, Custom still makes a montage by hand
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).setFlag("sots-extras", "adventure.sections", [{ id: "beat1", title: "Example road", clues: [], note: "" }]), scene);
      await expect(pick.locator("option")).toHaveText(["Off", "Custom"]);
      await pick.selectOption({ label: "Custom" });
      await montage.locator("[data-action=montagePart]").click();
      await montage.locator("[data-montage-part=label]").fill("Made by hand");
      await montage.locator("[data-montage-part=label]").press("Tab");
      await montage.locator("[data-action=montageAdd]").click();
      await expect(montage.locator("fieldset .sots-montage-turn b").last()).toHaveText("Made by hand");
    });
    await steps.play();
  });
});

test("words just typed are on the card asked for at once, and two changes in a row are both kept", { tag: ["@antagonist.montage.10"] }, async ({ gm }) => {
  await onRoad(gm, async ({ montage, scene }) => {
    await montage.locator("[data-action=montageAdd]").click();
    const said = montage.locator("[data-montage=said]");
    await said.first().fill("A <b>made-up</b> flood.");
    await montage.locator("[data-action=montageAsk]").nth(1).click();
    const asked = gm.locator("#sidebar .sots-montage-ask").last();
    await expect(asked.locator("blockquote")).toHaveText("A <b>made-up</b> flood.");
    // two changes before either is stored
    await gm.evaluate(() => {
      const [, one, two] = /** @type {NodeListOf<HTMLTextAreaElement>} */ (document.querySelectorAll("#sots-extras-dashboard [data-montage=said]"));
      one.value = "It rose.";
      two.value = "It fell.";
      for (const el of [one, two]) el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect.poll(async () => (await roundsNow(gm, scene))[0].said).toEqual(["A <b>made-up</b> flood.", "It rose.", "It fell."]);
  });
});

test("a beat with no kind of its own says it goes by the scene's, and its own rounds stay with it", { tag: ["@antagonist.montage.1", "@antagonist.montage.13"] }, async ({ gm }) => {
  await onRoad(gm, async ({ montage, pick, scene }) => {
    await montage.locator("[data-action=montageAdd]").click();
    await expect(montage.locator("fieldset")).toHaveCount(1);
    await montage.locator("textarea").first().fill("A made-up flood.");
    await montage.locator("textarea").first().press("Tab");
    await expect.poll(async () => (await roundsNow(gm, scene))[0].said[0]).toBe("A made-up flood.");
    await expect(pick.locator("option:checked")).toHaveText("As the scene: Made-up round");
    await pick.selectOption({ label: "Made-up pair" });
    await expect(montage.locator("h4")).toContainText("Made-up pair");
    await expect(montage.locator("fieldset")).toHaveCount(0);
    await montage.locator("[data-action=montageAdd]").click();
    await expect(montage.locator("fieldset legend")).toContainText("Round 1");
    await pick.selectOption({ label: "As the scene: Made-up round" });
    await expect(montage.locator("fieldset .sots-montage-turn")).toHaveCount(3);
    await expect(montage.locator("textarea").first()).toHaveValue("A made-up flood.");
  });
});

test("a hero deleted since keeps the turn, and a round told goes only once the GM is sure", { tag: ["@antagonist.montage.20"] }, async ({ gm }) => {
  await onRoad(gm, async ({ montage, heroes, scene }) => {
    await montage.locator("[data-action=montageAdd]").click();
    await expect(montage.locator("fieldset")).toHaveCount(1);
    await montage.locator("textarea").first().fill("A made-up flood.");
    await montage.locator("textarea").first().press("Tab");
    await expect.poll(async () => (await roundsNow(gm, scene))[0].said[0]).toBe("A made-up flood.");
    const turn = montage.locator("[data-montage=who]").first();
    const has = await turn.inputValue();
    expect(heroes).toContain(has);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).delete(), has);
    await expect(turn.locator("option:checked")).toHaveText("Someone no longer in the world");
    const sure = gm.locator("dialog.sots-roll-dialog");
    await montage.locator("[data-action=montageRemove]").click();
    await sure.locator("[data-action=no]").click();
    await expect(sure).toHaveCount(0);
    await expect(montage.locator("fieldset")).toHaveCount(1);
    await montage.locator("[data-action=montageRemove]").click();
    await sure.locator("[data-action=yes]").click();
    await expect(montage.locator("fieldset")).toHaveCount(0);
  });
});

test("a kind with a very long name leaves the heading's own word whole", { tag: ["@antagonist.montage.19"] }, async ({ gm }) => {
  await onRoad(gm, async ({ montage }) => {
    await expect(montage.locator("h4")).toContainText("as long as a sentence");
    const lines = await montage.locator("h4").evaluate((el) => {
      const word = document.createRange();
      word.selectNodeContents(/** @type {ChildNode} */ (el.firstChild));
      return new Set([...word.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines).toBe(1);
    expect(await montage.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  }, [{ ...KINDS[0], name: "A made-up kind of montage with a name as long as a sentence" }, KINDS[1]]);
});

test("a kind out of the table says so", { tag: ["@antagonist.montage.4"] }, async ({ gm }) => {
  await onRoad(gm, async ({ montage, pick }) => {
    const table = await openTable(gm);
    await table.locator("[data-action=removeRow]").first().click();
    await gm.locator("#sots-extras-rules button[type=submit]").click();
    await expect(gm.locator("#sots-extras-rules")).toHaveCount(0);
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard").render({ force: true }));
    await expect(montage.locator("h4")).toContainText("Not in Rules values");
    await expect(pick.locator("option:checked")).toHaveText("As the scene: Not in Rules values");
  });
});

test("a cross in a rules table says what it takes out", { tag: ["@antagonist.montage.18"] }, async ({ gm }) => {
  await onRoad(gm, async () => {
    const table = await openTable(gm);
    await expect(table.locator("[data-action=removeRow]").first()).toHaveAttribute("data-tooltip", "");
    await expect(table.locator("[data-action=removeEntry]").first()).toHaveAttribute("data-tooltip", "");
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close({ force: true }));
  });
});
