/**
 * The smoke's own command (`npm run smoke`), left out of `npm run e2e`: it
 * empties the world it runs in. The load comes first, then every button.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import base from "../playwright.config.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

export default { ...base, testDir: path.resolve(HERE, ".."), testMatch: ["smoke.spec.mjs", "smoke/*.spec.mjs"], testIgnore: [], globalSetup: path.join(HERE, "start.mjs"), outputDir: path.resolve(HERE, "..", "..", "..", "aia-tmp", "e2e-smoke") };
