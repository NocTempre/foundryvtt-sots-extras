/**
 * One import of several books and sites, one after another. It runs outside
 * the window, so closing that does not stop it. One that fails is noted and
 * the rest goes on; an entry not read in full is left out and listed.
 */
import { entryItems, readSite, sites, sourceOfSite, writeArticles } from "./article-import.mjs";
import { importBook } from "./book-import.mjs";
import { recognise, registers } from "./book-pages.mjs";
import { groupOf, missedOf, reviewBook } from "./book-review.mjs";
import { SCHEMA } from "./register.mjs";
import { held } from "./shelf.mjs";
import { Keeper } from "./keep.mjs";
import { percentOf } from "./report-math.mjs";
import { noteReport, report } from "./report.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./report.mjs").SourceRow} SourceRow */
/** @typedef {{key: string, label: string, low: boolean, misses: string[]}} Item an entry as the inspection lists it */
/** @typedef {{id: string, label: string, size: number, site?: import("./article-import.mjs").Site, skip?: Set<string>, read?: import("./article-import.mjs").Read[]}} Job read: a site's articles as the inspection has them, so it is not asked again; skip: what the GM left unticked; without it, all but what is not read in full */
/** @typedef {{n: number, stopped: boolean, left: {key: string, name: string, uuid: string, why: string}[]}} Brought */
/** @typedef {(what: string, share: number) => Promise<boolean>} Step says what is brought in now and how much of the source is done; false: stop here */

/** What goes wrong in a way the GM can act on, in words. */
class Trouble extends Error {}

/**
 * The PDFs picked on this computer, by book, until the page is left.
 * @type {Map<string, File>}
 */
export const picked = new Map();

/** @typedef {{jobs: Job[], sources: SourceRow[], at: number, part: number, doing: string, stop: boolean}} Run */

/** The import under way, if one is. */
const now = { run: /** @type {Run|null} */ (null) };
/** @type {Set<() => void>} */
const watchers = new Set();

/** Calls a window back whenever the import has moved on. */
export const watch = (/** @type {() => void} */ on) => watchers.add(on);
export const unwatch = (/** @type {() => void} */ on) => watchers.delete(on);
const tell = () => {
  for (const on of watchers) on();
};

/** How the import now running stands; null when none is. */
export const running = () => now.run && { sources: now.run.sources, at: now.run.at, doing: now.run.doing, stopping: now.run.stop, percent: percentOf(now.run.jobs.map((j) => j.size), now.run.at, now.run.part) };

/** The world setting that says which GM's page imports now, for the others. */
const UNDER_WAY = "importUnderWay";
/** This page's own name there, the same after a reload: the import it broke off then holds nobody up. */
const PAGE = (() => {
  const kept = `${MODULE_ID}.page`;
  const [visit] = /** @type {PerformanceNavigationTiming[]} */ (performance.getEntriesByType("navigation"));
  // a second tab may start with the first one's notes, but it was not reloaded
  const name = (visit.type === "reload" && sessionStorage.getItem(kept)) || foundry.utils.randomID();
  sessionStorage.setItem(kept, name);
  return name;
})();
/** How often it says it still runs, and how long its word holds: a page behind another may speak once a minute. */
const BEAT = 15_000;
const HOLDS = 90_000;
const clock = () => game.time?.serverTime ?? Date.now();
const wait = { timer: 0 };

const said = () => /** @type {{page?: string, at?: number}} */ (game.settings?.get(MODULE_ID, UNDER_WAY) ?? {});
/** How long the word of the page that imports still holds. */
const holds = () => (said().at ?? 0) + HOLDS - clock();

/** Whether another page imports into this world now. */
export function elsewhere() {
  const { page = "" } = said();
  return page !== "" && page !== PAGE && holds() > 0;
}

/** Tells the windows how another page's import stands, and once more when its word has run out. */
function heard() {
  clearTimeout(wait.timer);
  if (elsewhere()) wait.timer = window.setTimeout(heard, holds() + 1);
  tell();
}

const say = (/** @type {{page?: string, at?: number}} */ value) => game.settings?.set(MODULE_ID, UNDER_WAY, value);
const speak = () => say({ page: PAGE, at: clock() });

export function registerRun() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, UNDER_WAY, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {}, onChange: heard }));
  });
  Hooks.once("ready", () => {
    if (said().page === PAGE) void say({});
    else heard();
  });
}

/** Stops the import after the entry it is on; what came in stays. */
export function stopRun() {
  if (now.run) now.run.stop = true;
  tell();
}

/** Every book that can be read and every site, as an import takes them; `missing` are the books without a PDF. */
export async function everything() {
  const [regs, all, there] = await Promise.all([registers(), sites(), held()]);
  const books = regs.filter((r) => r.schema === SCHEMA).map((r) => ({ id: r.book.id, label: r.book.label, size: Object.keys(r.entries).length }));
  const ready = (/** @type {Job} */ b) => there.has(b.id) || picked.has(b.id);
  const web = all.map((site) => ({ id: sourceOfSite(site).book.id, label: site.site.label, size: Object.keys(site.articles).length, site }));
  return { jobs: /** @type {Job[]} */ ([...books.filter(ready), ...web]), missing: books.filter((b) => !ready(b)) };
}

/** What was not found, as a sentence. */
const whyOf = (/** @type {string[]} */ misses) => t("Missed", { fields: missedOf(misses).join(", ") });

/**
 * @param {Brought["left"]} left
 * @param {Item[]} items those not read in full
 */
const leave = (left, items) => left.push(...items.map((i) => ({ key: i.key, name: i.label, uuid: "", why: whyOf(i.misses) })));

/**
 * What an import wrote with something missing, which its link opens, or says is still to do, for the list of what was left out.
 * @param {string} source
 * @param {import("./book-pages.mjs").Result[]} results
 */
const short = (source, results) => results.filter((r) => r.misses.length || r.note).map((r) => (r.note ? { key: "", name: source, uuid: "", why: r.name } : { key: "", name: r.name, uuid: r.uuid ?? "", why: r.uuid ? t("Partly", { fields: missedOf(r.misses).join(", ") }) : whyOf(r.misses) }));

/** A book's PDF: the one picked here, or else the server's. */
export async function pdfOf(/** @type {string} */ id) {
  const here = picked.get(id);
  if (here) return here;
  const path = (await held()).get(id);
  const blob = path && (await fetch(foundry.utils.getRoute(path)).then((r) => (r.ok ? r.blob() : null), () => null));
  if (!blob) throw new Trouble(t("FetchFailed"));
  return blob;
}

/**
 * @param {Job} job
 * @param {Keeper} keeper
 * @param {Step} step
 * @returns {Promise<Brought>}
 */
async function bringBook(job, keeper, step) {
  await step(t("Run.Reading"), 0);
  const got = await recognise(await pdfOf(job.id));
  if ("problem" in got) throw new Trouble(got.problem);
  try {
    const low = (await reviewBook(got.reg, got.pdf, true)).filter((i) => i.low);
    const skip = job.skip ?? new Set(low.map((i) => i.key));
    const end = { stopped: false };
    const results = await importBook(got.reg, got.pdf, skip, keeper, async (kind, share) => {
      end.stopped = !(await step(t("Run.Doing", { what: t(`Group.${groupOf(kind).group}`).toLocaleLowerCase(game.i18n?.lang) }), share));
      return !end.stopped;
    });
    /** @type {Brought["left"]} */
    const left = short(job.label, results);
    leave(left, low.filter((i) => skip.has(i.key)));
    return { ...end, n: results.filter((r) => !r.note).length, left };
  } finally {
    await got.pdf.release();
  }
}

/**
 * A site's articles, one at a time, those with an Ancestry before the heroes that are of it.
 * @param {Job & {site: import("./article-import.mjs").Site}} job
 * @param {Keeper} keeper
 * @param {Step} step
 * @returns {Promise<Brought>}
 */
async function bringSite({ site, label, skip, read }, keeper, step) {
  await step(t("Run.Asking"), 0);
  const all = read ?? (await readSite(site).catch(() => {
    throw new Trouble(t("Run.NoAnswer"));
  })).articles;
  /** @type {Brought["left"]} */
  const left = all.filter((a) => !a.read).map((a) => ({ key: "", name: a.title, uuid: "", why: t("Web.Changed") }));
  // what one the site has taken down was called is not known here
  const there = new Set(all.map((a) => a.key));
  left.push(...Object.entries(site.articles).filter(([key]) => !there.has(key)).map(([, { post }]) => ({ key: "", name: `${site.site.host}/?p=${post}`, uuid: "", why: t("Web.Gone") })));
  const readable = all.filter((a) => a.read);
  const low = entryItems(site, readable).filter((i) => i.low);
  const out = skip ?? new Set(low.map((i) => i.key));
  // one with nothing ticked is not brought in; an Ancestry comes before the heroes that are of it
  const articles = readable.filter((a) => entryItems(site, [a]).some((i) => !out.has(i.key))).sort((a, b) => Number(Boolean(b.read?.ancestry)) - Number(Boolean(a.read?.ancestry)));
  leave(left, low.filter((i) => out.has(i.key)));
  let n = 0;
  for (const [i, article] of articles.entries()) {
    if (!(await step(article.title || label, i / articles.length))) return { n, stopped: true, left };
    const results = await writeArticles(site, [article], out, keeper);
    left.push(...short(label, results));
    n += 1;
  }
  return { n, stopped: false, left };
}

/**
 * Brings in one source and notes how it went.
 * @param {Run} run
 * @param {number} at
 */
async function bring(run, at) {
  const [job, row] = [run.jobs[at], run.sources[at]];
  const keeper = new Keeper();
  Object.assign(run, { at, part: 0 });
  row.state = "now";
  /** @type {Brought["left"]} */
  let left = [];
  /** @type {Step} */
  const step = async (doing, share) => {
    Object.assign(run, { doing, part: share });
    tell();
    // the window draws between two entries; behind another page nobody sees it, and the browser would make each wait a second long
    if (!document.hidden) {
      await new Promise((go) => {
        setTimeout(go);
      });
    }
    return !run.stop;
  };
  try {
    // noted before it begins, so a page left halfway says where it was
    await noteReport(run.sources, [], { kept: [], left: [] });
    const { site } = job;
    const got = await (site ? bringSite({ ...job, site }, keeper, step) : bringBook(job, keeper, step));
    ({ left } = got);
    Object.assign(row, { state: got.stopped ? "wait" : "done", n: got.n });
  } catch (error) {
    Object.assign(row, { state: "failed", why: error instanceof Trouble ? error.message : t("Run.Broke") });
    if (!(error instanceof Trouble)) console.error(`${job.label}:`, error);
  }
  await noteReport(run.sources, [job.id], {
    kept: keeper.kept.map((k) => ({ ...k, source: job.id })),
    left: left.map((l) => ({ ...l, id: `${job.id}|${l.key || `${l.name}|${l.why}`}`, source: job.id })),
  });
}

/**
 * Imports the sources one after another; one import runs at a time.
 * @param {Job[]} jobs
 * @param {SourceRow[]} [others] sources the report goes on listing: those done before, and those skipped
 */
export async function runImport(jobs, others = []) {
  if (now.run || elsewhere() || !jobs.length) return;
  /** @type {SourceRow[]} */
  const fresh = jobs.map((j) => ({ id: j.id, label: j.label, state: "wait", n: 0, why: "" }));
  const before = others.filter((o) => o.state === "done");
  const after = others.filter((o) => o.state !== "done");
  // the jobs in the report's order: what is done already counts as nothing to do
  /** @type {Run} */
  const run = { jobs: [...before.map((o) => ({ id: o.id, label: o.label, size: 0 })), ...jobs], sources: [...before, ...fresh, ...after], at: before.length, part: 0, doing: "", stop: false };
  now.run = run;
  tell();
  const beat = setInterval(() => {
    void speak();
  }, BEAT);
  try {
    await speak();
    await noteReport(run.sources, jobs.map((j) => j.id), { kept: [], left: [] });
    for (let at = before.length; at < run.jobs.length && !run.stop; at++) await bring(run, at);
  } finally {
    clearInterval(beat);
    await say({});
    now.run = null;
    tell();
  }
}

/** Imports every book that has its PDF and every article, and lists the books that have none. */
export async function importEverything() {
  const { jobs, missing } = await everything();
  await runImport(jobs, missing.map((b) => ({ id: b.id, label: b.label, state: "skipped", n: 0, why: "" })));
}

/**
 * Goes on with what the last import did not get to, or tries one source again.
 * @param {string} [id]
 */
export async function goOn(id) {
  const { sources } = report();
  const again = new Set(sources.filter((s) => (id === undefined ? s.state === "wait" || s.state === "now" : s.id === id)).map((s) => s.id));
  const { jobs } = await everything();
  const ready = new Set(jobs.map((j) => j.id));
  // a book whose PDF is gone since stays in the report, as one that needs it
  const others = sources.filter((s) => !again.has(s.id) || !ready.has(s.id)).map((s) => (again.has(s.id) ? { ...s, state: /** @type {const} */ ("skipped"), n: 0, why: "" } : s));
  const todo = jobs.filter((j) => again.has(j.id));
  if (todo.length) await runImport(todo, others);
  else await noteReport(others, [], { kept: [], left: [] });
}
