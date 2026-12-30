/**
 * A clue its finders keep back, on a small adventure made up here, as the
 * finder, another player and the GM. The other player's
 * windows and settings say nothing of it until it is shown; two heroes may
 * hold one clue; a clue may answer for itself; and one for a hero alone is
 * kept back as well. Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras kept adventure";
const FINDER = "sots-extras kept finder";
const OTHER = "sots-extras kept other";
const SHOTS = "aia-tmp/shots";

const clue = (/** @type {string} */ key, /** @type {any} */ more = {}) => ({ key, text: `Made-up ${key} answer.`, abilities: ["charm"], ...more });
const SCENES = [
  { n: 1, title: "Made-up quay", clues: [
    clue("scent", { lead: "A made-up scent hangs here." }),
    clue("boat"),
    clue("open", { showFound: true }),
    // waits for one that is kept back: its lead must not tell the table
    clue("deck", { after: "boat", lead: "A made-up LATER lead." }),
  ] },
];

test("a clue is its finder's until it is shown", { tag: ["@antagonist.kept-clues.5", "@antagonist.kept-clues.17"] }, async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), board: g.settings.get("sots-extras", "board"), active: g.scenes.active?.id };
  });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const cards = (/** @type {import("@playwright/test").Page} */ seat) => seat.locator(".sots-board .sots-board-card");
  const card = (/** @type {import("@playwright/test").Page} */ seat, /** @type {string} */ text) => cards(seat).filter({ hasText: text });
  const board = (/** @type {import("@playwright/test").Page} */ seat) => seat.locator('button.tool[data-tool="board"]').click();
  /** Who plays which hero: the player's seat is the finder's, then the other's. */
  const plays = (/** @type {string} */ name) => gm.evaluate(async ([mine, id, all]) => {
    const g = /** @type {any} */ (game);
    for (const n of all) await g.actors.getName(n).update({ [`ownership.${id}`]: n === mine ? 3 : 1 });
    await g.users.get(id).update({ character: g.actors.getName(mine).id });
  }, /** @type {const} */ ([name, playerId, [FINDER, OTHER]]));
  /** What the table's chat and settings, all a player's windows are drawn from but the heroes, say. */
  const told = () => player.evaluate(() => {
    const g = /** @type {any} */ (game);
    return JSON.stringify([g.settings.get("sots-extras", "board"), g.settings.get("sots-extras", "stage"), g.messages.contents.slice(-8).filter((/** @type {any} */ m) => m.visible).map((/** @type {any} */ m) => m.content)]);
  });
  const row = (/** @type {string} */ key) => gm.locator(`#sots-extras-dashboard [data-clue="${key}"]`);
  const look = (/** @type {string} */ name) => gm.locator(".sots-clue-looks").getByRole("button", { name });
  let ownParty = () => Promise.resolve();
  try {
    await clearMade(gm, NAME, FINDER);
    await clearMade(gm, NAME, OTHER);
    const made = await makeAdventure(gm, NAME, SCENES);
    await gm.evaluate(async (names) => {
      for (const name of names) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
        for (let i = 0; i < 100 && !pc.items.getName("Charm"); i++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.items.getName("Charm").update({ "system.rating": 2, "system.pool": 2 });
      }
    }, [FINDER, OTHER]);
    await plays(FINDER);
    await gm.evaluate(async ([journal, scene]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal, mode: "stage" });
      await g.scenes.get(scene).activate();
    }, /** @type {const} */ ([made.journal, made.scenes[0]]));
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "board").run)).toBe(made.journal);

    // the switch, then a look: the finder's own chat card and board, not the table's
    await board(gm);
    await gm.locator(".sots-board [data-field=keep]").click();
    await expect(gm.locator(".sots-board [data-field=keep]")).toHaveAttribute("aria-pressed", "true");
    // Foundry's own window for a player with no character
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry).applications;
      for (const app of [...F.instances.values()]) if (app instanceof F.sheets.UserConfig) await app.close({ animate: false });
    });
    await board(player);
    await expect(card(player, "A made-up scent hangs here.")).toHaveClass(/is-lead/u);
    await player.locator('button.tool[data-tool="clues"]').click();
    await player.locator("select[name=look]").selectOption("charm");
    await player.locator(".sots-screen-look [data-action=lookWith]").click();
    const mine = card(player, "Made-up scent answer.");
    await expect(mine).toHaveClass(/is-kept/u);
    await expect(mine).toContainText("Only you see this");
    await expect(card(player, "Made-up boat answer.")).toHaveClass(/is-kept/u);
    // one that says so is everyone's at once, and the lead's card is not there twice
    await expect(card(player, "Made-up open answer.")).toHaveClass(/is-clue/u);
    await expect(card(player, "A made-up scent hangs here.")).toHaveCount(0);
    const secret = await player.evaluate(() => JSON.stringify([/** @type {any} */ (game).settings.get("sots-extras", "board"), /** @type {any} */ (game).settings.get("sots-extras", "stage")]));
    for (const word of ["scent answer", "boat answer", "LATER"]) expect(secret, "what every seat reads").not.toContain(word);
    await player.screenshot({ path: `${SHOTS}/kept-finder.png` });
    await expect(card(gm, "Made-up boat answer.")).toContainText(`Only ${FINDER} and the GM`);
    await gm.screenshot({ path: `${SHOTS}/kept-gm.png` });

    // the strip holds its button inside the card
    const inside = await mine.evaluate((el) => el.getBoundingClientRect().bottom - (el.querySelector("[data-action=boardShow]")?.getBoundingClientRect().bottom ?? Infinity));
    expect(inside).toBeGreaterThanOrEqual(0);

    // the other player: a lead still open, no clue, nothing on the finder's sheet, nothing in chat
    await plays(OTHER);
    await expect(card(player, "A made-up scent hangs here.")).toHaveClass(/is-lead/u);
    await expect(card(player, "Made-up boat answer.")).toHaveCount(0);
    await expect(player.locator("#sots-extras-dashboard [data-leads=known]")).not.toContainText("boat answer");
    await player.screenshot({ path: `${SHOTS}/kept-other.png` });
    // (this one seat plays both heroes, so it keeps the finder's own card: who a card goes to is asked of the card)
    const cardsOf = (/** @type {string} */ words) => gm.evaluate((w) => {
      const g = /** @type {any} */ (game);
      return g.messages.contents.filter((/** @type {any} */ m) => m.content.includes(w)).map((/** @type {any} */ m) => m.whisper.map((/** @type {string} */ id) => g.users.get(id)?.isGM ? "GM" : id).sort());
    }, words);
    const sent = await cardsOf("Made-up boat answer.");
    expect(sent.length).toBeGreaterThan(0);
    for (const to of sent) expect([...new Set(to)]).toEqual(["GM", playerId].sort());
    expect(await cardsOf("LATER"), "a lead that waits for a kept clue").toEqual([]);
    await gm.evaluate(([name, id]) => /** @type {any} */ (game).actors.getName(name).update({ [`ownership.${id}`]: 2 }).then(() => undefined), /** @type {const} */ ([FINDER, playerId]));
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true }).then(() => undefined), FINDER);
    const sheet = player.locator(".sots-hero").filter({ hasText: FINDER }).first();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator(".sots-clue-list")).toContainText("Made-up open answer.");
    await expect(sheet.locator(".sots-clue-list")).not.toContainText("boat answer");
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.close().then(() => undefined), FINDER);

    // looking with their own ability finds it for them too, and either may show it
    await player.locator("select[name=look]").selectOption("charm");
    await player.locator(".sots-screen-look [data-action=lookWith]").click();
    await expect(card(player, "Made-up boat answer.")).toHaveClass(/is-kept/u);
    await expect(card(gm, "Made-up boat answer.")).toContainText(FINDER);
    await expect(card(gm, "Made-up boat answer.")).toContainText(OTHER);
    await card(player, "Made-up boat answer.").locator("[data-action=boardShow]").click();
    await expect(card(player, "Made-up boat answer.")).toHaveClass(/is-clue/u);
    await expect(card(player, "Made-up boat answer.")).toContainText("Found by");
    await expect.poll(told).toContain("now for everyone");
    // what waited for it comes with it
    await expect(card(player, "A made-up LATER lead.")).toHaveCount(1);

    // the GM shows the other one
    await card(gm, "Made-up scent answer.").locator("[data-action=boardShow]").click();
    await expect(card(player, "Made-up scent answer.")).toHaveClass(/is-clue/u);
    await expect(gm.locator(".sots-board-card.is-kept")).toHaveCount(0);

    // Shift picks two heroes, who both find it; the row names them and that it is kept
    // (a hero without a player is of no party unless one names them; the GM's drawer stands open beside the board by itself)
    ownParty = await asParty(gm, await gm.evaluate((names) => names.map((name) => String(/** @type {any} */ (game).actors.getName(name).id)), [FINDER, OTHER]));
    await look(FINDER).click();
    await look(OTHER).click({ modifiers: ["Shift"] });
    await expect(gm.locator(".sots-clue-looks [aria-pressed=true]")).toHaveCount(2);
    await row("deck").locator('[data-state="clue"]').click();
    await expect(row("deck")).toContainText("not shown to the others yet");
    for (const name of [FINDER, OTHER]) await expect(row("deck")).toContainText(name);
    await gm.screenshot({ path: `${SHOTS}/kept-drawer.png` });
    // one who looks and lacks it gets it as well
    await row("deck").locator('[data-state="none"]').click();
    await look(FINDER).click();
    await row("deck").locator('[data-state="clue"]').click();
    await expect(row("deck")).not.toContainText(OTHER);
    await look(OTHER).click();
    await row("deck").locator('[data-state="clue"]').click();
    await expect(row("deck")).toContainText(OTHER);

    await expect(row("deck").locator('[data-state="none"]')).toHaveAttribute("aria-label", new RegExp(`${FINDER}.*${OTHER}`, "u"));

    // with nobody looking, the GM is asked who keeps it; asked in vain, it is not found
    await look(OTHER).click();
    await row("deck").locator('[data-state="none"]').click();
    await expect(gm.locator(".sots-clue-looks [aria-pressed=true]")).toHaveCount(0);
    const asks = gm.locator(".sots-give");
    await row("deck").locator('[data-state="clue"]').click();
    await asks.locator(".window-header [data-action=close]").click();
    await expect(row("deck").locator('[data-state="clue"]')).toHaveAttribute("aria-pressed", "false");
    await row("deck").locator('[data-state="clue"]').click();
    await asks.locator("label", { hasText: FINDER }).locator("input").check();
    await asks.locator("button[data-action=ok]").click();
    await expect(row("deck")).toContainText("not shown to the others yet");

    // its finder deleted, it is still nobody else's
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).delete().then(() => undefined), FINDER);
    await expect.poll(() => player.evaluate(() => Boolean(/** @type {any} */ (game).actors.getName("sots-extras kept finder")))).toBe(false);
    await expect(card(player, "Made-up deck answer.")).toHaveCount(0);
    expect(await player.evaluate(() => JSON.stringify(/** @type {any} */ (game).settings.get("sots-extras", "board")))).not.toContain("deck answer");

    // the clue manager's choice for one clue: the other way, that way for good, and back to the board's switch
    await gm.locator("[data-action=manage]").first().click();
    const once = gm.locator(".sots-manage-see[data-field=showFound]");
    await expect(once).toHaveCount(4);
    await expect(gm.locator(".sots-manage-see[data-field=showFound][aria-pressed=true]")).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/kept-manager.png` });
    const own = () => gm.evaluate(() => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.system.key === "deck" && i.system.lead === "A made-up LATER lead.").system.showFound);
    for (const says of [true, false, null]) {
      await gm.locator("tr", { hasText: "Made-up deck answer." }).locator("[data-field=showFound]").click();
      await expect.poll(own).toBe(says);
    }
  } finally {
    await ownParty();
    await clearMade(gm, NAME, FINDER);
    await clearMade(gm, NAME, OTHER);
    await gm.evaluate(async ([w, id]) => {
      const g = /** @type {any} */ (game);
      await g.users.get(id).update({ character: null });
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "board", w.board);
      await g.scenes.get(w.active)?.activate();
    }, /** @type {const} */ ([was, playerId]));
  }
});
