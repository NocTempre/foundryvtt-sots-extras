/**
 * What opens a window on something brought in: a text pasted, an official
 * sheet kept, rules a book says otherwise, an import's report. Each runs in the
 * page, as moments.mjs says of its own; none may call another from here. The
 * books, the words and the numbers are all invented.
 */

/** @typedef {import("../windows.mjs").Ids} Ids */

/** Lines typed in the window for them, or a foe's text in the foe's, not taken yet: `at` is the text. */
export async function typedText(/** @type {Ids} */ { at = "" }) {
  const foe = at.includes("Defense");
  const { bringIn } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/bring-in.mjs"));
  bringIn(foe ? "foe" : "table", "sots-extras windows check table");
  const field = () => /** @type {HTMLTextAreaElement|null} */ (document.querySelector(`#sots-extras-${foe ? "foe-text" : "lines"} [name=pasted]`));
  for (let i = 0; i < 50 && !field(); i++) {
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  const el = /** @type {HTMLTextAreaElement} */ (field());
  el.value = at;
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
}

/** A hero's sheet read from a text, `at`, and set beside the hero. */
export async function sheetRead(/** @type {Ids} */ { hero, at = "" }) {
  const { OfficialRead } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/official-read.mjs"));
  const app = new OfficialRead(/** @type {any} */ (game).actors.get(hero));
  await app.render({ force: true });
  const field = app.element.querySelector("[name=code]");
  field.value = at;
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
}

/** A copy on the blank sheet the GM keeps; a player has one of their own besides. */
export async function sheetSaved(/** @type {Ids} */ { hero }) {
  const [{ saveSheet, savedSheets, sheetFile }, { OfficialSave }] = await Promise.all(["sheet-keep", "official-save"].map((file) => import(`/modules/sots-extras/scripts/importer/${file}.mjs`)));
  const sheets = await savedSheets();
  if (!(/** @type {any} */ (game).user.isGM) && !sheets.some((/** @type {any} */ s) => s.blob)) {
    const blank = await sheetFile(sheets[0]);
    await saveSheet("Example sheet of one's own", new Uint8Array(await blank.arrayBuffer()));
  }
  await new OfficialSave(/** @type {any} */ (game).actors.get(hero)).render({ force: true });
}

/** The rules values, one of them and a table not as a book has them. */
export async function rulesOwn() {
  const g = /** @type {any} */ (game);
  await g.settings.set("sots-extras", "rulesBooks", { "made-up": { values: { chaseTest: 5 }, tables: { montage: [{ key: "road", name: "Example road", page: "", parts: [{ label: "Example part", asks: "Example words.", who: "nextPlayer" }] }] } } });
  const { type: Window } = g.settings.menus.get("sots-extras.rules");
  await new Window().render({ force: true });
}

/** A rules table: its grid out, with other rows than a book's; the web's tools, whole or one `short`; or a `copy` with a pen. */
export async function tableAt(/** @type {Ids} */ { at = "" }) {
  const g = /** @type {any} */ (game);
  const [{ openTable }, { setTable }, { docOf }, { rowsOf, seedOf }] = await Promise.all(["references", "rules", "table-docs", "table-store"].map((file) => import(`/modules/sots-extras/scripts/rules/${file}.mjs`)));
  if (at === "own") {
    await g.settings.set("sots-extras", "rulesBooks", { "made-up": { values: {}, tables: { difficulty: rowsOf("difficulty", [{ n: 2, name: "Example ease" }]) } } });
    await openTable("difficulty", true);
  }
  if (at === "tools") await openTable("webTools");
  if (at === "short") {
    await setTable("webTools", seedOf("webTools").slice(1));
    await openTable("webTools", true);
  }
  if (at === "copy") {
    const copy = await docOf("difficulty").clone({ name: "Example copy" }, { save: true });
    await copy.sheet.render({ force: true });
  }
}

/** The importer after an import: a book and a site on its `shelf`; the `report`, with a value kept, an entry left out, a source that failed and one not begun; an import that is `paused`; a site's `list`, with the rules it turns on. */
export async function importerAt(/** @type {Ids} */ { at = "" }) {
  const g = /** @type {any} */ (game);
  const set = (/** @type {string} */ key, /** @type {unknown} */ value) => g.settings.set("sots-extras", key, value);
  const words = g.items.getName("Example words");
  if (at === "shelf") await set("books", { "core": { at: 0, art: 0, foes: 1, heroes: 0 }, "web-pelgrane": { at: 0, art: 0, foes: 0, heroes: 0, articles: ["article29"] } });
  if (at === "report") {
    await set("importReport", {
      at: 1,
      sources: [{ id: "made-up", label: "Example book", state: "wait", n: 1, why: "" }, { id: "core", label: "Example rules", state: "failed", n: 0, why: "Example words." }],
      kept: [{ id: "k0", source: "made-up", uuid: words.uuid, name: words.name, label: "Text", yours: "Example words.", book: "Example words, printed.", way: { key: "system.text", change: [["system.text", "Example words, printed."]] } }],
      left: [{ id: "l0", source: "web-pelgrane", key: "article29", name: "Example entry", uuid: "", why: "Example words." }],
    });
  }
  const run = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/import-run.mjs"));
  if (at === "paused" && !run.running()) {
    const { jobs } = await run.everything();
    void run.runImport(jobs.slice(0, 1));
    run.pauseRun();
    for (let i = 0; i < 600 && run.running() && !run.running().paused; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
  }
  const { ImporterApp } = await import(/** @type {string} */ ("/modules/sots-extras/scripts/importer/importer.mjs"));
  const app = new ImporterApp();
  await app.render({ force: true });
  if (at === "report") app.changeTab("report", "primary");
  if (at === "list") await app.inspect("web-pelgrane");
}

/** The Style window, with a picture on the sheets. */
export async function styleArt() {
  const g = /** @type {any} */ (game);
  await g.settings.set("sots-extras", "art", { logo: "icons/svg/house.svg" });
  const { type: Window } = g.settings.menus.get("sots-extras.style");
  await new Window().render({ force: true });
}
