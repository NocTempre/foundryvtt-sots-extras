/**
 * Presses every button of a window, with the left mouse button and the right,
 * and of every window, card and menu that comes up on the way, and keeps what
 * both seats' consoles said after each press.
 *
 * Buttons that differ only in which row they stand on, a document's id or a
 * number, are one button; the same one on another page, or in another state
 * (pressed, ticked), is another. A list to pick from is pressed too: its last
 * choice is picked. A button that went away is reached again by the presses
 * that first showed it, in a world put back as it was, with the dice falling as
 * they did.
 */

import { TRIAL, keepTimes, ready } from "./probe.mjs";
import { workDone } from "./work.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{page: Page, problems: string[], name: string}} Seat */
/** of: the class of the window it belongs to, where it stands apart from it */
/** @typedef {{key: string, base: string, surface: string, action: string, marks: string[], label: string, of: string, off: boolean, rank: number, part: string, pages: string[], again: boolean}} Button again: pressed in each window's turn anew, since what comes after it differs */
/** @typedef {{name: string, cls: string, app: string, keep: boolean, foreign: boolean, actions: string[]}} Surface */
/** @typedef {{on: string, button: string, how: "left"|"right", said: string[], byMouse: boolean, ms: number, restless: string}} Press restless: what still moved when the wait for it ended */
/** @typedef {{presses: Press[], done: string[], came: string[], said: string[], left: {id: string, says: string}[], waiting: string[], greyed: string[], windows: Record<string, string[]>, pressed: Record<string, string[]>, marks: string[]}} Record_ */
/** @typedef {{key: string, how: "left"|"right", turns?: boolean, pick?: string}} Step turns: whether it may have changed its whole window; pick: what was picked of a list */
/** @typedef {Button & {how: "left"|"right", way: Step[], trail: Step[], born: number}} Waiting born: after how many presses it was first seen; way: the presses that showed it, one from another; trail: all of them since the world was put back */

/** The most presses on one window: more is a loop. */
const MOST = 3000;
/** How long a press may wait for its button to be free. */
const REACH = 1500;
/** How long a window may take to stand in a browser window of its own. */
const POPS = 5000;
/** The rank of what closes its window and does nothing else. */
const CLOSES = 4;
/** The rank of what takes a row away. */
const REMOVES = 3;
/** From this rank on, a button may take its window away. */
const LEAVES = 2;
/** How often a window may be opened anew for a button before that button is given up. */
const TRIES = 3;
/** The longest trail that is gone over again whole, on the last try; of a longer one, what changed its window and the last few presses. */
const LONG = 60;
const LAST = 8;

/**
 * Everything that can be pressed now, on what is the module's. Runs in the page, and leaves the elements in `__sotsPress`.
 * @param {string[]} literal the attributes the module's own files write out whole, as `name=value`: only these values, and a few names', tell buttons apart
 * @returns {{surfaces: Surface[], buttons: Button[]}}
 */
function look(literal) {
  const g = /** @type {any} */ (globalThis);
  const known = new Set(literal);
  const telling = new Set(["action", "tab", "tool", "control", "menu", "shows", "kind", "step", "track", "list"]);
  const plain = (/** @type {string} */ s) => s.replaceAll(/\b[A-Za-z0-9]{16}\b/gu, "*").replaceAll(/\d+/gu, "#").trim();
  /** Whether a value the module's files write out tells buttons apart: a word does, a number is a row's. */
  const isTold = (/** @type {string} */ name, /** @type {string} */ v) => known.has(`${name}=${v}`) && /[a-z]/iu.test(v);
  const instances = g.foundry.applications.instances;
  // what comes with the pointer is there to be pressed too (see `hoverless`)
  document.documentElement.classList.add("sots-hover-all");
  const shows = (/** @type {Element} */ el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && el.checkVisibility({ visibilityProperty: true });
  };
  /** The name of a window's class: one made on the way has none, and one packed small says nothing; each goes by the one it is made of. */
  const classOf = (/** @type {any} */ app) => {
    let at = app.constructor;
    while (at && String(at.name).length < 3) at = Object.getPrototypeOf(at);
    return String(at?.name);
  };
  const api = g.foundry.applications;
  const common = new Set([api.api.ApplicationV2, api.api.DocumentSheetV2, api.sheets?.ActorSheetV2, api.sheets?.ItemSheetV2].flatMap((c) => Object.keys(c?.DEFAULT_OPTIONS?.actions ?? {})));

  /** The window whose title bar opened a menu, and what each line of it does by its words; null for any other menu. */
  const headerOf = (/** @type {Element} */ menu) => {
    const lines = [...menu.querySelectorAll("li")].map((li) => li.textContent.trim());
    for (const app of [...instances.values()].reverse()) {
      if (!app.element?.matches?.(".sots-extras") || !app._headerControlButtons) continue;
      const does = new Map([...app._headerControlButtons()].map((c) => [String(g.game.i18n.localize(c.label)).trim(), String(c.action ?? "")]));
      if (lines.length && lines.every((x) => does.has(x))) return { cls: classOf(app), does };
    }
    return null;
  };

  /** @type {Map<string, Surface & {level: number}>} */
  const surfaces = new Map();
  /** What a button stands on, or null for what is none of the module's. */
  const surfaceOf = (/** @type {Element} */ el) => {
    const menu = el.closest("#context-menu");
    if (menu) {
      const of = headerOf(menu);
      return { name: of ? `menu ${of.cls}` : "menu", cls: "menu", app: "", keep: true, foreign: false, actions: [], level: 1e9 };
    }
    const card = el.closest("#chat .chat-message, #chat .message");
    if (card) {
      const own = el.closest("[class*='sots-']") ?? (Object.keys(/** @type {HTMLElement} */ (el).dataset).some((k) => k.startsWith("sots")) ? el : null);
      return own && card.contains(own) ? { name: "card", cls: "card", app: "", keep: true, foreign: false, actions: [], level: 2 } : null;
    }
    // the same cards once more, passing over the screen
    if (el.closest("#chat-notifications")) return null;
    let root = /** @type {Element|null} */ (el);
    while (root && !instances.has(root.id)) root = root.parentElement;
    if (!root) {
      const own = el.closest("[id^='sots-extras-']");
      return own ? { name: own.id, cls: own.id, app: "", keep: true, foreign: false, actions: [], level: 1 } : null;
    }
    const app = instances.get(root.id);
    const cls = classOf(app);
    const ours = root.matches(".sots-extras");
    const level = Number(getComputedStyle(root).zIndex) || 0;
    if (!ours) {
      // Foundry's own window or frame: only what the module put in it
      const own = el.closest("[class*='sots-'], [data-tool], [data-control], [data-key^='sots-extras.']");
      const group = cls === "SceneControls" && (el.getAttribute("data-control")?.startsWith("sots") || (el.hasAttribute("data-tool") && String(app.control?.name).startsWith("sots")));
      if (cls === "SceneControls" ? !group : !own || !root.contains(own) || own.matches("[data-tool], [data-control]")) return null;
      return { name: cls, cls, app: root.id, keep: !app.hasFrame, foreign: true, actions: [], level };
    }
    const actions = Object.keys(app.options.actions ?? {}).filter((a) => !common.has(a));
    const asks = app instanceof api.api.DialogV2;
    const kind = asks ? [...root.classList].filter((c) => c.startsWith("sots-") && !["sots-extras", "sots-roll-dialog", "sots-board", "sots-frame"].includes(c)).join(".") : "";
    const answers = asks ? [...root.querySelectorAll(".form-footer [data-action]")].map((b) => b.getAttribute("data-action")).join(",") : "";
    // what a board asks beside its own fields comes and goes, and its answers with it: it is the same board
    const fields = asks ? [...new Set([...root.querySelectorAll("[name]")].map((f) => plain(f.getAttribute("name") ?? "")).filter((f) => !/^(?:on\.|final$)/u.test(f)))].slice(0, 4).join(",") : "";
    const id = root.id.startsWith("sots-extras-") ? ` ${plain(root.id.slice("sots-extras-".length))}` : "";
    const said = asks ? ` ${kind} (${fields || answers})` : id;
    return { name: `${cls}${said}`, cls, app: root.id, keep: !app.hasFrame, foreign: false, actions, level: app.hasFrame ? 1000 + level : level };
  };

  /** @type {Element[]} */
  g.__sotsPress = [];
  /** @type {Button[]} */
  const buttons = [];
  const pressable = "button, summary, a, [data-action], input[type=checkbox], input[type=radio], input[type=button], input[type=submit], select, #context-menu li";
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(pressable))) {
    if (el.matches("option, textarea, form, input:not([type=checkbox], [type=radio], [type=button], [type=submit])") || !shows(el)) continue;
    // a list with nothing else to pick
    if (el instanceof HTMLSelectElement && el.options.length < 2) continue;
    // the list of Foundry's own that holds the button itself
    if (el.matches("li.header-control") && el.querySelector("button")) continue;
    const at = surfaceOf(el);
    const app = at?.app ? instances.get(at.app) : null;
    // one on its way out is no window any more
    if (!at || (app && app.state !== api.api.ApplicationV2.RENDER_STATES.RENDERED)) continue;
    if (!surfaces.has(`${at.app} ${at.name}`)) surfaces.set(`${at.app} ${at.name}`, at);
    const data = Object.entries(el.dataset).filter(([k]) => !k.startsWith("tooltip")).map(([k, v = ""]) => {
      const name = k.replaceAll(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`);
      // a settings menu's key says which; any other key is a row's
      return telling.has(name) || isTold(name, v) || v.startsWith("sots-extras.") ? `${name}=${plain(v)}` : name;
    });
    const li = el.closest("li.header-control");
    const icon = [...(el.querySelector("i") ?? el).classList].filter((c) => /^fa-(?!solid|regular|fw)/u.test(c)).join(".");
    const looks = [...el.classList].filter((c) => !/^(?:is-|active$|fa-)/u.test(c)).map(plain).join(".");
    const words = el.getAttribute("aria-label") || el.dataset.tooltip || el.dataset.tooltipText || el.textContent || "";
    const named = !data.length && !(el instanceof HTMLSelectElement) ? plain(words).slice(0, 30) : "";
    const part = el.closest("[data-application-part]")?.getAttribute("data-application-part") ?? "";
    const pages = [];
    for (let page = el.closest(".tab[data-tab]"); page; page = page.parentElement?.closest(".tab[data-tab]") ?? null) pages.unshift(`[data-group="${page.getAttribute("data-group")}"][data-tab="${page.getAttribute("data-tab")}"]`);
    // a page is another one while its window is edited
    const mode = el.matches("[data-tab]") ? String(app?.editing || "") : "";
    // a stack's steps go by what it pays with
    const counted = el.closest(".sots-stack")?.querySelector("input")?.dataset.life ?? "";
    const state = [mode, el.getAttribute("aria-pressed"), el.getAttribute("aria-expanded"), el instanceof HTMLInputElement && el.matches("[type=checkbox], [type=radio]") ? el.checked : null].map(String).join("/");
    const menu = el.closest("#context-menu");
    const header = menu && headerOf(menu);
    const action = el.dataset.action ?? li?.getAttribute("data-action") ?? header?.does.get(el.textContent.trim()) ?? "";
    const base = [at.name, el.tagName, el.getAttribute("type") ?? "", plain((el.getAttribute("name") ?? "").replaceAll(/[A-Za-z0-9]{16}/gu, "*")), data.length ? "" : looks, data.toSorted((x, y) => (x < y ? -1 : 1)).join(" "), li ? plain(li.textContent) : icon, named, counted, part, pages.join(" ")].join("|");
    const last = () => {
      if (action === "close") return 4; // CLOSES
      // a row goes by its action, or by what else its button is marked with
      if ([action, ...Object.values(el.dataset)].some((v) => /^(?:remove|delete|drop|forget|un(?:seat|link|settle)|takeOut|giveUp|stop$)|(?:Remove|Drop)$/u.test(v ?? ""))) return 3; // REMOVES
      // it answers its board, which closes
      if (el.dataset.rollNow !== undefined) return 2;
      // an import holds the whole window while it runs
      if (action.startsWith("import")) return 2;
      // it changes the whole window
      if (/^(?:toggle(?!Controls)|editSheet)/u.test(action)) return 2;
      if (el.matches(".form-footer *, [type=submit], [data-menu]")) return 2;
      // what is picked may change what else is there
      return el.matches("select, [data-tab], [data-action=tab], .window-header *") || !state.endsWith("/null/null/null") ? 1 : 0;
    };
    const key = `${base}|${state}`;
    const off = el.matches(":disabled, [aria-disabled=true]");
    const had = buttons.findIndex((b) => b.key === key && !b.off);
    // of the same button on several cards, the newest card's: the chat keeps those of worlds put back since
    if (had >= 0 && (at.cls !== "card" || off)) continue;
    const n = had < 0 ? buttons.length : had;
    g.__sotsPress[n] = el;
    buttons[n] = { key, base, surface: at.name, action, marks: data, of: header?.cls ?? "", label: `${action || data.at(0) || el.tagName.toLowerCase()} "${words.trim().replaceAll(/\s+/gu, " ").slice(0, 50)}"`, off, rank: last(), part, pages, again: el.matches("select, .form-footer *, [type=submit], [data-tab], .window-header *") && action !== "close" };
  }
  document.documentElement.classList.remove("sots-hover-all");
  return { surfaces: [...surfaces.values()].toSorted((a, b) => b.level - a.level).map(({ level: _level, ...s }) => s), buttons };
}

/** Runs in the page: what the module's styles show under the pointer alone also shows for a class, so that `look` sees it and a press can reach it. */
const hoverless = () => {
  const g = /** @type {any} */ (globalThis);
  if (g.__sotsHover) return;
  g.__sotsHover = true;
  const go = (/** @type {any} */ sheet, /** @type {boolean} */ ours) => {
    for (const rule of sheet.cssRules ?? []) {
      if (rule.styleSheet) go(rule.styleSheet, String(rule.styleSheet.href).includes("/modules/sots-extras/"));
      else if (rule.cssRules?.length) go(rule, ours);
      if (ours && rule.selectorText?.includes(":hover") && (rule.style.display || rule.style.visibility)) rule.selectorText = rule.selectorText.replaceAll(":hover", ":is(:hover, .sots-hover, .sots-hover-all *)");
    }
  };
  for (const sheet of document.styleSheets) {
    const ours = String(sheet.href).includes("/modules/sots-extras/");
    // one from elsewhere may not be read
    if (ours || !sheet.href || sheet.href.startsWith(location.origin)) go(sheet, ours);
  }
};

/** Runs in the page: the dice fall by what is pressed, so that the same press leads to the same card again. */
const loadDice = (/** @type {string} */ by) => {
  const PRIME = 2_147_483_647;
  let n = 1;
  for (const c of by) n = (n * 31 + (c.codePointAt(0) ?? 0)) % PRIME;
  /** @type {any} */ (CONFIG).Dice.randomUniform = () => {
    n = ((n || 1) * 48_271) % PRIME;
    return n / PRIME;
  };
};

/** How many files each page still waits for: a script fetched on demand shows nowhere else. */
const LOADS = /** @type {WeakMap<Page, Set<unknown>>} */ (new WeakMap());
/** @param {Page} page */
function watchLoads(page) {
  if (LOADS.has(page)) return;
  const under = new Set();
  LOADS.set(page, under);
  page.on("request", (r) => {
    if (!/websocket|eventsource|media/u.test(r.resourceType())) under.add(r);
  });
  for (const end of /** @type {const} */ (["requestfinished", "requestfailed"])) page.on(/** @type {"requestfinished"} */ (end), (r) => under.delete(r));
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) under.clear();
  });
}

/** Waits until a press has had its effect, by what the page still has to do. */
const settle = async (/** @type {Page} */ page) => {
  if (!TRIAL.has("fast")) return settleByStillness(page);
  const under = LOADS.get(page);
  let restless = await page.evaluate(workDone);
  for (let i = 0; i < 100 && under?.size; i++) {
    await new Promise((r) => {
      setTimeout(r, 10);
    });
    if (!under.size) restless = await page.evaluate(workDone);
  }
  // one that never ends is not waited for again
  under?.clear();
  return restless;
};

/** Runs in the page: readies a button to be pressed, and says where the mouse finds it; no place, if something covers it. */
const aim = async (/** @type {{n: number, wanted: string}} */ { n, wanted }) => {
  const HIDDEN = 250;
  const g = /** @type {any} */ (globalThis);
  const el = /** @type {HTMLElement} */ (g.__sotsPress[n]);
  g.foundry.applications.instances.get(el.closest(".application")?.id)?.bringToFront?.();
  // as the pointer would, it brings up what waits for it
  for (let at = /** @type {Element|null} */ (el); at; at = at.parentElement) at.classList.add("sots-hover");
  if (el instanceof HTMLSelectElement) {
    // of a list, the last one that is not picked yet; on a way gone over again, what was picked then
    const says = (/** @type {HTMLOptionElement} */ o) => o.text.replaceAll(/\d+/gu, "#").trim();
    const free = [...el.options].filter((o) => !o.disabled && !o.hidden && o.value);
    const other = free.find((o) => wanted && says(o) === wanted) ?? free.findLast((o) => !o.selected);
    if (other) el.value = other.value;
    for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
    return { pick: other ? says(other) : "", at: null };
  }
  const frame = () => new Promise((r) => {
    requestAnimationFrame(r);
  });
  const place = () => {
    const box = [...el.getClientRects()].find((b) => b.width && b.height);
    if (!box) return null;
    const mid = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ most) => (Math.max(a, 0) + Math.min(b, most)) / 2;
    return { x: mid(box.left, box.right, innerWidth), y: mid(box.top, box.bottom, innerHeight) };
  };
  const isFree = (/** @type {{x: number, y: number}} */ { x, y }) => {
    const hit = document.elementFromPoint(x, y);
    return Boolean(hit && (el.contains(hit) || hit.closest("label")?.control === el));
  };
  const aimed = (/** @type {{x: number, y: number}} */ at) => {
    g.__sotsGot = false;
    globalThis.addEventListener("pointerdown", (e) => {
      g.__sotsGot = e.composedPath().includes(el) || /** @type {Element} */ (e.target).closest("label")?.control === el;
    }, { capture: true, once: true });
    return { pick: null, at };
  };
  /** @type {any} */ (el).scrollIntoViewIfNeeded();
  // on something that still slides or grows, it is waited for
  const slides = () => document.getAnimations().some((a) => {
    const { target } = /** @type {{target: Element|null}} */ (/** @type {unknown} */ (a.effect));
    return a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity && target?.contains(el);
  });
  for (let i = 0; i < 30 && slides(); i++) {
    const was = place();
    await frame();
    const is = place();
    if (was?.x === is?.x && was?.y === is?.y) break;
  }
  const from = performance.now();
  for (const block of /** @type {ScrollLogicalPosition[]} */ (["nearest", "center", "end", "start"])) {
    if (block !== "nearest") el.scrollIntoView({ block, behavior: "instant" });
    const at = place();
    if (at && isFree(at)) {
      return aimed(at);
    }
  }
  // a card or a menu on its way out covers it for a moment only
  while (el.isConnected && performance.now() - from < HIDDEN) {
    await frame();
    const at = place();
    if (at && isFree(at)) return aimed(at);
  }
  return { pick: null, at: null };
};

/** Runs in the page: after the press, what the pointer brought goes, and a button the mouse did not reach is pressed as the keyboard would. */
const landed = (/** @type {{n: number, type: string}} */ { n, type }) => {
  const g = /** @type {any} */ (globalThis);
  const hasGot = Boolean(g.__sotsGot);
  if (!hasGot && type) g.__sotsPress[n].dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
  g.__sotsGot = false;
  for (const el of document.querySelectorAll(".sots-hover")) el.classList.remove("sots-hover");
  return hasGot || !type;
};

/** Waits until a press has had its effect: no window opening or closing, and the page still for a moment. Says what still moved, if it gave up. */
const settleByStillness = (/** @type {Page} */ page) => page.evaluate(async () => {
  const STILL = 120;
  const LONGEST = 2000;
  const { instances, api } = /** @type {any} */ (foundry).applications;
  const { RENDERED, NONE } = api.ApplicationV2.RENDER_STATES;
  const from = performance.now();
  let moved = from;
  let last = "";
  const watch = new MutationObserver(([{ target }]) => {
    moved = performance.now();
    const at = target instanceof Element ? target : target.parentElement;
    last = `${at?.closest("[id]")?.id} ${at?.className}`;
  });
  watch.observe(document.body, { childList: true, subtree: true });
  // one that never got to its end is said once, and not waited for again
  const g = /** @type {any} */ (globalThis);
  g.__sotsStuck ??= new WeakSet();
  const stuck = /** @type {WeakSet<object>} */ (g.__sotsStuck);
  const unready = () => [...instances.values()].filter((/** @type {any} */ a) => a.state !== RENDERED && a.state !== NONE && !stuck.has(a));
  const busy = () => unready().length > 0;
  const moves = () => busy() || performance.now() - moved < STILL;
  while (performance.now() - from < LONGEST && moves()) {
    await new Promise((r) => {
      setTimeout(r, 20);
    });
  }
  watch.disconnect();
  const late = unready();
  for (const app of late) stuck.add(app);
  if (late.length) return `never done opening or closing: ${late.map((app) => app.id).join(", ")}`;
  return moves() ? last : "";
});

/**
 * Closes windows, by their id: the ones given, or every one with a frame.
 * @param {Page} page
 * @param {string[]} [ids]
 */
const shut = (page, ids) => page.evaluate(async (only) => {
  const { instances } = /** @type {any} */ (foundry).applications;
  // a menu outlives the window it was opened on
  await /** @type {any} */ (globalThis).ui.context?.close?.({ animate: false });
  const open = [...instances.values()].filter((/** @type {any} */ a) => a.hasFrame && (!only || only.includes(a.id)));
  // one that asks before it closes waits for its answer: what it asks is pressed like the rest
  await Promise.race([Promise.allSettled(open.map((a) => a.close({ animate: false }))), new Promise((r) => {
    setTimeout(r, 500);
  })]);
}, ids);

/**
 * Presses all there is to press, starting at one window.
 * @param {object} how
 * @param {Seat} how.seat who presses
 * @param {Seat[]} how.seats every seat whose console is watched
 * @param {() => Promise<void>} how.open puts the world back as it was, and opens the window
 * @param {string[]} how.literal see `look`
 * @param {(cls: string) => boolean} how.mine whether a window that comes up is pressed too: one that has a turn of its own is only closed
 * @param {string[]} [how.pressed] what an earlier window's turn pressed already, as its `done` says: not pressed again
 * @param {(surface: string) => Promise<void>} [how.seen] called at each window's first sight
 * @param {(sofar: () => Record_, press: Press) => void} [how.note] called after each press, to keep what is known if the run is cut off
 * @param {number} [how.until] when to stop, as Date.now() counts
 * @returns {Promise<Record_>}
 */
export async function pressAll({ seat, seats, open, literal, mine, pressed = [], seen = () => Promise.resolve(), note = () => undefined, until = Infinity }) {
  const { page } = seat;
  /** @type {Record_} */
  const out = { presses: [], done: [], came: [], said: [], left: [], waiting: [], greyed: [], windows: {}, pressed: {}, marks: [] };
  const read = seats.map((s) => s.problems.length);
  /** What the consoles said since this was last asked. */
  const heard = () => seats.flatMap((s, i) => {
    const fresh = s.problems.slice(read[i]).map((p) => `${s.name}: ${p}`);
    read[i] = s.problems.length;
    return fresh;
  });
  /** @type {Set<string>} */
  const done = new Set(pressed);
  /** @type {Map<string, Waiting>} what was seen and not pressed yet */
  const waits = new Map();
  /** @type {Map<string, string[]>} the pages each button stands on, also once it is pressed */
  const pagesOf = new Map();
  /** @type {Set<string>} the windows seen */
  const met = new Set();
  /** @type {Map<string, number>} */
  const tries = new Map();
  /** @type {Set<string>} what need not be pressed in another window's turn */
  const settled = new Set();
  /** @type {Map<string, string>} */
  const greyed = new Map();
  /** @type {Set<string>} the windows that would not close */
  const stay = new Set();
  /** @type {Step[]} the presses that led to what is on the screen */
  let way = [];
  /** @type {Step[]} every press since the world was put back */
  let trail = [];

  /** How long the last look at the page took. */
  let looked = 0;

  /** All that is known by now. */
  const sofar = () => ({
    ...out,
    done: [...settled],
    came: [...done],
    waiting: [...waits.values()].map((w) => `${w.surface}: ${w.label}, ${w.how}`),
    greyed: [...greyed.entries()].filter(([base]) => ![...done].some((k) => k.slice(k.indexOf(" ") + 1).startsWith(`${base}|`))).map(([, says]) => says),
  });

  /** Looks at the page, and notes what is new on it. */
  const now = async () => {
    const from = Date.now();
    const { surfaces, buttons } = await page.evaluate(look, literal);
    looked = Date.now() - from;
    const own = surfaces.filter((s) => mine(s.cls));
    for (const s of own) {
      if (met.has(s.name)) continue;
      met.add(s.name);
      if (!s.foreign) out.windows[s.cls] = s.actions;
      else out.windows[s.cls] ??= [];
      await seen(s.name);
    }
    const live = buttons.filter((b) => own.some((s) => s.name === b.surface));
    for (const b of live) {
      pagesOf.set(b.key, b.pages);
      if (b.off) {
        greyed.set(b.base, `${b.surface}: ${b.label}`);
        continue;
      }
      for (const how of /** @type {("left"|"right")[]} */ (b.base.split("|")[1] === "SELECT" ? ["left"] : ["left", "right"])) {
        const id = `${how} ${b.key}`;
        const seenAt = waits.get(id) ?? { way, trail, born: out.presses.length };
        if (!done.has(id)) waits.set(id, { ...b, how, way: seenAt.way, trail: seenAt.trail, born: seenAt.born });
      }
    }
    return { surfaces, own, buttons };
  };

  /** Presses one button by the shortest way, and keeps what was said. */
  const pressFast = async (/** @type {Button} */ b, /** @type {"left"|"right"} */ how, /** @type {number} */ n, /** @type {boolean} */ again, /** @type {string} */ wanted) => {
    const from = Date.now();
    await page.evaluate(() => {
      /** @type {any} */ (globalThis).__sotsWork?.often.clear();
    });
    const [{ pick, at }] = await Promise.all([page.evaluate(aim, { n, wanted }), ...seats.map((s) => s.page.evaluate(loadDice, `${how} ${b.key}`))]);
    const aimed = Date.now();
    const step = { key: b.key, how, turns: !b.again && b.rank >= LEAVES && b.rank < CLOSES, ...(pick ? { pick } : {}) };
    trail = [...trail, step];
    if (pick && way.at(-1)?.key === b.key) way = [...way.slice(0, -1), step];
    const popped = b.action === "detach" && how === "left" ? page.context().waitForEvent("page", { timeout: POPS }).catch(() => null) : null;
    if (at) await page.mouse.click(at.x, at.y, { button: how });
    const type = how === "left" ? "click" : "contextmenu";
    const isGot = await page.evaluate(landed, { n, type: pick === null ? type : "" });
    const clicked = Date.now();
    await rest(b, how, again, { from, aimed, clicked, isByMouse: isGot, popped });
  };

  /** Presses one button, and keeps what was said. */
  const pressOne = async (/** @type {Button} */ b, /** @type {"left"|"right"} */ how, /** @type {number} */ at, again = false, /** @type {string} */ wanted = "") => {
    const from = Date.now();
    if (TRIAL.has("fast")) {
      await pressFast(b, how, at, again, wanted);
      return;
    }
    const handle = (await page.evaluateHandle((n) => /** @type {any} */ (globalThis).__sotsPress[n], at)).asElement();
    if (!handle) return;
    await handle.evaluate((el) => {
      const root = /** @type {Element} */ (el).closest(".application");
      /** @type {any} */ (foundry).applications.instances.get(root?.id)?.bringToFront?.();
    });
    await Promise.all(seats.map((s) => s.page.evaluate(loadDice, `${how} ${b.key}`)));
    // as the pointer would, it brings up what waits for it
    await handle.evaluate((el) => {
      for (let at = /** @type {Element|null} */ (el); at; at = at.parentElement) at.classList.add("sots-hover");
    });
    // of a list, the last one that is not picked yet; on a way gone over again, what was picked then
    const pick = await handle.evaluate((el, before) => {
      if (!(el instanceof HTMLSelectElement)) return null;
      const says = (/** @type {HTMLOptionElement} */ o) => o.text.replaceAll(/\d+/gu, "#").trim();
      const free = [...el.options].filter((o) => !o.disabled && !o.hidden && o.value);
      const other = free.find((o) => before && says(o) === before) ?? free.findLast((o) => !o.selected);
      if (other) el.value = other.value;
      for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
      return other ? says(other) : "";
    }, wanted);
    const picks = pick !== null;
    const step = { key: b.key, how, turns: !b.again && b.rank >= LEAVES && b.rank < CLOSES, ...(pick ? { pick } : {}) };
    trail = [...trail, step];
    if (pick && way.at(-1)?.key === b.key) way = [...way.slice(0, -1), step];
    // a window detaches a while after the press: what is pressed on it meanwhile would be lost
    const detaches = b.action === "detach" && how === "left";
    const popped = detaches ? page.context().waitForEvent("page", { timeout: POPS }).catch(() => null) : null;
    const aimed = Date.now();
    const byMouse = picks || (await handle.click({ button: how, timeout: REACH }).then(() => true, () => false));
    // covered, or gone from under the mouse: pressed as the keyboard would
    if (!byMouse) await handle.evaluate((el, type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })), how === "left" ? "click" : "contextmenu").catch(() => undefined);
    const clicked = Date.now();
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(".sots-hover")) el.classList.remove("sots-hover");
    });
    await rest(b, how, again, { from, aimed, clicked, isByMouse: byMouse, popped });
  };

  /** Waits for what a press does, and writes it down. */
  const rest = async (/** @type {Button} */ b, /** @type {"left"|"right"} */ how, /** @type {boolean} */ again, /** @type {{from: number, aimed: number, clicked: number, isByMouse: boolean, popped: Promise<Page|null>|null}} */ { from, aimed, clicked, isByMouse: byMouse, popped }) => {
    const other = await popped;
    // closed before its letters are in, it says that they failed
    await other?.waitForLoadState().then(() => other.evaluate(() => document.fonts.ready.then(() => undefined))).catch(() => undefined);
    if (other) await page.waitForFunction(() => [.../** @type {any} */ (globalThis).foundry.applications.instances.values()].some((app) => app.element && app.element.ownerDocument !== document), null, { timeout: POPS }).catch(() => undefined);
    let restless = await settle(page);
    // a sheet detached into a window of its own can close only once that has loaded
    const apart = page.context().pages().filter((other) => other !== page && !seats.some((s) => s.page === other));
    if (apart.length) {
      await Promise.all(apart.map((other) => other.waitForLoadState().catch(() => undefined)));
      restless = await settle(page);
    }
    const said = heard();
    done.add(`${how} ${b.key}`);
    if (!b.again) settled.add(`${how} ${b.key}`);
    waits.delete(`${how} ${b.key}`);
    const kept = { on: b.surface, button: b.label, how, said, byMouse, ms: Date.now() - from, restless };
    if (!again || said.length) out.presses.push(kept);
    const cls = b.of || b.surface.split(" ")[0];
    out.pressed[cls] = [...new Set([...(out.pressed[cls] ?? []), b.action])];
    out.marks = [...new Set([...out.marks, ...b.marks])];
    note(sofar, kept);
    await keepTimes(page, seat.name, { on: b.surface, button: b.label, how, byMouse, again, aim: aimed - from, click: clicked - aimed, wait: from + kept.ms - clicked, looked });
  };

  /** Finds a button on what is open: where it stands, on another page of its window, or once its pen is down. */
  const find = async (/** @type {string} */ key) => {
    const seek = async () => (await page.evaluate(look, literal)).buttons;
    let buttons = await seek();
    const at = () => buttons.findIndex((b) => b.key === key && !b.off);
    const turn = async () => {
      const wanted = pagesOf.get(key) ?? [];
      for (const tab of wanted) {
        // two sheets of a kind may be open
        for (const one of await page.locator(`.sots-tabs ${tab}, nav ${tab}`).all()) await one.click({ timeout: REACH }).catch(() => undefined);
        await settle(page);
      }
      buttons = await seek();
    };
    if (at() < 0) await turn();
    if (at() < 0) {
      const pens = await page.locator(".application.sots-extras .window-header > [aria-pressed=false]").all();
      // from the last: each one pressed is off the list
      for (const pen of pens.reverse()) await pen.click({ timeout: REACH }).catch(() => undefined);
      if (pens.length) {
        await settle(page);
        await turn();
      }
    }
    return at() < 0 ? null : { b: buttons[at()], n: at() };
  };

  /** Puts the world back, opens the first window anew, and goes over some presses from there. */
  const reach = async (/** @type {Step[]} */ steps, isCut = false) => {
    await shut(page);
    stay.clear();
    // what was detached closes with its sheet; what did not is left over, and would go on in the next world
    for (const other of page.context().pages()) if (other !== page && !seats.some((s) => s.page === other)) await other.close();
    [way, trail] = [[], []];
    await open();
    await page.evaluate(hoverless);
    for (const s of seats) await ready(s.page, s.name);
    await settle(page);
    out.said.push(...heard());
    await now();
    for (const step of steps) {
      const on = await find(step.key);
      // of a trail cut short, what is not there is passed over
      if (!on && isCut) continue;
      if (!on) return;
      way = [...way, step];
      await pressOne(on.b, step.how, on.n, true, step.pick);
      await now();
    }
  };

  const same = (/** @type {Step[]} */ a, /** @type {Step[]} */ b) => a.length === b.length && a.every((step, i) => step.key === b[i]?.key && step.how === b[i]?.how);
  /**
   * After a way was gone over again: what was seen at its end before and is not there now has had this try too, and is not walked to one by one.
   * @param {Waiting} lost
   * @param {"way"|"trail"} by
   * @param {number} tried
   */
  const missed = async (lost, by, tried) => {
    const { surfaces, buttons } = await now();
    for (const [id, w] of waits) {
      const isThere = buttons.some((b) => b.key === w.key && !b.off);
      // a sheet's may stand on another page, or wait for its pen
      const isAway = !surfaces.some((s) => s.name === w.surface) || /^(?:card|menu|DialogV2)/u.test(w.surface);
      if (w.key !== lost.key && !isThere && isAway && same(w[by], lost[by])) tries.set(id, Math.max(tried, tries.get(id) ?? 0));
    }
  };

  /** Whether a window is on the way to another one that still has something to press: it stays open. */
  const needed = (/** @type {string} */ surface) => [...waits.values()].some((w) => w.surface !== surface && w.way.some((step) => step.key.startsWith(`${surface}|`)));

  watchLoads(page);
  await reach([]);
  while (out.presses.length < MOST && Date.now() < until) {
    const { surfaces, own, buttons } = await now();
    // what has a turn of its own, or is Foundry's, is only closed; and so is what has nothing left
    const frames = await page.evaluate(() => [.../** @type {any} */ (foundry).applications.instances.values()].filter((a) => a.hasFrame).map((a) => String(a.id)));
    for (const id of stay) if (!frames.includes(id)) stay.delete(id);
    const spent = surfaces.filter((s) => !s.keep && !stay.has(s.app) && ![...waits.values()].some((w) => w.surface === s.name) && !needed(s.name));
    const others = frames.filter((id) => !own.some((s) => s.app === id));
    const shutting = [...new Set([...spent.map((s) => s.app), ...others])].filter((id) => !stay.has(id));
    if (shutting.length) {
      for (const id of shutting) stay.add(id);
      await shut(page, shutting);
      await settle(page);
      out.said.push(...heard());
      continue;
    }
    const level = (/** @type {Button} */ b) => own.findIndex((s) => s.name === b.surface);
    // the left button may use a button up, or close its window: the right one goes first
    const later = (/** @type {Waiting} */ b) => Number(b.how === "left");
    const here = [...waits.values()].filter((w) => buttons.some((b) => b.key === w.key && !b.off) && !(w.rank === CLOSES && w.how === "left" && needed(w.surface)));
    const turn = (/** @type {Waiting} */ w) => {
      // a board that is only closed opens again by one press; answered, it may have used up what opened it
      if (w.rank === CLOSES && w.surface.startsWith("DialogV2")) return LEAVES - 0.5;
      // a row goes once the rest of its part was pressed, before another press turns the page away
      if (w.rank === REMOVES && !here.some((x) => x.surface === w.surface && x.part === w.part && x.rank < REMOVES)) return -1;
      return w.rank;
    };
    // what came last is what goes first with the next page, so it is pressed first
    const next = here.toSorted((x, y) => level(x) - level(y) || turn(x) - turn(y) || y.born - x.born || later(x) - later(y)).at(0);
    if (next) {
      way = [...next.way, { key: next.key, how: next.how }];
      await pressOne(next, next.how, buttons.findIndex((b) => b.key === next.key && !b.off));
      continue;
    }
    // nothing on the screen is left: back to what was closed on the way
    const [id, lost] = [...waits.entries()].at(0) ?? [];
    if (!id || !lost) break;
    const tried = (tries.get(id) ?? 0) + 1;
    tries.set(id, tried);
    if (tried > TRIES) {
      waits.delete(id);
      // the same button was pressed in another state: this one was only passing
      if (![...done].some((k) => k.startsWith(`${lost.how} ${lost.base}|`))) out.left.push({ id: `${lost.how} ${lost.base}`, says: `${lost.surface}: ${lost.label}, ${lost.how}` });
      continue;
    }
    // the button that showed it may still be there: one press, where all the way from the start takes many
    const step = tried === 1 ? lost.way.at(-1) : undefined;
    const again = step && (await find(step.key));
    if (step && again) {
      way = lost.way;
      await pressOne(again.b, step.how, again.n, true, step.pick);
      await missed(lost, "way", tried);
    }
    let on = await find(lost.key);
    if (!on) {
      // the last try goes the whole way it came, where one press alone does not show it
      const by = tried === TRIES ? "trail" : "way";
      const isCut = by === "trail" && lost.trail.length > LONG;
      await reach(isCut ? [...lost.trail.slice(0, -LAST).filter((step) => step.turns).slice(-LAST), ...lost.trail.slice(-LAST)] : lost[by], isCut);
      await missed(lost, by, tried);
      on = await find(lost.key);
    }
    if (on) {
      way = [...lost.way, { key: lost.key, how: lost.how }];
      await pressOne(on.b, lost.how, on.n);
    }
  }
  await shut(page);
  await settle(page);
  out.said.push(...heard());
  return sofar();
}
