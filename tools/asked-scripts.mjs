/**
 * What the live tests ask the module's own scripts for. In the page they load
 * a script by its address, which the type check can't follow: a script that
 * moved, or a function that takes something else by now, would show in Foundry
 * alone. So each such import is checked as if it named the file on disk. An
 * address made in a way this can't follow is a fault too.
 */
import path from "node:path";
import ts from "typescript";

const SCRIPTS = "/modules/sots-extras/scripts/";
/** The type check's own numbers for what is refused: a script that isn't there, a name it lacks, an argument too few or too many, and one of another type. */
const FAULTS = /** @type {const} */ ({ 2307: "gone", 2339: "lacks", 2554: "count", 2555: "count", 2345: "type" });

/** @typedef {{from: number, to: number, text: string}} Edit */
/** @typedef {{file: string, line: number, script: string, name: string}} Named a script and a name of its handed to a helper that loads it */

/** An expression without parentheses, and an address without what makes it one. */
function bare(/** @type {ts.Expression} */ node) {
  let on = node;
  for (;;) {
    if (ts.isParenthesizedExpression(on)) on = on.expression;
    else if (ts.isPropertyAccessExpression(on) && on.name.text === "href") on = on.expression;
    else if (ts.isNewExpression(on) && on.arguments?.length) on = on.arguments[0];
    else return on;
  }
}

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

/** The nearest function around a node. */
function functionAround(/** @type {ts.Node} */ node) {
  let on = node.parent;
  while (!ts.isSourceFile(on) && !ts.isArrowFunction(on) && !ts.isFunctionDeclaration(on)) on = on.parent;
  return ts.isSourceFile(on) ? null : on;
}

/** What is asked of what an import gives, past its `await`. */
function askedOf(/** @type {ts.Node} */ node) {
  let on = node.parent;
  while (ts.isAwaitExpression(on) || ts.isParenthesizedExpression(on)) on = on.parent;
  return on;
}

/**
 * Reads one test.
 * @param {string} file
 * @param {string} text
 * @param {string} root the repo's folder
 */
function readTest(file, text, root) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  /** @type {Edit[]} */
  const edits = [];
  /** @type {Named[]} */
  const named = [];
  /** @type {string[]} */
  const lost = [];
  const lineOf = (/** @type {ts.Node} */ node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const onDisk = (/** @type {string} */ script) => `import(${JSON.stringify(path.posix.relative(path.posix.dirname(file), path.posix.join(root, "scripts", script)))})`;
  const put = (/** @type {ts.Node} */ node, /** @type {string} */ now) => edits.push({ from: node.getStart(), to: node.end, text: now });
  /** @type {Map<string, string>} the file's own names for a script */
  const consts = new Map(source.statements.filter(ts.isVariableStatement).flatMap((s) => s.declarationList.declarations).flatMap((d) => (d.initializer && ts.isStringLiteral(d.initializer) ? [[d.name.getText(), d.initializer.text]] : [])));
  const said = (/** @type {ts.Expression} */ node) => (ts.isStringLiteralLike(node) ? node.text : consts.get(node.getText()) ?? "");

  /** An address with one part left open, which a function's first parameter fills. */
  function follow(/** @type {ts.CallExpression} */ node, /** @type {ts.TemplateExpression} */ address) {
    const [{ expression, literal }] = address.templateSpans;
    const of = (/** @type {string} */ part) => path.posix.normalize(address.head.text.slice(SCRIPTS.length) + part + literal.text);
    const fn = functionAround(node);
    if (address.templateSpans.length !== 1 || !fn || fn.parameters.at(0)?.name.getText() !== expression.getText()) return false;
    const { parent } = fn;
    // a list of names, each loaded
    if (ts.isCallExpression(parent) && ts.isPropertyAccessExpression(parent.expression) && ts.isArrayLiteralExpression(parent.expression.expression)) {
      const list = parent.expression.expression.elements;
      const files = list.filter(ts.isStringLiteralLike);
      if (files.length !== list.length) return false;
      put(parent, `[${files.map((x) => onDisk(of(x.text))).join(", ")}]`);
      return true;
    }
    if (!ts.isVariableDeclaration(parent)) return false;
    // a function by a name: wherever it is called
    const called = parent.name.getText();
    let scope = /** @type {ts.Node} */ (parent);
    while (!ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent;
    walk(scope, (x) => {
      if (!ts.isCallExpression(x) || x.expression.getText() !== called) return;
      const part = said(bare(x.arguments[0]));
      if (part) put(x, onDisk(of(part)));
      else lost.push(`${path.posix.relative(root, file)}:${lineOf(x)}`);
    });
    return true;
  }

  walk(source, (node) => {
    if (!ts.isCallExpression(node)) return;
    for (const [i, arg] of node.arguments.entries()) {
      const next = node.arguments.at(i + 1);
      const script = next && ts.isStringLiteral(next) ? said(arg) : "";
      if (next && ts.isStringLiteral(next) && /^[a-z][\w/-]*\.mjs$/u.test(script)) named.push({ file: path.posix.relative(root, file), line: lineOf(node), script, name: next.text });
    }
    if (node.expression.kind !== ts.SyntaxKind.ImportKeyword) return;
    const address = bare(node.arguments[0]);
    if (ts.isStringLiteralLike(address)) {
      if (address.text.startsWith(SCRIPTS)) put(node, onDisk(address.text.slice(SCRIPTS.length)));
      return;
    }
    if (ts.isTemplateExpression(address) && address.head.text.startsWith(SCRIPTS) && follow(node, address)) return;
    // a helper given the script and the name together is checked by its callers
    const pair = ts.isTemplateExpression(address) && address.head.text === SCRIPTS && ts.isElementAccessExpression(askedOf(node));
    if (!pair) lost.push(`${path.posix.relative(root, file)}:${lineOf(node)}`);
  });
  let now = text;
  let last = text.length;
  for (const { from, to, text: by } of edits.toSorted((x, y) => y.from - x.from)) {
    if (to > last) continue;
    now = now.slice(0, from) + by + now.slice(to);
    last = from;
  }
  return { now, named, lost };
}

/**
 * What the live tests ask of a script that it doesn't have, a line for each.
 * @param {ts.Program} program every file as it is, whose reading of the others is used again
 * @param {string} root the repo's folder
 * @returns {string[]}
 */
export function askedWrong(program, root) {
  /** @type {Map<string, ReturnType<typeof readTest>>} */
  const tests = new Map();
  for (const { fileName, text } of program.getSourceFiles()) if (fileName.startsWith(`${root}/tools/e2e/`) && text.includes("import(")) tests.set(fileName, readTest(fileName, text, root));
  // whether something may be missing is for the page to say, not for this
  const options = { ...program.getCompilerOptions(), strictNullChecks: false };
  const host = ts.createCompilerHost(options);
  const { getSourceFile } = host;
  host.getSourceFile = (file, ...more) => {
    const test = tests.get(file);
    return test ? ts.createSourceFile(file, test.now, more[0], true) : program.getSourceFile(file) ?? getSourceFile(file, ...more);
  };
  const asks = ts.createProgram({ rootNames: program.getRootFileNames(), options, host });
  const checker = asks.getTypeChecker();
  const wrong = [...tests.values()].flatMap((x) => x.lost.map((at) => `${at} loads a script in a way this check can't follow`));
  for (const file of tests.keys()) {
    for (const d of asks.getSemanticDiagnostics(asks.getSourceFile(file))) {
      const says = ts.flattenDiagnosticMessageText(d.messageText, " ");
      const fault = /** @type {Record<number, string>} */ (FAULTS)[d.code];
      // `lacks` is about a script alone, and a word handed through the page is any string by the time it arrives
      if (!d.file || !fault || (fault === "lacks" && !says.includes("'typeof import(")) || (fault === "type" && says.startsWith("Argument of type 'string'"))) continue;
      wrong.push(`${path.posix.relative(root, file)}:${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1} ${says}`);
    }
  }
  for (const { file, line, script, name } of [...tests.values()].flatMap((x) => x.named)) {
    const there = asks.getSourceFile(path.posix.join(root, "scripts", script));
    const symbol = there && checker.getSymbolAtLocation(there);
    if (!symbol || checker.getExportsOfModule(symbol).every((x) => x.name !== name)) wrong.push(`${file}:${line} asks scripts/${script} for ${name}, which it lacks`);
  }
  return wrong;
}
