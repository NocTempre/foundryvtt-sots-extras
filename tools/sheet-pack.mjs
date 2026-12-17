/**
 * Writes packs/_source/sheet-abilities from scripts/sheet/layout.mjs: one JSON
 * document per ability the blank sheet prints. The JSON is committed source;
 * a unit test fails when it drifts from the layout. Run after changing the
 * layout, then `npm run build:packs`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packDocuments, PACK } from "../scripts/sheet/pack.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(ROOT, "packs", "_source", PACK);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
for (const doc of packDocuments()) fs.writeFileSync(path.join(dir, `${doc.flags["sots-extras"].key}.json`), `${JSON.stringify(doc, null, 2)}\n`);
console.log(`sheet-pack: ${fs.readdirSync(dir).length} documents in packs/_source/${PACK}`);
