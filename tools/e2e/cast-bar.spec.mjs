/**
 * The bar along the bottom of the scene screen: the GM takes anyone out of the
 * scene with the cross on their card, brings them in with the plus, hides them
 * with the eye and drags them into order, the player's screen following; the
 * gold frame marks only who is speaking and the hero the GM looks through, not
 * a hero with something to try. Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { onFaces } from "./layout.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras bar adventure";
const HEROES = ["sots-extras bar Ada", "sots-extras bar Bo"];
// longer than a card is wide
const PERSON = "sots-extras bar keeper of a made-up background";
const GUARD = "sots-extras bar guard";

test("anyone leaves the scene by the cross and comes in by the plus, is hidden by the eye and moved by a drag, and gold marks who is on", async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard"), rules: g.settings.get("sots-extras", "rules"), active: g.scenes.active?.id };
  });
  const clean = async () => {
    for (const h of [...HEROES, PERSON, GUARD]) await clearMade(gm, NAME, h);
  };
  let unparty = () => Promise.resolve();
  try {
    await clean();
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [{ key: "ghost", text: "A made-up ghost weeps here.", abilities: ["spirit-sight"], showSkills: true }] }]);
    const ids = await gm.evaluate(async ([names, person, guard, scene]) => {
      const d = /** @type {any} */ (foundry).documents;
      const out = [];
      for (const [i, name] of /** @type {string[]} */ (names).entries()) {
        const pc = await d.Actor.create({ name, type: "pc" });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        // Ada alone has something to try
        await pc.items.getName("Spirit Sight").update({ "system.rating": i ? 0 : 1, "system.pool": i ? 0 : 1 });
        out.push(pc.id);
      }
      const keeper = await d.Actor.create({ name: person, type: "npc" });
      await d.Actor.create({ name: guard, type: "npc" });
      await /** @type {any} */ (game).scenes.get(scene).createEmbeddedDocuments("Token", [(await keeper.getTokenDocument({ hidden: true, disposition: 0 })).toObject()]);
      return out;
    }, /** @type {const} */ ([HEROES, PERSON, GUARD, made.scenes[0]]));
    unparty = await asParty(gm, ids);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    const bar = gm.locator("#sots-extras-dashboard .sots-screen-foot");
    const heroes = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-dashboard .sots-screen-tile.is-hero .sots-screen-name");
    const tile = (/** @type {string} */ name) => bar.locator(".sots-screen-tile", { hasText: name });
    await expect(heroes(gm)).toHaveText(HEROES);
    await expect(heroes(player)).toHaveText(HEROES);

    // a long name leaves its card the size of the others
    const widths = await bar.locator(".sots-screen-tile").evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().width)));
    expect(new Set(widths).size, `card widths ${widths.join(", ")}`).toBe(1);
    for (const page of [gm, player]) expect(await onFaces(page)).toEqual([]);
    await bar.screenshot({ path: "aia-tmp/shots/cast-bar-sizes.png" });

    // gold is for who is on: nobody yet, though Ada has something to try
    const gold = () => bar.locator(".sots-screen-tile").evaluateAll((all) => all.filter((el) => {
      const s = getComputedStyle(el);
      return s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) > 0;
    }).map((el) => String(el.querySelector(".sots-screen-name")?.textContent)));
    await expect(tile(HEROES[0])).toHaveClass(/is-try/u);
    expect(await gold()).toEqual([]);
    await tile(PERSON).locator("[data-action=speak]").click();
    await expect.poll(gold).toEqual([PERSON]);
    await tile(HEROES[1]).locator("[data-action=look]").click();
    await expect.poll(async () => (await gold()).toSorted()).toEqual([HEROES[1], PERSON].toSorted());
    await tile(HEROES[1]).locator("[data-action=look]").click();
    await tile(PERSON).locator("[data-action=speak]").click();
    await expect.poll(gold).toEqual([]);

    // the cross, which only the GM has, takes Bo out of the scene on both seats; Bo stays in the party
    const partyOf = () => gm.evaluate(async () => {
      const { partyHeroes } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
      return partyHeroes().map((/** @type {any} */ a) => a.name);
    });
    await expect(player.locator("#sots-extras-dashboard .sots-screen-foot :is([data-action=unseat], [data-action=eye], [data-action=castOpen])")).toHaveCount(0);
    await tile(HEROES[1]).locator("[data-action=unseat]").click();
    await expect(heroes(gm)).toHaveText([HEROES[0]]);
    await expect(heroes(player)).toHaveText([HEROES[0]]);
    expect(await partyOf()).toEqual(HEROES);

    // the plus finds people by name, those not in the scene alone, and stays open for the next
    await bar.locator("[data-action=castOpen]").click();
    const find = bar.locator("input[name=who]");
    const offers = bar.locator("[data-action=castAdd]:visible");
    await expect(find).toBeFocused();
    await gm.keyboard.type("sots-extras bar");
    await expect(offers.locator(".sots-screen-add-name")).toHaveText([HEROES[1], GUARD]);
    await gm.screenshot({ path: "aia-tmp/shots/cast-bar-add.png" });
    await gm.keyboard.press("Enter");
    await expect(heroes(gm)).toHaveText(HEROES);
    await expect(heroes(player)).toHaveText(HEROES);
    await expect(find).toHaveValue("");
    await find.fill(GUARD);
    await offers.click();
    await expect(tile(GUARD)).toHaveClass(/is-hidden/u);
    await find.press("Escape");
    await expect(find).toHaveCount(0);

    // the eye: whoever comes in is hidden until the GM shows them, and a hero can be hidden too
    const theirs = (/** @type {string} */ name) => player.locator("#sots-extras-dashboard .sots-screen-tile", { hasText: name });
    await expect(theirs(GUARD)).toHaveCount(0);
    await tile(GUARD).locator("[data-action=eye]").click();
    await expect(theirs(GUARD)).toBeVisible();
    await tile(HEROES[1]).locator("[data-action=eye]").click();
    await expect(tile(HEROES[1])).toHaveClass(/is-hidden/u);
    await expect(theirs(HEROES[1])).toHaveCount(0);
    await tile(HEROES[1]).locator("[data-action=eye]").click();
    await expect(theirs(HEROES[1])).toBeVisible();

    // a card dragged along the row stands before the one it is dropped on, on both seats
    const names = bar.locator(".sots-screen-name");
    await expect(names).toHaveText([...HEROES, PERSON, GUARD]);
    const left = { targetPosition: { x: 6, y: 80 } };
    await tile(GUARD).dragTo(tile(PERSON), left);
    await expect(names).toHaveText([...HEROES, GUARD, PERSON]);
    await tile(HEROES[1]).dragTo(tile(HEROES[0]), left);
    await expect(names).toHaveText([...HEROES.toReversed(), GUARD, PERSON]);
    await expect(heroes(player)).toHaveText(HEROES.toReversed());
    expect(await partyOf()).toEqual(HEROES.toReversed());
    // the same by the arrow keys on a face, which the keys stay on, and by the buttons at the ends of the name
    await tile(HEROES[1]).locator(".sots-screen-face").focus();
    await gm.keyboard.press("ArrowRight");
    await expect(names).toHaveText([...HEROES, GUARD, PERSON]);
    await expect(tile(HEROES[1]).locator(".sots-screen-face")).toBeFocused();
    await gm.keyboard.press("ArrowLeft");
    await expect(names).toHaveText([...HEROES.toReversed(), GUARD, PERSON]);
    await tile(PERSON).hover();
    await tile(PERSON).getByRole("button", { name: "Move left" }).click();
    await expect(names).toHaveText([...HEROES.toReversed(), PERSON, GUARD]);
    await tile(GUARD).hover();
    await expect(tile(GUARD).getByRole("button", { name: "Move right" })).toBeDisabled();
    await tile(GUARD).getByRole("button", { name: "Move left" }).click();
    await expect(names).toHaveText([...HEROES.toReversed(), GUARD, PERSON]);
    await bar.screenshot({ path: "aia-tmp/shots/cast-bar-row.png" });

    // someone hidden speaks as Hidden; the GM may name them for one line, and the eye stays shut
    const heard = player.locator("#sots-extras-dashboard .sots-screen-speaker");
    const said = gm.locator("#sots-extras-dashboard .sots-screen-speaker");
    await tile(GUARD).locator("[data-action=eye]").click();
    await tile(GUARD).locator("[data-action=speak]").click();
    await expect(heard).toContainText("Hidden");
    await expect(heard).not.toContainText(GUARD);
    await expect(said.locator("[data-as=hidden]")).toHaveAttribute("aria-pressed", "true");
    await said.locator("textarea").fill("Who goes there?");
    await said.locator("textarea").press("Tab");
    await expect(heard).toContainText("Who goes there?");
    // the line drew the GM's own again too
    await expect(said.locator("textarea")).toHaveValue("Who goes there?");
    await said.screenshot({ path: "aia-tmp/shots/cast-bar-hidden.png" });
    await heard.screenshot({ path: "aia-tmp/shots/cast-bar-hidden-player.png" });
    await said.locator("[data-as=name]").click();
    await expect(heard).toContainText(GUARD);
    await said.locator("textarea").fill("Halt!");
    await said.locator("textarea").press("Tab");
    await expect(heard).toContainText("Halt!");
    await expect(heard).not.toContainText(GUARD);
    await expect(theirs(GUARD)).toHaveCount(0);
    await tile(GUARD).locator("[data-action=speak]").click();
    await tile(GUARD).locator("[data-action=eye]").click();
    await expect(theirs(GUARD)).toBeVisible();

    // someone taken out who was speaking, hidden here, stops, and stays in the world
    await tile(PERSON).locator("[data-action=speak]").click();
    await expect(heard).toContainText("Hidden");
    await tile(PERSON).locator("[data-action=unseat]").click();
    await expect(tile(PERSON)).toHaveCount(0);
    await expect(player.locator("#sots-extras-dashboard .sots-screen-speaker")).toHaveCount(0);
    expect(await gm.evaluate((name) => Boolean(/** @type {any} */ (game).actors.getName(name)), PERSON)).toBe(true);
  } finally {
    await unparty();
    await clean();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
      await g.settings.set("sots-extras", "rules", w.rules);
      if (w.active) await g.scenes.get(w.active)?.activate();
    }, was);
  }
});
