/**
 * What the site's reference pages say, read from the code that does it: the
 * settings where they are registered, the compendiums where they are declared
 * and made, the imports, and what other modules may call. The scripts are
 * parsed, never run. What can't be followed is a problem, and fails the build:
 * a page with a silent gap reads as if nothing were there.
 */
import path from "node:path";
import ts from "typescript";
import { FROM } from "../../scripts/rules/option-on.mjs";
import { bare, filesIn, importsOf, LANG, parse, read, walk } from "../../tests/conventions/source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");
const manifest = JSON.parse(read("module.json"));

/** @type {string[]} what could not be followed */
export const problems = [];

/** The words of a lang key, or empty where the files have none. */
const said = (/** @type {string} */ key) => {
  const found = key.split(".").reduce((/** @type {any} */ node, step) => node?.[step], LANG);
  return typeof found === "string" ? found : "";
};

const lineOf = (/** @type {ts.Node} */ node) => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

/**
 * What a name in a file stands for: its declaration there, or in the file it is imported from.
 * @param {string} file
 * @param {string} name
 * @returns {ts.FunctionDeclaration|ts.VariableDeclaration|undefined}
 */
function meaning(file, name) {
  for (const s of parse(file).statements) {
    if (ts.isFunctionDeclaration(s) && s.name?.text === name) return s;
    const own = ts.isVariableStatement(s) ? s.declarationList.declarations.find((d) => d.name.getText() === name) : undefined;
    if (own) return own;
    const names = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : undefined;
    const from = names && ts.isNamedImports(names) ? names.elements.find((e) => e.name.text === name) : undefined;
    if (from && ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier)) return meaning(path.posix.join(path.posix.dirname(file), s.moduleSpecifier.text), (from.propertyName ?? from.name).text);
  }
  return undefined;
}

/** An object's own value under a name, without the casts round it. */
function valueOf(/** @type {ts.ObjectLiteralExpression} */ object, /** @type {string} */ name) {
  const found = object.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === name);
  return found && ts.isPropertyAssignment(found) ? bare(found.initializer) : undefined;
}

const textOf = (/** @type {ts.Expression|undefined} */ node) => (node && ts.isStringLiteralLike(node) ? node.text : "");

/** The keys a registration's name stands for: one, or every optional rule's. */
function keysOf(/** @type {string} */ file, /** @type {ts.Expression} */ node) {
  if (ts.isStringLiteralLike(node)) return [node.text];
  const found = meaning(file, node.getText());
  const text = found && ts.isVariableDeclaration(found) && found.initializer ? textOf(bare(found.initializer)) : "";
  if (text) return [text];
  /** @type {ts.Node} */
  let on = node;
  while (!ts.isSourceFile(on) && !ts.isForOfStatement(on)) on = on.parent;
  if (ts.isForOfStatement(on) && on.initializer.getText() === `const ${node.getText()}` && on.expression.getText() === "FROM.flatMap((f) => f.options)") return FROM.flatMap((f) => f.options);
  problems.push(`${file}:${lineOf(node)}: the setting's key ${node.getText()} was not found`);
  return [];
}

/** A type as a reader knows it: `Boolean`, or the name of the field a `new` makes. */
const typeOf = (/** @type {ts.Expression|undefined} */ node) => (node && ts.isNewExpression(node) ? node.expression.getText().split(".").at(-1) ?? "" : node?.getText() ?? "");

/**
 * @typedef {object} Setting
 * @property {string} key what it is stored under
 * @property {string} file the script that registers it
 * @property {number} line where in it
 * @property {string} name empty where it has none
 * @property {string} hint empty where it has none
 * @property {string} scope `world`, `user` or `client`
 * @property {string} type what it holds
 * @property {string} first the value it starts with
 * @property {{value: string, label: string}[]} choices none where any value will do
 * @property {"foundry"|"rules"|"own"} home where it is changed: Foundry's settings, the Optional rules window, or a window of its own
 */

/**
 * Where a setting is changed.
 * @param {string} key
 * @param {ts.ObjectLiteralExpression} about
 * @returns {Setting["home"]}
 */
function homeOf(key, about) {
  if (FROM.some((f) => f.options.some((o) => o === key))) return "rules";
  return valueOf(about, "config")?.getText() === "true" ? "foundry" : "own";
}

/**
 * One setting, as its registration states it.
 * @param {string} key
 * @param {ts.ObjectLiteralExpression} about
 * @returns {Setting}
 */
function settingOf(key, about) {
  const home = homeOf(key, about);
  const words = (/** @type {string} */ name) => said(textOf(valueOf(about, name)));
  const rule = (/** @type {string} */ name) => said(`SOTS-EXTRAS.Options.${key}.${name}`);
  const first = valueOf(about, "default");
  const choices = valueOf(about, "choices");
  const setting = {
    key, home, file: about.getSourceFile().fileName, line: lineOf(about), scope: textOf(valueOf(about, "scope")), type: typeOf(valueOf(about, "type")),
    // an optional rule says what it does in its window's words (options-app.mjs)
    name: home === "rules" ? rule("Name") : words("name"),
    hint: home === "rules" ? rule("More") || rule("Hint") : words("hint"),
    first: first && ts.isStringLiteralLike(first) ? first.text : first?.getText() ?? "",
    choices: choices && ts.isObjectLiteralExpression(choices) ? choices.properties.filter(ts.isPropertyAssignment).map((p) => ({ value: p.name.getText(), label: said(textOf(bare(p.initializer))) })) : [],
  };
  if (home !== "own" && !(setting.name && setting.hint)) problems.push(`${setting.file}:${setting.line}: the setting ${key} has no name or no hint in the lang files`);
  return setting;
}

/** Every setting, and every button in Foundry's settings that opens a window. */
export function settings() {
  /** @type {Setting[]} */
  const list = [];
  /** @type {{name: string, hint: string, gm: boolean}[]} */
  const menus = [];
  const enter = (/** @type {string} */ file, /** @type {ts.CallExpression} */ call) => {
    // told by what is called and with what: the settings may come by a function of the file's own
    const kind = /\.(?<kind>register|registerMenu)$/u.exec(call.expression.getText())?.groups?.kind;
    if (!kind || call.arguments.at(0)?.getText() !== "MODULE_ID") return;
    const [, key, about] = call.arguments.map(bare);
    if (!ts.isObjectLiteralExpression(about)) {
      problems.push(`${file}:${lineOf(call)}: what it registers is no object written in place`);
      return;
    }
    if (kind === "register") {
      list.push(...keysOf(file, key).map((one) => settingOf(one, about)));
      return;
    }
    const [name, hint] = ["name", "hint"].map((x) => said(textOf(valueOf(about, x))));
    if (!name || !hint) problems.push(`${file}:${lineOf(call)}: the button in the settings has no name or no hint in the lang files`);
    menus.push({ name, hint, gm: valueOf(about, "restricted")?.getText() !== "false" });
  };
  for (const file of SCRIPTS) {
    walk(parse(file), (node) => {
      if (ts.isCallExpression(node)) enter(file, node);
    });
  }
  return { list, menus };
}

/** The compendiums that ship, with what each holds. */
export function shipped() {
  return manifest.packs.map((/** @type {any} */ pack) => ({
    label: pack.label,
    type: pack.type,
    seen: pack.ownership?.PLAYER === "OBSERVER",
    documents: filesIn(`packs/_source/${pack.name}`, ".json").map((f) => JSON.parse(read(f))).filter((d) => !d._key.startsWith("!folders!")).map((d) => ({ name: d.name, type: d.type })).toSorted((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** The compendiums an import makes, by the words that name them; `{book}` in a name is the book's title. */
export function made() {
  /** @type {Map<string, {label: string, type: string, file: string, line: number}>} */
  const found = new Map();
  /** @type {Set<string>} every name of one, whether it is made there or only told */
  const named = new Set();
  for (const file of SCRIPTS.filter((f) => f.startsWith("scripts/importer/"))) {
    const part = /const t = words\("(?<part>[\w.]+)"\)/u.exec(read(file))?.groups?.part;
    walk(parse(file), (node) => {
      const key = ts.isCallExpression(node) && node.expression.getText() === "t" ? textOf(node.arguments.at(0)) : "";
      if (!key.endsWith("Pack")) return;
      /** @type {ts.Node} */
      let on = node.parent;
      while (!ts.isSourceFile(on) && !(ts.isCallExpression(on) && /(?:^|\.)(?:createCompendium|itemPack|putItems)$/u.test(on.expression.getText()))) on = on.parent;
      const label = said(`SOTS-EXTRAS.${part}.${key}`);
      named.add(label || `${key} in ${file}`);
      // the two that make no compendium themselves hand the name on to the one for items
      const about = ts.isCallExpression(on) && on.expression.getText().endsWith("createCompendium") ? on.arguments.map(bare).find(ts.isObjectLiteralExpression) : undefined;
      const type = about ? textOf(valueOf(about, "type")) : "Item";
      if (!ts.isSourceFile(on) && label && type && !found.has(label)) found.set(label, { label, type, file, line: lineOf(node) });
    });
  }
  for (const name of named) if (!found.has(name)) problems.push(`the compendium "${name}" is named, and where it is made was not found`);
  return [...found.values()].toSorted((a, b) => a.label.localeCompare(b.label));
}

/** The folder under scripts/ a file stands in; "module" for one directly there. */
export const folderOf = (/** @type {string} */ file) => (file.split("/").length > 2 ? file.split("/")[1] : "module");

/** Each script, its length, and which imports which. */
export function graph() {
  const files = SCRIPTS.map((file) => ({ file, folder: folderOf(file), lines: read(file).trimEnd().split("\n").length }));
  const edges = SCRIPTS.flatMap((from) => {
    const { loads, later } = importsOf(from);
    return [...new Set([...loads, ...later])].filter((to) => to.startsWith("scripts/")).map((to) => ({ from, to, late: !loads.includes(to) }));
  });
  for (const e of edges) if (!SCRIPTS.includes(e.to)) problems.push(`${e.from} imports ${e.to}, which is no file`);
  return { files, edges };
}

/** The comment right above a declaration, its stars taken off. */
function commentOn(/** @type {ts.Node} */ node) {
  const on = ts.isVariableDeclaration(node) ? node.parent.parent : node;
  const last = ts.getJSDocCommentsAndTags(on).filter(ts.isJSDoc).at(-1);
  return last ? last.getText().replace(/^\/\*\*/u, "").replace(/\*\/$/u, "").split("\n").map((l) => l.replace(/^\s*\* ?/u, "").trimEnd()).join("\n").trim() : "";
}

/** The function one name of the api stands for, or nothing where it leads to none with a comment. */
function functionOf(/** @type {string} */ file, /** @type {string} */ name) {
  const home = meaning(file, name);
  const body = home && ts.isVariableDeclaration(home) && home.initializer ? bare(home.initializer) : home;
  const doc = home ? commentOn(home) : "";
  if (!home || !body || !doc || !(ts.isFunctionDeclaration(body) || ts.isArrowFunction(body))) return undefined;
  return {
    takes: body.parameters.map((x) => x.getText().replaceAll(/\/\*\*.*?\*\/ ?/gu, "")).join(", "),
    waits: Boolean(body.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)),
    doc, file: home.getSourceFile().fileName, line: lineOf(home),
  };
}

/** What other modules may call: each function the module's `api` holds, followed to where it is written. */
export function api() {
  const file = "scripts/module.mjs";
  /** @type {({key: string} & NonNullable<ReturnType<typeof functionOf>>)[]} */
  const list = [];
  const enter = (/** @type {ts.ObjectLiteralExpression} */ object, /** @type {string} */ under) => {
    for (const p of object.properties) {
      const key = `${under}${p.name?.getText() ?? ""}`;
      const value = ts.isPropertyAssignment(p) ? bare(p.initializer) : p.name;
      if (value && ts.isObjectLiteralExpression(value)) enter(value, `${key}.`);
      else {
        const found = functionOf(file, value?.getText() ?? "");
        if (found) list.push({ key, ...found });
        else problems.push(`${file}: the api's ${key} leads to no function with a comment`);
      }
    }
  };
  walk(parse(file), (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText() === "api" && ts.isObjectLiteralExpression(node.initializer)) enter(node.initializer, "");
  });
  if (!list.length) problems.push(`${file}: no api was found`);
  return list;
}
