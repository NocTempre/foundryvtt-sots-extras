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

import { aim, hoverless, loadDice, look, turnTo } from "./in-page.mjs";
import { partKnown, settingsIn } from "./known.mjs";
import { watchWork, workDone } from "./work.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{page: Page, problems: string[], name: string}} Seat */
/** @typedef {import("./in-page.mjs").Button} Button */
/** @typedef {import("./in-page.mjs").Surface} Surface */
/** @typedef {{on: string, button: string, how: "left"|"right", said: string[], known?: string[], byMouse: boolean, ms: number, restless: string}} Press known: what is Foundry's own (known.mjs); restless: what still moved when the wait for it ended */
/** @typedef {{presses: Press[], done: string[], came: string[], said: string[], left: {id: string, says: string}[], waiting: string[], greyed: string[], windows: Record<string, string[]>, pressed: Record<string, string[]>, marks: string[], ways: Ways}} Record_ */
/** @typedef {{key: string, how: "left"|"right", turns?: boolean, pick?: string}} Step turns: whether it may have changed its whole window; pick: what was picked of a list */
/** @typedef {Button & {how: "left"|"right", way: Step[], trail: Step[], isCut?: boolean, born: number}} Waiting isCut: of a longer trail, only what matters most is left; born: after how many presses it was first seen; way: the presses that showed it, one from another; trail: all of them since the world was put back */

/** @typedef {{trail: Step[], at: any, failed: Set<string>}} Mark a world kept on the way: after which presses, what `open` puts it back by, and the buttons it did not lead to */

/** @typedef {{steps: Step[], buttons: {id: string, button: Button, how: "left"|"right", way: number[], trail: number[], isCut: boolean}[]}} Ways how each button that was seen is come to, each step by its place in the list of steps */

/** The most presses on one window: more is a loop. */
const MOST = 3000;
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

/** The trail a last try goes over: the whole of a short one; of a longer one what changed its window, and its last presses. */
const shorten = (/** @type {Waiting} */ { trail, isCut = false }) => {
  if (trail.length <= LONG) return { trail, isCut };
  return { trail: [...trail.slice(0, -LAST).filter((step) => step.turns).slice(-LAST), ...trail.slice(-LAST)], isCut: true };
};

/** What was seen and how it is come to, small enough to keep: a run of named buttons goes straight to them. */
const packWays = (/** @type {Map<string, Waiting>} */ met) => {
  /** @type {Map<Step, number>} */
  const at = new Map();
  const place = (/** @type {Step} */ step) => {
    if (!at.has(step)) at.set(step, at.size);
    return at.get(step) ?? 0;
  };
  const buttons = [...met.entries()].map(([id, { how, way, trail, isCut, born: _born, ...button }]) => {
    const short = shorten({ ...button, how, way, trail, isCut, born: 0 });
    return { id, button, how, way: way.map(place), trail: short.trail.map(place), isCut: short.isCut };
  });
  return { steps: [...at.keys()], buttons };
};

/**
 * The buttons of an earlier run that go by a name, each with its way.
 * @param {Ways|undefined} ways
 * @param {(says: string) => boolean} isNamed
 * @returns {Waiting[]}
 */
export function named(ways, isNamed) {
  const steps = (/** @type {number[]} */ list) => list.flatMap((n) => ways?.steps[n] ?? []);
  return (ways?.buttons ?? []).filter((b) => isNamed(saysOf(b.button, b.how))).map(({ button, how, way, trail, isCut }) => ({ ...button, how, way: steps(way), trail: steps(trail), isCut, born: 0 }));
}

const isSame = (/** @type {Step} */ a, /** @type {Step|undefined} */ b) => a.key === b?.key && a.how === b.how && a.pick === b.pick;
/** Where in a trail the way began that led to its end: each press of the way is the last of its kind there. */
const wayFrom = (/** @type {Waiting} */ { way, trail }) => {
  let at = trail.length;
  for (const step of [...way].reverse()) {
    at = trail.slice(0, at).findLastIndex((x) => x.key === step.key && x.how === step.how);
    if (at < 0) return -1;
  }
  return at;
};

/** How the report writes a button. */
const saysOf = (/** @type {Button} */ b, /** @type {string} */ how) => `${b.surface}: ${b.label}, ${how}`;

/** Puts into a page what a press needs there, once in each. */
const ready = async (/** @type {Page} */ page, /** @type {string[]} */ literal) => {
  await page.evaluate(watchWork);
  // sent with each press, it would be read anew each time
  await page.evaluate(`globalThis.__sotsIn ??= { look: ${look.toString()}, literal: ${JSON.stringify(literal)}, shown: null }`);
};

/** Runs in the page: what can be pressed on it, or null where nothing changed since it was last looked at. */
const glance = (/** @type {boolean} */ isAnew) => {
  const g = /** @type {any} */ (globalThis);
  const { __sotsIn: own, __sotsWork: work } = g;
  work.read();
  if (!isAnew && !work.isNew && own.isSeen) return null;
  work.isNew = false;
  own.isSeen = true;
  const shown = own.look(own.literal);
  // what looking itself changed
  work.forget();
  return shown;
};

/** Waits until a press has had its effect, by what the page still has to do. Says what still moved, if it gave up, and whether the server was asked. */
const settle = async (/** @type {Page} */ page, /** @type {{n: number, type: string}|null} */ press = null) => {
  const under = LOADS.get(page);
  let end = await page.evaluate(workDone, press);
  for (let i = 0; i < 100 && under?.size; i++) {
    await new Promise((r) => {
      setTimeout(r, 10);
    });
    if (!under.size) end = { ...await page.evaluate(workDone, null), isGot: end.isGot };
  }
  // one that never ends is not waited for again
  under?.clear();
  return end;
};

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
 * @param {(at?: any) => Promise<boolean>} how.open puts the world back as it was, or as it was kept on the way, and opens the window; says whether it could
 * @param {() => Promise<any>} [how.mark] keeps the world as it is now, for `open` to put back
 * @param {string[]} how.literal see `look`
 * @param {(cls: string) => boolean} how.mine whether a window that comes up is pressed too: one that has a turn of its own is only closed
 * @param {string[]} [how.pressed] what an earlier window's turn pressed already, as its `done` says: not pressed again
 * @param {Waiting[]} [how.only] presses these alone, and goes straight to each (see `named`)
 * @param {(surface: string) => Promise<void>} [how.seen] called at each window's first sight
 * @param {(sofar: () => Record_, press: Press) => void} [how.note] called after each press, to keep what is known if the run is cut off
 * @param {number} [how.until] when to stop, as Date.now() counts
 * @returns {Promise<Record_>}
 */
export async function pressAll({ seat, seats, open, mark, literal, mine, pressed = [], only, seen = () => Promise.resolve(), note = () => undefined, until = Infinity }) {
  const { page } = seat;
  /** @type {Record_} */
  const out = { presses: [], done: [], came: [], said: [], left: [], waiting: [], greyed: [], windows: {}, pressed: {}, marks: [], ways: { steps: [], buttons: [] } };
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
  /** @type {Map<string, Waiting>} all that was seen */
  const known = new Map();
  for (const w of only ?? []) waits.set(`${w.how} ${w.key}`, w);
  const wanted = only && new Set(waits.keys());
  /** @type {Map<string, string[]>} the pages each button stands on, also once it is pressed */
  const pagesOf = new Map();
  for (const w of only ?? []) pagesOf.set(w.key, w.pages);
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
  /** @type {Set<Mark>} what many presses made of the world, so that they are gone over once and not for each button they lead to */
  const marks = new Set();
  /** @type {Step[]} the presses that led to what is on the screen */
  let way = [];
  /** @type {Step[]} every press since the world was put back */
  let trail = [];
  /** @type {ReturnType<typeof look>} what the page showed when it last changed */
  let shown = { surfaces: [], buttons: [], frames: [] };

  /** Looks at the page, if it changed since the last look. */
  const see = async (isAnew = false) => {
    shown = await page.evaluate(glance, isAnew) ?? shown;
    return shown;
  };

  /** All that is known by now. */
  const sofar = () => ({
    ...out,
    done: [...settled],
    ways: packWays(known),
    came: [...done],
    waiting: [...waits.values()].map((w) => saysOf(w, w.how)),
    greyed: [...greyed.entries()].filter(([base]) => ![...done].some((k) => k.slice(k.indexOf(" ") + 1).startsWith(`${base}|`))).map(([, says]) => says),
  });

  /** Looks at the page, and notes what is new on it. */
  const now = async (isAnew = false) => {
    const { surfaces, buttons, frames } = await see(isAnew);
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
        if (!known.has(id)) known.set(id, { ...b, how, way, trail, born: 0 });
        if (!done.has(id) && (!wanted || wanted.has(id))) waits.set(id, { ...seenAt, ...b, how, way: seenAt.way, trail: seenAt.trail, born: seenAt.born });
      }
    }
    return { surfaces, own, buttons, frames };
  };

  /** Presses one button, and keeps what was said. */
  const pressOne = async (/** @type {Button} */ b, /** @type {"left"|"right"} */ how, /** @type {number} */ n, again = false, /** @type {string} */ wanted = "") => {
    const from = Date.now();
    const [{ pick, at }] = await Promise.all([page.evaluate(aim, { n, wanted }), ...seats.map((s) => s.page.evaluate(loadDice, `${how} ${b.key}`))]);
    const step = { key: b.key, how, turns: !b.again && b.rank >= LEAVES && b.rank < CLOSES, ...(pick ? { pick } : {}) };
    trail = [...trail, step];
    if (pick && way.at(-1)?.key === b.key) way = [...way.slice(0, -1), step];
    const popped = b.action === "detach" && how === "left" ? page.context().waitForEvent("page", { timeout: POPS }).catch(() => null) : null;
    if (at) await page.mouse.click(at.x, at.y, { button: how });
    const type = how === "left" ? "click" : "contextmenu";
    const { isAsked, isGot, ...first } = await settle(page, { n, type: pick === null ? type : "" });
    let { restless } = first;
    const other = await popped;
    // closed before its letters are in, it says that they failed
    await other?.waitForLoadState().then(() => other.evaluate(() => document.fonts.ready.then(() => undefined))).catch(() => undefined);
    if (other) await page.waitForFunction(() => [.../** @type {any} */ (globalThis).foundry.applications.instances.values()].some((app) => app.element && app.element.ownerDocument !== document), null, { timeout: POPS }).catch(() => undefined);
    if (popped) ({ restless } = await settle(page));
    // a sheet detached into a window of its own can close only once that has loaded
    const apart = page.context().pages().filter((other) => other !== page && !seats.some((s) => s.page === other));
    if (apart.length) {
      await Promise.all(apart.map((other) => other.waitForLoadState().catch(() => undefined)));
      ({ restless } = await settle(page));
    }
    // what the server was told reaches the other seat too, and what that seat says of it belongs to this press
    if (isAsked) await Promise.all(seats.map((s) => s.page).filter((x) => x !== page).map((x) => settle(x)));
    const lines = heard();
    const named = settingsIn(lines);
    const keys = named.length ? await page.evaluate((ids) => Object.fromEntries(ids.map((id) => [id, String(/** @type {any} */ (game).settings.storage.get("world")?.get(id)?.key ?? "")])), named) : {};
    const { said, known } = partKnown({ action: b.action, how }, lines, keys);
    done.add(`${how} ${b.key}`);
    if (!b.again) settled.add(`${how} ${b.key}`);
    waits.delete(`${how} ${b.key}`);
    const kept = { on: b.surface, button: b.label, how, said, ...(known.length ? { known } : {}), byMouse: isGot, ms: Date.now() - from, restless };
    if (!again || lines.length) out.presses.push(kept);
    const cls = b.of || b.surface.split(" ")[0];
    out.pressed[cls] = [...new Set([...(out.pressed[cls] ?? []), b.action])];
    out.marks = [...new Set([...out.marks, ...b.marks])];
    note(sofar, kept);
  };

  /** Finds a button as `find` does, on what is there now. */
  const findNow = async (/** @type {string} */ key, /** @type {Button[]|null} */ shown = null) => {
    const seek = async () => (await see()).buttons;
    let buttons = shown ?? await seek();
    const at = () => buttons.findIndex((b) => b.key === key && !b.off);
    const turn = async () => {
      const wanted = pagesOf.get(key) ?? [];
      for (const tab of wanted) {
        // two sheets of a kind may be open
        await page.evaluate(turnTo, `.sots-tabs ${tab}, nav ${tab}`);
        await settle(page);
      }
      buttons = await seek();
    };
    if (at() < 0) await turn();
    if (at() < 0) {
      if (await page.evaluate(turnTo, ".application.sots-extras .window-header > [aria-pressed=false]")) {
        await settle(page);
        await turn();
      }
    }
    return at() < 0 ? null : { b: buttons[at()], n: at() };
  };

  /**
   * Finds a button on what is open: where it stands, on another page of its window, or once its pen is down.
   * A window that is being drawn again shows none for a moment: before one is missed, that is waited for.
   * @param {string} key
   * @param {Button[]|null} [shown]
   */
  const find = async (key, shown = null) => {
    const on = await findNow(key, shown);
    if (on) return on;
    await settle(page);
    return findNow(key, (await see(true)).buttons);
  };

  /**
   * Finds the button of a step. A board that picks what it is for opens on another choice, with other fields, once
   * the world moved on: its list is the same one, and what was picked of it leads on to the board that was meant.
   * @param {Step} step
   * @param {Button[]|null} [shown]
   */
  const findStep = async (step, shown = null) => {
    const on = await find(step.key, shown);
    if (on || !step.pick) return on;
    const list = (/** @type {string} */ key) => key.replace(/ \([^|]*\)\|/u, "|");
    const { buttons } = await see();
    const n = buttons.findIndex((b) => !b.off && b.surface.startsWith("DialogV2") && list(b.key) === list(step.key));
    return n < 0 ? null : { b: buttons[n], n };
  };

  /** The world kept farthest along a trail. */
  const markOn = (/** @type {Step[]} */ steps) => [...marks].filter((m) => m.trail.length <= steps.length && m.trail.every((step, i) => isSame(step, steps[i]))).toSorted((a, b) => b.trail.length - a.trail.length).at(0);

  /**
   * Puts the world back, opens the first window anew, and goes over some presses from there.
   * @param {Step[]} steps
   * @param {{isCut?: boolean, from?: Mark, keepAt?: number}} [how] from: starts at a world kept on the way; keepAt: keeps the world before this one of the steps
   * @returns {Promise<boolean>} whether the world could be put back
   */
  const reach = async (steps, { isCut = false, from, keepAt = -1 } = {}) => {
    await shut(page);
    stay.clear();
    // what was detached closes with its sheet; what did not is left over, and would go on in the next world
    for (const other of page.context().pages()) if (other !== page && !seats.some((s) => s.page === other)) await other.close();
    [way, trail] = [[], []];
    if (!await open(from?.at)) {
      if (from) marks.delete(from);
      return false;
    }
    if (from) ({ trail } = from);
    await page.evaluate(hoverless);
    for (const s of seats) await ready(s.page, literal);
    await settle(page);
    out.said.push(...heard());
    await now();
    for (const [i, step] of steps.entries()) {
      if (i === keepAt && mark) marks.add({ trail, at: await mark(), failed: new Set() });
      // looking for the step before may have changed the page, also where that one was passed over
      const on = await findStep(step, shown.buttons);
      // of a trail cut short, what is not there is passed over
      if (!on && isCut) continue;
      if (!on) return true;
      way = [...way, step];
      await pressOne(on.b, step.how, on.n, true, step.pick);
      await now();
    }
    return true;
  };

  /**
   * Goes over all the presses that led to a button, from the start or from a world kept on the way, and keeps the world its own way starts in.
   * @param {Waiting} lost
   * @param {number} start where in its trail its way starts
   * @param {Mark} [from]
   */
  const goOver = (lost, start, from) => {
    const at = from?.trail.length ?? 0;
    const { trail: steps, isCut } = shorten({ ...lost, trail: lost.trail.slice(at) });
    return reach(steps, { isCut, from, keepAt: isCut || start <= 0 ? -1 : start - at });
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

  for (const s of seats) watchLoads(s.page);
  await reach([]);
  let isAnew = false;
  while (out.presses.length < MOST && Date.now() < until) {
    const { surfaces, own, buttons, frames } = await now(isAnew);
    // what has a turn of its own, or is Foundry's, is only closed; and so is what has nothing left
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
    // before anything is given up, the page is looked at once more, whether it changed or not, and once nothing on it is being drawn
    if (!next && !isAnew) {
      await settle(page);
      isAnew = true;
      continue;
    }
    isAnew = false;
    if (next) {
      way = [...next.way, { key: next.key, how: next.how }];
      await pressOne(next, next.how, buttons.findIndex((b) => b.key === next.key && !b.off));
      continue;
    }
    // nothing on the screen is left: back to what was closed on the way
    const isShown = (/** @type {Step} */ step) => buttons.some((b) => b.key === step.key && !b.off);
    // first what one more press may bring back, then what lies farther along a way that starts here, and then the rest
    const near = (/** @type {[string, Waiting]} */ [id, w]) => (tries.has(id) ? Infinity : [...w.way].reverse().findIndex(isShown) + 1 || LONG);
    const [id, lost] = [...waits.entries()].toSorted((a, b) => near(a) - near(b) || 0).at(0) ?? [];
    if (!id || !lost) break;
    const tried = (tries.get(id) ?? 0) + 1;
    tries.set(id, tried);
    if (tried > TRIES) {
      waits.delete(id);
      // the same button was pressed in another state: this one was only passing
      if (![...done].some((k) => k.startsWith(`${lost.how} ${lost.base}|`))) out.left.push({ id: `${lost.how} ${lost.base}`, says: saysOf(lost, lost.how) });
      continue;
    }
    // a button on the way to it may still be there: from there on, where all the way from the start takes many
    if (tried === 1) {
      const from = lost.way.findLastIndex(isShown);
      for (const [i, step] of lost.way.entries()) {
        if (i < (from < 0 ? lost.way.length - 1 : from)) continue;
        const at = await findStep(step);
        if (!at) break;
        way = lost.way.slice(0, i + 1);
        await pressOne(at.b, step.how, at.n, true, step.pick);
        if (i === lost.way.length - 1) await missed(lost, "way", tried);
        else await now();
      }
    }
    let on = await find(lost.key);
    if (!on) {
      const start = lost.isCut ? -1 : wayFrom(lost);
      const kept = start < 0 ? undefined : markOn(lost.trail.slice(0, start));
      // what the presses before its way made of the world was kept for another button: only the way is left to go
      const isMade = kept?.trail.length === start && !kept.failed.has(id);
      if (kept && isMade && await reach(lost.trail.slice(start), { from: kept })) on = await find(lost.key);
      if (!on) {
        if (kept && isMade) kept.failed.add(id);
        // the second try goes all the way it came, where one press alone does not show it
        const by = tried === 2 ? "trail" : "way";
        if (by === "way") await reach(lost.way);
        else if (!await goOver(lost, start, isMade ? undefined : kept)) await goOver(lost, start);
        await missed(lost, by, tried);
        on = await find(lost.key);
      }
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
