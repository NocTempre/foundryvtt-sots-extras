/**
 * A world as it was, kept to be put back: the whole of a small one for the
 * smoke, or what a step of a long test changes (steps.mjs).
 */

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{docs: Record<string, any[]>, there: Record<string, string[]>, settings: Record<string, any>}} World there: every document's id, by kind, those not kept too */

/** Runs in the page: the world's documents but for the chat, or those a table plays with; and this seat's own settings, or the GM's with the world's. */
export const read = (/** @type {Page} */ page, /** @type {boolean} */ isPlay) => page.evaluate((only) => {
  const g = /** @type {any} */ (game);
  const { deepClone } = /** @type {any} */ (foundry).utils;
  const kinds = g.user.isGM ? ["folders", "actors", "items", "journal", "tables", "scenes", "combats"] : [];
  const linked = new Set(g.scenes.contents.flatMap((/** @type {any} */ s) => s.tokens.filter((/** @type {any} */ t) => t.actorLink).map((/** @type {any} */ t) => t.actorId)));
  // a book's own people change only where they stand in a scene
  const isPlayed = (/** @type {any} */ a) => a.type !== "npc" || !a.getFlag("sots-extras", "import") || linked.has(a.id);
  const isKept = (/** @type {string} */ kind, /** @type {any} */ d) => !only || ["scenes", "combats"].includes(kind) || (kind === "actors" && isPlayed(d)) || d.type === "sots-extras.question";
  const settings = [...g.settings.settings.values()].filter((s) => s.namespace === "sots-extras" && (s.scope !== "world" || g.user.isGM));
  return {
    docs: Object.fromEntries(kinds.map((k) => [k, g[k].filter((/** @type {any} */ d) => isKept(k, d)).map((/** @type {any} */ d) => d.toObject())])),
    there: Object.fromEntries(kinds.map((k) => [k, g[k].map((/** @type {any} */ d) => String(d.id))])),
    settings: Object.fromEntries(settings.map((s) => [s.key, deepClone(g.settings.get(s.namespace, s.key))])),
  };
}, isPlay);

/** @typedef {{view: string, pane: string, pen: boolean, tab: string, isOpen: boolean, windows: string[]}} View what a seat has on its screen: the scene screen's own, the sidebar and the windows */

/** What a seat has on its screen now. */
export const viewOf = (/** @type {Page} */ page) => page.evaluate(() => {
  const { applications } = /** @type {any} */ (foundry);
  const { sidebar } = /** @type {any} */ (globalThis).ui;
  const screen = applications.instances.get("sots-extras-dashboard");
  return /** @type {View} */ ({
    view: screen?.view ?? "stage", pane: screen?.pane ?? "", pen: Boolean(screen?.element?.querySelector(".sots-stage-pen[aria-pressed=true]")),
    tab: sidebar.tabGroups.primary, isOpen: sidebar.expanded, windows: [...applications.instances.values()].filter((app) => app.hasFrame).map((app) => app.id),
  });
});

/**
 * Puts a seat's own view back, which no document keeps: as it was, or at its
 * start, which is the stage, the drawer it opens with, the pen put away and
 * the module's first group of tools.
 * @param {Page} page
 * @param {View} [was]
 */
export async function lookAnew(page, was) {
  // resting on a fighter's row as the fight goes, the pointer breaks Foundry's tracker
  await page.mouse.move(0, 0);
  await page.evaluate(async (to) => {
    const g = /** @type {any} */ (game);
    const w = /** @type {any} */ (globalThis);
    const screen = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
    await screen?.setView(to?.view ?? "stage");
    const pane = to?.pane ?? (g.user.isGM && !g.combat?.started ? "clues" : "");
    if (screen && screen.pane !== pane) await screen.togglePane(pane);
    // with it on, the screen shows other buttons
    const pen = () => screen?.element?.querySelector(".sots-stage-pen");
    const isOff = () => pen() && (pen().getAttribute("aria-pressed") === "true") !== (to?.pen ?? false);
    if (isOff()) pen().click();
    for (let i = 0; i < 100 && isOff(); i++) {
      await new Promise((r) => {
        setTimeout(r, 20);
      });
    }
    if (w.canvas.ready && w.ui.controls.controls.sotsScreen) await w.ui.controls.activate({ control: "sotsScreen", tool: "stage" });
    if (!to) return;
    w.ui.sidebar.changeTab(to.tab, "primary");
    w.ui.sidebar[to.isOpen ? "expand" : "collapse"]();
  }, was);
}

/**
 * Closes every window and menu, without waiting for one that asks first, and aims at nobody.
 * @param {Page} page
 * @param {string[]} [but] the windows that stay
 */
export const shutAll = (page, but = []) => page.evaluate(async (stay) => {
  await /** @type {any} */ (globalThis).ui.context?.close?.({ animate: false });
  const open = [.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.hasFrame && !stay.includes(app.id));
  // one that asks before it closes goes unanswered
  await Promise.race([Promise.allSettled(open.map((app) => app.close({ animate: false }))), new Promise((r) => {
    setTimeout(r, 500);
  })]);
  for (const t of /** @type {any} */ (game).user.targets) t.setTarget(false, { releaseOthers: false });
}, but);

/**
 * Runs in the page: puts back what differs, and says what still does.
 * @param {World} was
 * @returns {Promise<{changed: boolean, left: string[], at: Record<string, number>}>} at: when each actor last changed
 */
export async function putBack(was) {
  const g = /** @type {any} */ (game);
  const { deepClone, equals } = /** @type {any} */ (foundry).utils;
  const STAMPED = ["_stats", "_movementHistory"];
  /**
   * Without what Foundry stamps itself, where a token has moved among it, and whatever order documents within one stand in: one made again comes last. Nor a field without a value, which a world kept in a file has lost.
   * @param {any} x
   * @returns {any}
   */
  const plain = (x) => {
    if (Array.isArray(x)) return x.map(plain).sort((a, b) => String(a?._id ?? "").localeCompare(String(b?._id ?? "")));
    if (typeof x !== "object" || x === null) return x;
    return Object.fromEntries(Object.entries(x).filter(([k, v]) => !STAMPED.includes(k) && v !== undefined).map(([k, v]) => [k, k === "fog" ? { ...v, reset: null } : plain(v)]));
  };
  const same = (/** @type {any} */ a, /** @type {any} */ b) => equals(plain(a), plain(b));
  let changed = false;
  /** The documents of a kind that were there: all others came since. */
  const there = new Map(Object.entries(was.there).map(([kind, ids]) => [kind, new Set(ids)]));

  /** Puts back a world's or a document's documents of one kind. */
  const level = async (/** @type {any} */ docs, /** @type {any[]} */ sources, /** @type {any} */ parent, had = new Set(sources.map((s) => s._id))) => {
    const Kind = docs.documentClass;
    const how = parent ? { parent } : {};
    const gone = docs.filter((/** @type {any} */ d) => !had.has(d.id)).map((/** @type {any} */ d) => d.id);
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
      ...g[kind].filter((/** @type {any} */ d) => !there.get(kind)?.has(d.id)).map((/** @type {any} */ d) => `${kind} ${d.name ?? d.id}, new`),
    ]),
  ];
  // the module's own hooks may answer the first pass: the second has their word last
  for (let i = 0; i < 2 && differs().length; i++) {
    changed = true;
    for (const [key, value] of Object.entries(was.settings)) if (!same(g.settings.get("sots-extras", key), value)) await g.settings.set("sots-extras", key, deepClone(value));
    // one that did not take its old self the first time is made anew, where nothing on the canvas hangs on it
    const stubborn = ["journal", "tables", "items"].flatMap((kind) => (was.docs[kind] ?? []).map((source) => ({ doc: g[kind].get(source._id), source }))).filter(({ doc, source }) => i && doc && !same(doc.toObject(), source));
    for (const { doc } of stubborn) await doc.delete();
    for (const [kind, sources] of Object.entries(was.docs)) await level(g[kind], sources, null, there.get(kind));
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
 * Keeps the world as it is now, all of it or what a step of play changes.
 * @param {Page} gm
 * @param {Page} player
 * @param {boolean} [isPlay] the heroes, the foes in the scenes, the scenes and the fights alone; what else changes stays, and what came since goes
 * @returns {Promise<() => Promise<string[]>>} puts it back, and says what it could not
 */
export async function keepWorld(gm, player, isPlay = false) {
  const [all, own] = [await read(gm, isPlay), await read(player, isPlay)];
  return async () => {
    await stopImport(gm);
    const { changed, left, at } = await gm.evaluate(putBack, all);
    const theirs = await player.evaluate(putBack, own);
    // what the GM put back reaches the player a moment later
    if (changed) await player.waitForFunction((when) => Object.entries(when).every(([id, n]) => Number(/** @type {any} */ (game).actors.get(id)?._stats.modifiedTime) >= n), at, { timeout: 5000 }).catch(() => undefined);
    return [...left, ...theirs.left.map((x) => `the player's ${x}`)];
  };
}
