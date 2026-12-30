/**
 * Presses every button of a window, with the left mouse button and the right,
 * and of every window, card and menu that comes up on the way, and keeps what
 * both seats' consoles said after each press.
 *
 * Buttons that differ only in which row they stand on, a document's id or a
 * number, are one button; the same one on another page, or in another state
 * (pressed, ticked), is another. A window that a press closed is opened again
 * the way it was reached, until nothing on it is left.
 */

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{page: Page, problems: string[], name: string}} Seat */
/** @typedef {{key: string, base: string, surface: string, action: string, marks: string[], label: string, off: boolean, rank: number, pages: string[]}} Button */
/** @typedef {{name: string, cls: string, app: string, keep: boolean, foreign: boolean, actions: string[]}} Surface */
/** @typedef {{on: string, button: string, how: "left"|"right", said: string[], byMouse: boolean}} Press */
/** @typedef {{presses: Press[], said: string[], left: string[], greyed: string[], windows: Record<string, string[]>, pressed: Record<string, string[]>, marks: string[]}} Record_ */
/** @typedef {{key: string, how: "left"|"right"}} Step */

/** The most presses on one window: more is a loop. */
const MOST = 3000;
/** How long a press may wait for its button to be free. */
const REACH = 1500;
/** From this rank on, a button may take its window away. */
const LEAVES = 2;
/** How often a window may be opened anew for a button before that button is given up. */
const TRIES = 2;

/**
 * Everything that can be pressed now, on what is the module's. Runs in the page, and leaves the elements in `__sotsPress`.
 * @param {string[]} literal the attributes the module's own files write out whole, as `name=value`: only these values, and a few names', tell buttons apart
 * @returns {{surfaces: Surface[], buttons: Button[]}}
 */
function look(literal) {
  const g = /** @type {any} */ (globalThis);
  const known = new Set(literal);
  const telling = new Set(["action", "tab", "tool", "control", "menu", "shows", "kind", "key"]);
  const plain = (/** @type {string} */ s) => s.replaceAll(/\b[A-Za-z0-9]{16}\b/gu, "*").replaceAll(/\d+/gu, "#").trim();
  const instances = g.foundry.applications.instances;
  const shows = (/** @type {Element} */ el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && el.checkVisibility({ visibilityProperty: true });
  };
  /** The name of a window's class: one made on the way has none, and goes by the one it is made of. */
  const classOf = (/** @type {any} */ app) => {
    let at = app.constructor;
    while (at && !at.name) at = Object.getPrototypeOf(at);
    return String(at?.name);
  };
  const api = g.foundry.applications;
  const common = new Set([api.api.ApplicationV2, api.api.DocumentSheetV2, api.sheets?.ActorSheetV2, api.sheets?.ItemSheetV2].flatMap((c) => Object.keys(c?.DEFAULT_OPTIONS?.actions ?? {})));

  /** @type {Map<string, Surface & {level: number}>} */
  const surfaces = new Map();
  /** What a button stands on, or null for what is none of the module's. */
  const surfaceOf = (/** @type {Element} */ el) => {
    const menu = el.closest("#context-menu");
    if (menu) return { name: "menu", cls: "menu", app: "", keep: true, foreign: false, actions: [], level: 1e9 };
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
    const fields = asks ? [...new Set([...root.querySelectorAll("[name]")].map((f) => plain(f.getAttribute("name") ?? "")))].slice(0, 4).join(",") : "";
    const id = root.id.startsWith("sots-extras-") ? ` ${plain(root.id.slice("sots-extras-".length))}` : "";
    const said = asks ? ` ${kind} (${fields}) [${answers}]` : id;
    return { name: `${cls}${said}`, cls, app: root.id, keep: !app.hasFrame, foreign: false, actions, level: app.hasFrame ? 1000 + level : level };
  };

  /** @type {Element[]} */
  g.__sotsPress = [];
  /** @type {Button[]} */
  const buttons = [];
  const pressable = "button, summary, a, [data-action], input[type=checkbox], input[type=radio], input[type=button], input[type=submit], #context-menu li";
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(pressable))) {
    if (el.matches("select, option, textarea, form, input:not([type=checkbox], [type=radio], [type=button], [type=submit])") || !shows(el)) continue;
    // the list of Foundry's own that holds the button itself
    if (el.matches("li.header-control") && el.querySelector("button")) continue;
    const at = surfaceOf(el);
    const app = at?.app ? instances.get(at.app) : null;
    // one on its way out is no window any more
    if (!at || (app && app.state !== api.api.ApplicationV2.RENDER_STATES.RENDERED)) continue;
    if (!surfaces.has(at.name)) surfaces.set(at.name, at);
    const data = Object.entries(el.dataset).filter(([k]) => !k.startsWith("tooltip")).map(([k, v = ""]) => {
      const name = k.replaceAll(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`);
      return telling.has(name) || known.has(`${name}=${v}`) ? `${name}=${plain(v)}` : name;
    });
    const li = el.closest("li.header-control");
    const icon = [...(el.querySelector("i") ?? el).classList].filter((c) => /^fa-(?!solid|regular|fw)/u.test(c)).join(".");
    const looks = [...el.classList].filter((c) => !/^(?:is-|active$|fa-)/u.test(c)).map(plain).join(".");
    const words = el.getAttribute("aria-label") || el.dataset.tooltip || el.dataset.tooltipText || el.textContent || "";
    const named = !data.length ? plain(words).slice(0, 30) : "";
    const part = el.closest("[data-application-part]")?.getAttribute("data-application-part") ?? "";
    const pages = [];
    for (let page = el.closest(".tab[data-tab]"); page; page = page.parentElement?.closest(".tab[data-tab]") ?? null) pages.unshift(`[data-group="${page.getAttribute("data-group")}"][data-tab="${page.getAttribute("data-tab")}"]`);
    const state = [el.getAttribute("aria-pressed"), el.getAttribute("aria-expanded"), el instanceof HTMLInputElement && el.matches("[type=checkbox], [type=radio]") ? el.checked : null].map(String).join("/");
    const action = el.dataset.action ?? li?.getAttribute("data-action") ?? "";
    const base = [at.name, el.tagName, el.getAttribute("type") ?? "", plain(el.getAttribute("name") ?? ""), looks, data.toSorted((x, y) => (x < y ? -1 : 1)).join(" "), li ? plain(li.textContent) : icon, named, part, pages.join(" ")].join("|");
    const last = () => {
      if (action === "close") return 4;
      if (/^(?:remove|delete|drop|forget|un(?:seat|link|settle)|takeOut|giveUp)/u.test(action)) return 3;
      if (el.matches(".form-footer *, [type=submit], [data-menu]")) return 2;
      return el.matches("[data-tab], [data-action=tab], .window-header *") || state !== "null/null/null" ? 1 : 0;
    };
    const key = `${base}|${state}`;
    if (buttons.some((b) => b.key === key && !b.off)) continue;
    const off = el.matches(":disabled, [aria-disabled=true]");
    g.__sotsPress.push(el);
    buttons.push({ key, base, surface: at.name, action, marks: data, label: `${action || data.at(0) || el.tagName.toLowerCase()} "${words.trim().replaceAll(/\s+/gu, " ").slice(0, 50)}"`, off, rank: last(), pages });
  }
  return { surfaces: [...surfaces.values()].toSorted((a, b) => b.level - a.level).map(({ level: _level, ...s }) => s), buttons };
}

/** Waits until a press has had its effect: no window opening or closing, and the page still for a moment. */
const settle = (/** @type {Page} */ page) => page.evaluate(async () => {
  const STILL = 120;
  const LONGEST = 4000;
  const { instances, api } = /** @type {any} */ (foundry).applications;
  const { RENDERED, NONE } = api.ApplicationV2.RENDER_STATES;
  const from = performance.now();
  let moved = from;
  const watch = new MutationObserver(() => {
    moved = performance.now();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  const busy = () => [...instances.values()].some((/** @type {any} */ a) => a.state !== RENDERED && a.state !== NONE);
  while (performance.now() - from < LONGEST && (busy() || performance.now() - moved < STILL)) {
    await new Promise((r) => {
      setTimeout(r, 20);
    });
  }
  watch.disconnect();
});

/**
 * Closes windows, by their id: the ones given, or every one with a frame.
 * @param {Page} page
 * @param {string[]} [ids]
 */
const shut = (page, ids) => page.evaluate(async (only) => {
  const { instances } = /** @type {any} */ (foundry).applications;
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
 * @param {() => Promise<void>} how.open opens the window; it makes the world ready first, where a press broke it
 * @param {string[]} how.literal see `look`
 * @param {(cls: string) => boolean} how.mine whether a window that comes up is pressed too: one that has a turn of its own is only closed
 * @param {(surface: string) => Promise<void>} [how.seen] called at each window's first sight
 * @returns {Promise<Record_>}
 */
export async function pressAll({ seat, seats, open, literal, mine, seen = () => Promise.resolve() }) {
  const { page } = seat;
  /** @type {Record_} */
  const out = { presses: [], said: [], left: [], greyed: [], windows: {}, pressed: {}, marks: [] };
  const read = seats.map((s) => s.problems.length);
  /** What the consoles said since this was last asked. */
  const heard = () => seats.flatMap((s, i) => {
    const fresh = s.problems.slice(read[i]).map((p) => `${s.name}: ${p}`);
    read[i] = s.problems.length;
    return fresh;
  });
  /** @type {Set<string>} */
  const done = new Set();
  /** @type {Map<string, Button & {how: "left"|"right"}>} what was seen and not pressed yet */
  const waits = new Map();
  /** @type {Map<string, Step[]>} the presses that brought a window up */
  const ways = new Map();
  /** @type {Map<string, number>} */
  const tries = new Map();
  /** @type {Map<string, string>} */
  const greyed = new Map();
  /** @type {Set<string>} the windows that would not close */
  const stay = new Set();
  /** @type {Step[]} the presses that led to what is on the screen */
  let way = [];

  /** Looks at the page, and notes what is new on it. */
  const now = async () => {
    const { surfaces, buttons } = await page.evaluate(look, literal);
    const own = surfaces.filter((s) => mine(s.cls));
    for (const s of own) {
      if (ways.has(s.name)) continue;
      ways.set(s.name, way);
      if (!s.foreign) out.windows[s.cls] = s.actions;
      else out.windows[s.cls] ??= [];
      await seen(s.name);
    }
    const live = buttons.filter((b) => own.some((s) => s.name === b.surface));
    for (const b of live) {
      if (b.off) {
        greyed.set(b.base, `${b.surface}: ${b.label}`);
        continue;
      }
      for (const how of /** @type {const} */ (["left", "right"])) if (!done.has(`${how} ${b.key}`)) waits.set(`${how} ${b.key}`, { ...b, how });
    }
    return { surfaces, own, buttons };
  };

  /** Presses one button, and keeps what was said. */
  const pressOne = async (/** @type {Button} */ b, /** @type {"left"|"right"} */ how, /** @type {number} */ at, again = false) => {
    const handle = (await page.evaluateHandle((n) => /** @type {any} */ (globalThis).__sotsPress[n], at)).asElement();
    if (!handle) return;
    await handle.evaluate((el) => {
      const root = /** @type {Element} */ (el).closest(".application");
      /** @type {any} */ (foundry).applications.instances.get(root?.id)?.bringToFront?.();
    });
    const byMouse = await handle.click({ button: how, timeout: REACH }).then(() => true, () => false);
    // covered, or gone from under the mouse: pressed as the keyboard would
    if (!byMouse) await handle.evaluate((el, type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })), how === "left" ? "click" : "contextmenu").catch(() => undefined);
    await settle(page);
    const said = heard();
    done.add(`${how} ${b.key}`);
    waits.delete(`${how} ${b.key}`);
    if (!again || said.length) out.presses.push({ on: b.surface, button: b.label, how, said, byMouse });
    const cls = b.surface.split(" ")[0];
    out.pressed[cls] = [...new Set([...(out.pressed[cls] ?? []), b.action])];
    out.marks = [...new Set([...out.marks, ...b.marks])];
  };

  /** Finds a button on what is open: where it stands, on another page of its window, or once its pen is down. */
  const find = async (/** @type {string} */ key) => {
    const seek = async () => (await page.evaluate(look, literal)).buttons;
    let buttons = await seek();
    const at = () => buttons.findIndex((b) => b.key === key && !b.off);
    const turn = async () => {
      const wanted = [...waits.values()].find((b) => b.key === key)?.pages ?? [];
      for (const tab of wanted) {
        await page.locator(`.sots-tabs ${tab}, nav ${tab}`).first().click({ timeout: REACH }).catch(() => undefined);
        await settle(page);
      }
      buttons = await seek();
    };
    if (at() < 0) await turn();
    if (at() < 0) {
      const pen = page.locator(".application.sots-extras .window-header > [aria-pressed=false]").last();
      if (await pen.count()) {
        await pen.click({ timeout: REACH }).catch(() => undefined);
        await settle(page);
        await turn();
      }
    }
    return at() < 0 ? null : { b: buttons[at()], n: at() };
  };

  /** Opens the first window anew, and goes the way to another from there. */
  const reach = async (/** @type {string} */ surface) => {
    await shut(page);
    stay.clear();
    way = [];
    await open();
    await settle(page);
    out.said.push(...heard());
    await now();
    for (const step of ways.get(surface) ?? []) {
      const on = await find(step.key);
      if (!on) return;
      way = [...way, step];
      await pressOne(on.b, step.how, on.n, true);
      await now();
    }
  };

  await reach("");
  while (out.presses.length < MOST) {
    const { surfaces, own, buttons } = await now();
    // what has a turn of its own, or is Foundry's, is only closed; and so is what has nothing left
    const frames = await page.evaluate(() => [.../** @type {any} */ (foundry).applications.instances.values()].filter((a) => a.hasFrame).map((a) => String(a.id)));
    for (const id of stay) if (!frames.includes(id)) stay.delete(id);
    const spent = surfaces.filter((s) => !s.keep && !stay.has(s.app) && ![...waits.values()].some((w) => w.surface === s.name));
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
    // what closes the window is pressed last with the left button, anything else first
    const later = (/** @type {Button & {how: string}} */ b) => Number((b.how === "right") === (b.rank < LEAVES));
    const next = [...waits.values()].filter((w) => buttons.some((b) => b.key === w.key && !b.off)).toSorted((x, y) => level(x) - level(y) || x.rank - y.rank || later(x) - later(y)).at(0);
    if (next) {
      way = [...(ways.get(next.surface) ?? []), { key: next.key, how: next.how }];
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
      if (![...done].some((k) => k.startsWith(`${lost.how} ${lost.base}|`))) out.left.push(`${lost.surface}: ${lost.label}, ${lost.how}`);
      continue;
    }
    await reach(lost.surface);
    const on = await find(lost.key);
    if (on) {
      way = [...(ways.get(lost.surface) ?? []), { key: lost.key, how: lost.how }];
      await pressOne(on.b, lost.how, on.n);
    }
  }
  if (waits.size) out.left.push(...[...waits.values()].map((w) => `${w.surface}: ${w.label}, ${w.how}`));
  await shut(page);
  await settle(page);
  out.said.push(...heard());
  out.greyed = [...greyed.entries()].filter(([base]) => ![...done].some((k) => k.slice(k.indexOf(" ") + 1).startsWith(`${base}|`))).map(([, says]) => says);
  return out;
}
