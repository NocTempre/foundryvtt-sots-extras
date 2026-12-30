/**
 * The smoke's own command (`npm run smoke`), left out of `npm run e2e`: it
 * empties the world it runs in. The load comes first, then every button.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import base from "../playwright.config.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

const { workers } = base;

export default {
  ...base,
  // over several servers, each takes the next window once it is done with one
  fullyParallel: Number(workers) > 1,
  testDir: path.resolve(HERE, ".."),
  testMatch: undefined,
  testIgnore: [],
  globalSetup: path.join(HERE, "start.mjs"),
  outputDir: path.resolve(HERE, "..", "..", "..", "aia-tmp", "e2e-smoke"),
  // what was left out is asked last, whatever failed before
  projects: [
    { name: "press", testMatch: ["smoke.spec.mjs", "smoke/buttons.spec.mjs"], teardown: "left out" },
    { name: "left out", testMatch: "smoke/left-out.spec.mjs" },
  ],
};
