/**
 * A printed page opens the table's own PDF, looks like a link, and is one
 * everywhere: in a document a book's import made, a chat card, the rules
 * values, the quick references and the importer. The first test needs a book
 * whose PDF is in the server's book folder, and is skipped without one.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

test("a page the text names opens the book's PDF at that page", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/page-links", { recursive: true });
  const book = await gm.evaluate(async () => {
    const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
    const [paths, regs] = [await (await at("../shelf.mjs")).held(), await (await at("../registers.mjs")).registers()];
    const b = regs.map((/** @type {any} */ r) => r.book).find((/** @type {any} */ x) => paths.has(x.id));
    return b ? { id: b.id, folio: b.folio, path: /** @type {any} */ (foundry).utils.getRoute(paths.get(b.id)) } : null;
  });
  test.skip(!book, "no book's PDF is on this server");
  if (!book) return;
  const uuid = await gm.evaluate(async (id) => {
    const j = await /** @type {any} */ (globalThis).JournalEntry.create({ name: "sots-extras page links check", ownership: { default: 2 }, flags: { "sots-extras": { import: { id: "check.links", book: id } } }, pages: [{ name: "Notes", type: "text", text: { content: "<p>The gates are shut (see p. 12), as on pp. 14-15.</p>" } }] });
    return String(j.uuid);
  }, book.id);
  try {
    const show = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(async (u) => {
      const { sheet } = await /** @type {any} */ (globalThis).fromUuid(u);
      await sheet.render({ force: true });
      return String(sheet.element.id);
    }, uuid);
    const links = gm.locator(`[id="${await show(gm)}"] a.sots-page-link`);
    await expect(links).toHaveText(["p. 12", "pp. 14-15"]);
    await expect(links.first()).toHaveAttribute("href", `${book.path}#page=${12 + book.folio}`);
    expect(await gm.evaluate(async (path) => (await fetch(path, { method: "HEAD" })).headers.get("content-type"), book.path)).toContain("pdf");
    await gm.screenshot({ path: "aia-tmp/shots/page-links/journal.png" });
    // drawn again, a page is still one link
    await gm.evaluate(async (u) => {
      const { sheet } = await /** @type {any} */ (globalThis).fromUuid(u);
      await sheet.render();
    }, uuid);
    await expect(links).toHaveCount(2);
    // a player who may not look in the server's folders reads plain text
    const may = await player.evaluate(() => /** @type {any} */ (game).user.can("FILES_BROWSE"));
    const id = await show(player);
    await expect(player.locator(`[id="${id}"]`)).toContainText("see p. 12");
    await expect(player.locator(`[id="${id}"] a.sots-page-link`)).toHaveCount(may ? 2 : 0);

    // the rules values name their pages with the book's short name in front
    await gm.evaluate(async () => {
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const page = gm.locator(`#sots-extras-rules a.sots-page-link[data-book="${book.id}"]`).first();
    await expect(page).toHaveAttribute("href", /#page=\d+$/u);
    await gm.screenshot({ path: "aia-tmp/shots/page-links/rules.png" });
  } finally {
    await gm.evaluate(async (u) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
      await (await /** @type {any} */ (globalThis).fromUuid(u))?.delete();
    }, uuid);
  }
});

test("no window or card shows a page as plain text, and a page is an underlined link that changes colour", async ({ gm }) => {
  fs.mkdirSync("aia-tmp/shots/page-links", { recursive: true });
  /** The pages in view that are not links. */
  const plain = () => gm.evaluate(() => {
    const found = [];
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { data, parentElement: el } = /** @type {Text} */ (texts.currentNode);
      if (/\bpp?\.\s?\d/u.test(data) && el?.closest(".sots-extras, [id^=sots-extras]") && !el.closest("a.sots-page-link, script, style, textarea, .editor-content") && el.checkVisibility()) found.push(data.trim());
    }
    return found;
  });
  const made = await gm.evaluate(async () => {
    const at = (/** @type {string} */ path) => import(new URL(`/modules/sots-extras/scripts/${path}`, location.href).href);
    const said = /** @type {any} */ (game).i18n.localize("SOTS-EXTRAS.Roll.NoCorruption");
    const card = await /** @type {any} */ (globalThis).ChatMessage.create({ content: `<div class="sots-extras sots-chat"><p>${said}</p></div>`, whisper: [/** @type {any} */ (game).user.id] });
    await new (await at("rules/rules-app.mjs")).RulesApp().render({ force: true });
    return String(card.id);
  });
  try {
    const link = gm.locator("#sots-extras-rules a.sots-page-link").first();
    await link.scrollIntoViewIfNeeded();
    const look = () => link.evaluate((a) => {
      const s = getComputedStyle(a);
      return { color: s.color, line: s.textDecorationLine, around: getComputedStyle(/** @type {HTMLElement} */ (a.parentElement)).color };
    });
    const rest = await look();
    expect(rest.line).toBe("underline");
    expect(rest.color).not.toBe(rest.around);
    await gm.screenshot({ path: "aia-tmp/shots/page-links/values.png" });
    await link.hover();
    await expect.poll(async () => (await look()).color).not.toBe(rest.color);
    await expect(gm.locator(`[data-message-id="${made}"] a.sots-page-link`).first()).toHaveAttribute("data-page", "70");
    expect(await plain()).toEqual([]);
  } finally {
    await gm.evaluate(async (id) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
      await /** @type {any} */ (game).messages.get(id)?.delete();
    }, made);
  }
});
