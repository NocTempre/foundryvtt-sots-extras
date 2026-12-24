/**
 * Everything a commit must pass, the short checks beside the long one. Each
 * is an npm script of its own; what it says is shown whole once it is done,
 * and all of them finish, so one run tells every fault. Exits 1 if any fails.
 */
import { spawn } from "node:child_process";

const CHECKS = ["static:code", "lint:css", "conventions", "test"];

/** @returns {Promise<boolean>} whether the script passed */
const run = (/** @type {string} */ script) =>
  new Promise((done) => {
    const from = performance.now();
    const child = spawn(`npm run --silent ${script}`, { shell: true, stdio: ["ignore", "pipe", "pipe"] });
    /** @type {Buffer[]} */
    const said = [];
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (/** @type {Buffer} */ chunk) => said.push(chunk));
    child.on("error", (e) => said.push(Buffer.from(`${e.message}\n`)));
    child.on("close", (code) => {
      process.stdout.write(`${Buffer.concat(said).toString()}${code === 0 ? "passed" : "FAILED"}: ${script} (${Math.round((performance.now() - from) / 1000)} s)\n`);
      done(code === 0);
    });
  });

const passed = await Promise.all(CHECKS.map(run));
if (passed.includes(false)) process.exitCode = 1;
