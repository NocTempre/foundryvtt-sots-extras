/**
 * The `gm` and `player` seats every spec takes, joined once per worker. A test
 * fails on any page error, console error or console warning it caused: a clean
 * console is part of every pass.
 */
import { test as base, expect } from "@playwright/test";
import { machine, openSeat } from "./seat.mjs";
import { detachDone } from "./smoke/work.mjs";
import { stepsOf } from "./steps.mjs";

/** @typedef {Awaited<ReturnType<typeof openSeat>>} Seat */
/** @typedef {{gm: import("@playwright/test").Page, player: import("@playwright/test").Page, steps: import("./steps.mjs").Steps}} TestSeats */
/** @typedef {{seats: {gm: Seat, player: Seat}}} WorkerSeats */

/**
 * Core draws a scene's tokens on after the scene is gone, and breaks: no test
 * starts or ends while either seat's canvas is still drawing.
 * @param {{gm: Seat, player: Seat}} seats
 */
const drawn = (seats) => Promise.all([seats.gm, seats.player].map((s) => s.page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading))));

/**
 * Every element a locator finds, once there is one: Playwright's own `all()`
 * does not wait, and finds none in a window that is still opening. Not for a
 * list that may rightly be empty (`evaluateAll` reads that), nor for one that
 * changes as it is walked, as `:checked` does.
 * @param {import("@playwright/test").Locator} found
 */
export async function each(found) {
  await found.first().waitFor({ state: "attached" });
  return found.all();
}

/**
 * Foundry slides each new card in, and logs an error if the card is gone by
 * then. A card can still be on its way when the points it tells of have
 * changed, so none may have been sliding for a while.
 * @param {import("@playwright/test").Page} page
 */
export const cardsIn = (page) => page.evaluate(async () => {
  for (let still = 0; still < 6; still++) {
    if (document.querySelector("#chat-notifications :is(.spacer, .message[hidden])")) still = -1;
    await new Promise((r) => {
      setTimeout(r, 50);
    });
  }
});

/**
 * Puts the table on the stage, the map or the board: a world may have been
 * left on any, and a test that needs another than the stage says so itself.
 * @param {import("@playwright/test").Page} gm
 * @param {string|undefined} mode none for a world that has never left the stage
 * @returns {Promise<string|undefined>} where it stood
 */
const tableOn = (gm, mode) => gm.evaluate(async (to) => {
  const { settings } = /** @type {any} */ (game);
  const { mode: was, ...stage } = settings.get("sots-extras", "stage") ?? {};
  if ((was ?? "stage") !== (to ?? "stage")) await settings.set("sots-extras", "stage", { ...stage, mode: to });
  return was;
}, mode);

/**
 * Keeps the heroes a test makes at the table, in a Party of the tests' own,
 * while no hero has a player and the test makes no Party itself: a scene with
 * no party has nobody in it. The Party follows every hero made or given to a
 * player before the call that did so comes back.
 * @param {import("@playwright/test").Page} gm
 * @returns {Promise<() => Promise<void>>} takes the Party out again
 */
async function seated(gm) {
  await gm.evaluate(async () => {
    const g = /** @type {any} */ (globalThis);
    const { Document } = g.foundry.abstract;
    const { Actor } = g.foundry.documents;
    const ours = () => g.game.actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "seated"));
    const clear = async () => {
      for (const party of ours()) await party.delete();
    };
    const sit = async () => {
      // a hero a book brought is no hero a test made
      const heroes = g.game.actors.filter((/** @type {any} */ a) => a.type === "pc" && !a.flags["sots-extras"]?.import);
      const actorIds = heroes.some((/** @type {any} */ a) => a.hasPlayerOwner) ? [] : heroes.map((/** @type {any} */ a) => a.id);
      const [party] = ours();
      if (party) await party.update({ system: { actorIds } });
      else if (actorIds.length && !g.game.actors.some((/** @type {any} */ a) => a.type === "party")) await Actor.create({ name: "sots-extras seated", type: "party", ownership: { default: 2 }, flags: { "sots-extras": { seated: true } }, system: { actorIds } });
    };
    const made = Document.createDocuments;
    const changed = Document.updateDocuments;
    const inWorld = (/** @type {any} */ kind, /** @type {any} */ operation) => kind.documentName === "Actor" && !operation?.pack && !operation?.parent;
    const kindOf = (/** @type {any} */ x) => x?.type;
    Document.createDocuments = async function createDocuments(/** @type {any[]} */ data, /** @type {any} */ operation) {
      const here = inWorld(this, operation);
      const others = here && data.some((x) => kindOf(x) === "party" && !x.flags?.["sots-extras"]?.seated);
      if (others) await clear();
      const out = await made.call(this, data, operation);
      if (here && data.some((x) => kindOf(x) === "pc")) await sit();
      return out;
    };
    Document.updateDocuments = async function updateDocuments(/** @type {any[]} */ data, /** @type {any} */ operation) {
      const out = await changed.call(this, data, operation);
      if (inWorld(this, operation) && data.some((x) => Object.keys(x).some((k) => k.startsWith("ownership")))) await sit();
      return out;
    };
    g.__sotsStand = async () => {
      Document.createDocuments = made;
      Document.updateDocuments = changed;
      await clear();
    };
    await clear();
    await sit();
  });
  return () => gm.evaluate(async () => {
    const g = /** @type {any} */ (globalThis);
    if (g.__sotsStand) await g.__sotsStand();
    // a test that loaded the page anew took that with it, and left the Party
    else for (const party of g.game.actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "seated"))) await party.delete();
  });
}

/** Shows in the report and on the screen what Foundry said of its own fonts (smoke/known.mjs). */
function tellFonts(/** @type {Seat} */ { name, fonts }, /** @type {import("@playwright/test").TestInfo} */ info) {
  for (const line of fonts) {
    info.annotations.push({ type: "Known, and Foundry's own", description: `${name}: ${line}` });
    console.log(`Known, and Foundry's own: ${name}: ${line}`);
  }
}

/** @type {import("@playwright/test").Fixtures<TestSeats, WorkerSeats, import("@playwright/test").PlaywrightTestArgs & import("@playwright/test").PlaywrightTestOptions, import("@playwright/test").PlaywrightWorkerArgs & import("@playwright/test").PlaywrightWorkerOptions>} */
const fixtures = {
  seats: [async ({ browser }, use) => {
    const m = machine();
    const gm = await openSeat(browser, { name: "gm", user: m.gm });
    const player = await openSeat(browser, { name: "player", user: m.player }).catch(async (/** @type {unknown} */ error) => {
      await gm.close();
      throw error;
    });
    await use({ gm, player });
    await player.close();
    await gm.close();
  }, { scope: "worker" }],
  gm: async ({ seats }, use, info) => {
    await drawn(seats);
    seats.gm.begin();
    const from = seats.gm.problems.length;
    const chat = await seats.gm.page.evaluate(() => /** @type {any} */ (game).messages.map((/** @type {any} */ m) => m.id));
    const stood = await tableOn(seats.gm.page, "stage");
    const stand = await seated(seats.gm.page);
    await use(seats.gm.page);
    await stand();
    await tableOn(seats.gm.page, stood);
    for (const seat of Object.values(seats)) await cardsIn(seat.page);
    // the system reports a card whose actor is gone on every later load: a test leaves none behind
    await seats.gm.page.evaluate(async (had) => {
      const left = /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => !had.includes(m.id)).map((/** @type {any} */ m) => m.id);
      if (left.length) await /** @type {any} */ (foundry).documents.ChatMessage.deleteDocuments(left);
    }, chat);
    await drawn(seats);
    tellFonts(seats.gm, info);
    expect(seats.gm.problems.slice(from), "what the gm seat logged").toEqual([]);
  },
  player: async ({ seats }, use, info) => {
    await drawn(seats);
    seats.player.begin();
    const from = seats.player.problems.length;
    await use(seats.player.page);
    await drawn(seats);
    tellFonts(seats.player, info);
    expect(seats.player.problems.slice(from), "what the player seat logged").toEqual([]);
  },
  // the steps of a long test: listed with `steps.step`, then played with `await steps.play()`
  steps: async ({ seats }, use, info) => {
    const steps = stepsOf(seats);
    await use(steps);
    if (!info.errors.length && info.status !== "skipped") expect(steps.isForgotten(), "steps listed and never played").toBe(false);
  },
};

export const test = base.extend(fixtures);
export { expect };

/**
 * A field of a roll's board, brought out from behind its link first where the board puts it away.
 * @param {import("@playwright/test").Locator} dialog
 * @param {string} name
 */
export async function bring(dialog, name) {
  const field = dialog.locator(`[name="${name}"]`);
  await field.first().waitFor({ state: "attached" });
  const key = await field.first().evaluate((el) => /** @type {HTMLElement|null} */ (el.closest(".sots-extra:not(.is-shown)"))?.dataset.extra);
  if (key) await dialog.locator(`[data-shows="${key}"]`).click();
  return field;
}

/**
 * Turns a window's editing on by the pen in its title bar, where it is off; without a pen there is nothing to turn.
 * @param {import("@playwright/test").Locator} window
 */
export async function penOn(window) {
  const pen = window.locator(".window-header > [aria-pressed]");
  await window.waitFor();
  if (await pen.count() && await pen.getAttribute("aria-pressed") === "false") await pen.click();
  if (await pen.count()) await expect(pen).toHaveAttribute("aria-pressed", "true");
}

/**
 * Turns the Stage Manager's pen on, or off, for the scene shown.
 * @param {import("@playwright/test").Page} page the GM's
 */
export async function stagePen(page, on = true) {
  const pen = page.locator("#sots-extras-dashboard [data-action=editStage]");
  await pen.waitFor();
  if (await pen.getAttribute("aria-pressed") !== String(on)) await pen.click();
  await expect(pen).toHaveAttribute("aria-pressed", String(on));
}

/**
 * Opens a quick reference with its grid out, as the GM's right click on its button does, or to be read again.
 * @param {import("@playwright/test").Page} page
 * @param {string} id
 */
export const editReference = (page, id, on = true) => page.evaluate(async ([table, editing]) => {
  const { openTable } = await import(new URL("/modules/sots-extras/scripts/rules/references.mjs", location.href).href);
  await openTable(table, editing);
}, /** @type {const} */ ([id, on]));

/**
 * Opens the quick references' window that holds a table, at its page, and finds the table in it.
 * @param {import("@playwright/test").Page} page
 * @param {string} id
 */
export async function openReference(page, id) {
  const { win, tab } = await page.evaluate(async (table) => {
    const { panel, topicId, topics } = await import(new URL("/modules/sots-extras/scripts/rules/reference-group.mjs", location.href).href);
    const topic = topics().find((/** @type {any} */ x) => x.pages.some((/** @type {any} */ p) => p.shows.includes(table)));
    if (!panel(topic)?.rendered) /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools[topic.id].onChange(new Event("x"), true);
    return { win: topicId(topic.id), tab: topic.pages.length > 1 ? topic.pages.find((/** @type {any} */ p) => p.shows.includes(table)).id : "" };
  }, id);
  const at = page.locator(`[id="${win}"]`);
  await expect(at).toBeVisible();
  // another window may have grown over it
  await page.evaluate((app) => /** @type {any} */ (foundry).applications.instances.get(app).bringToFront(), win);
  if (tab) await at.locator(`[data-action=tab][data-tab="${tab}"]`).click();
  const table = at.locator(`[data-reference="${id}"]`);
  await expect(table).toBeVisible();
  return table;
}

/** Closes every window of the quick references. */
export const closeReferences = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(async () => {
  for (const app of [...foundry.applications.instances.values()]) if (app.element.classList.contains("sots-reference")) await app.close({ animate: false });
});

/**
 * Opens the pages of a window that something in it stands on, if they are not.
 * @param {import("@playwright/test").Locator} inside
 */
export const toPageOf = (inside) => inside.evaluate((el) => {
  for (let page = el.closest(".tab"); page; page = page.parentElement?.closest(".tab") ?? null) {
    const { group, tab } = /** @type {HTMLElement} */ (page).dataset;
    /** @type {HTMLElement|null|undefined} */ ((el.closest(".application") ?? document).querySelector(`.sots-tabs [data-group="${group}"][data-tab="${tab}"]`))?.click();
  }
});

/**
 * Turns a hero sheet to one of its pages, whatever lies over its tabs.
 * @param {import("@playwright/test").Locator} sheet
 * @param {"hero"|"abilities"|"general"|"inventory"|"lifestyle"|"journal"} tab
 */
export const toTab = (sheet, tab) => sheet.locator(`.sots-tabs [data-tab=${tab}]`).evaluate((el) => {
  /** @type {HTMLElement} */ (el).click();
});

/**
 * Detaches a sheet into a browser window of its own, and gives that once the sheet and its letters are in it.
 * @param {import("@playwright/test").Page} page
 * @param {(id: string) => any} detach calls the sheet's `detachWindow`
 * @param {string} id what `detach` finds the sheet by
 */
export async function detached(page, detach, id) {
  const [other] = await Promise.all([page.context().waitForEvent("page"), page.evaluate(detach, id)]);
  await other.waitForLoadState();
  expect(await page.evaluate(detachDone, 15_000)).toBe("");
  return other;
}

/** Closes a detached browser window as a person does: Foundry hears of it only from `beforeunload`, which Playwright leaves out unless told. */
export const closeDetached = (/** @type {import("@playwright/test").Page} */ other) => other.close({ runBeforeUnload: true });
