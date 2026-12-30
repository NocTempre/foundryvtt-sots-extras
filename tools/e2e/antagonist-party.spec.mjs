/**
 * What the antagonist found on the Party sheet: two heroes who take the last
 * temporary rank at once, a temporary ability taken away from a hero who left
 * the party, an Undo that lost or doubled Allegiances set aside, a point spent
 * on two seats at once, and what the pips, the shading and the names say.
 * Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras party cases";
const SHOTS = "aia-tmp/shots/antagonist-party";
const TOOL = "Raft steering";
const RANKS = 4;
const sheet = (/** @type {Page} */ page) => page.locator(".sots-party");
const factions = (/** @type {Page} */ page) => sheet(page).locator(".sots-party-factions");
const setRules = (/** @type {Page} */ gm, /** @type {any} */ values) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), values);
const flagsOf = (/** @type {Page} */ gm, /** @type {string} */ id) => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet"), id);

/** Opens the party that plays on a tab. */
const open = async (/** @type {Page} */ page, /** @type {string} */ tab) => {
  await page.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/sheet/party-sheet.mjs", location.href).href)).openParty(id), tab);
  await expect(sheet(page).locator(`.sots-party-page[data-tab=${tab}]`)).toBeVisible();
};

/**
 * Heroes of the player's in a party of their own, for as long as a test runs.
 * @param {Page} gm
 * @param {Page} player
 * @param {{name: string, flags?: any, abilities?: Record<string, [number, number]>}[]} heroes abilities: each one's rating and pool
 * @param {(ids: string[]) => Promise<void>} run
 */
async function staged(gm, player, heroes, run) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await gm.evaluate(() => ({ rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), messages: /** @type {any} */ (game).messages.map((/** @type {any} */ m) => m.id) }));
  let leave = () => Promise.resolve();
  try {
    const ids = await gm.evaluate(async ([all, owner]) => {
      const made = [];
      for (const { name, flags, abilities } of all) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [owner]: 3 }, flags: { "sots-extras": { sheet: flags ?? {} } } });
        for (let i = 0; i < 100 && pc.items.size < 35; i++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.updateEmbeddedDocuments("Item", Object.entries(abilities ?? {}).map(([k, [rating, pool]]) => ({ "_id": pc.items.getName(k).id, "system.rating": rating, "system.pool": pool, "system.max": Math.max(15, rating) })));
        made.push(pc.id);
      }
      return made;
    }, /** @type {const} */ ([heroes, user]));
    leave = await asParty(gm, ids);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const { sidebar } = /** @type {any} */ (globalThis).ui;
        sidebar.changeTab("chat", "primary");
        sidebar.expand();
      });
    }
    await run(ids);
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        const { instances } = /** @type {any} */ (foundry).applications;
        const { DialogV2, DocumentSheetV2 } = /** @type {any} */ (foundry).applications.api;
        for (const app of [...instances.values()]) if (app instanceof DialogV2 || app instanceof DocumentSheetV2) await app.close();
      });
    }
    await leave();
    await gm.evaluate(async ([name, had]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", had.rules);
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => !had.messages.includes(x.id))) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) {
        await g.journal.find((/** @type {any} */ j) => j.uuid === a.getFlag("sots-extras", "journal"))?.delete();
        await a.delete();
      }
      for (const j of g.journal.filter((/** @type {any} */ x) => x.name.startsWith(name))) await j.delete();
    }, /** @type {const} */ ([NAME, was]));
  }
}

test("two heroes never take the same last rank, and an ability taken away leaves no hero with it", { tag: ["@antagonist.party.8", "@antagonist.party.10"] }, async ({ gm, player }) => {
  await staged(gm, player, [{ name: `${NAME} one` }, { name: `${NAME} two` }], async ([one, two]) => {
    await setRules(gm, {});
    // one rank is left: the first hero has one, the second two
    await gm.evaluate(async ([a, b, name, ranks]) => {
      const { partyActor } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
      const { takeTemporary } = await import(new URL("/modules/sots-extras/scripts/sheet/temporary.mjs", location.href).href);
      const entry = { id: "raft", name, group: "General", ranks };
      await partyActor().setFlag("sots-extras", "temporary", [entry]);
      await takeTemporary(/** @type {any} */ (game).actors.get(a), entry, 1);
      await takeTemporary(/** @type {any} */ (game).actors.get(b), entry, 2);
    }, /** @type {const} */ ([one, two, TOOL, RANKS]));
    const ranks = () => gm.evaluate(([ids, name]) => ids.map((id) => /** @type {any} */ (game).actors.get(id).items.getName(name)?.system.rating ?? 0), /** @type {const} */ ([[one, two], TOOL]));
    const sum = async () => (await ranks()).reduce((/** @type {number} */ n, /** @type {number} */ r) => n + r, 0);
    await expect.poll(() => player.evaluate(([id, name]) => /** @type {any} */ (game).actors.get(id).items.getName(name)?.system.rating, /** @type {const} */ ([two, TOOL]))).toBe(2);

    // both windows offer the one that is left, and both ask for it
    const seats = /** @type {const} */ ([[player, one], [gm, two]]);
    for (const [page, id] of seats) {
      await page.evaluate(async (a) => {
        const { spendAdvance } = await import(new URL("/modules/sots-extras/scripts/sheet/advance.mjs", location.href).href);
        void spendAdvance(/** @type {any} */ (game).actors.get(a));
      }, id);
      await page.locator(".sots-roll-dialog .sots-rise", { hasText: TOOL }).locator("[data-stack='1']").click();
    }
    await Promise.all(seats.map(([page]) => page.locator(".sots-roll-dialog button[data-action=ok]").click()));
    await expect.poll(sum).toBe(RANKS);
    // the one who came second hears of it
    const told = (/** @type {Page} */ page) => page.locator("#notifications .notification", { hasText: `No ranks of ${TOOL} are left.` });
    await expect.poll(async () => (await told(gm).count()) + (await told(player).count())).toBe(1);
    expect(await sum()).toBe(RANKS);

    // the first hero leaves the party, and the ability is taken away: it goes off both sheets
    await open(gm, "abilities");
    await expect(sheet(gm).locator("[data-temporary=raft] small:not(.sots-lock small)")).toHaveText(`0 of ${RANKS} left`);
    await gm.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href)).setMember(id, false), one);
    await expect(sheet(gm).locator("[data-tab=abilities].tab thead th")).toHaveCount(2);
    await sheet(gm).locator("[data-temporary=raft] [data-action=removeTemporary]").click();
    await gm.locator(".sots-roll-dialog button[data-action=yes]").click();
    await expect(sheet(gm).locator("[data-temporary=raft]")).toHaveCount(0);
    await expect.poll(ranks).toEqual([0, 0]);
  });
});

test("Allegiances set aside are neither lost nor doubled by an Undo", { tag: ["@antagonist.party.6", "@antagonist.party.7"] }, async ({ gm, player }) => {
  const home = [{ id: "a", name: "Rope makers", uuid: "", side: "for", rating: 2, pool: 1, unranked: 1 }, { id: "b", name: "Bell ringers", uuid: "", side: "against", rating: 1, pool: 1, unranked: 1 }];
  await staged(gm, player, [{ name: `${NAME} one`, flags: { allegiances: home } }], async ([one]) => {
    const dialog = gm.locator(".sots-grants");
    const pass = async (/** @type {string} */ reason) => {
      await gm.evaluate(async (id) => {
        const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
        void openGrants({ who: [/** @type {any} */ (game).actors.get(id)] });
      }, one);
      await dialog.locator("[name=reason]").selectOption(reason);
      if (reason === "travel") await dialog.locator('.sots-grant[data-kind="aside"] [data-g=name]').fill("The coast");
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const card = (/** @type {string} */ title) => gm.locator("#sidebar .chat-message", { has: gm.locator(`b:text-is("${title}")`) }).last();
    const undo = (/** @type {string} */ title) => card(title).getByRole("button", { name: "Undo" });
    const land = async () => (await flagsOf(gm, one)).land ?? "";
    const setLines = (/** @type {any[]} */ lines) => gm.evaluate(([id, list]) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { allegiances: list }).then(() => undefined), /** @type {const} */ ([one, lines]));
    const refused = gm.locator("#notifications .notification", { hasText: "Undo the later change first" });
    /** Presses an Undo that comes too late: all stays as it is. */
    const tooLate = async (/** @type {string} */ title) => {
      const before = await flagsOf(gm, one);
      await gm.evaluate(() => {
        /** @type {any} */ (globalThis).ui.notifications.clear();
      });
      await expect(refused).toHaveCount(0);
      await undo(title).click();
      await expect(refused).toBeVisible();
      expect(await flagsOf(gm, one)).toEqual(before);
    };

    // away: nothing of home can be spent, and what is owed there since keeps the way back
    await pass("travel");
    await expect.poll(land).toBe("The coast");
    await open(gm, "factions");
    await expect(factions(gm).locator("[data-action=stepPoint]")).toHaveCount(0);
    const coast = [{ id: "c", name: "Pilots", uuid: "", side: "for", rating: 1, pool: 1, unranked: 0 }];
    await setLines(coast);
    await expect(factions(gm).locator("[data-action=stepPoint]")).toHaveCount(1);
    await tooLate("In another land");

    // home: every number as it was; the older card changes nothing, and the newer one no more once a point is spent
    await pass("home");
    await expect.poll(async () => (await flagsOf(gm, one)).allegiances).toEqual(home);
    await expect.poll(land).toBe("");
    await tooLate("In another land");
    await setLines(home.map((a) => (a.id === "a" ? { ...a, pool: 0 } : a)));
    await tooLate("Home from another land");
    // with the point back it can be undone
    await setLines(home);
    await undo("Home from another land").click();
    await expect.poll(land).toBe("The coast");
    expect((await flagsOf(gm, one)).allegiances).toEqual(coast);

    // set aside twice, home once
    await pass("travel");
    await pass("home");
    await expect.poll(land).toBe("");
    expect((await flagsOf(gm, one)).allegiances).toEqual(home);
  });
});

test("a point spent on two seats at once is two points, and the sheet says what it shows", { tag: ["@antagonist.party.5", "@antagonist.party.13", "@antagonist.party.18", "@antagonist.party.19", "@antagonist.party.20"] }, async ({ gm, player }) => {
  const own = { allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 3, pool: 3 }, { id: "b", name: "Bell ringers", side: "against", rating: 1, pool: 1 }] };
  await staged(gm, player, [{ name: `${NAME} one`, flags: own, abilities: { Warfare: [12, 11], Athletics: [12, 0] } }, { name: `${NAME} two` }], async ([one]) => {
    // a page each: two factions with one page are one faction
    const [uuid, veiled] = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.JournalEntry.createDocuments([1, 2].map(() => ({ name, ownership: { default: 0 } })))).map((/** @type {any} */ j) => String(j.uuid)).toSorted(), NAME);
    await setRules(gm, { tables: { factions: [{ name: "Rope makers", uuid }, { name: "Bell ringers" }, { name: "Lamp lighters" }, { name: "Veiled choir", uuid: veiled }] } });
    for (const page of [gm, player]) await open(page, "factions");
    const ally = (/** @type {Page} */ page) => factions(page).locator(`[data-hero="${one}"][data-kind=ally]`);
    const pool = async (/** @type {string} */ id) => (await flagsOf(gm, one)).allegiances.find((/** @type {any} */ a) => a.id === id).pool;

    // each seat spends one at the same moment, and the GM an Enemy's with it
    await Promise.all([ally(player).click(), ally(gm).click()]);
    await expect.poll(() => pool("a")).toBe(1);
    await Promise.all([ally(player).click(), factions(gm).locator(`[data-hero="${one}"][data-kind=enemy]`).click()]);
    await expect.poll(() => pool("a")).toBe(0);
    await expect.poll(() => pool("b")).toBe(0);
    for (const page of [gm, player]) await expect(ally(page).locator(".sots-pip.spent")).toHaveCount(3);
    // quick clicks past none, and back past full
    await ally(player).click({ clickCount: 2 });
    for (let i = 0; i < 4; i++) await ally(player).click({ button: "right" });
    await expect.poll(() => pool("a")).toBe(3);
    await expect(ally(player).locator(".sots-pip.filled")).toHaveCount(3);

    // a page a player may not see is no button for them
    const name = (/** @type {Page} */ page) => factions(page).locator(".sots-party-faction", { hasText: "Rope makers" });
    await expect(name(gm).locator("[data-action=openFaction]")).toHaveCount(1);
    await expect(name(player)).toHaveCount(1);
    await expect(name(player).locator("[data-action=openFaction]")).toHaveCount(0);
    // one none of their heroes knows is not named to them either
    await expect(factions(gm)).toContainText("Veiled choir");
    await expect(factions(player)).not.toContainText("Veiled choir");

    // a shaded row says why, and a row of pips how many of how many
    const tip = gm.locator("#tooltip");
    await factions(gm).locator("tbody th[scope=row]", { hasText: "Lamp lighters" }).hover();
    await expect(tip).toHaveText("Shaded: no hero has an Ally or a Favor here");
    await open(gm, "abilities");
    const grid = sheet(gm).locator("[data-tab=abilities].tab");
    const row = (/** @type {string} */ ability) => grid.locator("tbody tr", { has: gm.locator(`th:text-is("${ability}")`) });
    await row("Warfare").locator("button b").hover();
    await expect(tip).toHaveText(`${NAME} one: Warfare, 11 of 12 left`);
    await row("Athletics").locator("button b").hover();
    await expect(tip).toHaveText(`${NAME} one: Athletics, 0 of 12 left`);
    await row("Taunt").locator("th").hover();
    await expect(tip).toHaveText("Shaded: no hero has a rank in it");

    // the hint of a cross goes with it, while the pointer stays where it was
    await grid.locator("[data-action=dropHero]").first().hover();
    await expect(tip).toContainText("out of the party");
    await gm.mouse.down();
    await gm.mouse.up();
    await expect(grid.locator("thead th")).toHaveCount(2);
    // the next hero's cross may slide under the pointer, whose hint is right
    await expect.poll(() => tip.evaluate((el, gone) => !el.checkVisibility() || getComputedStyle(el).opacity === "0" || !el.textContent.includes(gone), `Take ${NAME} one`)).toBe(true);
    expect(await gm.evaluate((id) => Boolean(/** @type {any} */ (game).actors.get(id)), one)).toBe(true);
    await grid.locator("[data-action=dropHero]").first().click();
    for (const tab of ["abilities", "factions"]) {
      await open(gm, tab);
      await expect(sheet(gm).locator(`.sots-party-page[data-tab=${tab}] .sots-party-empty`)).toBeVisible();
    }
  });
});

test("six heroes with long names fit the smallest screen", { tag: ["@antagonist.party.15"] }, async ({ gm, player }) => {
  const heroes = Array.from({ length: 6 }, (_, i) => ({
    name: i ? `${NAME} ${i + 1}` : `${NAME} Maximilianusaurelianthropos`,
    flags: i ? {} : { allegiances: [{ id: "a", name: "Guild 1", side: "for", rating: 5, pool: 5, unranked: 1 }, { id: "b", name: "Guild 1", side: "against", rating: 3, pool: 3, unranked: 1 }] },
    abilities: /** @type {Record<string, [number, number]>} */ (i ? {} : { Warfare: [15, 15] }),
  }));
  await staged(gm, player, heroes, async () => {
    await setRules(gm, { tables: { factions: Array.from({ length: 20 }, (_, i) => ({ name: i ? `Guild ${i + 1}` : "Guild 1" })).concat({ name: "The Honourable and Ancient Fellowship of Ropewalkers" }) } });
    await gm.setViewportSize({ width: 1366, height: 768 });
    for (const tab of ["abilities", "factions"]) {
      await open(gm, tab);
      const page = sheet(gm).locator(`.sots-party-page[data-tab=${tab}]`);
      await expect(page.locator("thead th")).toHaveCount(7);
      await expect.poll(async () => {
        const b = await sheet(gm).boundingBox();
        return b ? b.x >= 0 && b.y >= 0 && b.x + b.width <= 1366 && b.y + b.height <= 768 : false;
      }).toBe(true);
      await page.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      const wrong = await page.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const out = [];
        if (el.scrollWidth > el.clientWidth + 1) out.push("wider than its window");
        for (const cell of el.querySelectorAll("th, td")) {
          const at = cell.getBoundingClientRect();
          for (const part of cell.querySelectorAll(".sots-pip, button, img, b")) {
            const p = part.getBoundingClientRect();
            if (p.width && (p.left < at.left - 1 || p.right > at.right + 1)) out.push(`outside its column: ${part.closest("[aria-label]")?.getAttribute("aria-label") ?? part.textContent}`);
          }
        }
        if (Math.abs(/** @type {HTMLElement} */ (el.querySelector("thead th")).getBoundingClientRect().top - box.top) > 1) out.push("the names scroll away");
        const last = [...el.querySelectorAll("tbody tr")].at(-1)?.getBoundingClientRect();
        if (!last || last.bottom > box.bottom + 1) out.push("the last row is cut off");
        return out;
      });
      await gm.screenshot({ path: `${SHOTS}/six-${tab}.png` });
      expect(wrong).toEqual([]);
    }
  });
});
