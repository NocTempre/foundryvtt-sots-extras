/**
 * Foundry's windows as a person works them: every change goes through a
 * control on the screen. `evaluate` is used here only to read, to open or
 * close a window, and to drop one document on another.
 */
import { expect, penOn, quiet, toPageOf } from "../fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

/**
 *
 */
export function hands(/** @type {Page} */ gm) {
  const tab = async (/** @type {string} */ name) => {
    const panel = gm.locator(`#sidebar-content #${name}`);
    if (!(await panel.isVisible())) await gm.locator(`#sidebar-tabs button[data-tab="${name}"]`).click();
    await panel.waitFor({ state: "visible" });
    return panel;
  };

  /** Closes every window but Foundry's frame and the scene screen. */
  const clear = () => gm.evaluate(async () => {
    // Foundry breaks on a journal closed before its list of pages has settled
    if (document.querySelector(".journal-sheet, .journal-entry")) {
      await /** @type {any} */ (globalThis).__sotsQuiet();
    }
    for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.hasFrame && app.id !== "sots-extras-dashboard") await app.close({ animate: false });
  });

  const open = async (/** @type {string} */ uuid) => {
    const id = await gm.evaluate(async (u) => {
      const { sheet } = await /** @type {any} */ (foundry).utils.fromUuid(u);
      await sheet.render({ force: true });
      sheet.bringToFront?.();
      return sheet.element.id;
    }, uuid);
    const win = gm.locator(`[id="${id}"]`);
    // an item's and a journal's window opens to be read, but for one only just made
    if (await win.locator(".window-header > :is([data-action=editItem], .sots-pen)").count()) await penOn(win);
    return win;
  };

  const ids = (/** @type {string} */ collection) => gm.evaluate((c) => /** @type {any} */ (game)[c].map((/** @type {any} */ d) => d.uuid), collection);

  /** The dialog that asks a new document's name, and its kind where there are several. */
  const named = async (/** @type {string} */ name, /** @type {string|undefined} */ type) => {
    const dialog = gm.locator("dialog.application:has(input[name=name])").last();
    await dialog.locator("input[name=name]").fill(name);
    if (type && (await dialog.locator("select[name=type]").count())) await dialog.locator("select[name=type]").selectOption(type);
    await dialog.locator("button[data-action=ok]").click();
  };

  /** Makes a document from its sidebar's create button, and says its uuid. */
  const create = async (/** @type {string} */ collection, /** @type {string} */ name, /** @type {string} */ type = "") => {
    const was = await ids(collection);
    await (await tab(collection)).locator("button[data-action=createEntry]").first().click();
    await named(name, type);
    const made = async () => (await ids(collection)).find((/** @type {string} */ u) => !was.includes(u)) ?? "";
    await expect.poll(made, { message: `${name} made` }).not.toBe("");
    return made();
  };

  /** Puts a value in a field of any kind and leaves it, as a Tab does; typed again when a redraw took it. */
  const type = async (/** @type {Locator} */ field, /** @type {unknown} */ value) => {
    await toPageOf(field);
    const tag = await field.evaluate((el) => (el instanceof HTMLInputElement ? el.type : el.localName));
    if (tag === "checkbox") {
      await field.setChecked(Boolean(value));
      return;
    }
    if (tag === "select") {
      await field.selectOption(String(value));
      return;
    }
    await expect(async () => {
      await field.fill(String(value));
      await field.blur();
      // the sheet may be drawn again with it, and take the word back
      await quiet();
      await expect(field).toHaveValue(String(value), { timeout: 100 });
    }).toPass({ timeout: 10_000 });
  };

  /** Drops a document on an element, as the sidebar's drag carries it. */
  const drop = (/** @type {Locator} */ target, /** @type {{type: string, uuid: string}} */ data) => expect.poll(() => target.evaluate((el, d) => {
    if (!el.isConnected) return false;
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", JSON.stringify(d));
    const at = el.getBoundingClientRect();
    const init = { dataTransfer, bubbles: true, cancelable: true, clientX: at.x + at.width / 2, clientY: at.y + at.height / 2 };
    el.dispatchEvent(new DragEvent("dragover", init));
    el.dispatchEvent(new DragEvent("drop", init));
    return true;
  }, data)).toBe(true);

  /** Pastes rich text into an open text editor, over what it holds. */
  const paste = async (/** @type {Locator} */ editor, /** @type {string} */ html) => {
    const body = editor.locator(".ProseMirror");
    await body.click();
    await gm.keyboard.press("Control+a");
    await body.evaluate((el, h) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/html", h);
      clipboardData.setData("text/plain", new DOMParser().parseFromString(h, "text/html").body.textContent);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    }, html);
  };

  /** Adds a page to an open journal, and fills it; says its uuid. */
  const page = async (/** @type {Locator} */ journal, /** @type {string} */ uuid, /** @type {{name: string, html?: string, src?: string}} */ { name, html, src }) => {
    const pages = () => gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).pages.map((/** @type {any} */ p) => p.uuid), uuid);
    const was = await pages();
    await journal.locator("button[data-action=createPage]").click();
    await named(name, src ? "image" : "text");
    const made = async () => (await pages()).find((/** @type {string} */ u) => !was.includes(u)) ?? "";
    await expect.poll(made, { message: `page ${name} made` }).not.toBe("");
    const id = await made();
    const shown = () => gm.evaluate(async (u) => {
      const { sheet } = await /** @type {any} */ (foundry).utils.fromUuid(u);
      return sheet.rendered && sheet.element.isConnected ? sheet.element.id : "";
    }, id);
    await expect.poll(shown, { message: `page ${name}'s window opens` }).not.toBe("");
    const win = gm.locator(`[id="${await shown()}"]`);
    if (html) await paste(win.locator("prose-mirror[name='text.content']"), html);
    if (src) await type(win.locator("file-picker[name=src] input"), src);
    await win.locator("footer.form-footer button[type=submit]").click();
    await expect.poll(() => gm.evaluate(async (u) => {
      const p = await /** @type {any} */ (foundry).utils.fromUuid(u);
      return Boolean(p.src || p.text.content);
    }, id), { message: `page ${name} saved` }).toBe(true);
    await win.locator(".window-header button[data-action=close]").click();
    await expect(win).toHaveCount(0);
    return id;
  };

  /** One of the module's menus in Foundry's own settings window. */
  const setting = async (/** @type {string} */ key) => {
    await (await tab("settings")).locator("button[data-app=configure]").click();
    const win = gm.locator("#settings-config");
    await win.locator("[data-action=tab][data-tab='sots-extras']").first().click();
    await win.locator(`button[data-action=openSubmenu][data-key="sots-extras.${key}"]`).click();
  };

  return { tab, clear, open, create, type, drop, paste, page, setting };
}
