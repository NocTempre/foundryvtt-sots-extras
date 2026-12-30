/**
 * One import of several books and sites, one after another. It runs outside
 * the window, so closing that does not stop it. One that fails is noted and
 * the rest goes on; an entry not read in full is left out and listed.
 */
import { entryItems, readSite, sites, sourceOfSite, writeArticles } from "./article-import.mjs";
import { importBook } from "./book-import.mjs";
import { recognise } from "./book-pages.mjs";
import { registers } from "../registers.mjs";
import { groupOf, missedOf, reviewBook } from "./book-review.mjs";
import { SCHEMA } from "./register.mjs";
import { held } from "../shelf.mjs";
import { Keeper } from "./keep.mjs";
import { percentOf } from "./report-math.mjs";
import { noteReport, report } from "./report.mjs";
import { BEAT, elsewhere, hush, speak, tell } from "./under-way.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./report.mjs").SourceRow} SourceRow */
/** @typedef {{key: string, label: string, low: boolean, misses: string[]}} Item an entry as the inspection lists it */
/** @typedef {{id: string, label: string, size: number, done?: string[], n?: number, site?: import("./article-import.mjs").Site, skip?: Set<string>, others?: string[], read?: import("./article-import.mjs").Read[]}} Job read: a site's articles as the inspection has them, so it is not asked again; skip: what the GM left unticked; without it, all but what is not read in full; others: a book's entries that are not asked for, beside those; done, n: what an import cut short has brought in already, and how many that made */
/** @typedef {{n: number, stopped: boolean, left: {key: string, name: string, uuid: string, why: string}[]}} Brought */
/** @typedef {{done: string[], n: number, left: Brought["left"], settle?: () => Promise<void>, again?: () => Promise<void>}} SoFar a source between two entries: those behind it by key, how many it brought, what was left out, and what a pause does before and after (book-import.mjs) */
/** @typedef {(what: string, share: number, so?: () => SoFar) => Promise<boolean>} Step says what is brought in now and how much of the source is done; false: stop here */

/** What goes wrong in a way the GM can act on, in words. */
class Trouble extends Error {}

/**
 * The PDFs picked on this computer, by book, until the page is left.
 * @type {Map<string, File>}
 */
export const picked = new Map();

/** @typedef {{jobs: Job[], sources: SourceRow[], at: number, part: number, doing: string, stop: boolean, hold: boolean, paused: null|(() => void)}} Run hold: asked to pause; paused: while it does, what lets it go on */

/** How often a source notes how far it is, so that a page left halfway goes on from there. */
const NOTED = 60_000;

/** The import under way, if one is. */
const now = { run: /** @type {Run|null} */ (null) };
/** How the import now running stands; null when none is. */
export const running = () => now.run && { sources: now.run.sources, at: now.run.at, size: now.run.jobs[now.run.at]?.size ?? 0, doing: now.run.doing, stopping: now.run.stop, pausing: now.run.hold && !now.run.paused, paused: Boolean(now.run.paused), percent: percentOf(now.run.jobs.map((j) => j.size), now.run.at, now.run.part) };

/** Stops the import after the entry it is on; what came in stays. */
export function stopRun() {
  if (!now.run) return;
  now.run.stop = true;
  now.run.paused?.();
  tell();
}

/** Has the import wait after the entry it is on, until `resumeRun` or `stopRun`. */
export function pauseRun() {
  if (now.run) now.run.hold = true;
  tell();
}

/** Goes on with the entry after the one a pause came at. */
export const resumeRun = () => now.run?.paused?.();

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

/** Refuses to go on while a compendium of the source is locked: Foundry would fail halfway through what goes in it. */
function mustBeOpen(/** @type {string} */ id) {
  const locked = /** @type {any} */ (game.packs?.find((/** @type {any} */ p) => p.locked && p.collection.startsWith(`world.sots-${id}-`)));
  if (locked) throw new Trouble(t("Run.Locked", { name: locked.title }));
}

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
    const skip = job.skip ?? new Set([...low.map((i) => i.key), ...(job.others ?? [])]);
    // gone on with after a stop, it still leaves those out
    if (job.others) job.skip = skip;
    const end = { stopped: false };
    const count = (/** @type {import("./book-pages.mjs").Result[]} */ list) => list.filter((r) => !r.note).length;
    const results = await importBook(got.reg, got.pdf, skip, keeper, { before: new Set(job.done), step: async (kind, share, so) => {
      const far = () => ({ ...so, n: count(so.results), left: short(job.label, so.results) });
      end.stopped = !(await step(t("Run.Doing", { what: t(`Group.${groupOf(kind).group}`).toLocaleLowerCase(game.i18n?.lang) }), share, far));
      return !end.stopped;
    } });
    /** @type {Brought["left"]} */
    const left = short(job.label, results);
    leave(left, low.filter((i) => skip.has(i.key)));
    return { ...end, n: count(results), left };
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
async function bringSite({ site, label, skip, read, done: before = [] }, keeper, step) {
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
  const articles = readable.filter((a) => !before.includes(a.key) && entryItems(site, [a]).some((i) => !out.has(i.key))).sort((a, b) => Number(Boolean(b.read?.ancestry)) - Number(Boolean(a.read?.ancestry)));
  leave(left, low.filter((i) => out.has(i.key)));
  /** @type {string[]} */
  const done = [];
  const far = () => ({ done, n: done.length, left });
  for (const [i, article] of articles.entries()) {
    if (!(await step(article.title || label, i / articles.length, far))) return { n: done.length, stopped: true, left };
    const results = await writeArticles(site, [article], out, keeper);
    left.push(...short(label, results));
    done.push(article.key);
  }
  return { n: done.length, stopped: false, left };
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
  const before = { done: job.done ?? [], n: job.n ?? 0 };
  /** @type {Brought["left"]} */
  let left = [];
  // of a source gone on with, what the report has of its first part stays
  const rowsOf = () => ({
    kept: keeper.kept.map((k) => ({ ...k, source: job.id })),
    left: left.map((l) => ({ ...l, id: `${job.id}|${l.key || `${l.name}|${l.why}`}`, source: job.id })),
  });
  const anew = job.done ? [] : [job.id];
  let noted = Date.now();
  /** Notes how far it is, with what it wrote marked as its own. */
  const note = async (/** @type {SoFar} */ so) => {
    await so.settle?.();
    ({ left } = so);
    Object.assign(row, { done: [...new Set([...before.done, ...so.done])], n: before.n + so.n, ...(job.skip ? { skip: [...job.skip] } : {}) });
    await noteReport(run.sources, anew, rowsOf());
    noted = Date.now();
  };
  /** Waits until the GM goes on or stops. */
  const pause = async (/** @type {SoFar} */ so) => {
    await new Promise((/** @type {(on?: unknown) => void} */ go) => {
      run.paused = go;
      tell();
    });
    Object.assign(run, { paused: null, hold: false });
    // what the GM changed meanwhile is theirs, also where it ends here
    await so.again?.();
    tell();
    if (!run.stop) mustBeOpen(job.id);
  };
  /** @type {Step} */
  const step = async (doing, share, so) => {
    Object.assign(run, { doing, part: share });
    tell();
    if (so && (run.stop || run.hold || Date.now() - noted > NOTED)) await note(so());
    if (so && run.hold && !run.stop) await pause(so());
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
    mustBeOpen(job.id);
    const { site } = job;
    const got = await (site ? bringSite({ ...job, site }, keeper, step) : bringBook(job, keeper, step));
    ({ left } = got);
    Object.assign(row, { state: got.stopped ? "wait" : "done", n: before.n + got.n });
    if (!got.stopped) {
      delete row.done;
      delete row.skip;
    }
  } catch (error) {
    // what the GM can put right is gone on with; an error may lie in what came in
    if (!(error instanceof Trouble)) delete row.done;
    Object.assign(row, { state: "failed", why: error instanceof Trouble ? error.message : t("Run.Broke") });
    if (!(error instanceof Trouble)) console.error(`${job.label}:`, error);
  }
  await noteReport(run.sources, anew, rowsOf());
}

/**
 * Imports the sources one after another; one import runs at a time.
 * @param {Job[]} jobs
 * @param {SourceRow[]} [others] sources the report goes on listing: those done before, and those skipped
 */
export async function runImport(jobs, others = []) {
  if (now.run || elsewhere() || !jobs.length) return;
  /** @type {SourceRow[]} */
  const fresh = jobs.map((j) => ({ id: j.id, label: j.label, state: "wait", n: j.n ?? 0, why: "", ...(j.done ? { done: j.done } : {}), ...(j.skip ? { skip: [...j.skip] } : {}) }));
  const before = others.filter((o) => o.state === "done");
  const after = others.filter((o) => o.state !== "done");
  // the jobs in the report's order: what is done already counts as nothing to do
  /** @type {Run} */
  const run = { jobs: [...before.map((o) => ({ id: o.id, label: o.label, size: 0 })), ...jobs], sources: [...before, ...fresh, ...after], at: before.length, part: 0, doing: "", stop: false, hold: false, paused: null };
  now.run = run;
  tell();
  const beat = setInterval(() => {
    void speak();
  }, BEAT);
  try {
    await speak();
    await noteReport(run.sources, jobs.filter((j) => !j.done).map((j) => j.id), { kept: [], left: [] });
    for (let at = before.length; at < run.jobs.length && !run.stop; at++) await bring(run, at);
  } finally {
    clearInterval(beat);
    await hush();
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
  // a book whose PDF is gone since stays in the report, as one that needs it; one cut short keeps its place
  const without = (/** @type {SourceRow} */ s) => ({ ...s, ...(s.done ? { state: /** @type {const} */ ("wait"), why: "pdf" } : { state: /** @type {const} */ ("skipped"), n: 0, why: "" }) });
  const others = sources.filter((s) => !again.has(s.id) || !ready.has(s.id)).map((s) => (again.has(s.id) ? without(s) : s));
  const todo = jobs.filter((j) => again.has(j.id)).map((j) => {
    const { done, skip, n } = /** @type {SourceRow} */ (sources.find((s) => s.id === j.id));
    return { ...j, ...(done ? { done, n } : {}), ...(skip ? { skip: new Set(skip) } : {}) };
  });
  if (todo.length) await runImport(todo, others);
  else await noteReport(others, [], { kept: [], left: [] });
}
