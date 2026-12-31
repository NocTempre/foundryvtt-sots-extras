/**
 * What a page still has to do: asked of the server and not answered, being
 * drawn or closed, or set to come in a moment. With it a press is over when its
 * effect is, and no fixed wait stands in for that.
 */

/** @typedef {{open: Map<string, number>, timers: Map<number, number>, often: Map<string, number>, last: number, what: string, later: typeof setTimeout, opened: Window[], isAsked: boolean, isNew: boolean, read: () => void, forget: () => void}} Work isAsked: whether the server was asked anything since the last press; isNew: whether the page changed since it was last looked at; read: takes in what changed by now; forget: passes over what the test itself just changed; open: what is under way, and since when; last, what: the last change, and what it was; later: a timer that is not counted; opened: the windows opened since the last press */

/**
 * Runs in the page, once.
 */
export function watchWork() {
  const g = /** @type {any} */ (globalThis);
  if (g.__sotsWork) return;
  /** A timer longer than this is a clock's, not a press's. */
  const SOON = 300;
  /** One set this often after one press goes on by itself. */
  const OFTEN = 5;
  const later = g.setTimeout.bind(g);
  const stop = g.clearTimeout.bind(g);
  /** @type {Work} */
  const work = { open: new Map(), timers: new Map(), often: new Map(), last: performance.now(), what: "", later, opened: [], isAsked: false, isNew: true, read: () => undefined, forget: () => undefined };
  g.__sotsWork = work;
  let n = 0;
  const begin = (/** @type {string} */ what) => {
    const id = `${++n} ${what}`;
    work.open.set(id, performance.now());
    return () => {
      work.open.delete(id);
      work.last = performance.now();
      work.what = what;
    };
  };

  const pop = g.open;
  g.open = (/** @type {any[]} */ ...args) => {
    const win = pop.apply(g, args);
    if (win) work.opened.push(win);
    return win;
  };

  const send = g.game.socket.emit;
  g.game.socket.emit = function emit(/** @type {any[]} */ ...args) {
    const answer = args.at(-1);
    // the clocks of the two are set by each other all the time
    if (typeof answer !== "function" || args[0] === "time") return send.apply(this, args);
    work.isAsked = true;
    const end = begin(`asked ${args[0]} ${args[1]?.type ?? ""} ${args[1]?.action ?? ""}`);
    return send.apply(this, [...args.slice(0, -1), (/** @type {any[]} */ ...said) => {
      end();
      return answer(...said);
    }]);
  };

  const proto = g.foundry.applications.api.ApplicationV2.prototype;
  for (const name of ["render", "close"]) {
    const was = proto[name];
    proto[name] = function timed(/** @type {any[]} */ ...args) {
      const end = begin(`${name} ${this.constructor.name}`);
      const out = was.apply(this, args);
      Promise.resolve(out).then(end, end);
      return out;
    };
  }

  g.setTimeout = (/** @type {any} */ fn, /** @type {number} */ ms = 0, /** @type {any[]} */ ...args) => {
    if (typeof fn !== "function" || ms > SOON) return later(fn, ms, ...args);
    const by = String(fn).slice(0, 200);
    const times = (work.often.get(by) ?? 0) + 1;
    work.often.set(by, times);
    const id = later(() => {
      work.timers.delete(id);
      fn(...args);
    }, ms);
    if (times <= OFTEN) work.timers.set(id, performance.now());
    return id;
  };
  g.clearTimeout = (/** @type {number} */ id) => {
    work.timers.delete(id);
    stop(id);
  };

  // Foundry's own meters, a card's age and the tooltip go on changing by themselves
  const PASSING = "#fps, #latency, #tooltip, .message-timestamp";
  const take = (/** @type {MutationRecord[]} */ all) => {
    for (const { type, target } of all) {
      const at = target instanceof Element ? target : target.parentElement;
      if (at?.closest(PASSING)) continue;
      work.isNew = true;
      // what a frame moves is no work
      if (type !== "childList") continue;
      work.last = performance.now();
      work.what = `${at?.closest("[id]")?.id} ${at?.className}`;
    }
  };
  const watch = new MutationObserver(take);
  watch.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
  work.read = () => {
    take(watch.takeRecords());
  };
  work.forget = () => {
    watch.takeRecords();
  };
  // ticked or picked, a field changes nothing the page is written in
  for (const type of ["input", "change", "toggle"]) {
    document.addEventListener(type, () => {
      work.isNew = true;
    }, { capture: true });
  }
}

/** Runs in the page, once: a movement that only closes or slides something takes no time, but still comes to its end as Foundry waits for it to. */
export function makeSwift() {
  if (document.querySelector("#sots-swift")) return;
  const swift = document.createElement("style");
  swift.id = "sots-swift";
  swift.textContent = "*, ::before, ::after { transition-duration: 1ms !important; transition-delay: 0s !important; }";
  document.head.append(swift);
}

/**
 * Runs in the page: takes a press to its end, and waits until nothing is under
 * way and two frames passed without a change. What outlasts a longer stillness
 * waits for something else, such as an answer from the other seat, and is not
 * waited for again.
 * @param {{n: number, type: string}|null} press the button that was just pressed, and what the mouse should have told it; no type for a list
 * @returns {Promise<{restless: string, isAsked: boolean, isGot: boolean, isApart: boolean}>} restless: what still moved, if it gave up; isAsked: whether the server was; isGot: whether the mouse reached the button; isApart: whether a window of the system's opened
 */
export async function workDone(press) {
  const FRAMES = 2;
  /** A page nobody sees draws no frames. */
  const UNSEEN = 20;
  const OUTLASTS = 400;
  const LONGEST = 2000;
  const g = /** @type {any} */ (globalThis);
  const work = /** @type {Work} */ (g.__sotsWork);
  const { instances, api } = g.foundry.applications;
  const { RENDERED, NONE } = api.ApplicationV2.RENDER_STATES;
  g.__sotsStuck ??= new WeakSet();
  let isGot = true;
  if (press) {
    isGot = Boolean(g.__sotsGot) || !press.type;
    g.__sotsGot = false;
    // covered, or gone from under the mouse: pressed as the keyboard would
    if (!isGot) g.__sotsPress[press.n].dispatchEvent(new MouseEvent(press.type, { bubbles: true, cancelable: true }));
    // what the pointer brought goes with it
    work.read();
    for (const el of document.querySelectorAll(".sots-hover")) el.classList.remove("sots-hover");
    work.forget();
  }
  const unready = () => [...instances.values()].filter((/** @type {any} */ a) => {
    const isDone = a.state === RENDERED || a.state === NONE;
    // one that came to its end after all is waited for again
    if (isDone) g.__sotsStuck.delete(a);
    return !isDone && !g.__sotsStuck.has(a);
  });
  const frame = () => new Promise((r) => {
    requestAnimationFrame(r);
    work.later(r, UNSEEN);
  });
  const from = performance.now();
  const end = (/** @type {string} */ restless) => ({ restless, isAsked: work.isAsked, isGot, isApart: work.opened.length > 0 });
  let [quiet, last] = [0, work.last];
  for (;;) {
    await frame();
    work.read();
    const now = performance.now();
    const late = unready();
    if (now - from > LONGEST) {
      for (const app of late) g.__sotsStuck.add(app);
      work.open.clear();
      work.timers.clear();
      return end(late.length ? `never done opening or closing: ${late.map((app) => app.id).join(", ")}` : work.what);
    }
    if (now - Math.max(work.last, from) > OUTLASTS && !late.length) {
      work.open.clear();
      work.timers.clear();
    }
    quiet = work.last !== last || late.length || work.open.size || work.timers.size ? 0 : quiet + 1;
    last = work.last;
    if (quiet >= FRAMES) return end("");
  }
}

/**
 * Runs in the page: waits until each window that was opened holds what was detached into it, with all its letters in.
 * Foundry warns of every font it still fetches as such a window closes.
 * @param {number} most how long it waits, in milliseconds
 * @returns {Promise<string>} what was still missing, if it gave up
 */
export async function detachDone(most) {
  const g = /** @type {any} */ (globalThis);
  // outside the smoke nobody takes them off the list, and a page opened to read is on it too: all sheets that are apart, then
  const work = /** @type {Work} */ (document.querySelector("#sots-swift") ? g.__sotsWork : { opened: [...g.foundry.applications.detached.windows.values()].map(({ window: win }) => win), later: setTimeout.bind(g) });
  const families = Object.entries(g.CONFIG.fontDefinitions ?? {}).map(([name, font]) => ({ name, faces: font.fonts?.length ?? 0 }));
  const missing = (/** @type {Window} */ win) => {
    if (win.closed) return "";
    if (![...g.foundry.applications.instances.values()].some((/** @type {any} */ app) => app.element?.ownerDocument === win.document)) return "its sheet";
    const faces = [...win.document.fonts].map((face) => face.family.replaceAll(/["']/gu, ""));
    const late = families.find(({ name, faces: all }) => faces.filter((f) => f === name).length < all);
    if (late) return `the font ${late.name}`;
    return win.document.fonts.status === "loaded" ? "" : "its fonts";
  };
  const from = performance.now();
  for (;;) {
    const left = work.opened.map(missing).find(Boolean) ?? "";
    if (!left || performance.now() - from > most) {
      work.opened = [];
      return left && `a detached window without ${left}`;
    }
    await new Promise((r) => {
      work.later(r, 50);
    });
  }
}
