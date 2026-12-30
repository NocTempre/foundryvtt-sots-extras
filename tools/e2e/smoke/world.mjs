/**
 * The smoke's world as it was made, kept to be put back: what one press
 * deleted, spent or folded away is there again for the next, and a way to a
 * button leads to the same place each time.
 */

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{docs: Record<string, any[]>, settings: Record<string, any>}} World */

/** Runs in the page: the world's documents but for the chat, and this seat's own settings, or the GM's with the world's. */
const read = (/** @type {Page} */ page) => page.evaluate(() => {
  const g = /** @type {any} */ (game);
  const { deepClone } = /** @type {any} */ (foundry).utils;
  const kinds = ["folders", "actors", "items", "journal", "tables", "scenes", "combats"];
  const settings = [...g.settings.settings.values()].filter((s) => s.namespace === "sots-extras" && (s.scope !== "world" || g.user.isGM));
  return {
    docs: g.user.isGM ? Object.fromEntries(kinds.map((k) => [k, g[k].map((/** @type {any} */ d) => d.toObject())])) : {},
    settings: Object.fromEntries(settings.map((s) => [s.key, deepClone(g.settings.get(s.namespace, s.key))])),
  };
});

/**
 * Runs in the page: puts back what differs, and says what still does.
 * @param {World} was
 * @returns {Promise<{changed: boolean, left: string[], at: Record<string, number>}>} at: when each actor last changed
 */
async function putBack(was) {
  const g = /** @type {any} */ (game);
  const { deepClone, equals } = /** @type {any} */ (foundry).utils;
  const STAMPED = ["_stats", "_movementHistory"];
  /**
   * Without what Foundry stamps itself, where a token has moved among it, and whatever order documents within one stand in: one made again comes last.
   * @param {any} x
   * @returns {any}
   */
  const plain = (x) => {
    if (Array.isArray(x)) return x.map(plain).sort((a, b) => String(a?._id ?? "").localeCompare(String(b?._id ?? "")));
    if (typeof x !== "object" || x === null) return x;
    return Object.fromEntries(Object.entries(x).filter(([k]) => !STAMPED.includes(k)).map(([k, v]) => [k, k === "fog" ? { ...v, reset: null } : plain(v)]));
  };
  const same = (/** @type {any} */ a, /** @type {any} */ b) => equals(plain(a), plain(b));
  let changed = false;

  /** Puts back a world's or a document's documents of one kind. */
  const level = async (/** @type {any} */ docs, /** @type {any[]} */ sources, /** @type {any} */ parent) => {
    const Kind = docs.documentClass;
    const how = parent ? { parent } : {};
    const wanted = new Map(sources.map((s) => [s._id, s]));
    const gone = docs.filter((/** @type {any} */ d) => !wanted.has(d.id)).map((/** @type {any} */ d) => d.id);
    const lost = sources.filter((s) => !docs.has(s._id));
    if (gone.length) await Kind.deleteDocuments(gone, how);
    if (lost.length) await Kind.createDocuments(deepClone(lost), { ...how, keepId: true });
    changed ||= gone.length + lost.length > 0;
    for (const source of sources) {
      const doc = docs.get(source._id);
      if (!doc || same(doc.toObject(), source)) continue;
      changed = true;
      // what a token's own actor has in effect is ended first: put back with the token, Foundry would go on waiting for its end, and write to it when a fight goes
      if (doc.documentName === "Token" && !doc.actorLink) {
        const held = new Set((source.delta?.effects ?? []).map((/** @type {any} */ e) => e._id));
        const over = doc.delta._source.effects.map((/** @type {any} */ e) => e._id).filter((/** @type {string} */ id) => !held.has(id) && doc.actor?.effects.has(id));
        if (over.length) await doc.actor.deleteEmbeddedDocuments("ActiveEffect", over, { animate: false });
      }
      const within = Object.keys(doc.collections ?? {});
      const own = Object.fromEntries(Object.entries(deepClone(source)).filter(([k]) => !STAMPED.includes(k) && !within.includes(k)));
      await doc.update(own, { diff: false, recursive: false });
      for (const k of within) if (!same(doc.toObject()[k], source[k])) await level(doc.collections[k], source[k] ?? [], doc);
    }
  };

  /**
   * The fields two copies differ in, each as deep as it goes.
   * @param {any} now
   * @param {any} then
   * @returns {string[]}
   */
  const unlike = (now, then) => [...new Set([...Object.keys(now), ...Object.keys(then)])].filter((k) => !equals(now[k], then[k])).flatMap((k) => {
    const [a, b] = [now[k], then[k]];
    const isDeep = [a, b].every((x) => typeof x === "object" && x !== null) && Array.isArray(a) === Array.isArray(b);
    return isDeep ? unlike(a, b).map((x) => `${k}.${x}`) : [k];
  });
  /** What of a document is not as it was, for the log. */
  const parts = (/** @type {any} */ doc, /** @type {any} */ source) => {
    const [now, then] = [plain(doc.toObject()), plain(source)];
    return unlike(now, then).join(" and ");
  };
  const differs = () => [
    ...Object.entries(was.settings).filter(([key, value]) => !same(g.settings.get("sots-extras", key), value)).map(([key]) => `setting ${key}`),
    ...Object.entries(was.docs).flatMap(([kind, sources]) => [
      ...sources.filter((s) => !g[kind].has(s._id) || !same(g[kind].get(s._id).toObject(), s)).map((s) => `${kind} ${s.name ?? s._id}${g[kind].has(s._id) ? ` (${parts(g[kind].get(s._id), s)})` : ", gone"}`),
      ...g[kind].filter((/** @type {any} */ d) => !sources.some((s) => s._id === d.id)).map((/** @type {any} */ d) => `${kind} ${d.name ?? d.id}, new`),
    ]),
  ];
  // the module's own hooks may answer the first pass: the second has their word last
  for (let i = 0; i < 2 && differs().length; i++) {
    changed = true;
    for (const [key, value] of Object.entries(was.settings)) if (!same(g.settings.get("sots-extras", key), value)) await g.settings.set("sots-extras", key, deepClone(value));
    // one that did not take its old self the first time is made anew, where nothing on the canvas hangs on it
    const stubborn = ["journal", "tables", "items"].flatMap((kind) => (was.docs[kind] ?? []).map((source) => ({ doc: g[kind].get(source._id), source }))).filter(({ doc, source }) => i && doc && !same(doc.toObject(), source));
    for (const { doc } of stubborn) await doc.delete();
    for (const [kind, sources] of Object.entries(was.docs)) await level(g[kind], sources, null);
    await new Promise((r) => {
      setTimeout(r, 100);
    });
  }
  return { changed, left: differs(), at: Object.fromEntries(g.actors.map((/** @type {any} */ a) => [a.id, Number(a._stats.modifiedTime)])) };
}

/**
 * Stops an import that is under way, and waits for its last entry: a world emptied beneath it breaks it.
 * @param {Page} gm
 */
export async function stopImport(gm) {
  await gm.evaluate(async () => {
    const { running, stopRun } = await import(new URL("/modules/sots-extras/scripts/importer/import-run.mjs", location.href).href);
    if (running()) stopRun();
    for (let i = 0; i < 600 && running(); i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
  });
}

/**
 * Keeps the world as it is now.
 * @param {Page} gm
 * @param {Page} player
 * @returns {Promise<() => Promise<string[]>>} puts it back, and says what it could not
 */
export async function keepWorld(gm, player) {
  const [all, own] = [await read(gm), await read(player)];
  return async () => {
    await stopImport(gm);
    const { changed, left, at } = await gm.evaluate(putBack, all);
    const theirs = await player.evaluate(putBack, own);
    // what the GM put back reaches the player a moment later
    if (changed) await player.waitForFunction((when) => Object.entries(when).every(([id, n]) => Number(/** @type {any} */ (game).actors.get(id)?._stats.modifiedTime) >= n), at, { timeout: 5000 }).catch(() => undefined);
    return [...left, ...theirs.left.map((x) => `the player's ${x}`)];
  };
}

/** Runs in the page: keeps the last writes to documents and who asked for them, so that a write that fails later can be told apart. */
export function watchWrites() {
  const g = /** @type {any} */ (globalThis);
  if (g.__sotsWrites) return;
  g.__sotsWrites = [];
  const KEPT = 200;
  const Base = g.foundry.abstract.Document;
  const write = Base.updateDocuments;
  Base.updateDocuments = function updateDocuments(/** @type {any[]} */ updates = [], /** @type {any} */ how = {}) {
    g.__sotsWrites.push({ ids: updates.map((u) => String(u._id)), of: `${this.documentName} in ${how.parent?.uuid ?? "the world"}`, by: String(new Error("asked").stack).split("\n").slice(2, 9).map((l) => l.trim()).join(" < ") });
    if (g.__sotsWrites.length > KEPT) g.__sotsWrites.shift();
    return write.call(this, updates, how);
  };
}

/**
 * Notes when a page breaks, and for a document that was not there any more, who wrote to it.
 * @param {Page} page
 * @param {(line: string) => void} log
 * @returns {() => void} stops it
 */
export function noteBreaks(page, log) {
  const onBreak = async (/** @type {Error} */ error) => {
    const at = new Date().toISOString();
    const id = /id \[(?<id>\w+)\] does not exist/u.exec(error.message)?.groups?.id;
    const by = id ? await page.evaluate((x) => (/** @type {any} */ (globalThis).__sotsWrites ?? []).filter((/** @type {any} */ w) => w.ids.includes(x)).map((/** @type {any} */ w) => `${w.of}: ${w.by}`), id).catch(() => []) : [];
    log(`${at} the page broke: ${error.message}${by.map((/** @type {string} */ x) => `\n    written by ${x}`).join("")}`);
  };
  page.on("pageerror", onBreak);
  return () => {
    page.off("pageerror", onBreak);
  };
}
