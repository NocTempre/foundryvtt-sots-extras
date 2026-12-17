/**
 * Compiles each pack module.json lists from packs/_source/<name> (JSON or YAML
 * documents) into packs/<name> (LevelDB). Packs are build output: never
 * hand-edited, never committed. With no packs listed it does nothing.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compilePack } from "@foundryvtt/foundryvtt-cli";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "module.json"), "utf8"));
const packs = manifest.packs ?? [];

for (const pack of packs) {
  const src = path.join(ROOT, "packs", "_source", pack.name);
  const dest = path.join(ROOT, "packs", pack.name);
  if (!fs.existsSync(src)) throw new Error(`pack ${pack.name}: no source at ${path.relative(ROOT, src)}`);
  fs.rmSync(dest, { recursive: true, force: true });
  await compilePack(src, dest, { recursive: true });
  console.log(`build-packs: ${pack.name}`);
}
if (!packs.length) console.log("build-packs: no packs listed");
