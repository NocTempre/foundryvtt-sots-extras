/**
 * What a page still has to do: asked of the server and not answered, being
 * drawn or closed, or set to come in a moment. With it a press is over when its
 * effect is, and no fixed wait stands in for that.
 */

/** @typedef {{open: Map<string, number>, timers: Map<number, number>, often: Map<string, number>, last: number, what: string, later: typeof setTimeout, log: any[][]}} Work open: what is under way, and since when; last, what: the last change, and what it was; later: a timer that is not counted */

/**
 * Runs in the page, once.
 * @param {boolean} isKept whether each thing is written down with its time too
 */
export function watchWork(isKept) {
  const g = /** @type {any} */ (globalThis);
  if (g.__sotsWork) return;
  /** A timer longer than this is a clock's, not a press's. */
  const SOON = 300;
  /** One set this often after one press goes on by itself. */
  const OFTEN = 5;
  const later = g.setTimeout.bind(g);
  const stop = g.clearTimeout.bind(g);
  /** @type {Work} */
  const work = { open: new Map(), timers: new Map(), often: new Map(), last: performance.now(), what: "", later, log: [] };
  g.__sotsWork = work;
  const say = (/** @type {any[]} */ ...what) => {
    if (isKept) work.log.push([Math.round(performance.now() * 10) / 10, ...what]);
  };
  let n = 0;
  const begin = (/** @type {string} */ what) => {
    const id = `${++n} ${what}`;
    work.open.set(id, performance.now());
    say("begin", id);
    return () => {
      work.open.delete(id);
      work.last = performance.now();
      work.what = what;
      say("end", id);
    };
  };

  const send = g.game.socket.emit;
  g.game.socket.emit = function emit(/** @type {any[]} */ ...args) {
    const answer = args.at(-1);
    if (typeof answer !== "function") return send.apply(this, args);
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
      say("rang", id);
      fn(...args);
    }, ms);
    if (times <= OFTEN) work.timers.set(id, performance.now());
    if (isKept) say("timer", id, ms, String(new Error("x").stack).split("\n").slice(2, 4).map((l) => l.trim().replace(/^at /u, "").replace(/https?:\/\/[^/]+/u, "")).join(" < "));
    return id;
  };
  g.clearTimeout = (/** @type {number} */ id) => {
    if (work.timers.delete(id)) say("cleared", id);
    stop(id);
  };

  new MutationObserver((all) => {
    const { target } = /** @type {MutationRecord} */ (all[0]);
    const at = target instanceof Element ? target : target.parentElement;
    work.last = performance.now();
    work.what = `${at?.closest("[id]")?.id} ${at?.className}`;
    say("changed", all.length, work.what.slice(0, 60));
  }).observe(document.body, { childList: true, subtree: true });
  if (!isKept) return;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) work.log.push([Math.round(e.startTime), "long", Math.round(e.duration)]);
  }).observe({ entryTypes: ["longtask"] });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) work.log.push([Math.round(e.startTime), "load", Math.round(e.duration), new URL(e.name).pathname.slice(-60)]);
  }).observe({ entryTypes: ["resource"] });
}

/**
 * Runs in the page: waits until nothing is under way and the page was still
 * for a moment. What outlasts a longer stillness waits for something else,
 * such as an answer from the other seat, and is not waited for again.
 * @returns {Promise<string>} what still moved, if it gave up
 */
export async function workDone() {
  const STILL = 30;
  const OUTLASTS = 400;
  const LONGEST = 2000;
  const g = /** @type {any} */ (globalThis);
  const work = /** @type {Work} */ (g.__sotsWork);
  const { instances, api } = g.foundry.applications;
  const { RENDERED, NONE } = api.ApplicationV2.RENDER_STATES;
  g.__sotsStuck ??= new WeakSet();
  const unready = () => [...instances.values()].filter((/** @type {any} */ a) => a.state !== RENDERED && a.state !== NONE && !g.__sotsStuck.has(a));
  const from = performance.now();
  for (;;) {
    const now = performance.now();
    const still = now - Math.max(work.last, from);
    const late = unready();
    if (now - from > LONGEST) {
      for (const app of late) g.__sotsStuck.add(app);
      work.open.clear();
      work.timers.clear();
      return late.length ? `never done opening or closing: ${late.map((app) => app.id).join(", ")}` : work.what;
    }
    if (still > OUTLASTS && !late.length) {
      work.open.clear();
      work.timers.clear();
    }
    if (still > STILL && !late.length && !work.open.size && !work.timers.size) return "";
    await new Promise((r) => {
      work.later(r, 5);
    });
  }
}
