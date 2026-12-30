/**
 * What the module carries and nothing in it uses: a function, class or value
 * at the top of a script that no running code reaches, a unit test's use not
 * counted, and words in a lang file that no script, template or manifest asks
 * for. ESLint already refuses what a script neither uses nor exports.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * @param {ts.Node} node
 * @param {(node: ts.Node) => void} visit
 */
function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => {
    walk(child, visit);
  });
}

/** The names a statement declares. */
function declared(/** @type {ts.Statement} */ statement) {
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) return statement.name ? [statement.name] : [];
  if (!ts.isVariableStatement(statement)) return [];
  /** @type {ts.Identifier[]} */
  const names = [];
  const take = (/** @type {ts.BindingName} */ name) => {
    if (ts.isIdentifier(name)) names.push(name);
    else for (const e of name.elements) if (ts.isBindingElement(e)) take(e.name);
  };
  for (const d of statement.declarationList.declarations) take(d.name);
  return names;
}

/**
 * What stands at the top of the module's scripts and no running code reaches, a line for each.
 * What a script does as it loads, and what the tools take from it, is where the reaching starts.
 * @param {ts.Program} program
 * @param {string} root the repo's folder
 * @returns {string[]}
 */
export function unusedCode(program, root) {
  const checker = program.getTypeChecker();
  const under = (/** @type {string} */ dir) => program.getSourceFiles().filter((f) => f.fileName.startsWith(`${root}/${dir}/`) && f.fileName.endsWith(".mjs"));
  const scripts = under("scripts");
  /** @type {Map<ts.Symbol, string>} each name at the top of a script, and where it stands */
  const all = new Map();
  /** @type {Map<ts.Symbol, ts.Node>} */
  const bodies = new Map();
  /** @type {ts.Node[]} */
  const todo = under("tools").filter((f) => !f.fileName.startsWith(`${root}/tools/e2e/`));
  for (const file of scripts) {
    for (const statement of file.statements) {
      const names = declared(statement);
      for (const name of names) {
        const symbol = checker.getSymbolAtLocation(name);
        if (!symbol) continue;
        all.set(symbol, `${path.posix.relative(root, file.fileName)}:${file.getLineAndCharacterOfPosition(name.getStart()).line + 1} ${name.text}`);
        const own = ts.isVariableStatement(statement) ? statement.declarationList.declarations.find((d) => d.pos <= name.pos && name.end <= d.end) : undefined;
        bodies.set(symbol, own ?? statement);
      }
      if (!names.length && !ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) todo.push(statement);
    }
  }
  /** @type {Set<ts.Symbol>} */
  const reached = new Set();
  const reach = (/** @type {ts.Symbol|undefined} */ named) => {
    const brought = named?.declarations?.some((d) => ts.isImportSpecifier(d) || ts.isExportSpecifier(d) || ts.isNamespaceImport(d));
    const symbol = named && brought ? checker.getAliasedSymbol(named) : named;
    const body = symbol && !reached.has(symbol) && bodies.get(symbol);
    if (!body) return;
    reached.add(symbol);
    todo.push(body);
  };
  for (let node = todo.pop(); node; node = todo.pop()) {
    walk(node, (n) => {
      if (!ts.isIdentifier(n) || ts.isImportSpecifier(n.parent)) return;
      if (ts.isShorthandPropertyAssignment(n.parent)) reach(checker.getShorthandAssignmentValueSymbol(n.parent));
      // what is taken from a script loaded on demand: `const { openGrants } = await import("./grants.mjs")`
      else if (ts.isBindingElement(n.parent) && (n.parent.propertyName ?? n.parent.name) === n) reach(checker.getTypeAtLocation(n.parent.parent).getProperty(n.text));
      else reach(checker.getSymbolAtLocation(n));
    });
  }
  return [...all].filter(([symbol]) => !reached.has(symbol)).map(([, where]) => where);
}

const HOLE = String.raw`[\w.-]*`;

/** What one script may ask the lang files for: its words, the keys it puts together, and the parts of the files it names. */
function asks(/** @type {ts.SourceFile} */ file) {
  /** @type {Set<string>} */
  const words = new Set();
  /** @type {Set<string>} */
  const shapes = new Set();
  const parts = new Set([...file.text.matchAll(/\bwords\("(?<part>[\w.]+)"\)|SOTS-EXTRAS\.(?<first>[\w-]+)/gu)].map(({ groups }) => groups?.part ?? groups?.first ?? ""));
  walk(file, (node) => {
    if (ts.isStringLiteralLike(node) || (ts.isIdentifier(node) && ts.isPropertyAssignment(node.parent) && node.parent.name === node)) words.add(node.text);
    if (!ts.isTemplateExpression(node)) return;
    const said = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
    // a key and no other text, with something of its own to know it by
    if (said.every((x) => /^[\w.-]*$/u.test(x)) && /[A-Za-z]{2}/u.test(said.join(" ").replace("SOTS-EXTRAS.", ""))) shapes.add(said.map((x) => x.replaceAll(".", String.raw`\.`)).join(HOLE));
  });
  return { words, shapes: [...shapes].map((x) => new RegExp(`^${x}$`, "u")), parts: [...parts] };
}

/**
 * The words of the lang files nothing asks for, a line for each. A key counts
 * as asked for where it is written whole, or where a script that names its part
 * has the rest of it, or puts it together, itself or by a script it imports.
 * @param {ts.Program} program
 * @param {string} root the repo's folder
 * @returns {string[]}
 */
export function unusedWords(program, root) {
  const scripts = program.getSourceFiles().filter((f) => f.fileName.startsWith(`${root}/scripts/`) && f.fileName.endsWith(".mjs"));
  const read = new Map(scripts.map((f) => [f.fileName, asks(f)]));
  const near = scripts.map((f) => {
    const from = [...f.text.matchAll(/(?:from |import\()"(?<file>\.[^"]+)"/gu)].map(({ groups }) => read.get(path.posix.join(path.posix.dirname(f.fileName), groups?.file ?? "")));
    const own = read.get(f.fileName);
    return { parts: own?.parts ?? [], from: [own, ...from].filter((x) => x !== undefined) };
  });
  const templates = fs.readdirSync(`${root}/templates`).map((f) => fs.readFileSync(`${root}/templates/${f}`, "utf8"));
  const whole = new Set([...scripts.map((f) => f.text), ...templates, fs.readFileSync(`${root}/module.json`, "utf8")].join("\n").match(/SOTS-EXTRAS\.[\w.-]*\w/gu));
  const anywhere = new Set([...read.values()].flatMap((x) => [...x.words]));

  /** Whether a script has the rest of a key: whole, by a template, step by step, or as two words put end to end. */
  const has = (/** @type {typeof near[number]["from"]} */ from, /** @type {string} */ rest) =>
    from.some((x) => x.words.has(rest) || x.shapes.some((shape) => shape.test(rest)))
    || (rest.includes(".") && rest.split(".").every((step) => from.some((x) => x.words.has(step))))
    || Array.from({ length: rest.length - 1 }).some((_, i) => from.some((x) => x.words.has(rest.slice(0, i + 1))) && from.some((x) => x.words.has(rest.slice(i + 1))));
  const asked = (/** @type {string} */ key) => {
    const said = key.slice("SOTS-EXTRAS.".length);
    if (whole.has(key) || (said.includes(".") && anywhere.has(said))) return true;
    return near.some(({ parts, from }) => from.some((x) => x.shapes.some((shape) => shape.test(key))) || parts.some((part) => said.startsWith(`${part}.`) && has(from, said.slice(part.length + 1))));
  };
  /** @returns {string[]} */
  const keysOf = (/** @type {any} */ tree, /** @type {string} */ at) => Object.entries(tree).flatMap(([k, v]) => (typeof v === "string" ? [`${at}${k}`] : keysOf(v, `${at}${k}.`)));
  return fs.readdirSync(`${root}/lang/en`).flatMap((file) =>
    keysOf(JSON.parse(fs.readFileSync(`${root}/lang/en/${file}`, "utf8")), "").filter((key) => key.startsWith("SOTS-EXTRAS.") && !asked(key)).map((key) => `lang/en/${file} ${key}`));
}
