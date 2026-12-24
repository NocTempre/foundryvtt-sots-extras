/**
 * An online article read by its places. A web page has no page numbers and no
 * points, so its text is cut into blocks in the order it is read, and a place
 * is a block counted from 0, with the same `word` and ops a book's register
 * takes (docs/REGISTER.md). Pure but for `fetchPosts`, so the unit tests feed
 * made-up nodes and no article's text is needed.
 */
import { bodyOf } from "../html.mjs";
import { ancestryAt } from "./ancestry.mjs";
import { hash } from "./clues.mjs";
import { extraAt } from "./extras.mjs";
import { foeAt } from "./foes.mjs";
import { heroAt } from "./hero.mjs";
import { runOp, wordsIn } from "./register.mjs";

/** The format of register/web/. */
export const WEB_SCHEMA = "sots-web/1";

/** @typedef {{kind: string, text: string}} Block a run of text and the element it stands in, in lower case */
/** @typedef {{nodeType: number, nodeName: string, nodeValue: string|null, childNodes: Iterable<Node>}} Node what of a DOM node the reader looks at */
/** @typedef {Omit<import("./register.mjs").Op, "page"|"box"|"boxes"> & {block?: number}} WebOp an op whose place is a block; with none, it reads its row's own */

/** Elements that start a block of their own. */
const BLOCKS = new Set(["address", "article", "blockquote", "dd", "div", "dl", "dt", "figcaption", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li", "ol", "p", "pre", "section", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul"]);
/** Elements whose text is not the article's. */
const SILENT = new Set(["iframe", "noscript", "script", "style", "svg", "template"]);
const TEXT_NODE = 3;

/**
 * An article's text as blocks, in reading order. A line break starts a new
 * block too: some articles print a whole stat block as one paragraph.
 * @param {Node} root
 * @returns {Block[]}
 */
export function blocksOf(root) {
  /** @type {Block[]} */
  const blocks = [];
  let open = { kind: "", text: "" };
  const close = (/** @type {string} */ kind) => {
    const text = open.text.replace(/\s+/gu, " ").trim();
    if (text) blocks.push({ kind: open.kind, text });
    open = { kind, text: "" };
  };
  const walk = (/** @type {Node} */ node, /** @type {string} */ kind) => {
    for (const child of node.childNodes) {
      const name = child.nodeName.toLowerCase();
      if (child.nodeType === TEXT_NODE) open.text += child.nodeValue ?? "";
      else if (name === "br") close(kind);
      else if (BLOCKS.has(name)) {
        close(name);
        walk(child, name);
        close(kind);
      } else if (!SILENT.has(name)) walk(child, kind);
    }
  };
  walk(root, "");
  close("");
  return blocks;
}

/**
 * A mark of how an article is laid out: the kinds of its blocks and how many
 * words each holds. A page edited since it was measured has another mark, so
 * its places are not trusted. It tells nothing of what the article says.
 * @param {Block[]} blocks
 */
export function shapeOf(blocks) {
  return hash(blocks.map((b) => `${b.kind}:${wordsIn(b.text).length}`).join(" "));
}

/**
 * What reads a row's ops, for the readers the books' rows use (foes.mjs).
 * @param {Block[]} blocks
 * @param {{block: number}} row
 * @returns {(op: WebOp) => ReturnType<typeof runOp>}
 */
export const readerOf = (blocks, row) => ({ block = row.block, ...op }) => runOp(op, [], undefined, blocks[block]?.text ?? "");

/**
 * What an article holds, by its places. One whose shape is not the measured
 * one gives nothing at all, for the import to say so: a number read one block
 * off would be wrong without a sign of it.
 * @param {{shape: string, foes?: any[], heroes?: any[], ancestry?: import("./ancestry.mjs").AncestryRow, extras?: import("./extras.mjs").ExtraRow[], rules?: Record<string, WebOp & {block: number}>}} article its entry in the site's register
 * @param {Block[]} blocks the article as it is now
 * @param {string} [title] what it is called
 * @returns {{foes: (ReturnType<typeof foeAt> & {key: string, one: boolean})[], heroes: (ReturnType<typeof heroAt> & {key: string})[], ancestry: import("./ancestry.mjs").Ancestry|null, extras: import("./extras.mjs").Extra[], rules: Record<string, number|null>}|null} null where the article has changed
 */
export function articleAt(article, blocks, title = "") {
  if (shapeOf(blocks) !== article.shape) return null;
  return {
    foes: (article.foes ?? []).map((row) => ({ key: row.key, one: Boolean(row.one), ...foeAt(row, readerOf(blocks, row)) })),
    heroes: (article.heroes ?? []).map((row) => ({ key: row.key, ...heroAt(row, readerOf(blocks, row)) })),
    ancestry: article.ancestry ? ancestryAt(article.ancestry, readerOf(blocks, article.ancestry)) : null,
    extras: (article.extras ?? []).map((row) => extraAt(row, readerOf(blocks, row), title)),
    rules: Object.fromEntries(Object.entries(article.rules ?? {}).map(([key, op]) => [key, /** @type {number|null} */ (readerOf(blocks, op)(op))])),
  };
}

/**
 * The blocks a row reads, from its first place to its last: what the review
 * marks in the article.
 * @param {{block: number, [part: string]: unknown}} row
 * @returns {{from: number, to: number}}
 */
export function reachOf(row) {
  /** @type {number[]} */
  const at = [];
  const walk = (/** @type {unknown} */ part) => {
    if (!part || typeof part !== "object") return;
    for (const [key, value] of Object.entries(part)) {
      if (key === "block") at.push(Number(value));
      else walk(value);
    }
  };
  walk(row);
  return { from: Math.min(...at), to: Math.max(...at) };
}

/** @typedef {{title: string, link: string}} Post an article's name and its address */

/** How long a site may take to answer, in milliseconds: one that never does must not hold up the rest. */
const PATIENCE = 30_000;
/** What a site answers that was asked too often. */
const TOO_MANY = 429;
/** How long to wait before asking a site again that turned a request away, in milliseconds: once, and once more. */
const SOON = 5000;
const LATER = 20_000;

/**
 * Asks a site, and again a little later where it turns the request away: one
 * asked too often says so in a way the browser only knows as a failure.
 * @param {string} address
 * @returns {Promise<Response>}
 */
async function ask(address) {
  for (const wait of [SOON, LATER]) {
    const answer = await fetch(address, { credentials: "omit", signal: AbortSignal.timeout(PATIENCE) }).catch((/** @type {unknown} */ error) => {
      if (!(error instanceof TypeError)) throw error;
      return null;
    });
    if (answer && answer.status !== TOO_MANY) return answer;
    await new Promise((go) => {
      setTimeout(go, wait);
    });
  }
  return fetch(address, { credentials: "omit", signal: AbortSignal.timeout(PATIENCE) });
}

/**
 * A site's posts as it has them now, in one request. The three sites run
 * WordPress, which hands any browser its public posts as data.
 * @param {string} host
 * @param {number[]} posts
 * @returns {Promise<Map<number, Post & {blocks: Block[]}>>} by post; one the site no longer has is not there
 */
export async function fetchPosts(host, posts) {
  if (!posts.length) return new Map();
  const answer = await ask(`https://${host}/wp-json/wp/v2/posts?include=${posts.join(",")}&per_page=${posts.length}&_fields=id,link,title,content`);
  if (!answer.ok) throw new Error(`${host}: ${answer.status}`);
  const list = /** @type {{id: number, link: string, title: {rendered: string}, content: {rendered: string}}[]} */ (await answer.json());
  return new Map(list.map(({ id, link, title, content }) => [id, { title: bodyOf(title.rendered).textContent.trim(), link, blocks: blocksOf(/** @type {any} */ (bodyOf(content.rendered))) }]));
}
