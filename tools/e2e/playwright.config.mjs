/**
 * One worker for each server CAPTURE_ORIGIN names, no retry, the machine's Edge or the browser CAPTURE_BROWSER
 * names. Results and traces go to aia-tmp/e2e, which git ignores: a trace
 * holds page text.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const E2E = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(E2E, "..", "..");

// a run that names no test is the whole suite: once a release, on the final build. The guide's own walk (guides/) is not held to it
// a book is imported once in a run, and the workers find its copy by this name (books.mjs); one given goes on with that run's
process.env.SOTS_RUN ??= String(Date.now());
// what the last run left, step by step (steps.mjs), or whole where a test has none
if (process.argv.includes("--last-failed")) process.env.SOTS_STEPS ??= "failed";
if (process.env.SOTS_STEPS && process.env.SOTS_RELEASE) throw new Error("SOTS_STEPS plays some steps of a test, and a release's run is a whole one: take one of the two out.");
const given = process.argv.slice(process.argv.indexOf("test") + 1).filter((a, i, all) => !a.startsWith("-") && !/^(?:-c|--(?:config|trace|output|reporter|shard|workers|retries|timeout|max-failures|repeat-each))$/u.test(all[i - 1] ?? ""));
if (process.argv.includes("test") && process.argv.every((a) => !/\b(?:guides|smoke)\b/u.test(a)) && !given.length && !process.argv.includes("--last-failed") && !process.env.SOTS_RELEASE) throw new Error("The whole live suite runs once a release, on the final build: set SOTS_RELEASE to its version for that. For anything else, npm run live-for names the tests of what changed, and -- --last-failed runs only what the last run left.");

export default defineConfig({
  testDir: E2E,
  testMatch: "**/*.spec.mjs",
  testIgnore: ["**/guides/**", "**/smoke/**"], // each has a playwright.config.mjs of its own
  outputDir: path.join(ROOT, "aia-tmp", "e2e"),
  workers: (process.env.CAPTURE_ORIGIN ?? "").split(",").length,
  retries: 0,
  forbidOnly: true,
  timeout: 300_000,
  expect: { timeout: 15_000 },
  use: {
    ...(process.env.CAPTURE_BROWSER ? { launchOptions: { executablePath: process.env.CAPTURE_BROWSER } } : { channel: "msedge" }),
    actionTimeout: 15_000,
    trace: { mode: "retain-on-failure", snapshots: false },
    screenshot: "only-on-failure",
  },
});
