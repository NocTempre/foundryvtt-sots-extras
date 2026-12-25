/**
 * What the antagonist found in Losing Face and the core book's adventure that
 * a made-up fight and adventure can show: someone in disguise goes by the name
 * of their token on the players' screen, and a reward the heroes share is one,
 * held by the hero the GM picks. What the registers read is in the unit tests.
 * Made-up names and values; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const NAME = "sots-extras antagonist finale";
const MASK = "A made-up singer";

test("players read only a foe's token name, never whose face is behind it", { tag: ["@antagonist.adv-lf-core.5"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Health: 8 } },
    { key: "unmasked", name: MASK, type: "npc" },
  ]);
  try {
    const face = player.locator(`#sots-extras-carousel [data-combatant-id="${ids.turns.unmasked}"]`).first();
    await expect(face).toBeVisible();
    await expect(player.locator("#sots-extras-carousel")).toContainText(MASK);
    await face.hover();
    const page = await player.evaluate(() => document.body.outerHTML);
    expect(page).not.toContain(`${NAME} unmasked`);
    // nor on a card of theirs
    const card = await gm.evaluate(async (id) => {
      const { postCard } = await import(new URL("/modules/sots-extras/scripts/chat.mjs", location.href).href);
      return (await postCard(/** @type {any} */ (game).actors.get(id), "<p>A made-up word</p>")).id;
    }, ids.actors.unmasked);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).messages.get(id)?.alias, card)).toBe(MASK);
    await gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).delete(), card);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a reward the heroes share is held by the one the GM picks", { tag: ["@antagonist.adv-lf-core.4", "@antagonist.adv-lf-core.17"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, NAME, [
    { key: "one", name: "Mira", type: "pc", own: true, abilities: { Health: 8 } },
    { key: "two", name: "Oren", type: "pc", own: true, abilities: { Health: 8 } },
  ]);
  const { one, two } = ids.actors;
  let leave = () => Promise.resolve();
  const wealth = () => gm.evaluate((all) => all.map((id) => Number(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.wealth ?? 0)), [one, two]);
  try {
    leave = await asParty(gm, [one, two]);
    await gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).setFlag("sots-extras", "rewards", { page: "", rows: [{ kind: "wealth", all: false, who: [], n: 6, when: "A made-up bounty" }] }).then(() => undefined), ids.book);
    await gm.evaluate(async () => {
      const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
      void openGrants();
    });
    const grants = gm.locator(".sots-grants");
    await grants.locator("[name=reason]").selectOption("end");
    await grants.locator("[name=adventure]").selectOption(ids.book);
    const row = grants.locator(".sots-grant[data-reward]");
    await expect(row).toHaveCount(1);
    await expect(row.locator("[data-g=who]:checked")).toHaveCount(0);
    await row.locator("[data-g=on]").check();
    await row.locator(`[data-g=who][value="${two}"]`).check();
    await grants.locator("button[data-action=ok]").click();
    await expect.poll(wealth).toEqual([0, 6]);
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});
