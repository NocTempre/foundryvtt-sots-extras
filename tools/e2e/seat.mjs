/**
 * The machine's values and one seat of a world. Nothing in the repo names a
 * server; the values come from the environment:
 *
 *   CAPTURE_ORIGIN        the test server, such as http://localhost:30000
 *                         several, with commas between, share the tests out,
 *                         one worker to each; the names below may then be as
 *                         many, in the same order, or one for all
 *   SEAT_GM, SEAT_PLAYER  the user names of the Gamemaster's seat and a player's
 *   CAPTURE_BROWSER       a browser executable, in place of the machine's Edge
 *   E2E_SHOTS             set to take the user guide's pictures (guide.mjs), at twice the pixels
 *
 * A run that cannot judge the surface (no world running, no such user) stops
 * with a message that opens `BLOCKED: `, which tells it from a failure.
 */
import { quiet, seated } from "./quiet.mjs";
import { watchWork } from "./smoke/work.mjs";
import { madeEffects } from "./made-effects.mjs";
import { isFontLine } from "./smoke/known.mjs";
import { wholeRules } from "./whole-rules.mjs";

/** How long a world may take to load. */
const LOAD_MS = 180_000;
/** A page is settled once no window has opened or closed for this long. */
const SETTLE_MS = 2500;

/**
 * @param {string} reason
 * @returns {never}
 */
export function blocked(reason) {
  throw new Error(`BLOCKED: ${reason}`);
}

/** This worker's part of a value that may be a list, one for each server. */
export const ownOf = (/** @type {string} */ name) => {
  const all = (process.env[name] ?? "").split(",").map((v) => v.trim());
  return all[Number(process.env.TEST_PARALLEL_INDEX ?? 0) % all.length] ?? "";
};

/** The server and seat names, read from the environment. */
export function machine() {
  const origin = ownOf("CAPTURE_ORIGIN");
  if (!origin) blocked("CAPTURE_ORIGIN is not set");
  return { origin: origin.replace(/\/$/u, ""), gm: ownOf("SEAT_GM") || "Gamemaster", player: ownOf("SEAT_PLAYER") || "Player" };
}

/** What a test writes down or says, without the server's address: logs and reports are passed on. */
export function unnamed(/** @type {string} */ text) {
  const { origin } = machine();
  const { host, hostname } = new URL(origin);
  return [origin, host, hostname].reduce((said, name) => said.replaceAll(new RegExp(name.replaceAll(/[.[\]]/gu, String.raw`\$&`), "giu"), name === origin ? "" : "the server"), text);
}

/**
 * Join the world as `user` and return the seat once its page has settled:
 * `{ name, page, problems, fonts, begin, close }`. `problems` collects every page error and
 * every console error or warning from before the page's first script; `fonts` what
 * Foundry says of its own fonts once this test detached a window (smoke/known.mjs).
 * `begin` starts a test: no window was detached in it yet.
 * @param {import("@playwright/test").Browser} browser
 * @param {{name: string, user: string}} seat
 */
export async function openSeat(browser, { name, user }) {
  const { origin } = machine();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.E2E_SHOTS ? 2 : 1, serviceWorkers: "block" });
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  const fonts = [];
  let hasDetached = false;
  const begin = () => {
    hasDetached = false;
    fonts.length = 0;
  };
  const close = () => context.close();
  try {
    await context.addInitScript(wholeRules, madeEffects());
    const page = await context.newPage();
    page.on("pageerror", (e) => {
      // with where it came from: one that comes and goes is seldom seen twice
      problems.push(unnamed(`pageerror: ${e.message}\n${e.stack ?? "no stack"}`));
      console.error("PAGEERROR", name, unnamed(e.stack ?? ""));
    });
    page.on("popup", (other) => {
      const look = () => {
        if (/\/detached\/index\.html(?:[?#]|$)/u.test(other.url())) hasDetached = true;
      };
      look();
      other.on("framenavigated", look);
    });
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") {
        const line = unnamed(`${m.type()}: ${m.text()}${m.text().startsWith("Failed to load resource") ? ` ${m.location().url}` : ""}`);
        (hasDetached && isFontLine(line) ? fonts : problems).push(line);
      }
      if (process.env.SOTS_SEAT_LOG) console.error("CONSOLE", name, m.type(), unnamed(m.text()).slice(0, 200));
    });
    await page.goto(`${origin}/join`);
    // A new world starts Foundry's welcome tours, whose overlay takes every click: mark them done first.
    await page.evaluate(async (tours) => {
      localStorage.setItem("core.tourProgress", JSON.stringify({ core: Object.fromEntries(await Promise.all(Object.entries(tours).map(async ([id, file]) => [id, (await (await fetch(`tours/${file}.json`)).json()).steps.length]))) }));
    }, { welcome: "welcome", uiOverview: "ui-overview", sidebar: "sidebar", canvasControls: "canvas-controls" });
    const form = page.locator("select[name=userId]");
    await form.locator("option[value]:not([value=''])").first().waitFor({ state: "attached", timeout: 30_000 })
      .catch(() => blocked("the join form lists no user: is a world running"));
    const id = await page.evaluate((want) => [...(game.users ?? [])].find((u) => u.name === want)?.id ?? null, user);
    if (!id) blocked(`the world has no user ${user} for the ${name} seat`);
    if (await form.locator(`option[value="${id}"]`).isDisabled()) blocked(`${user} is already in the world`);
    await form.selectOption(id);
    await page.locator("button[name=join]").click();
    await page.waitForURL("**/game", { timeout: 30_000 }).catch(() => blocked(`the world refused the ${name} seat's join`));
    await page.waitForFunction(() => "game" in globalThis && game.ready && ((typeof canvas !== "undefined" && canvas.ready) || !game.scenes.viewed), null, { timeout: LOAD_MS })
      .catch(() => blocked(`the ${name} seat's world did not load`));
    await page.waitForFunction((ms) => {
      const count = foundry.applications.instances.size;
      const g = /** @type {any} */ (globalThis);
      if (g.__sotsWindows?.count !== count) g.__sotsWindows = { count, at: performance.now() };
      return performance.now() - g.__sotsWindows.at > ms;
    }, SETTLE_MS, { polling: 250, timeout: 30_000 });
    await context.exposeBinding("__sotsQuiet", quiet);
    await page.evaluate(watchWork);
    seated.add(page);
    page.once("close", () => seated.delete(page));
    return { name, page, problems, fonts, begin, close };
  } catch (error) {
    await close();
    throw error;
  }
}
