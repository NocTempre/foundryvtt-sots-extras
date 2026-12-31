/**
 * What an import writes can be typed by hand (Ben, 2026-12-23): each type of
 * thing a book's import left in the world is typed again through the windows,
 * and the copy holds what the import holds. The book is read from the world at
 * run time, so nothing of it stands here. The fewest imports that between them
 * fill every field of their type are typed; HAND=all types every one. A world
 * with no import skips. An adventure's scenes, clues and open questions have their own walks.
 */
import fs from "node:fs";
import { numbered } from "../../../scripts/rules/does-math.mjs";
import { NEEDS } from "../../../scripts/rules/ranks-math.mjs";
import { expect, test, toPageOf } from "../fixtures.mjs";
import { cover, differences, filled, look } from "./look.mjs";
import { design } from "./design.mjs";
import { hands } from "./hands.mjs";

/** @typedef {import("./look.mjs").Import} Import */
/** @typedef {import("@playwright/test").Page} Page */

const M = "sots-extras";
const COPY = "By hand";

/** Every imported document of the world, by its type. */
const imports = (/** @type {Page} */ gm) => gm.evaluate(async ([id]) => {
  const g = /** @type {any} */ (game);
  /** @type {{group: string, uuid: string, name: string}[]} */
  const out = [];
  const add = (/** @type {string} */ group, /** @type {any} */ d) => out.push({ group, uuid: d.uuid, name: d.name });
  const groupOf = (/** @type {any} */ d) => {
    if (d.documentName === "JournalEntry") return "allegiance";
    if (d.type === "equipment") return `gear: ${d.system.categoryId}`;
    if (d.type === "npc") return "foe";
    if (d.type === `${id}.clue`) return "plot hook";
    if (d.type === "investigativeAbility") return "own ability";
    return d.type === `${id}.origin` ? "origin" : `item: ${d.system.kind}`;
  };
  const pageKind = (/** @type {any} */ j, /** @type {any} */ p) => {
    if (p.type === "image") return "chapter picture";
    return j.getFlag(id, "abilities") ? "ability page" : "chapter page";
  };
  for (const p of g.packs.filter((/** @type {any} */ x) => x.metadata.packageType === "world")) {
    for (const d of await p.getDocuments()) add(groupOf(d), d);
  }
  for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag(id, "import") && !x.getFlag(id, "adventure"))) for (const p of j.pages) add(pageKind(j, p), p);
  for (const a of g.actors.filter((/** @type {any} */ x) => x.type === "npc" && x.getFlag(id, "import"))) add("foe", a);
  for (const i of g.items.filter((/** @type {any} */ x) => x.type === `${id}.ability` && x.system.kind === "special" && x.getFlag(id, "import"))) add("item: special", i);
  return out;
}, /** @type {const} */ ([M]));

/** The copies go; the import stays. */
const sweep = (/** @type {Page} */ gm) => gm.evaluate(async (name) => {
  const g = /** @type {any} */ (game);
  for (const c of ["items", "actors", "journal"]) for (const d of g[c].filter((/** @type {any} */ x) => x.name === name)) await d.delete();
}, COPY);

/** What differs on purpose: a copy has its own name, and pictures are proven by a picture page. */
function own(/** @type {any} */ held) {
  const without = (/** @type {any} */ o, /** @type {string[]} */ ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  const rest = without(held, "img");
  const bare = (/** @type {any[]} */ items) => items.map((i) => without(i, "img"));
  if (rest.items) rest.items = bare(rest.items);
  if (rest.own?.foe?.forms) rest.own = { ...rest.own, foe: { ...rest.own.foe, forms: rest.own.foe.forms.map((/** @type {any} */ f) => (f.kept ? { ...f, kept: { ...f.kept, items: bare(f.kept.items) } } : f)) } };
  if (!rest.prototypeToken) return rest;
  // Foundry's own token window rewrites a linked token's ring and first bar
  const token = without(rest.prototypeToken, "name", ...(rest.prototypeToken.actorLink ? ["ring", "bar1"] : []));
  return { ...rest, prototypeToken: { ...token, texture: without(token.texture, "src") } };
}

/** The fields an import filled, and each thing its specials do: every sort of row is typed once. */
const features = (/** @type {any} */ held) => [...filled(held), ...[held, ...(held.items ?? [])].flatMap((/** @type {any} */ i) => (i.system?.does ?? []).map((/** @type {any} */ d) => `does ${d.stat} ${d.lasts}`))];

/**
 * What a special costs, how often it can be used and what it does, typed in its own window.
 * @param {import("@playwright/test").Locator} win
 * @param {any} s
 * @param {ReturnType<typeof hands>["type"]} type
 */
async function typeSpecial(win, s, type) {
  await type(win.locator("[data-asks]"), s.asks);
  await type(win.locator("[data-cost]"), s.asks && !s.cost ? "" : s.cost);
  await type(win.locator("[name='system.orCost']"), s.orCost ?? "");
  await type(win.locator("[name='system.together']"), s.together);
  const most = win.locator("[data-uses-field=most]");
  // null: the book's own list says how often
  if (s.uses.most !== null && (await most.inputValue()) !== String(s.uses.most || "")) {
    await type(most, s.uses.most || "");
    if (s.uses.most) await type(win.locator("[data-uses-field=back]"), s.uses.back);
  }
  const rows = win.locator(".sots-does-row");
  for (let n = await rows.count(); n > s.does.length; n--) {
    await rows.last().locator("[data-action=removeDoes]").click();
    await expect(rows).toHaveCount(n - 1);
  }
  for (const [i, d] of s.does.entries()) {
    if ((await rows.count()) <= i) await win.locator("[data-action=addDoes]").click();
    await expect(rows.nth(i)).toBeVisible();
    const cell = (/** @type {string} */ key) => rows.nth(i).locator(`[data-does-field=${key}]`);
    await type(cell("stat"), d.stat);
    if (d.lasts) {
      await expect(cell("lasts").locator(`option[value=${d.lasts}]`)).toBeAttached();
      await type(cell("lasts"), d.lasts);
    }
    // the row is drawn anew for what it now does, with or without a number
    await expect(cell("n")).toHaveCount(numbered(d.stat) ? 1 : 0);
    if (numbered(d.stat)) await type(cell("n"), d.n ?? "");
    if (d.of) await type(cell("of"), d.of);
  }
}

/**
 * The abilities an item lends or swaps, typed in its window's own list.
 * @param {import("@playwright/test").Locator} win
 * @param {any[]} rows
 * @param {ReturnType<typeof hands>["type"]} type
 */
async function typeRanks(win, rows, type) {
  for (const [i, row] of rows.entries()) {
    await toPageOf(win.locator("[data-ranks-add]"));
    await win.locator("[data-ranks-add]").click();
    const cell = (/** @type {string} */ key) => win.locator(`[data-ranks-row="${i}"] [data-ranks-field="${key}"]`);
    await type(cell("kind"), row.kind);
    // a row shows only the fields its kind needs
    for (const key of NEEDS[/** @type {keyof typeof NEEDS} */ (row.kind)]) if (row[key]) await type(cell(key), row[key]);
    // the test that comes first is no need of the row, but a book gives it
    if (row.test) await type(cell("test"), row.test);
  }
}

/**
 * Types each chosen import of these types again and holds the copy to it.
 * @param {Page} gm
 * @param {RegExp} group
 * @param {(want: any, one: Import) => Promise<string>} typed types it, and says where it is
 */
async function prove(gm, group, typed) {
  const found = (await imports(gm)).filter((x) => group.test(x.group));
  test.skip(!found.length, "no import of this type in the world");
  /** @type {Import[]} */
  const all = [];
  for (const x of found) all.push({ ...x, features: features(own(await look(gm, x.uuid))) });
  const chosen = process.env.HAND === "all" ? all : [...new Set(all.map((x) => x.group))].flatMap((g) => cover(all.filter((x) => x.group === g)));
  test.setTimeout(60_000 + chosen.length * 60_000);
  /** @type {string[]} */
  const gaps = [];
  for (const one of chosen) {
    const want = own(await look(gm, one.uuid));
    const uuid = await typed(want, one);
    // the last field's write may still be on its way
    const left = async () => differences(want, own(await look(gm, uuid)));
    await expect.poll(async () => (await left()).length, { timeout: 4000 }).toBe(0).catch(() => undefined);
    for (const d of await left()) gaps.push(`${one.group}, ${one.name}${d}`);
    await hands(gm).clear();
    await sweep(gm);
  }
  test.info().annotations.push({ type: "typed", description: `${chosen.length} of ${all.length}` });
  console.log(`typed ${chosen.length} of ${all.length}: ${[...new Set(chosen.map((x) => x.group))].join(", ")}`);
  expect(gaps, `${gaps.length} differences`).toEqual([]);
}

/** The world's rules values while their test has them blank: a run cut short leaves this, and the next puts it back. */
const KEPT = "aia-tmp/hand-rules.json";
const putRules = (/** @type {Page} */ gm, /** @type {any} */ v) => gm.evaluate((x) => /** @type {any} */ (game).settings.set("sots-extras", "rules", x), v);
async function restore(/** @type {Page} */ gm) {
  if (!fs.existsSync(KEPT)) return;
  await putRules(gm, JSON.parse(fs.readFileSync(KEPT, "utf8")));
  fs.rmSync(KEPT);
}

test.beforeEach(async ({ gm }) => {
  await restore(gm);
  await hands(gm).clear();
  await sweep(gm);
});
test.afterEach(async ({ gm }) => {
  await restore(gm);
  await hands(gm).clear();
  await sweep(gm);
});

test("rules values and tables", async ({ gm }) => {
  const { setting } = hands(gm);
  const rules = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const all = await rules();
  test.skip(!Object.values(all.tables ?? {}).flat().length, "no rules values in the world");
  test.setTimeout(process.env.HAND === "all" ? 1_800_000 : 400_000);
  fs.mkdirSync("aia-tmp", { recursive: true });
  fs.writeFileSync(KEPT, JSON.stringify(all));
  await putRules(gm, { tables: { effects: [] } });
  await setting("rules");
  const form = gm.locator("#sots-extras-rules");
  const put = async (/** @type {import("@playwright/test").Locator} */ field, /** @type {any} */ value) => {
    // the window has pages, and a field stands on one of them
    if (!(await field.isVisible())) await toPageOf(field);
    const tag = await field.evaluate((el) => (el instanceof HTMLInputElement ? el.type : el.localName));
    if (tag === "checkbox") await field.setChecked(Boolean(value));
    else if (tag === "select") {
      // a person leaves the box before it first, which saves what was typed there
      await field.focus();
      await field.selectOption(String(value));
    } else await (tag === "file-picker" ? field.locator("input") : field).fill(String(value));
  };
  /** @type {any} */
  const want = { ...all, tables: {} };
  for (const [key, value] of Object.entries(all)) if (key !== "tables" && value !== null) await put(form.locator(`[name="${key}"]`), value);
  /** A list in a cell, typed part by part. */
  const typeParts = async (/** @type {import("@playwright/test").Locator} */ win, /** @type {string} */ at, /** @type {any[]} */ parts) => {
    const [table, row, key] = at.split(".");
    for (const [n, part] of parts.entries()) {
      const cell = (/** @type {string} */ k) => win.locator(`[name="tables.${at}.${n}.${k}"]`);
      if (!(await cell(Object.keys(part)[0]).count())) await win.locator(`button[data-action=addEntry][data-table="${table}"][data-row="${row}"][data-key="${key}"]`).click();
      for (const [k, v] of Object.entries(part)) if (v !== null) await put(cell(k), v);
    }
  };
  const typeTable = async (/** @type {import("@playwright/test").Locator} */ win, /** @type {string} */ id, /** @type {any[]} */ rows) => {
    const add = win.locator(`button[data-action=addRow][data-table="${id}"]`);
    if (await add.count()) await toPageOf(add);
    // a table whose rows are given is typed whole; of any other, the rows that between them fill every column
    const chosen = process.env.HAND === "all" || !(await add.count()) ? rows : cover(/** @type {{row: any, features: string[]}[]} */ (rows.map((/** @type {any} */ row) => ({ row, features: filled(row) })))).map((x) => x.row);
    want.tables[id] = chosen;
    for (const [r, row] of chosen.entries()) {
      const cell = (/** @type {string} */ key) => win.locator(`[name="tables.${id}.${r}.${key}"]`);
      if ((await add.count()) && !(await cell(Object.keys(row)[0]).count())) await add.click();
      await expect(cell(Object.keys(row)[0])).toBeAttached();
      for (const [key, value] of Object.entries(row)) {
        if (Array.isArray(value)) await typeParts(win, `${id}.${r}.${key}`, value);
        else if (value !== null) await put(cell(key), value);
      }
    }
  };
  const own = await form.locator("button[data-action=openTable]").evaluateAll((all) => all.map((el) => String(/** @type {HTMLElement} */ (el).dataset.table)));
  for (const [id, rows] of Object.entries(all.tables)) if (!own.includes(id)) await typeTable(form, id, rows);
  await form.locator("button[type=submit]").click();
  await expect(form).toHaveCount(0);
  // a table a quick reference shows is typed on its own sheet, which the form opens
  for (const [id, rows] of Object.entries(all.tables)) {
    if (!own.includes(id)) continue;
    await setting("rules");
    const opens = form.locator(`button[data-action=openTable][data-table="${id}"]`);
    await toPageOf(opens);
    await opens.click();
    const sheet = gm.locator(".sots-table-sheet").filter({ visible: true });
    await form.locator(".window-header [data-action=close]").click();
    await typeTable(sheet, id, rows);
    await gm.keyboard.press("Tab");
    await expect.poll(async () => differences(want.tables[id], (await rules()).tables?.[id]), { message: id }).toEqual([]);
    await sheet.locator(".window-header [data-action=close]").click();
    await expect(sheet).toHaveCount(0);
  }
  expect(differences(want, await rules())).toEqual([]);
});

test("chapters, abilities and Allegiances as journals", async ({ gm }) => {
  const { create, open, page } = hands(gm);
  await prove(gm, /page$|picture$|^allegiance$/u, async (want, one) => {
    const uuid = await create("journal", COPY);
    const win = await open(uuid);
    // links are typed as they stand in the import, so the page is read as Foundry keeps it
    const raw = await gm.evaluate(async (u) => {
      const d = await /** @type {any} */ (foundry).utils.fromUuid(u);
      return (d.pages?.contents ?? [d]).map((/** @type {any} */ p) => ({ name: p.name, html: p.text.content || undefined, src: p.src || undefined }));
    }, one.uuid);
    const made = [];
    for (const p of raw) made.push(await page(win, uuid, p));
    return want.pages ? uuid : made[0];
  });
});

test("plot hooks", async ({ gm }) => {
  const { create, open, type, drop } = hands(gm);
  await prove(gm, /^plot hook$/u, async (want) => {
    const uuid = await create("items", COPY, want.type);
    const win = await open(uuid);
    await type(win.locator("[name='system.text']"), want.system.text);
    if (want.system.place) await drop(win.locator(".sots-clue-place"), { type: "JournalEntryPage", uuid: want.system.place });
    return uuid;
  });
});

/** Pastes what the import wrote in an item's notes into the copy's own editor, and saves it. */
async function notes(/** @type {Page} */ gm, /** @type {import("@playwright/test").Locator} */ win, /** @type {string} */ uuid, /** @type {string} */ from) {
  await gm.evaluate(() => {
    const w = /** @type {any} */ (globalThis);
    if (w.stepsBack) return;
    w.stepsBack = new Set();
    /** @type {any} */ (game).socket.on("pm.newSteps", (/** @type {string} */ u) => w.stepsBack.add(u));
  });
  const raw = await gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).system.notes, from);
  const editor = win.locator("prose-mirror");
  await editor.hover();
  await editor.locator("button.toggle").click({ force: true });
  await hands(gm).paste(editor, raw);
  // Foundry warns when an editor closes while its own last steps are on their way back
  await gm.waitForFunction((u) => /** @type {any} */ (globalThis).stepsBack.has(`${u}#notes`), uuid);
  await editor.locator("button[data-action=save]").click();
}

test("an ability a book adds, made on a hero", async ({ gm }) => {
  const { create, open } = hands(gm);
  await prove(gm, /^own ability$/u, async (want, one) => {
    const hero = await create("actors", COPY, "pc");
    const win = await open(hero);
    const group = win.locator(`[data-category="${want.system.categoryId}"]`);
    // abilities are added while the sheet itself is edited
    await win.locator(".window-header [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "Edit the sheet" }).click();
    await group.locator("[data-action=addAbility]").click();
    const row = group.locator(".sots-row").last();
    // the new ability's own sheet opens, to be named: that comes after what it does
    const own = gm.locator(".application:has(.inv-sheet-root--sheet_item)");
    await expect(own).toHaveCount(1);
    await own.locator("header [data-action=close]").click();
    await expect(own).toHaveCount(0);
    await win.locator(".window-header [data-action=editCharacter]").click();
    const uuid = await gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).items.contents.at(-1).uuid, hero);
    await row.locator(".sots-name").click({ button: "right" });
    await gm.locator(".sots-roll-dialog [data-menu=sotsDoes]").click();
    const does = gm.locator("dialog.application", { has: gm.locator("[name=opens]") });
    for (const key of ["corruption", "languages", "opens", "lives", "wracks"]) await does.locator(`[name=${key}]`).setChecked(Boolean(want.own.role?.[key]));
    await does.locator("button[data-action=ok]").click();
    const sheet = await open(uuid);
    // its name is typed over in the window's own title
    await sheet.locator("[contenteditable=true]").first().fill(one.name);
    await sheet.locator("[contenteditable=true]").first().blur();
    await expect.poll(() => gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).name, uuid)).toBe(one.name);
    await notes(gm, sheet, uuid, one.uuid);
    return uuid;
  });
});

test("gear, poisons, diseases and Spheres", async ({ gm }) => {
  const { create, open, type } = hands(gm);
  await prove(gm, /^gear: /u, async (want, one) => {
    const uuid = await create("items", COPY, "equipment");
    const win = await open(uuid);
    const held = () => look(gm, uuid);
    const { name, fields } = await gm.evaluate((id) => /** @type {any} */ (game).settings.get("investigator", "equipmentCategories")[id], want.system.categoryId);
    await win.locator("select").first().selectOption({ label: name });
    await expect.poll(async () => (await held()).system.categoryId).toBe(want.system.categoryId);
    for (const [key, value] of Object.entries(want.system.fields)) {
      if (value === "" || value === false || value === 0 || !fields[key]) continue;
      const field = win.getByLabel(fields[key].name, { exact: true });
      if (value === true) await field.click();
      else await type(field, value);
      await expect.poll(async () => (await held()).system.fields[key], { message: `${one.name}: ${key}` }).toEqual(value);
    }
    await typeRanks(win, want.own?.ranks ?? [], type);
    if (want.system.notes) {
      await notes(gm, win, uuid, one.uuid);
    }
    return uuid;
  });
});

test("weapons, and the special abilities foes have", { tag: ["@core.166.7"] }, async ({ gm }) => {
  const { create, open, type, drop } = hands(gm);
  await prove(gm, /^item: /u, async (want, one) => {
    const uuid = await create("items", COPY, want.type);
    const win = await open(uuid);
    const s = want.system;
    const field = (/** @type {string} */ name) => win.locator(`[name="system.${name}"]`);
    const holds = (/** @type {string} */ key, /** @type {unknown} */ value) => expect.poll(async () => (await look(gm, uuid)).system[key], { message: `${one.name}: ${key}` }).toEqual(value);
    if (s.kind !== "special") {
      await field("kind").selectOption(s.kind);
      await holds("kind", s.kind);
      await type(field("ability"), s.ability);
      await holds("ability", s.ability);
      for (const key of ["damage.modifier", "damage.fixed", "bonus"]) {
        const value = key.split(".").reduce((o, k) => o[k], s);
        if (value) await type(field(key), value);
      }
      for (const key of ["size", "price"]) if (s[key]) await type(field(key), s[key]);
      if (s.dodgeable) await type(field("dodgeable"), true);
      if (s.tags.length) await type(field("tags"), s.tags.join(", "));
      for (const key of ["tracks", "ranges"]) {
        for (const [n, v] of s[key].entries()) {
          if ((await look(gm, uuid)).system[key].includes(v)) continue;
          await win.locator(`multi-select[name="system.${key}"] select`).selectOption(String(v));
          await expect.poll(async () => (await look(gm, uuid)).system[key].length, { message: `${one.name}: ${key} ${n}` }).toBeGreaterThan(n);
        }
      }
    } else {
      await typeSpecial(win, s, type);
    }
    await typeRanks(win, want.own?.ranks ?? [], type);
    if (s.note) await type(field("note"), s.note);
    if (s.ref) {
      const ref = await gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).system.ref, one.uuid);
      await drop(win.locator(".sots-special-ref"), { type: "JournalEntryPage", uuid: ref });
    }
    return uuid;
  });
});

test("Professions", async ({ gm }) => {
  const { create, open } = hands(gm);
  await prove(gm, /^origin$/u, async (want, one) => {
    const uuid = await create("items", COPY, want.type);
    // links are dropped in as they stand in the import
    const system = await gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).toObject().system, one.uuid);
    await design(hands(gm), await open(uuid), system);
    return uuid;
  });
});

test("foes and people", async ({ gm }) => {
  const { create, open, type, drop, clear } = hands(gm);
  await prove(gm, /^foe$/u, async (want, one) => {
    const uuid = await create("actors", COPY, "npc");
    const win = await open(uuid);
    const field = (/** @type {string} */ name) => win.locator(`[name="${name}"]`);
    const held = () => look(gm, uuid);
    const foe = want.own.foe ?? {};
    // each special's definition, by the foe's own item
    const sources = await gm.evaluate(async (u) => {
      const a = (await /** @type {any} */ (foundry).utils.fromUuid(u)).toObject();
      const forms = Object.values(a.flags["sots-extras"].foe?.forms ?? {});
      return Object.fromEntries([...a.items, ...forms.flatMap((f) => f.kept?.items ?? [])].map((i) => [i.name, i.flags?.["sots-extras"]?.source ?? ""]));
    }, one.uuid);
    if (foe.tagline) await type(field("flags.sots-extras.foe.tagline"), foe.tagline);
    /** One form of it: its numbers, pools, attacks and specials. */
    const typeShape = async (/** @type {any} */ shape) => {
      for (const track of ["health", "morale"]) {
        if (shape.none?.[track]) {
          await type(field(`flags.sots-extras.foe.none.${track}`), true);
          await expect.poll(async () => (await held()).own.foe.none?.[track]).toBe(true);
          continue;
        }
        const has = shape.tracks[track];
        // a person, or a foe another book prints, has none typed
        if (!has) continue;
        await type(field(`system.resources.${track}.max`), has.max);
        await type(field(`system.resources.${track}.value`), has.value);
        if (has.min) await type(field(`system.resources.${track}.min`), has.min);
        if (shape.perHero?.[track]) await type(field(`flags.sots-extras.foe.perHero.${track}`), true);
      }
      for (const [stat, v] of Object.entries(shape.stats)) if (v && (await field(`system.stats.${stat}`).isEnabled())) await type(field(`system.stats.${stat}`), v);
      for (const [stat, a] of Object.entries(shape.alt ?? {})) {
        await win.locator("[data-add-alt]").selectOption(stat);
        const row = win.locator(`.sots-foe-alt[data-entry="${stat}"]`);
        await type(row.locator("[data-alt-field=n]"), a.n);
        await type(row.locator("[data-alt-field=when]"), a.when);
        if (a.hits) await type(row.locator("[data-alt-field=hits]"), a.hits);
      }
      for (const [i, p] of (shape.pools ?? []).entries()) {
        await win.locator("[data-action=addPool]").click();
        const row = win.locator(".sots-foe-pools [data-entry]").nth(i);
        await type(row.locator("[data-pool-field=name]"), p.name);
        await type(row.locator("[data-pool-field=max]"), p.max);
        if (p.key) await type(row.locator("[data-pool-field=key]"), p.key);
      }
      for (const i of shape.items) {
        const attack = i.system.kind === "attack";
        const rows = win.locator(attack ? ".sots-foe-attack" : ".sots-special");
        const n = await rows.count();
        await toPageOf(win.locator("[data-add-attack]"));
        if (attack) await win.locator("[data-add-attack]").selectOption(i.system.ability);
        else if (sources[i.name]) await drop(win.locator(".sots-specials"), { type: "Item", uuid: sources[i.name] });
        else await win.locator("[data-action=addSpecial]").click();
        await expect(rows, `${one.name}: ${i.name}`).toHaveCount(n + 1);
        const row = rows.nth(n);
        const cell = (/** @type {string} */ name) => row.locator(`[data-item-field="${name}"]`);
        if (attack) {
          await type(cell("bonus"), i.system.bonus);
          await type(cell("damage.modifier"), i.system.damage.modifier);
          if (i.system.damage.fixed) await type(cell("damage.fixed"), i.system.damage.fixed);
        } else {
          if (!sources[i.name]) await type(cell("name"), i.name);
          await type(cell("cost"), i.system.asks ? "" : i.system.cost);
          const pool = await cell("pool").locator("option").filter({ hasText: i.system.pool }).first().getAttribute("value").catch(() => null);
          if (pool || !i.system.pool) await type(cell("pool"), i.system.pool ? pool : "");
        }
        if (i.system.note || !attack) await type(cell("note"), i.system.note);
        // what the row has no box for is on the item's own window
        const id = `${uuid}.Item.${await row.getAttribute("data-entry")}`;
        const mine = await look(gm, id);
        const more = differences(i, mine).filter((d) => /^\.(?:name|system\.(?:tracks|dodgeable|cost|asks|orCost|does|uses|ability|bonus|tags|size|ranges))/u.test(d));
        if (more.length) {
          const sheet = await open(id);
          if (i.name !== mine.name) await type(sheet.locator("[name=name]"), i.name);
          const tracks = attack ? { off: mine.system.tracks.filter((/** @type {string} */ x) => !i.system.tracks.includes(x)), on: i.system.tracks.filter((/** @type {string} */ x) => !mine.system.tracks.includes(x)) } : { off: [], on: [] };
          if (attack) await toPageOf(sheet.locator('multi-select[name="system.tracks"]'));
          for (const track of tracks.off) {
            await sheet.locator(`multi-select[name="system.tracks"] [data-key=${track}] .remove`).click();
            await expect.poll(async () => (await look(gm, id)).system.tracks).not.toContain(track);
          }
          for (const track of tracks.on) {
            await sheet.locator('multi-select[name="system.tracks"] select').selectOption(track);
            await expect.poll(async () => (await look(gm, id)).system.tracks).toContain(track);
          }
          if (attack) await type(sheet.locator("[name='system.dodgeable']"), i.system.dodgeable);
          else await typeSpecial(sheet, i.system, type);
          await gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).sheet.close({ animate: false }), id);
        }
      }
    };
    if (foe.refresh) await type(field("flags.sots-extras.foe.refresh"), foe.refresh);
    if (want.own.vehicle) await type(field("flags.sots-extras.vehicle"), true);
    if (want.system.notes) await type(field("system.notes"), want.system.notes);
    // what ends it besides its Health and Morale
    for (const [key, value] of Object.entries(foe.ends ?? {})) if (value) await type(field(`flags.sots-extras.foe.ends.${key}`), value);
    // each other form is made while the foe is blank, and typed once the foe is turned to it
    const forms = foe.forms ?? [];
    const names = win.locator("[data-form-name]");
    for (let n = 2; n <= forms.length; n++) {
      await win.locator("[data-action=addForm]").click();
      await expect(names).toHaveCount(n);
    }
    for (const [i, f] of forms.entries()) await type(names.nth(i), f.name);
    const turn = async (/** @type {number} */ i) => {
      const button = win.locator(".sots-foe-form [data-action=form]").nth(i);
      // what the last form was typed on may be another page
      await toPageOf(button);
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
    };
    for (const [i, f] of forms.entries()) {
      if (!f.kept) continue;
      await turn(i);
      await typeShape(f.kept);
    }
    if (forms.length) await turn(forms.findIndex((/** @type {any} */ f) => !f.kept));
    await typeShape({ ...foe, stats: want.system.stats, tracks: want.system.resources, items: want.items });
    // a named person's tokens are linked, in the token's own window
    if (want.prototypeToken.actorLink) {
      await win.locator("[data-action=toggleControls]").click();
      await gm.getByRole("listitem").filter({ hasText: /^\s*Prototype Token\s*$/u }).click();
      const token = gm.locator(".application:has([name=actorLink])").last();
      await token.locator("[data-action=tab][data-tab=identity]").click();
      await token.locator("[name=actorLink]").check();
      await token.locator("button[type=submit]").click();
      await expect.poll(async () => (await held()).prototypeToken.actorLink).toBe(true);
    }
    if (foe.locked) {
      await win.locator("[data-action=toggleLock]").click();
      await expect.poll(async () => (await held()).own.foe.locked).toBe(true);
    }
    await clear();
    return uuid;
  });
});
