/**
 * The site's Reference pages, as the acks-extras site lays them out
 * (docs/site/tools there): Settings, Compendia, Module map and API. Every
 * word that is no fixed caption here is read from the code (read.mjs).
 */
import { api, folderOf, graph, made, settings, shipped } from "./read.mjs";

const SOURCE = "https://github.com/NocTempre/foundryvtt-sots-extras/blob/main";

/** More imports than this inside a folder make a table and no drawing. */
const DRAWN = 40;
/** More names than this in one cell are counted. */
const NAMED = 8;

const code = (/** @type {string} */ s) => `\`${s}\``;
const cell = (/** @type {string} */ s) => s.replaceAll("|", String.raw`\|`).replaceAll(/\s*\n\s*/gu, " ");
const count = (/** @type {number} */ n, /** @type {string} */ noun) => `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;
const link = (/** @type {string} */ words, /** @type {string} */ file, line = 0) => `[${code(words)}](${SOURCE}/${file}${line ? `#L${line}` : ""})`;
const sorted = (/** @type {Iterable<string>} */ list) => [...new Set(list)].toSorted((a, b) => a.localeCompare(b));

/** @param {import("./read.mjs").Setting[]} list */
const settingRows = (list) => [
  "| Setting | What it does | Starts as |",
  "|---|---|---|",
  ...list.map((s) => `| **${cell(s.name)}**<br />${code(s.key)}<br />${code(s.scope)} | ${cell(s.hint)}${s.choices.length ? `<br />*Options:* ${s.choices.map((c) => `${code(c.value)} ${cell(c.label)}`).join(" · ")}` : ""} | ${code(s.first || "—")} |`),
  "",
];

function settingsPage() {
  const { list, menus } = settings();
  const at = (/** @type {string} */ home) => list.filter((s) => s.home === home);
  return [
    `The module registers **${count(list.length, "setting")}**: ${at("foundry").length} shown in Foundry's **Configure Settings**, ${at("rules").length} optional rules turned on in a window of their own, and ${at("own").length} its own windows and tools keep.`,
    "",
    "**Scope** is `world` (one value for the whole table, the GM's to set), `user` (each player's own, on every device) or `client` (each player's own, on that device).",
    "",
    "## In Foundry's settings",
    "",
    ...settingRows(at("foundry")),
    "## Windows opened from the settings",
    "",
    "| Window | What it is for | Who can open it |",
    "|---|---|---|",
    ...menus.map((m) => `| **${cell(m.name)}** | ${cell(m.hint)} | ${m.gm ? "The GM" : "Everyone"} |`),
    "",
    "## Optional rules",
    "",
    ...settingRows(at("rules")),
    "## Kept by the module's windows",
    "",
    "Foundry's settings do not list these: a window or a tool of the module fills each one in.",
    "",
    "| Key | Type | Scope | Registered in |",
    "|---|---|---|---|",
    ...at("own").map((s) => `| ${code(s.key)} | ${code(s.type)} | ${code(s.scope)} | ${link(s.file, s.file, s.line)} |`),
  ].join("\n");
}

function compendiaPage() {
  const packs = shipped();
  return [
    `The module ships **${count(packs.length, "compendium")}** with the names printed on the blank character sheet, and nothing from the books: an [import from your own copies](../../guides/importer/) makes the rest in your world.`,
    "",
    "## Shipped with the module",
    "",
    "| Compendium | Type | Entries | Players can see |",
    "|---|---|--:|---|",
    ...packs.map((/** @type {any} */ p) => `| ${cell(p.label)} | ${code(p.type)} | ${p.documents.length} | ${p.seen ? "yes" : "no"} |`),
    "",
    "### What is in each",
    "",
    ...packs.flatMap((/** @type {any} */ p) => ["<details>", `<summary><strong>${p.label}</strong> (${p.documents.length})</summary>`, "", ...p.documents.map((/** @type {any} */ d) => `- **${d.name}** *(${d.type})*`), "", "</details>", ""]),
    "## Made by an import",
    "",
    "Each is made in your world the first time a book or a site fills it.",
    "",
    "| Compendium | Type | Made in |",
    "|---|---|---|",
    ...made().map((m) => `| ${cell(m.label).replaceAll("{book}", "*the book*").replaceAll("{site}", "*the site*")} | ${code(m.type)} | ${link(m.file, m.file, m.line)} |`),
  ].join("\n");
}

/** @typedef {ReturnType<typeof graph>} Graph */

/** A box's id in a drawing; one that is a word of Mermaid's own, such as "style", breaks it. */
const nodeId = (/** @type {string} */ s) => `at_${s.replaceAll(/[^A-Za-z0-9]/gu, "_")}`;
const short = (/** @type {string} */ file) => file.split("/").slice(folderOf(file) === "module" ? 1 : 2).join("/");

/** The folders and what they import from each other, drawn and counted. */
function foldersPart(/** @type {string[]} */ folders, /** @type {Graph["edges"]} */ edges) {
  const between = (/** @type {string} */ a, /** @type {string} */ b) => edges.filter((e) => folderOf(e.from) === a && folderOf(e.to) === b).length;
  const drawn = folders.filter((f) => f !== "module");
  return [
    "## Folders",
    "",
    "`module` is the files directly in `scripts/`: the entry point and what every part shares. It is left off the drawing, since every folder imports it; the table counts it.",
    "",
    "```mermaid",
    "flowchart TB",
    ...drawn.map((f) => `  ${nodeId(f)}["${f}"]`),
    ...drawn.flatMap((a) => drawn.filter((b) => a !== b && between(a, b)).map((b) => `  ${nodeId(a)} --> ${nodeId(b)}`)),
    "```",
    "",
    "Rows import columns. Each number counts pairs of files.",
    "",
    `| Folder | ${folders.join(" | ")} |`,
    `|---|${folders.map(() => "--:").join("|")}|`,
    ...folders.map((a) => `| [${a}](#${a}) | ${folders.map((b) => (a === b ? "·" : between(a, b) || "")).join(" | ")} |`),
    "",
  ];
}

/** The files of one folder, drawn by what they import from each other; a dashed arrow is loaded when asked for. */
function drawing(/** @type {string[]} */ files, /** @type {Graph["edges"]} */ inside) {
  const groupOf = (/** @type {string} */ file) => (short(file).includes("/") ? short(file).split("/")[0] : "");
  return [
    "```mermaid",
    "flowchart LR",
    ...sorted(files.map(groupOf)).flatMap((group) => {
      const boxes = files.filter((f) => groupOf(f) === group).map((f) => `  ${nodeId(f)}["${short(f)}"]`);
      return group ? [`  subgraph ${nodeId(group)}["${group}/"]`, ...boxes, "  end"] : boxes;
    }),
    ...inside.map((e) => `  ${nodeId(e.from)} ${e.late ? "-.->" : "-->"} ${nodeId(e.to)}`),
    "```",
    "",
  ];
}

/** One folder: what it takes and gives, and each of its files. */
function folderPart(/** @type {string} */ folder, /** @type {Graph} */ { files, edges }) {
  const own = files.filter((f) => f.folder === folder);
  const isOwn = (/** @type {string} */ file) => folderOf(file) === folder;
  const inside = edges.filter((e) => isOwn(e.from) && isOwn(e.to));
  const out = edges.filter((e) => isOwn(e.from) && !isOwn(e.to));
  const into = edges.filter((e) => isOwn(e.to) && !isOwn(e.from));
  const names = (/** @type {string[]} */ list) => list.slice(0, NAMED).map((f) => code(short(f))).join(", ") + (list.length > NAMED ? ` and ${list.length - NAMED} more` : "");
  const takes = sorted(out.map((e) => folderOf(e.to))).map((other) => `- ${code(other)}: ${sorted(out.filter((e) => folderOf(e.to) === other).map((e) => e.to)).map((f) => link(short(f), f)).join(", ")}`);
  const gives = sorted(into.map((e) => folderOf(e.from))).map((other) => `- ${code(other)}: ${sorted(into.filter((e) => folderOf(e.from) === other).map((e) => e.to)).map((f) => code(short(f))).join(", ")}`);
  return [
    `## ${folder}`,
    "",
    `${count(own.length, "file")}, ${count(own.reduce((n, f) => n + f.lines, 0), "line")}.`,
    "",
    ...(takes.length ? ["**Imports from**", "", ...takes, ""] : []),
    ...(gives.length ? ["**Imported by**", "", ...gives, ""] : []),
    ...(inside.length && inside.length <= DRAWN ? drawing(own.map((f) => f.file), inside) : []),
    "| File | Lines | Imports in folder | Imported by in folder |",
    "|---|--:|---|---|",
    ...own.map((f) => `| ${link(short(f.file), f.file)} | ${f.lines} | ${names(inside.filter((e) => e.from === f.file).map((e) => e.to))} | ${names(inside.filter((e) => e.to === f.file).map((e) => e.from))} |`),
    "",
  ];
}

function mapPage() {
  const read = graph();
  const folders = sorted(read.files.map((f) => f.folder));
  return [
    `${count(read.files.length, "file")} under \`scripts/\` in ${count(folders.length - 1, "folder")}, with ${count(read.edges.length, "import")} between them. An arrow or a count runs from the file that imports to the one it imports; a dashed arrow is loaded only when it is asked for. No file imports another that comes back to it.`,
    "",
    ...foldersPart(folders, read.edges),
    ...folders.flatMap((f) => folderPart(f, read)),
  ].join("\n");
}

/** A comment as markdown: its tags a list, `<` as itself. */
const prose = (/** @type {string} */ doc) => doc.replaceAll("<", "&lt;").replaceAll(/^@(?<tag>\w+)\s*(?:\{(?<type>.*)\}\s*)?/gmu, (_all, tag, type) => `- *${tag}* ${type ? `${code(type)} ` : ""}`).replace(/\n- /u, "\n\n- ");

function apiPage() {
  const list = api();
  return [
    `What another module or a macro may call: ${count(list.length, "function")}, on \`game.modules.get("sots-extras").api\` once Foundry's \`init\` hook has run.`,
    "",
    ...list.flatMap((f) => [`## ${f.key}`, "", `**${code(`api.${f.key}(${f.takes})`)}**  `, `${f.waits ? "async function" : "function"} · ${link(`${f.file}:${f.line}`, f.file, f.line)}`, "", prose(f.doc), ""]),
  ].join("\n");
}

/** Every page: its name under the site's reference/, its title and what it says. */
export const reference = () => [
  { slug: "settings", title: "Settings", description: "Every setting the module registers: what it does, where it starts, and whose it is.", body: settingsPage() },
  { slug: "compendia", title: "Compendia", description: "The compendiums the module ships, and those an import from your own books makes.", body: compendiaPage() },
  { slug: "architecture", title: "Module map", description: "Which file of the module imports which, read from the scripts.", body: mapPage() },
  { slug: "api", title: "API", description: "What other modules and macros may call, read from the code behind it.", body: apiPage() },
];
