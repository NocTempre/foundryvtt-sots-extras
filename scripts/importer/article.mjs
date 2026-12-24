/**
 * An online article read by its places. A web page has no page numbers and no
 * points, so its text is cut into blocks in the order it is read, and a place
 * is a block counted from 0, with the same `word` and ops a book's register
 * takes (docs/REGISTER.md). Pure but for `fetchArticle`, so the unit tests feed
 * made-up nodes and no article's text is needed.
 */
import { bodyOf } from "../html.mjs";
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
 * @returns {string} eight hexadecimal digits
 */
export function shapeOf(blocks) {
  let hash = 0x811c9dc5;
  for (const char of blocks.map((b) => `${b.kind}:${wordsIn(b.text).length}`).join(" ")) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, "0");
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
 * @param {{shape: string, foes?: any[], heroes?: any[]}} article its entry in the site's register
 * @param {Block[]} blocks the article as it is now
 * @returns {{foes: (ReturnType<typeof foeAt> & {key: string, one: boolean})[], heroes: (ReturnType<typeof heroAt> & {key: string})[]}|null} null where the article has changed
 */
export function articleAt(article, blocks) {
  if (shapeOf(blocks) !== article.shape) return null;
  return {
    foes: (article.foes ?? []).map((row) => ({ key: row.key, one: Boolean(row.one), ...foeAt(row, readerOf(blocks, row)) })),
    heroes: (article.heroes ?? []).map((row) => ({ key: row.key, ...heroAt(row, readerOf(blocks, row)) })),
  };
}

/**
 * An article as its site gives it now. The three sites run WordPress, which
 * hands any browser a public post as data.
 * @param {string} host
 * @param {number} post
 * @returns {Promise<{title: string, link: string, blocks: Block[]}>}
 */
export async function fetchArticle(host, post) {
  const answer = await fetch(`https://${host}/wp-json/wp/v2/posts/${post}?_fields=link,title,content`, { credentials: "omit" });
  if (!answer.ok) throw new Error(`${host}: ${answer.status}`);
  const { link, title, content } = await answer.json();
  return { title: bodyOf(title.rendered).textContent?.trim() ?? "", link, blocks: blocksOf(/** @type {any} */ (bodyOf(content.rendered))) };
}
