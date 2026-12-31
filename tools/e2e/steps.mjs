/**
 * The steps of a long live test. One that fails is told at once, the table is
 * put back as it was before it, and the next is played, so that one run finds
 * every failure. SOTS_STEPS plays some of them again, from three steps before
 * each: "failed" for what the last run left, or names with a bar between. A
 * run that left any step out ends as "partly", never as passed: the final pass
 * is one whole run on one build.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect as base, test } from "@playwright/test";
import { keepWorld, lookAnew, shutAll, viewOf } from "./put-back.mjs";
import { unnamed } from "./seat.mjs";
import { blockedBy, leftOf, namedIn, planOf } from "./step-plan.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("./step-plan.mjs").State} State */
/** @typedef {{needs?: string[], arrive?: () => Promise<unknown>, whole?: boolean}} How needs: the steps whose outcome it uses, by name; arrive: brings the table to where it starts, played only where the step before it was not passed; whole: it adds up what all the others did, and counts only where all were passed */
/** @typedef {How & {name: string, body: () => unknown}} Step */
/** @typedef {{name: string, state: State, whole?: boolean, ms?: number, error?: string, jump?: string, build?: string}} Result jump: why the fault may be the jump's; build: what it was played on */
/** @typedef {{test: string, file: string, whole: boolean, steps: Result[]}} Kept whole: every step was passed in one run */

/** Where the results are kept, a file for each test, and the pictures of each failure. */
const OUT = "aia-tmp/steps";
/** What a step under way is, until it ends: a run that is cut off leaves it so. */
const CUT = "the run was cut off in it";
/** How long putting the table back may take, on top of the test's own time. */
const BACK_MS = 90_000;
/** How long a seat may take to draw a scene. */
const DRAWN_MS = 30_000;

const expect = base.extend({
  /** Tells a step's failure in its own words, and goes on as `expect.soft`. */
  toHavePassed: (/** @type {Result} */ { state, error = "", jump = "" }) => ({ pass: state === "passed", message: () => (jump ? `(may come from the jump: ${jump}) ${error}` : error) }),
});

const says = (/** @type {unknown} */ error) => unnamed(error instanceof Error ? error.stack ?? error.message : String(error));

/** The build on the server, the tests' own commit, and the books it holds with when each came in. */
const buildOf = async (/** @type {Page} */ gm) => {
  const world = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    // a world keeps no build of an import, but when it was made
    const books = new Map(g.journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "import")).map((/** @type {any} */ j) => [j.getFlag("sots-extras", "import").book, new Date(j._stats.createdTime).toISOString()]));
    return [g.modules.get("sots-extras").version, ...[...books].map(([book, at]) => `${book} imported ${at}`)].join(", ");
  });
  const commit = execFileSync("git", ["describe", "--always", "--dirty"], { encoding: "utf8" }).trim();
  return `${world}, tests ${commit}`;
};

/** The windows still open that were not, since they ask before they close. */
const stillOpen = (/** @type {Page} */ page, /** @type {string[]} */ had) => page.evaluate((ids) => [.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.hasFrame && !ids.includes(app.id)).map((app) => `the window ${app.title || app.id}`), had);

/**
 * The steps of one test: `step` lists them, `play` plays them.
 * @param {{gm: import("./fixtures.mjs").Seat, player: import("./fixtures.mjs").Seat}} seats
 */
export function stepsOf(seats) {
  const info = test.info();
  const slug = info.titlePath.map((x) => x.replaceAll(/[^\w]+/gu, "-")).join("--").slice(0, 120);
  const file = path.join(OUT, `${slug}.json`);
  const all = Object.values(seats);
  const pages = all.map((s) => s.page);
  const [gm, player] = [seats.gm.page, seats.player.page];
  /** @type {Step[]} */
  const steps = [];
  let isPlayed = false;

  /** What an earlier run kept of a test with these same steps. */
  const earlier = () => {
    const was = fs.existsSync(file) ? /** @type {Kept} */ (JSON.parse(fs.readFileSync(file, "utf8"))) : null;
    return was && JSON.stringify(was.steps.map((s) => s.name)) === JSON.stringify(steps.map((s) => s.name)) ? was.steps : null;
  };

  /** Takes note of the table before a step; what it answers puts all of it back, and says what did not go. */
  const keep = async () => {
    const [back, views] = [await keepWorld(gm, player, true), await Promise.all(pages.map(viewOf))];
    return async () => {
      try {
        for (const [i, page] of pages.entries()) {
          await page.mouse.up();
          await shutAll(page, views[i].windows);
          // Foundry changes no scene while it still draws one
          await page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading), null, { timeout: DRAWN_MS });
        }
        const left = await back();
        for (const [i, page] of pages.entries()) {
          await page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading), null, { timeout: DRAWN_MS });
          await lookAnew(page, views[i]);
          await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
          left.push(...await stillOpen(page, views[i].windows));
        }
        return left;
      } catch (error) {
        return [`it was not put back: ${says(error).split("\n")[0]}`];
      }
    };
  };

  /**
   * Plays one step.
   * @param {Step} step
   * @param {string} jump why a fault in it may be the jump's
   * @returns {Promise<Pick<Result, "state"|"error"|"ms">>}
   */
  const playOne = async ({ name, body, arrive }, jump) => {
    const from = Date.now();
    const heard = all.map((s) => s.problems.length);
    try {
      await test.step(name, async () => {
        if (jump) await arrive?.();
        await body();
        const said = all.flatMap((s, i) => s.problems.slice(heard[i]).map((p) => `${s.name}: ${p}`));
        if (said.length) throw new Error(`the console said:\n${said.join("\n")}`);
      });
      return { state: "passed", ms: Date.now() - from };
    } catch (error) {
      return { state: "failed", error: says(error), ms: Date.now() - from };
    }
  };

  return {
    /** Whether steps were listed and never played, which would pass unseen. */
    isForgotten: () => steps.length > 0 && !isPlayed,
    /**
     * Lists a step.
     * @param {string} name
     * @param {() => unknown} body
     * @param {How} [how]
     */
    step: (name, body, how = {}) => {
      if (isPlayed) throw new Error(`${name} is listed after the steps were played`);
      if (steps.some((s) => s.name === name)) throw new Error(`two steps are called ${name}`);
      steps.push({ name, body, ...how });
    },
    /** Plays the steps listed, and comes back only where every one was passed. */
    play: async () => {
      isPlayed = true;
      fs.mkdirSync(OUT, { recursive: true });
      const asked = process.env.SOTS_STEPS ?? "";
      const was = earlier();
      const plan = planOf(steps, asked === "failed" ? leftOf(was ?? []) : namedIn(steps, asked));
      const build = await buildOf(gm);
      /** @type {Result[]} */
      const now = steps.map((s, i) => ({ name: s.name, whole: s.whole, state: plan[i] ? "not reached" : "jumped over", ...(s.whole && !plan[i] ? { error: "only a whole run plays it" } : {}) }));
      const write = () => {
        // a step this run does not play keeps what an earlier one found: that chooses what to play again, and never makes a pass
        const kept = now.map((s, i) => (s.state === "jumped over" && !s.whole ? was?.[i] ?? s : s));
        const text = JSON.stringify({ test: info.title, file: path.basename(info.file), whole: now.every((s) => s.state === "passed"), steps: kept }, null, 2);
        fs.writeFileSync(`${file}.part`, text);
        fs.renameSync(`${file}.part`, file);
      };
      write();
      // an earlier run's pictures of its failures would pass for this one's
      for (const f of fs.readdirSync(OUT)) if (f.startsWith(`${slug}-`) && /^\d+-[a-z]+\.png$/u.test(f.slice(slug.length + 1))) fs.rmSync(path.join(OUT, f));
      let jump = "";
      for (const [i, step] of steps.entries()) {
        if (!plan[i]) {
          jump = "the step before it was not played";
          continue;
        }
        const stop = blockedBy(step, new Map(now.slice(0, i).map((s) => [s.name, s.state])));
        if (stop) {
          Object.assign(now[i], { state: "blocked", error: `it needs what did not pass: ${stop}` });
          write();
          jump = "the step before it was blocked";
          continue;
        }
        const back = await keep();
        Object.assign(now[i], { state: "failed", error: CUT, build });
        write();
        const got = await playOne(step, jump);
        delete now[i].error;
        Object.assign(now[i], got, got.state === "failed" && jump ? { jump } : {});
        write();
        jump = "";
        if (got.state === "passed") continue;
        expect.soft(now[i], step.name).toHavePassed();
        // the time a failure waited for what never came is not taken from the steps after it
        info.setTimeout(info.timeout + (got.ms ?? 0) + BACK_MS);
        for (const { name, page } of all) await page.screenshot({ path: path.join(OUT, `${slug}-${i + 1}-${name}.png`) }).catch(() => undefined);
        const unclean = await back();
        jump = ["the step before it failed", ...unclean.map((x) => `left over: ${x}`)].join("; ");
        if (pages.some((p) => p.isClosed())) break;
      }
      write();
      const missed = now.filter((s) => s.state !== "passed");
      if (!missed.length) return;
      const list = missed.map((s) => `  ${s.state}: ${s.name}${s.error && s.state !== "failed" ? `, ${s.error}` : ""}`).join("\n");
      const isPartly = missed.some((s) => s.state !== "failed");
      throw new Error(`${isPartly ? "partly: " : ""}${now.length - missed.length} of ${now.length} steps passed. The others:\n${list}\n\nOnly those that did not pass, each from three steps before: the same command with SOTS_STEPS=failed. Once they pass, the whole test again is the final pass.`);
    },
  };
}

/** @typedef {ReturnType<typeof stepsOf>} Steps */
