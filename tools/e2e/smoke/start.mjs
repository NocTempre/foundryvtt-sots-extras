/** A whole smoke starts with an empty folder, so that nothing an older build passed counts for this one; one window's joins what is there. */
import fs from "node:fs";

/** Where the smoke leaves its pictures and its report. */
export const OUT = process.env.SMOKE_OUT ?? "aia-tmp/smoke";

/** Runs once, before the first test. */
export default function start() {
  const isWhole = !process.argv.some((a) => /^(?:-g|--grep(?:=.*)?)$/u.test(a));
  if (isWhole) {
    fs.rmSync(OUT, { recursive: true, force: true });
    process.env.SMOKE_WHOLE = "1";
  }
  // tells this run's windows from those of an earlier one, maybe of another build
  process.env.SMOKE_FROM = new Date().toISOString();
  fs.mkdirSync(OUT, { recursive: true });
}
