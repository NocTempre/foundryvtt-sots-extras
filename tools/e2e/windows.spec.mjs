/**
 * Every window's frame, held to the style guide: the colour of what it is
 * about, a title that can be read on it, close at the end of the title bar, a
 * corner to size it by, and every page of it whole, with no scroll bar, at the
 * size it opens at and at its smallest: only a list with no natural end, which
 * its template marks, scrolls.
 * Foundry's journal is held to it too.
 * Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, penOn, test } from "./fixtures.mjs";
import { notWhole } from "./whole.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/windows";
const NAME = "sots-extras windows check";
const JOURNAL = `${NAME} journal`;
/** Foundry's smallest screen, and the smallest target. */
const SCREEN = { width: 1366, height: 768 };
const TARGET = 24;

/** The windows that are not laid out here: Foundry's journal has its own pages. */
const FOUNDRYS = ["journal"];

/** @typedef {{hero: string, foe: string}} Ids */
/** What opens each window, in the GM's page, and the colour its frame takes: a name in styles/values.css. */
const WINDOWS = /** @type {Record<string, {subject: string, open: (ids: Ids) => unknown}>} */ ({
  hero: { subject: "frame-hero", open: ({ hero }) => /** @type {any} */ (game).actors.get(hero).sheet.render({ force: true }) },
  foe: { subject: "frame-foe", open: ({ foe }) => /** @type {any} */ (game).actors.get(foe).sheet.render({ force: true }) },
  notes: { subject: "frame-foe", open: ({ foe }) => /** @type {any} */ (game).actors.get(foe).sheet.open("notes") },
  party: { subject: "frame-hero", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/party-sheet.mjs"))).openParty() },
  clue: { subject: "c-bar", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check clue").sheet.render({ force: true }) },
  item: { subject: "c-bar", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check attack").sheet.render({ force: true }) },
  origin: { subject: "frame-ancestry", open: () => /** @type {any} */ (game).items.getName("sots-extras windows check owlfolk").sheet.render({ force: true }) },
  importer: { subject: "c-bar", open: async () => {
    const { ImporterApp } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/importer.mjs"));
    await new ImporterApp().render({ force: true });
  } },
  manager: { subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/dashboard/clue-manager.mjs"))).openClueManager(1) },
  picture: { subject: "c-bar", open: async ({ hero }) => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/art-picker.mjs"));
    void it.pickPortrait(/** @type {any} */ (game).actors.get(hero));
  } },
  journal: { subject: "c-bar", open: () => /** @type {any} */ (game).journal.getName("sots-extras windows check journal").sheet.render({ force: true }) },
  rules: { subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.rules");
    return new Window().render({ force: true });
  } },
  fonts: { subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.fonts");
    return new Window().render({ force: true });
  } },
  style: { subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
    return new Window().render({ force: true });
  } },
  icons: { subject: "c-bar", open: async () => {
    const [{ pickIcon }, { styleOf }] = await Promise.all(["icon-picker", "style"].map((file) => import(`/modules/sots-extras/scripts/style/${file}.mjs`)));
    void pickIcon({ key: "health", name: "Health", color: "#8f1d1d", style: styleOf(), current: "hearts", twin: () => "", use: String });
  } },
  options: { subject: "c-bar", open: () => {
    const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.options");
    return new Window().render({ force: true });
  } },
  table: { subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/references.mjs"))).openTable("difficulty") },
  chase: { subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"))).openPursuit() },
  test: { subject: "group", open: async ({ hero }) => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/rolls.mjs"));
    void it.rollTest(/** @type {any} */ (game).actors.get(hero).items.getName("Athletics"), { board: true });
  } },
  attack: { subject: "frame-health", open: async ({ hero }) => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/sheet/rolls.mjs"));
    void it.rollTest(/** @type {any} */ (game).actors.get(hero).items.getName("Warfare"), { board: true });
  } },
  hazards: { subject: "frame-health", open: async () => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/hazards.mjs"));
    void it.openHazards();
  } },
  ask: { subject: "group", open: async () => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/ask-test.mjs"));
    void it.openAskTest(4);
  } },
  contest: { subject: "c-bar", open: async () => (await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/chase-app.mjs"))).openPursuit(null, "contest") },
  shares: { subject: "c-bar", open: async () => {
    const it = await import(/** @type {string} */ ("/modules/sots-extras/scripts/rules/grants.mjs"));
    void it.openShares();
  } },
});

/**
 * What a window's frame shows.
 * @param {Element} el
 */
function frameOf(el) {
  const head = /** @type {HTMLElement} */ (el.querySelector(":scope > .window-header"));
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  /** A colour as the screen shows it, and how bright it is. */
  const seen = (/** @type {string} */ color) => {
    if (!canvas) return [];
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (/** @type {string} */ color) => {
    const [r = 0, g = 0, b = 0] = seen(color).map((v) => (v / 255 <= 0.040_45 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const { backgroundColor, borderBottomColor, color } = getComputedStyle(head);
  // what is no object has its colour in the line under its name
  const loose = el.matches(".sots-loose");
  const [x, y] = [light(color), light(backgroundColor)];
  const probe = document.createElement("i");
  el.append(probe);
  const asked = (/** @type {string} */ name) => {
    probe.style.color = `var(--sots-extras-${name})`;
    return seen(getComputedStyle(probe).color);
  };
  const bar = seen(loose ? borderBottomColor : backgroundColor);
  const near = (/** @type {string} */ name) => asked(name).every((v, i) => Math.abs(v - (bar[i] ?? 0)) <= 2);
  const takes = ["frame-hero", "frame-foe", "frame-ancestry", "c-bar", "frame-health"].filter((name) => near(name));
  const own = getComputedStyle(el).getPropertyValue("--sots-extras-frame-own") !== "" && near("frame-own") ? ["group"] : [];
  probe.remove();
  const box = el.getBoundingClientRect();
  const buttons = [...head.querySelectorAll("button")].map((b) => ({ action: b.dataset.action, box: b.getBoundingClientRect() })).filter((b) => b.box.width > 0).toSorted((a, b) => a.box.x - b.box.x);
  const grip = el.querySelector(":scope > .window-resize-handle")?.getBoundingClientRect();
  return {
    takes: [...takes, ...own],
    contrast: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05),
    last: buttons.at(-1)?.action,
    small: buttons.filter((b) => Math.min(b.box.width, b.box.height) < 24).map((b) => b.action),
    most: box.width <= 1180 && box.height <= Math.ceil(innerHeight * 0.92),
    grip: grip ? Math.min(grip.width, grip.height) : 0,
    loose,
    line: Number.parseFloat(getComputedStyle(el).borderTopWidth),
    fits: box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth,
    repeated: el.querySelectorAll(":scope > .window-content .sots-board-head").length,
    cutOff: [...el.querySelectorAll(":scope > .window-content .form-footer button, .sots-style-foot button")].filter((b) => b.getBoundingClientRect().bottom > box.bottom).map((b) => b.textContent.trim()),
  };
}

/**
 * The fields that are dark in a window whose page is light, as Foundry's dark
 * interface makes them, and those under the corner that sizes the window.
 * @param {Element} el
 */
function strayFields(el) {
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const content = /** @type {HTMLElement} */ (el.querySelector(":scope > .window-content"));
  const probe = document.createElement("i");
  probe.style.color = "var(--sots-extras-ink)";
  content.append(probe);
  const ink = getComputedStyle(probe).color;
  probe.remove();
  // a result stands in ink on purpose
  const dark = (/** @type {Element} */ at) => {
    if (!canvas || getComputedStyle(at).backgroundColor === ink) return false;
    canvas.fillStyle = "white";
    canvas.fillRect(0, 0, 1, 1);
    canvas.fillStyle = getComputedStyle(at).backgroundColor;
    canvas.fillRect(0, 0, 1, 1);
    return Math.max(...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)) < 110;
  };
  const corner = el.querySelector(":scope > .window-resize-handle")?.getBoundingClientRect();
  const under = (/** @type {DOMRect} */ b) => Boolean(corner && b.right > corner.left + 1 && b.bottom > corner.top + 1 && b.top < corner.bottom);
  /** Whether any of it shows: not a field for the keyboard alone, nor one scrolled away. */
  const shows = (/** @type {Element} */ at) => {
    const { width, height, top } = at.getBoundingClientRect();
    if (Math.min(width, height) < 2 || !at.checkVisibility()) return false;
    for (let up = at.parentElement; up && up !== el; up = up.parentElement) if (getComputedStyle(up).overflowY !== "visible" && top >= up.getBoundingClientRect().bottom) return false;
    return true;
  };
  if (dark(content)) return [];
  return [...content.querySelectorAll("input:not([type=checkbox], [type=radio], [type=range], [type=color]), select, textarea, button[type=submit]")]
    .filter((at) => shows(at) && ((!at.matches("button") && dark(at)) || under(at.getBoundingClientRect())))
    .map((at) => `${at.tagName.toLowerCase()} ${at.getAttribute("name") ?? at.className}`);
}

/**
 * The words and icons in a window that are hard to read on what is behind them.
 * @param {Element} el
 */
function hardToRead(el) {
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const light = (/** @type {string[]} */ layers) => {
    if (!canvas) return 0;
    for (const color of layers) {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    }
    const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.040_45 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** @type {string[]} */
  const out = [];
  for (const at of /** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll("*"))) {
    const icon = at.matches("i[class*=fa-], .icon, .inline-control");
    const says = at instanceof HTMLInputElement ? at.value : [...at.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent?.trim()).join("");
    if ((!icon && !says) || !at.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || at.matches(":disabled, :disabled *, input[type=color]")) continue;
    const { color, fontSize } = getComputedStyle(at);
    const behind = ["white"];
    for (let up = /** @type {Element|null} */ (at); up; up = up === el ? null : up.parentElement) behind.splice(1, 0, getComputedStyle(up).backgroundColor);
    const [x, y] = [light([...behind, color]), light(behind)];
    const reads = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    // the game's name in the Style window's preview is its wordmark, in the book's own colour: seen, as an icon is
    if (reads < (icon || at.matches(".sots-style-title") || Number.parseFloat(fontSize) >= 24 ? 3 : 4.5)) out.push(`${at.tagName.toLowerCase()}.${at.className} "${says.slice(0, 20)}" ${reads.toFixed(1)}`);
  }
  return [...new Set(out)];
}

/**
 * The lists in a window whose lines are hard to read once open, in Foundry's
 * dark interface and its light one, in our style and in Foundry default. An
 * open list is the browser's own and no picture shows it, so its colours are
 * told: a line's ground, or where it has none the field's over the browser's.
 * @param {Element} el
 */
async function listsHardToRead(el) {
  const { FOUNDRY, START, styleVars, wholeStyle } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/style/style-math.mjs"));
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const light = (/** @type {string[]} */ layers) => {
    if (!canvas) return 0;
    for (const color of layers) {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    }
    const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.040_45 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const page = document.documentElement;
  const [had, classes] = [page.style.cssText, el.className];
  /** @type {string[]} */
  const out = [];
  for (const [look, style] of Object.entries({ ours: START, plain: wholeStyle(FOUNDRY) })) {
    for (const [name, value] of Object.entries(styleVars(style))) page.style.setProperty(name, String(value));
    for (const theme of ["theme-dark", "theme-light"]) {
      el.classList.remove("theme-dark", "theme-light");
      el.classList.add("themed", theme);
      for (const line of el.querySelectorAll("select :is(option, optgroup):not(:disabled)")) {
        const list = /** @type {HTMLSelectElement} */ (line.closest("select"));
        const { backgroundColor, colorScheme } = getComputedStyle(list);
        const own = getComputedStyle(line);
        const behind = [colorScheme.includes("dark") ? "#3b3b3b" : "white", backgroundColor, own.backgroundColor];
        const [x, y] = [light([...behind, own.color]), light(behind)];
        if ((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) < 4.5) out.push(`${list.name || list.className}: ${look}, ${theme}`);
      }
    }
  }
  page.style.cssText = had;
  el.className = classes;
  return [...new Set(out)];
}

/**
 * The controls in a window that are easy to miss: smaller than the least a
 * target may be, and so close to another that a press meant for one lands on
 * its neighbour. A link in running text is as tall as its line, and a circle
 * of a track or a rating has the same number to type once the sheet is edited.
 * @param {Element} el
 */
function easyToMiss(el) {
  const seen = [...el.querySelectorAll(":scope > .window-content :is(button, input, select, textarea, summary, a[data-action])")]
    .filter((at) => at.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !at.matches(":disabled, p a, .sots-pip, .sots-tpip"))
    .map((at) => ({ at, box: at.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.height > 0);
  /** How far a point is from a box. */
  const off = (/** @type {number} */ x, /** @type {number} */ y, /** @type {DOMRect} */ b) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
  const near = (/** @type {{at: Element, box: DOMRect}} */ one, /** @type {{at: Element, box: DOMRect}} */ other) => other.at !== one.at && !other.at.contains(one.at) && !one.at.contains(other.at) && off(one.box.x + one.box.width / 2, one.box.y + one.box.height / 2, other.box) < 12;
  const small = seen.filter(({ box }) => Math.min(box.width, box.height) < 23.5);
  return [...new Set(small.filter((one) => seen.some((other) => near(one, other))).map(({ at, box }) => `${at.tagName.toLowerCase()}.${at.className} ${Math.round(box.width)}x${Math.round(box.height)}`))];
}

/** The pages of a window, by the tabs that turn to them: none for a window of one page. */
const pagesOf = (/** @type {Element} */ el) => {
  const tabs = [...el.querySelectorAll(".sots-tabs a")];
  const inner = (/** @type {Element} */ a) => tabs.filter((b) => b.getAttribute("data-group") === a.getAttribute("data-tab"));
  const at = (/** @type {Element} */ a) => `.sots-tabs [data-group="${a.getAttribute("data-group")}"][data-tab="${a.getAttribute("data-tab")}"]`;
  return tabs.filter((a) => a.getAttribute("data-group") === "primary" && !a.matches("[aria-disabled=true]")).flatMap((a) => (inner(a).length > 0 ? inner(a).map((b) => [at(a), at(b)]) : [[at(a)]]));
};

/**
 * Turns to every page of an open window, and checks that each stands whole there.
 * @param {import("@playwright/test").Locator} win
 * @param {string} when
 */
async function checkPages(win, when) {
  const pages = await win.evaluate(pagesOf);
  for (const turns of pages.length > 0 ? pages : [[]]) {
    for (const tab of turns) {
      const link = win.locator(tab).first();
      await link.click();
      await expect(link).toHaveClass(/active/u);
    }
    await expect.soft.poll(() => win.evaluate(notWhole), { message: `${when}, page ${turns.at(-1) ?? "one"}: it stands whole`, timeout: 3000 }).toEqual([]);
    expect.soft(await win.evaluate(strayFields), `${when}, page ${turns.at(-1) ?? "one"}: its fields are light and clear of the corner`).toEqual([]);
  }
}

test("every window wears the one frame, in the colour of what it is about", { tag: ["@antagonist.whole-pages.8"] }, async ({ gm, player }) => {
  test.setTimeout(600_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  await gm.setViewportSize(SCREEN);
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Athletics: 5, Charm: 2 } },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  const actors = { hero: ids.actors.hero, foe: ids.actors.foe };
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { chaseTest: 4, airTest: 4, airHeld: 3, airDazed: 2, tables: { difficulty: [{ n: 3, name: "Mild" }, { n: 4, name: "Fair" }] } }));
    await gm.evaluate(async (name) => {
      const said = Array.from({ length: 30 }, () => "words of an example").join(" ");
      const its = name.replace(/ journal$/u, "");
      await /** @type {any} */ (foundry).documents.Item.createDocuments([{ name: `${its} clue`, type: "sots-extras.clue" }, { name: `${its} attack`, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare" } }, { name: `${its} owlfolk`, type: "sots-extras.origin", system: { kind: "ancestry", abilities: ["vigilance", "skulduggery"], stands: ["Ears that turn", ""], forbidden: ["servility"] } }]);
      await /** @type {any} */ (foundry).documents.JournalEntry.createDocuments([{ name, categories: [{ name: "Places" }], pages: ["Harbour", "Market"].map((page) => ({ name: `Example ${page}`, type: "text", text: { content: `<p>${said}</p><h2>Example heading</h2><table><thead><tr><th>Who</th><th>Rank</th></tr></thead><tbody><tr><td>Porter</td><td>2</td></tr><tr><td>Clerk</td><td>3</td></tr></tbody></table>` } })) }]);
    }, JOURNAL);
    for (const [name, { subject, open }] of Object.entries(WINDOWS)) {
      await test.step(name, async () => {
        const before = await gm.evaluate(() => [.../** @type {any} */ (foundry).applications.instances.keys()]);
        await gm.evaluate(open, actors);
        const fresh = () => gm.evaluate((had) => [.../** @type {any} */ (foundry).applications.instances.keys()].find((k) => !had.includes(k) && document.getElementById(k)?.querySelector(":scope > .window-header")), before);
        await expect.poll(fresh).toBeTruthy();
        const id = String(await fresh());
        const win = gm.locator(`[id="${id}"]`);
        // with all it has to change on it
        if (["clue", "item", "origin", "journal"].includes(name)) await penOn(win);
        // the bar's buttons fall into place just after it opens
        await expect.poll(async () => {
          const { fits, last } = await win.evaluate(frameOf);
          return [fits, last];
        }, "it opens inside the screen, close at the end of its bar").toEqual([true, "close"]);
        const frame = await win.evaluate(frameOf);
        // a button that has just turned its colour is still on its way there
        await win.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
        await win.screenshot({ path: `${SHOTS}/${name}.png` });
        await expect.soft.poll(() => win.evaluate(hardToRead), `${name}: every word and icon can be read`).toEqual([]);
        expect.soft(await win.evaluate(listsHardToRead), `${name}: every line of an open list can be read`).toEqual([]);
        expect.soft(await win.evaluate(easyToMiss), `${name}: every control is big enough, or stands clear of the next`).toEqual([]);
        expect.soft(await win.evaluate(strayFields), `${name}: its fields are light and clear of the corner`).toEqual([]);
        expect.soft(frame.takes, `${name}: its colour`).toContain(subject);
        expect.soft(frame.contrast, `${name}: the title can be read`).toBeGreaterThanOrEqual(4.5);
        expect.soft([frame.last, frame.small, frame.repeated], `${name}: close is last, every button is big enough, and the head is in the bar alone`).toEqual(["close", [], 0]);
        expect.soft(frame.most, `${name}: it opens no larger than the most a window may`).toBe(true);
        if (frame.loose) expect.soft([frame.grip, frame.line, await win.locator(".window-header button:visible").count()], `${name}: no corner, no line round it, and only the x`).toEqual([0, 0, 1]);
        else expect.soft(frame.grip, `${name}: the corner that sizes it`).toBeGreaterThanOrEqual(TARGET);
        if (!FOUNDRYS.includes(name)) {
          await checkPages(win, `${name} as it opens`);
          // as small as a user can drag it: the frame holds it at its least, page by page
          await gm.evaluate((k) => /** @type {any} */ (foundry).applications.instances.get(k).setPosition({ width: 1, height: 1 }), id);
          await checkPages(win, `${name} at its smallest`);
          await win.screenshot({ path: `${SHOTS}/${name}-small.png` });
        }
        expect.soft((await win.evaluate(frameOf)).cutOff, `${name}: its buttons stay in reach`).toEqual([]);
        await gm.evaluate((k) => /** @type {any} */ (foundry).applications.instances.get(k)?.close({ animate: false }), id);
      });
    }
  } finally {
    await gm.evaluate(async (name) => {
      for (const entry of /** @type {any} */ (game).journal.filter((/** @type {any} */ x) => x.name === name)) await entry.delete();
      for (const item of /** @type {any} */ (game).items.filter((/** @type {any} */ x) => x.name.startsWith(name.replace(/ journal$/u, "")))) await item.delete();
    }, JOURNAL);
    await strikeFight(gm, player, ids);
  }
});
