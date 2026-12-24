/**
 * The guide walks' own command (`npm run walk` in site/), left out of `npm run
 * e2e`: a walk empties the module's settings while it runs, so nobody else may
 * be on the world.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import base from "../playwright.config.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

export default { ...base, testDir: HERE, testIgnore: [], outputDir: path.resolve(HERE, "..", "..", "..", "aia-tmp", "e2e-guides") };
