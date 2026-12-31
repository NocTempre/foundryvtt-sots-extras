/**
 * A guide walked as it is written: walkGuide reads a section's numbered steps
 * (guide-steps.mjs) and does each on a seat's page, so a step the module no
 * longer answers fails under its own number and the guide is rewritten.
 * With E2E_SHOTS set, each picture is saved over the guide's own; any other
 * run leaves it in aia-tmp/guide-shots. Ported from acks-extras.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { dragCoin } from "./fight-stage.mjs";
import { stepsOf } from "./guide-steps.mjs";
import { namesIn } from "../lint-names.mjs";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("./guide-steps.mjs").Act} Act */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** A control's whole text, with the count a tab may carry after it and anything where the guide says …. */
const exactly = (/** @type {string} */ text) => new RegExp(String.raw`^\s*${text.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`).replaceAll("…", ".+").replaceAll("'", String.raw`\x27`)}(?:\s*[([]\d+[)\]])?\s*$`, "u");

/** Where a step's words are looked for, never in a window on its way out: the open dialog, else the window in front, else the Adventure board, else the title scene's questions, else a fight's range maps, else the list the row of cards adds from, else the Stage Manager's open drawer, else the sidebar. */
async function front(/** @type {Page} */ page) {
  const dialog = page.locator("dialog[open]:not(.minimizing)").last();
  if (await dialog.count()) return dialog;
  const windows = await page.locator(".application:not(.minimizing):has(> .window-header)").evaluateAll((all) => all.map((el) => ({ id: el.id, z: Number(getComputedStyle(el).zIndex) })));
  // of two as high as each other, the later one is drawn on top
  const top = windows.toSorted((a, b) => a.z - b.z).at(-1);
  if (top) return page.locator(`[id="${top.id}"]`);
  const board = page.locator(".sots-board").filter({ visible: true });
  if (await board.count()) return board;
  const questions = page.locator(".sots-screen-opening").filter({ visible: true });
  if (await questions.count()) return questions;
  const fight = page.locator("#sots-extras-carousel.is-large:has(.sots-range-maps)");
  if (await fight.count()) return fight;
  const adding = page.locator(".sots-screen-add-list");
  if (await adding.count()) return adding;
  const drawer = page.locator(".sots-dashboard [data-pane]:not(.is-folded)").filter({ visible: true }).first();
  return await drawer.count() ? drawer : page.locator("#sidebar");
}

/** What a drag from the sidebar ends on: a window the step before opened may still be on its way, and the dialog it was made in on its way out. */
async function onto(/** @type {Page} */ page) {
  const at = async () => (await front(page)).evaluate((el) => (el.localName === "dialog" ? "dialog" : el.id), undefined, { timeout: 1000 }).catch(() => "gone");
  await expect.poll(at, { message: "a window to drag onto" }).not.toMatch(/^(?:sidebar|dialog|gone)$/u);
  return front(page);
}

/** The control that shows `text`, alone or as a line of its own, or is named so where it shows a picture alone; or the coin of that name on a range map. */
const control = (/** @type {Locator} */ where, /** @type {string} */ text) =>
  where.locator("button, summary, a, [role=tab], [data-action]").filter({ hasText: exactly(text) }).or(where.locator("button, summary").filter({ has: where.page().locator("*").filter({ hasText: exactly(text) }) })).or(where.locator(["aria-label", "data-tooltip"].map((name) => `[${name}=${JSON.stringify(text)}]`).join(", "))).or(where.locator("[data-map-coin]").filter({ has: where.page().locator(".sots-carousel-name").filter({ hasText: exactly(text) }) }));

/** The field under the label `text`, or named so where a table's head is all that shows. */
const field = (/** @type {Locator} */ where, /** @type {string} */ text) =>
  where.locator("label").filter({ hasText: exactly(text) }).or(where.locator("label:has(input:not([type=radio], [type=checkbox]), select, textarea)").filter({ hasText: text })).filter({ visible: true }).first()
    .locator("xpath=(descendant::*|following::*)[self::input or self::select or self::textarea][1]")
    .or(where.locator("input, select, textarea").and(where.locator(`[aria-label=${JSON.stringify(text)}]`)));

/** The innermost part of a window that shows `text` and holds the control asked for. */
const row = (/** @type {Locator} */ where, /** @type {string} */ text, /** @type {Locator} */ holds) => where.locator("*").filter({ hasText: text }).filter({ has: holds }).last();

/** The scene controls' button named `text`, a group's or a tool's. */
const rail = (/** @type {Page} */ page, /** @type {string} */ part, /** @type {string} */ text) => page.locator(`#scene-controls-${part} button[aria-label=${JSON.stringify(text)}]`);

/** A scene on Foundry's scene bar, by the name this seat reads there. */
const onBar = (/** @type {Page} */ page, /** @type {string} */ name) => page.locator("#scene-navigation .scene").filter({ hasText: name });

/** The row of cards of whoever is in the scene. */
const castBar = (/** @type {Page} */ page) => page.locator(".sots-dashboard .sots-screen-foot");

/** The newest card in the chat tab. */
const lastCard = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message").last();

/** @type {Record<string, [(where: Locator, act: Act, page: Page) => Locator, (at: Locator, act: Act, pdf: string) => Promise<unknown>]>} for each form of step, what it is done to and the doing */
const ACTS = {
  sidebar: [(_where, { what }, page) => page.locator(`#sidebar-tabs [data-tab][aria-label=${JSON.stringify(what)}]`), (at) => at.click()],
  controls: [(_where, { what }, page) => rail(page, "layers", what), (at) => at.click()],
  tool: [(_where, { what }, page) => rail(page, "tools", what), (at) => at.click()],
  toolEdit: [(_where, { what }, page) => rail(page, "tools", what), (at) => at.click({ button: "right" })],
  tab: [(where, { what }) => where.locator('[data-action="tab"], [role="tab"]').filter({ hasText: exactly(what) }), (at) => at.click()],
  press: [(where, { what }) => control(where, what), (at) => at.click()],
  cast: [(_where, { what }, page) => control(castBar(page), what), (at) => at.click()],
  card: [(_where, { what }, page) => lastCard(page).locator("button, summary").filter({ hasText: what.includes("…") ? exactly(what) : what }), (at) => at.click()],
  right: [(where, { what }) => control(where, what), (at) => at.click({ button: "right" })],
  bar: [(_where, { what }, page) => onBar(page, what), (at) => at.click()],
  barMenu: [(_where, { what }, page) => onBar(page, what), (at) => at.click({ button: "right" })],
  menu: [(_where, { what }, page) => page.locator("#context-menu .context-item").filter({ hasText: exactly(what) }), (at) => at.click()],
  pick: [(where, act) => field(where, act.where), (at, { what }) => at.selectOption({ label: what })],
  type: [(where, act) => field(where, act.where), async (at, { what }) => {
    await at.fill(what);
    await at.blur();
  }],
  slide: [(where, act) => field(where, act.where), (at, { what }) => at.fill(what)],
  choose: [(where, act) => field(where, act.where).or(control(where, act.where)), async (at, _act, pdf) => {
    if (await at.evaluate((el) => el instanceof HTMLInputElement)) return at.setInputFiles(pdf);
    const asked = at.page().waitForEvent("filechooser");
    await at.click();
    return (await asked).setFiles(pdf);
  }],
  drag: [(_where, { what }, page) => page.locator("#sidebar .directory-item").filter({ hasText: exactly(what) }), async (at) => at.dragTo(await onto(at.page()))],
  coin: [
    (where, { what, on }) => where.locator(".sots-range-map").filter({ has: where.page().locator(".sots-range-me b").filter({ hasText: exactly(on) }) }).locator(`[data-map-coin][aria-label*=${JSON.stringify(what)}]`),
    (at, { where }) => {
      const map = at.locator("xpath=ancestor::section[1]");
      return dragCoin(at.page(), at, map.locator("[data-map-zone]").filter({ has: at.page().locator("h4").filter({ hasText: where }) }).or(map.locator(`[data-map-coin][aria-label*=${JSON.stringify(where)}]`)).first());
    },
  ],
  tick: [(where, { what }) => where.locator("label").filter({ hasText: what }).locator("input[type=checkbox], input[type=radio]"), (at) => at.check()],
  untick: [(where, { what }) => where.locator("label").filter({ hasText: what }).locator("input[type=checkbox]"), (at) => at.uncheck()],
  see: [(where, { what }) => where.getByText(what), (at) => expect(at).toBeVisible()],
};

/** Does one sentence. A window opens in its own time, so the front one is asked for until it holds what the sentence names. */
async function doAct(/** @type {Page} */ page, /** @type {Act} */ act, /** @type {number | undefined} */ wait, /** @type {string} */ pdf) {
  const [find, go] = ACTS[act.does];
  const here = async () => {
    const where = await front(page);
    return find(act.on && act.does !== "coin" ? row(where, act.on, find(page.locator(":scope"), act, page)) : where, act, page).filter({ visible: true }).first();
  };
  await expect.poll(async () => {
    const at = await here();
    return await at.isVisible() && await at.isEnabled();
  }, { message: "nothing in the window in front is named so", timeout: wait }).toBe(true);
  await go(await here(), act, pdf);
}

/** Where a picture in a window may come from: Foundry itself, the system and this module. Never the world, where an import puts the book's art. */
const OWN = /^\/(?:icons|ui|modules\/(?:sots-extras|game-icons-net)|systems\/investigator)\//u;

/**
 * Refuses a picture that would show anything of a book (docs/IP.md): an image
 * from the world's folder, or a printed name (tools/lint-names.mjs).
 * @param {Locator} where
 */
export async function holdsNoBook(where) {
  const { text, images } = await where.evaluate((root) => {
    const seen = [root, ...root.querySelectorAll("*")].filter((el) => el.checkVisibility());
    const styled = [document.body, ...seen].flatMap((el) => [null, "::before", "::after"].map((part) => getComputedStyle(el, part).backgroundImage));
    const drawn = seen.flatMap((el) => (el instanceof HTMLImageElement && el.currentSrc ? [el.currentSrc] : []));
    const typed = seen.flatMap((el) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? [el.value] : []));
    const urls = styled.flatMap((s) => [...s.matchAll(/url\("(?<url>[^"]+)"\)/gu)].map((m) => m[1]));
    // a closed list shows only what is chosen in it, but its text holds every choice
    const lists = /** @type {HTMLSelectElement[]} */ ([...root.querySelectorAll("select:not([multiple], [size])")]);
    const shown = lists.reduce((said, el) => said.replace(el.innerText, () => [...el.selectedOptions].map((o) => o.text).join()), /** @type {HTMLElement} */ (root).innerText);
    return { text: [shown, ...typed].join("\n"), images: [...drawn, ...urls].map((u) => new URL(u, location.href).pathname) };
  });
  expect(images.filter((i) => !OWN.test(i)), "images in the picture from outside Foundry, the system and the module").toEqual([]);
  const known = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "book-names.json"), "utf8"));
  const said = text.split("\n").flatMap((line) => namesIn(line, known));
  expect(said.length, "printed names of the books in the picture").toBe(0);
}

/**
 * A picture of the window in front, or of the card or row just pressed, every other window closed and the notices cleared.
 * @param {Page} page
 * @param {string} file
 * @param {Locator} [at] the card or row
 */
async function shot(page, file, at) {
  const where = at ?? (await front(page));
  await where.evaluate(async (el) => {
    const F = /** @type {any} */ (foundry);
    for (const app of [...F.applications.instances.values()]) {
      if (app.hasFrame && app.id !== el.id) await app.close({ animate: false });
    }
    /** @type {any} */ (globalThis).ui.notifications.clear();
    await document.fonts.ready;
  });
  await holdsNoBook(where);
  await page.mouse.move(5, 5);
  // a button drawn anew under the mouse leaves its tooltip standing
  await page.evaluate(() => /** @type {any} */ (game).tooltip.deactivate());
  await expect.poll(() => page.evaluate(() => {
    const tip = document.querySelector("#tooltip");
    return !tip?.checkVisibility() || getComputedStyle(tip).opacity === "0";
  })).toBe(true);
  // what the step typed saves, and the window is drawn anew: a picture begun before that is taken again
  await expect(() => where.screenshot({ path: file, animations: "disabled", timeout: 5000 })).toPass({ timeout: 20_000 });
}

/**
 * Does the steps under `#anchor` of docs/guides/<slug>.md, saving each picture a step carries.
 * @param {Page} page
 * @param {string} slug
 * @param {string} anchor
 * @param {{wait?: number, pdf?: string}} [opts] how long a step may take to be there to do, past the usual, and the PDF a step chooses, past the user's own Losing Face
 */
export async function walkGuide(page, slug, anchor, { wait, pdf = String(process.env.SOTS_PDF_LF) } = {}) {
  const guide = path.join(ROOT, "docs", "guides", `${slug}.md`);
  const steps = stepsOf(fs.readFileSync(guide, "utf8")).get(anchor) ?? [];
  expect(steps.length, `numbered steps under ${slug}.md#${anchor}`).toBeGreaterThan(0);
  for (const { n, acts, shots, unread } of steps) {
    const name = `REWRITE ${slug}.md#${anchor} step ${n}`;
    expect(unread, `${name}: sentences in no form of guide-steps.mjs`).toEqual([]);
    for (const act of acts) {
      await doAct(page, act, wait, pdf).catch((/** @type {unknown} */ error) => {
        throw new Error(`${name} (${act.does} ${act.what}): ${String(error)}`, { cause: error });
      });
    }
    for (const named of shots) await shot(page, process.env.E2E_SHOTS ? path.resolve(path.dirname(guide), named) : path.join(ROOT, "aia-tmp", "guide-shots", path.basename(named)), { card: lastCard, cast: castBar }[acts.at(-1)?.does ?? ""]?.(page));
  }
}
