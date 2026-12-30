/**
 * The rules as one thing, for the specs: the module keeps some tables as
 * Rollable Tables and the rest in its `rules` setting (docs/TABLES.md), and a
 * spec that lays out a world's rules writes and reads them together through the
 * setting. Only a spec's own calls are answered so; the module's go to Foundry.
 * A world has no ready-made effects until a book is imported, so rules written
 * with none of their own get the made-up ones; read back, none is an empty list.
 */

/**
 * Runs in the page before its first script.
 * @param {Record<string, unknown>[]} effects the made-up ones (made-effects.mjs)
 */
export function wholeRules(effects) {
  // a window a sheet is detached into runs this too, but the game is not loaded there: its modules would break on what is missing
  if (globalThis.opener) return;
  const NAME = "sots-extras";
  const ours = (/** @type {string} */ scope, /** @type {string} */ key) => scope === NAME && key === "rules" && !new Error("who asks").stack?.includes(`/modules/${NAME}/`);
  const script = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}`, location.href).href);

  const wrap = async () => {
    const [store, docs, { stateRows }] = await Promise.all([script("table-store.mjs"), script("table-docs.mjs"), script("effects.mjs")]);
    const settings = /** @type {any} */ (game).settings;
    const { get: read, set: write } = settings;
    settings.get = function get(/** @type {string} */ scope, /** @type {string} */ key, /** @type {unknown[]} */ ...rest) {
      const kept = read.call(this, scope, key, ...rest);
      // Foundry's own write asks for the setting's document, to update it
      if (!ours(scope, key) || /** @type {any} */ (rest[0])?.document) return kept;
      return { ...kept, tables: { effects: [], ...store.storedTables() } };
    };
    settings.set = async function set(/** @type {string} */ scope, /** @type {string} */ key, /** @type {any} */ value, /** @type {unknown[]} */ ...rest) {
      if (!ours(scope, key)) return write.call(this, scope, key, value, ...rest);
      const { tables: said = {}, ...values } = value ?? {};
      const { effects: own = [...effects, ...stateRows()], ...others } = said;
      const tables = { ...others, ...(own.length ? { effects: own } : {}) };
      const [mine, theirs] = [true, false].map((doc) => Object.fromEntries(Object.entries(tables).filter(([id]) => docs.isDoc(store.TABLES[id]) === doc)));
      const every = Object.keys(store.TABLES).filter((id) => docs.isDoc(store.TABLES[id]));
      await docs.writeDocs(store.mergeTables(Object.fromEntries(every.map((id) => [id, mine[id] ?? null]))).docs);
      return write.call(this, scope, key, { ...values, ...(Object.keys(theirs).length ? { tables: theirs } : {}) }, ...rest);
    };
  };

  // the setting is there from Foundry's init on, well before a spec asks
  const wait = setInterval(() => {
    if (!(/** @type {any} */ (globalThis).game?.settings?.settings?.has(`${NAME}.rules`))) return;
    clearInterval(wait);
    void wrap();
  }, 20);
}
