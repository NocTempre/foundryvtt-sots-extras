/**
 * The rules as one thing, for the specs: the module keeps some tables as
 * Rollable Tables and the rest in its `rules` setting (docs/TABLES.md), and a
 * spec that lays out a world's rules writes and reads them together through the
 * setting. Only a spec's own calls are answered so; the module's go to Foundry.
 */

/** Runs in the page before its first script. */
export function wholeRules() {
  const NAME = "sots-extras";
  const ours = (/** @type {string} */ scope, /** @type {string} */ key) => scope === NAME && key === "rules" && !new Error("who asks").stack?.includes(`/modules/${NAME}/`);
  const script = (/** @type {string} */ file) => import(new URL(`/modules/${NAME}/scripts/rules/${file}`, location.href).href);

  const wrap = async () => {
    const [store, docs] = await Promise.all([script("table-store.mjs"), script("table-docs.mjs")]);
    const settings = /** @type {any} */ (game).settings;
    const { get: read, set: write } = settings;
    settings.get = function get(/** @type {string} */ scope, /** @type {string} */ key, /** @type {unknown[]} */ ...rest) {
      const kept = read.call(this, scope, key, ...rest);
      // Foundry's own write asks for the setting's document, to update it
      if (!ours(scope, key) || /** @type {any} */ (rest[0])?.document) return kept;
      const tables = store.storedTables();
      return Object.keys(tables).length ? { ...kept, tables } : kept;
    };
    settings.set = async function set(/** @type {string} */ scope, /** @type {string} */ key, /** @type {any} */ value, /** @type {unknown[]} */ ...rest) {
      if (!ours(scope, key)) return write.call(this, scope, key, value, ...rest);
      const { tables = {}, ...values } = value ?? {};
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
