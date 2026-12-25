/**
 * Adds what is new to tests/conventions/world.json, the names a world keeps
 * the module's things under. It never takes one off: an update must keep every
 * world made since 2026.12.25 whole.
 */
import fs from "node:fs";
import { read, ROOT } from "../tests/conventions/source.mjs";
import { worldKept } from "../tests/conventions/world-kept.mjs";

const FILE = "tests/conventions/world.json";
const had = fs.existsSync(`${ROOT}/${FILE}`) ? JSON.parse(read(FILE)) : {};
const both = (/** @type {string[]|undefined} */ x, /** @type {string[]} */ y) => [...new Set([...(x ?? []), ...y])].sort((a, b) => (a < b ? -1 : Number(a > b)));
const { tables, ...lists } = worldKept();
/** @type {Record<string, any>} */
const next = Object.fromEntries(Object.entries(lists).map(([kind, names]) => [kind, both(had[kind], names)]));
next.tables = Object.fromEntries(both(Object.keys(had.tables ?? {}), Object.keys(tables)).map((id) => [id, both(had.tables?.[id], tables[id] ?? [])]));
fs.writeFileSync(`${ROOT}/${FILE}`, `${JSON.stringify(next, null, 2)}\n`);
