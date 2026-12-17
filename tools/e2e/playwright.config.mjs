/**
 * One worker, no retry, the machine's Edge or the browser CAPTURE_BROWSER
 * names. Results and traces go to aia-tmp/e2e, which git ignores: a trace
 * holds page text.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const E2E = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(E2E, "..", "..");

export default defineConfig({
  testDir: E2E,
  testMatch: "**/*.spec.mjs",
  outputDir: path.join(ROOT, "aia-tmp", "e2e"),
  workers: 1,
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
