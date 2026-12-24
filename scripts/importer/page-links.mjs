/**
 * A printed page named anywhere in the module's windows and chat cards, or in
 * a document a book's import made, is a link to that page of the table's own
 * PDF: the one in the server's book folder. Where the server has none, the
 * GM's link opens the importer, which keeps one there; anyone else who has no
 * PDF to open reads the reference as plain text.
 *
 * A window's text is its document's; the scene screen's is the scene's on
 * view, and a quick reference's is the page's it is printed on.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { registers } from "./book-pages.mjs";
import { ImporterApp } from "./importer.mjs";
import { held } from "./shelf.mjs";
import { pageRefs } from "./page-refs.mjs";
import { bookIn } from "./scope.mjs";
import { onCard } from "../chat.mjs";
import { closestTo } from "../find.mjs";

const IMPORTER = `${MODULE_ID}-importer`;
const SCREEN = `${MODULE_ID}-dashboard`;
/** What is typed in, or already a link or a button, stays as it is. */
const LEFT = "a, button, input, textarea, select, option, code-mirror, .editor-content, [contenteditable=true]";

/** @type {Record<string, string>} each book whose PDF this user can open, by id */
let shelf = {};
/** @type {Record<string, string>} */
let shorts = {};
/** @type {Record<string, number>} the pages before each book's page 1, by id */
let folios = {};
/** @type {Record<string, string>} a PDF picked in the importer and not on the server yet, by its book, while that window is open */
let picked = {};

/** Reads the book folder again, and points every link in view at what is there now. */
async function look() {
  const paths = await held();
  const books = paths.size || game.user?.isGM ? (await registers()).map((r) => r.book) : [];
  shorts = Object.fromEntries(books.map((b) => [b.short ?? b.id, b.id]));
  folios = Object.fromEntries(books.map((b) => [b.id, b.folio ?? 0]));
  shelf = Object.fromEntries(books.flatMap((b) => {
    const path = paths.get(b.id);
    return path ? [[b.id, path]] : [];
  }));
  for (const link of /** @type {NodeListOf<HTMLAnchorElement>} */ (document.querySelectorAll("a.sots-page-link[data-book]"))) aim(link);
}

/** Points a link at its page, or at the importer where the server has no PDF of its book. */
function aim(/** @type {HTMLAnchorElement} */ link) {
  const id = link.dataset.book ?? "";
  const path = shelf[id] ? foundry.utils.getRoute(shelf[id]) : picked[id];
  link.href = path ? `${path}#page=${Number(link.dataset.page) + (folios[id] ?? 0)}` : "#";
  link.target = path ? "_blank" : "";
  link.rel = "noopener";
  link.toggleAttribute("data-no-pdf", !path);
  if (path) delete link.dataset.tooltip;
  else link.dataset.tooltip = "SOTS-EXTRAS.Import.NoPdf";
}

/**
 * The book a document's text comes from: its own, or its parent's.
 * @param {any} doc
 * @returns {string}
 */
function bookOf(doc) {
  for (let d = doc; d; d = d.parent) {
    const flags = d.flags?.[MODULE_ID];
    const id = flags?.import?.book ?? bookIn(flags?.adventure?.book ?? d.system?.book);
    if (typeof id === "string" && id) return id;
  }
  return "";
}

/**
 * Turns the pages a window names into links; a window calls it itself for a page it writes once it is drawn.
 * @param {HTMLElement} root
 * @param {string} [own] the book the window's text comes from
 */
export function linkPages(root, own = "") {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  /** @type {Text[]} */
  const texts = [];
  while (walker.nextNode()) {
    const node = /** @type {Text} */ (walker.currentNode);
    if (/\bpp?\.\s?\d/u.test(node.data) && !node.parentElement?.closest(LEFT)) texts.push(node);
  }
  for (const node of texts) {
    for (const ref of pageRefs(node.data, own, shorts).reverse()) {
      if (!shelf[ref.book] && !game.user?.isGM) continue;
      const link = document.createElement("a");
      link.className = "sots-extras sots-page-link";
      Object.assign(link.dataset, { book: ref.book, page: String(ref.page) });
      aim(link);
      link.textContent = node.data.slice(ref.start, ref.end);
      node.splitText(ref.end);
      node.splitText(ref.start).replaceWith(link);
    }
  }
}

/** The pages a window names. */
function linkApp(/** @type {any} */ app, /** @type {HTMLElement} */ html) {
  if (!Object.keys(shorts).length) return;
  const own = bookOf(app.document) || (app.id === SCREEN ? bookOf(game.scenes?.viewed) : "") || shorts[String(app.printed ?? "").split(" ", 1)[0] ?? ""] || "";
  if (app.id === IMPORTER) picked = own && app.picked ? { [own]: app.picked } : {};
  if (own || String(app.id).startsWith(MODULE_ID) || app.element?.classList.contains(MODULE_ID)) linkPages(html, own);
}

/** The pages a chat card names, by the book its ability or its speaker came from. */
function linkCard(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  if (!Object.keys(shorts).length) return;
  const item = /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")));
  const content = html.querySelector(".message-content");
  if (content) linkPages(/** @type {HTMLElement} */ (content), bookOf(item) || bookOf(foundry.documents.ChatMessage.getSpeakerActor(message.speaker)));
}

/** Reads the books, then goes over what was drawn before they were read. */
async function begin() {
  await look();
  for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.element) linkApp(app, app.element);
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".chat-message[data-message-id]"))) {
    const message = game.messages?.get(el.dataset.messageId ?? "");
    if (message) linkCard(message, el);
  }
}

/** Hooks the links up. */
export function registerPageLinks() {
  Hooks.once("ready", () => {
    void begin();
  });
  onCard(linkCard);
  document.addEventListener("click", (event) => {
    if (!closestTo(event.target, "a.sots-page-link[data-no-pdf]")) return;
    event.preventDefault();
    void new ImporterApp().render({ force: true });
  });
  Hooks.on("renderApplicationV2", linkApp);
  // a PDF saved in the importer opens from then on
  Hooks.on("closeApplicationV2", (/** @type {any} */ app) => {
    if (app.id === IMPORTER) {
      picked = {};
      void look();
    }
  });
}
