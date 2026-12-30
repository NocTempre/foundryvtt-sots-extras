/**
 * Where the time of a press goes, for one trial: what the page did after each
 * press, with its times, so that any rule for "it is done" can be tried on it
 * afterwards. Taken out again once it has answered.
 */
import fs from "node:fs";
import path from "node:path";
import { OUT } from "./start.mjs";
import { watchWork } from "./work.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/** Which trial this run is: any of `fast`, `calm`, `probe`. */
export const TRIAL = new Set((process.env.SMOKE_TRIAL ?? "").split(",").filter(Boolean));

const write = (/** @type {string} */ name, /** @type {any} */ row) => {
  fs.appendFileSync(path.join(OUT, `${name}.times.jsonl`), `${JSON.stringify(row)}\n`);
};

/** How long a frame, and a word to the page and back, take: as they are, and with the canvas at rest. */
const pace = async (/** @type {Page} */ page) => {
  const frames = () => page.evaluate(() => new Promise((done) => {
    const from = performance.now();
    let n = 0;
    const next = () => {
      n += 1;
      if (performance.now() - from > 1000) done(Math.round((performance.now() - from) / n * 10) / 10);
      else requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  }));
  const word = async () => {
    const from = performance.now();
    for (let i = 0; i < 20; i++) await page.evaluate(() => 0);
    return Math.round((performance.now() - from) / 2) / 10;
  };
  const now = { frame: await frames(), word: await word() };
  const ran = await page.evaluate(() => {
    const ticker = /** @type {any} */ (globalThis).canvas?.app?.ticker;
    const was = Boolean(ticker?.started);
    ticker?.stop();
    return was;
  });
  const still = { frame: await frames(), word: await word() };
  if (ran) await page.evaluate(() => /** @type {any} */ (globalThis).canvas.app.ticker.start());
  return { now, still, ran };
};

/** Makes a seat ready for the trial, each time its window is opened. */
export async function ready(/** @type {Page} */ page, /** @type {string} */ name) {
  if (TRIAL.has("calm")) {
    await page.evaluate(async () => {
      const { settings } = /** @type {any} */ (game);
      if (settings.get("core", "maxFPS") !== 10) await settings.set("core", "maxFPS", 10);
    });
  }
  if (TRIAL.has("fast") || TRIAL.has("probe")) await page.evaluate(watchWork, TRIAL.has("probe"));
  if (!TRIAL.has("probe")) return;
  if (await page.evaluate(() => {
    const g = /** @type {any} */ (globalThis);
    const had = g.__sotsPaced;
    g.__sotsPaced = true;
    return had;
  })) return;
  const machine = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const c = /** @type {any} */ (globalThis).canvas;
    const drawn = gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "no WebGL";
    return { drawn, fps: c?.app?.ticker?.maxFPS, mode: c?.performance?.mode, size: [innerWidth, innerHeight], cores: navigator.hardwareConcurrency };
  });
  write(name, { machine, pace: await pace(page) });
}

/** What the page did since this was last asked. */
export async function keepTimes(/** @type {Page} */ page, /** @type {string} */ name, /** @type {any} */ row) {
  if (!TRIAL.has("probe")) return;
  const work = await page.evaluate(() => (/** @type {any} */ (globalThis).__sotsWork?.log ?? []).splice(0));
  write(name, { ...row, work });
}
