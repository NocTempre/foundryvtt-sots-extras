/** The Chase board as a spec works it: by the presses a person makes, on one seat's window. */
import { expect } from "@playwright/test";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

/** Opens it as the scene's tool does, for a chase or a contest of two sides. */
export const openBoard = (/** @type {Page} */ page, /** @type {"chase"|"contest"} */ kind = "chase") => page.evaluate(async (what) => {
  const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
  await openPursuit(null, what);
}, kind);

/** What the world keeps of the one under way. */
export const kept = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));

/** Someone's row, wherever it stands. */
export const rowOf = (/** @type {Locator} */ app, /** @type {string} */ name) => app.locator(".sots-chase-who").filter({ has: app.page().locator(".sots-chase-name > b", { hasText: new RegExp(`^\\s*${name}\\s*$`, "u") }) });

/** One side's list: "b" the pursuers, "a" the quarry, "" those not in it. */
export const listOf = (/** @type {Locator} */ app, /** @type {string} */ side) => app.locator(`[data-side="${side}"]`);

export const names = (/** @type {Locator} */ app, /** @type {string} */ side) => listOf(app, side).locator(".sots-chase-name > b");

export const toTab = async (/** @type {Locator} */ app, /** @type {"who"|"rules"} */ id) => {
  await app.locator(`[data-action=tab][data-tab=${id}]`).click();
  await expect(app.locator(`.tab[data-tab=${id}]`)).toBeVisible();
};

const pressed = async (/** @type {Locator} */ at) => {
  await at.click();
  await expect(at).toHaveAttribute("aria-pressed", "true");
};

/** Types over a number of someone's row, or beside the rows, while the pen is on. */
export async function typed(/** @type {Locator} */ field, /** @type {number} */ n) {
  await field.fill(String(n));
  await field.press("Tab");
  await expect(field).toHaveValue(String(n));
}

/** Turns the GM's pen on, to change one under way, or off, to go on with it. */
export async function pen(/** @type {Locator} */ app, /** @type {boolean} */ on) {
  const button = app.locator(".window-header [data-action=editBoard]");
  await expect(button).toHaveAttribute("aria-pressed", String(!on));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", String(on));
}

/** Sets it up for everyone on one side, as in a race, or for two. */
export async function sides(/** @type {Locator} */ app, /** @type {"one"|"two"} */ of) {
  await app.locator(`[name=sides][value=${of}]`).check();
  await expect(app.locator("[data-side=a]")).toHaveCount(of === "one" ? 0 : 1);
}

/** Picks someone up and puts them in a side's box, or out of it. */
export async function put(/** @type {Locator} */ app, /** @type {string} */ name, /** @type {string} */ side) {
  await toTab(app, "who");
  await pressed(rowOf(app, name).locator("[data-action=pick]"));
  await listOf(app, side).locator("[data-action=here]").click();
  await expect(listOf(app, side).locator(".sots-chase-who").filter({ has: app.page().locator("b", { hasText: new RegExp(`^\\s*${name}\\s*$`, "u") }) })).toHaveCount(1);
}

/** Picks someone up and puts them on another, whom others may join. */
export async function putOn(/** @type {Locator} */ app, /** @type {string} */ name, /** @type {string} */ onto) {
  await pressed(rowOf(app, name).locator("[data-action=pick]"));
  await rowOf(app, onto).locator("[data-action=pick]").click();
  await expect(rowOf(app, name).locator("[data-action=pick]")).toHaveAttribute("aria-pressed", "false");
}

/** Lights a mark of someone: others may join them, or go aboard; they bolt, have to be defeated, or test next. */
export const light = async (/** @type {Locator} */ app, /** @type {string} */ name, /** @type {"link"|"sail"|"bolt"|"skull"|"up"} */ mark = "link") => {
  const id = await rowOf(app, name).getAttribute("data-row");
  await pressed(app.locator(`[data-action=mark][data-mark=${mark}][data-id="${id}"]`));
};

/** Types a number a rule says, or picks what it names. */
export async function say(/** @type {Locator} */ app, /** @type {string} */ field, /** @type {string|number} */ value) {
  const at = app.locator(`[name="${field}"]`);
  if (await at.evaluate((el) => el.localName === "select")) await at.selectOption(String(value));
  else {
    await at.fill(String(value));
    await at.press("Tab");
  }
  await expect(app.locator(`[name="${field}"]`)).toHaveValue(String(value));
}

/**
 * Puts a rule in a box, with what it says.
 * @param {Locator} app
 * @param {string} rule
 * @param {"all"|"a"|"b"} zone
 * @param {Record<string, string|number>} [says]
 */
export async function rule(app, rule, zone, says = {}) {
  await toTab(app, "rules");
  await pressed(app.locator(`.sots-chase-chip[data-rule=${rule}]`));
  await app.locator(`[data-zone=${zone}] [data-action=here]`).click();
  await expect(app.locator(`[data-rule=${rule}][data-on=${zone}]`)).toBeVisible();
  for (const [field, value] of Object.entries(says)) await say(app, `${zone}.${rule}.${field}`, value);
}

/** Starts it, and waits for the first turn. */
export async function begin(/** @type {Locator} */ app) {
  await app.locator("[data-action=begin]").click();
  await expect(app.locator(".sots-pursuit-turn")).toBeVisible();
}

/** Puts one that is over away, or ends it first. */
export async function away(/** @type {Locator} */ app) {
  if (await app.locator("[data-action=end]").count()) await app.locator("[data-action=end]").click();
  await app.locator("[data-action=putAway]").click();
  await expect(app).toHaveCount(0);
}

/**
 * Whoever is up rolls from this Difficulty, on the GM's seat or their own.
 * @param {Page} gm
 * @param {string} name who that has to be
 * @param {number} from
 * @param {Page} [seat]
 */
export async function goes(gm, name, from, seat = gm) {
  const now = await kept(gm);
  expect(now.rows.find((/** @type {any} */ r) => r.id === now.up)?.name).toBe(name);
  const start = gm.locator("#sots-extras-chase .sots-pursuit-turn [name=difficulty]");
  await start.fill(String(from));
  await start.press("Tab");
  await expect.poll(async () => (await kept(gm)).rows.find((/** @type {any} */ r) => r.id === now.up).difficulty).toBe(from);
  await expect(seat.locator("#sots-extras-chase .sots-pursuit-turn .is-meet b")).toHaveText(/\d/u);
  await seat.locator("#sots-extras-chase .sots-odds [data-action=roll]").click();
  await expect.poll(async () => {
    const then = await kept(gm);
    return then.up !== now.up || then.round !== now.round || Boolean(then.ask) || Boolean(then.over);
  }).toBe(true);
}

/** A beat's chase in short: each rule with its box and what it says, and who stands where, by the end of the import's id. */
export function chaseSays(/** @type {any} */ { rules, people }) {
  const short = (/** @type {string} */ id) => id.split(".").at(-1);
  const whoIs = (/** @type {string} */ id) => short(people.find((/** @type {any} */ p) => p.id === id)?.from ?? "nobody");
  return {
    rules: rules.map((/** @type {any} */ x) => [x.rule, x.on, x.key, x.n, x.tests, x.times, x.of === "act" ? "act" : ""].filter((v) => v !== null && v !== "").join(" ")),
    people: people.map((/** @type {any} */ p) => [short(p.from), p.side, [p.ride && `with ${whoIs(p.ride)}`, p.aboard && `aboard ${whoIs(p.aboard)}`, p.skull && "skull", p.bolt && "bolt"].filter(Boolean).join(" ")]),
  };
}
