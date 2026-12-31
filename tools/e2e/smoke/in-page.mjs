/** What the smoke runs in the page: none of it may name anything outside its own function. */

/** of: the class of the window it belongs to, where it stands apart from it */
/** @typedef {{key: string, base: string, surface: string, action: string, marks: string[], label: string, of: string, off: boolean, rank: number, part: string, pages: string[], again: boolean}} Button again: pressed in each window's turn anew, since what comes after it differs */
/** @typedef {{name: string, cls: string, app: string, keep: boolean, foreign: boolean, actions: string[]}} Surface */

/**
 * Everything that can be pressed now, on what is the module's. Runs in the page, and leaves the elements in `__sotsPress`.
 * @param {string[]} literal the attributes the module's own files write out whole, as `name=value`: only these values, and a few names', tell buttons apart
 * @returns {{surfaces: Surface[], buttons: Button[], frames: string[]}} frames: the ids of all windows, Foundry's too
 */
export function look(literal) {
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
    // a press of its own may change what its window would list now, while the menu is still on its way out
    g.__sotsMenus ??= new WeakMap();
    const had = g.__sotsMenus.get(menu.querySelector("li"));
    if (had) return had;
    const lines = [...menu.querySelectorAll("li")].map((li) => li.textContent.trim());
    for (const app of [...instances.values()].reverse()) {
      if (!app.element?.matches?.(".sots-extras") || !app._headerControlButtons) continue;
      const does = new Map([...app._headerControlButtons()].map((c) => [String(g.game.i18n.localize(c.label)).trim(), String(c.action ?? "")]));
      if (!lines.length || !lines.every((x) => does.has(x))) continue;
      const own = { cls: classOf(app), does };
      g.__sotsMenus.set(menu.querySelector("li"), own);
      return own;
    }
    return null;
  };

  /** @type {Map<string, Surface & {level: number}>} */
  const surfaces = new Map();
  /** @type {Map<Element, Surface & {level: number}>} the module's own windows that were named already */
  const named = new Map();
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
    const had = named.get(root);
    if (had) return had;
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
    const at = { name: `${cls}${said}`, cls, app: root.id, keep: !app.hasFrame, foreign: false, actions, level: app.hasFrame ? 1000 + level : level };
    named.set(root, at);
    return at;
  };

  /** @type {Element[]} */
  g.__sotsPress = [];
  /** @type {Button[]} */
  const buttons = [];
  const pressable = "button, summary, a, [data-action], input[type=checkbox], input[type=radio], input[type=button], input[type=submit], select, #context-menu li";
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(pressable))) {
    if (el.matches("option, textarea, form, input:not([type=checkbox], [type=radio], [type=button], [type=submit])")) continue;
    // a list with nothing else to pick
    if (el instanceof HTMLSelectElement && el.options.length < 2) continue;
    // the list of Foundry's own that holds the button itself
    if (el.matches("li.header-control") && el.querySelector("button")) continue;
    const at = surfaceOf(el);
    const app = at?.app ? instances.get(at.app) : null;
    // one on its way out is no window any more; what is not the module's is most of the page, and need not be measured
    if (!at || (app && app.state !== api.api.ApplicationV2.RENDER_STATES.RENDERED) || !shows(el)) continue;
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
  return { surfaces: [...surfaces.values()].toSorted((a, b) => b.level - a.level).map(({ level: _level, ...s }) => s), buttons, frames: [...instances.values()].filter((app) => app.hasFrame).map((app) => String(app.id)) };
}

/** Runs in the page: what the module's styles show under the pointer alone also shows for a class, so that `look` sees it and a press can reach it. */
export const hoverless = () => {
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
export const loadDice = (/** @type {string} */ by) => {
  const PRIME = 2_147_483_647;
  let n = 1;
  for (const c of by) n = (n * 31 + (c.codePointAt(0) ?? 0)) % PRIME;
  /** @type {any} */ (CONFIG).Dice.randomUniform = () => {
    n = ((n || 1) * 48_271) % PRIME;
    return n / PRIME;
  };
};

/** Runs in the page: readies a button to be pressed, and says where the mouse finds it; no place, if something covers it. */
export const aim = async (/** @type {{n: number, wanted: string}} */ { n, wanted }) => {
  const HIDDEN = 250;
  const g = /** @type {any} */ (globalThis);
  const el = /** @type {HTMLElement} */ (g.__sotsPress[n]);
  const work = g.__sotsWork;
  work.often.clear();
  work.opened = [];
  work.isAsked = false;
  g.foundry.applications.instances.get(el.closest(".application")?.id)?.bringToFront?.();
  // as the pointer would, it brings up what waits for it
  work.read();
  for (let at = /** @type {Element|null} */ (el); at; at = at.parentElement) at.classList.add("sots-hover");
  work.forget();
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

/** Runs in the page: clicks what turns a window to where a button stands, whatever lies over it, since that is not the press on trial. Says how many there were. */
export const turnTo = (/** @type {string} */ which) => {
  const all = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(which)]);
  for (const el of all) el.click();
  return all.length;
};
