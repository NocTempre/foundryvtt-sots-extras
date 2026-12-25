/**
 * The party's pools for the specs. They are kept on the Party that plays, so
 * `setPools` makes one where a world has none, of the heroes there then: call
 * it once the spec's heroes are made. `poolsBack` deletes that Party again.
 */

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{id: string, name?: string, value?: number, max?: number, held?: number, ended?: boolean}} Pool */

/**
 * The Party that plays, by id, and its pools.
 * @param {Page} gm
 * @returns {Promise<{party: string|null, pools: any[]}>}
 */
export const poolsNow = (gm) =>
  gm.evaluate(async () => {
    const { partyActor } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
    const party = partyActor();
    return { party: party?.id ?? null, pools: party?.getFlag("sots-extras", "pools") ?? [] };
  });

/**
 * Puts the pools at these; none in them needs no Party made for it.
 * @param {Page} gm
 * @param {Pool[]} pools
 */
export const setPools = (gm, pools) =>
  gm.evaluate(async (list) => {
    const { makeParty, partyActor } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
    if (!partyActor() && !list.some((p) => p.value)) return;
    await (partyActor() ?? (await makeParty())).setFlag("sots-extras", "pools", list);
  }, pools);

/**
 * How many Refresh tokens the party has.
 * @param {Page} gm
 */
export const tokensNow = async (gm) => Number((await poolsNow(gm)).pools[0]?.value ?? 0);

/**
 * Closes the Party's sheet, which a new scene opens to ask about the tokens left.
 * @param {Page} gm
 */
export const closeParty = (gm) =>
  gm.evaluate(async () => {
    for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.type === "party")) await a.sheet.close();
  });

/**
 * From here on the Party's sheet is put away whenever a new scene opens it to
 * ask about the tokens left, which stay for the next scene. Undone by what it returns.
 * @param {Page} gm
 */
export async function putAwayAsks(gm) {
  const asks = gm.locator(".sots-party .is-asking");
  await gm.addLocatorHandler(asks, () => closeParty(gm));
  return () => gm.removeLocatorHandler(asks);
}

/**
 * Gives the world its pools back as `poolsNow` found them.
 * @param {Page} gm
 * @param {Awaited<ReturnType<typeof poolsNow>>} was
 */
export async function poolsBack(gm, was) {
  await closeParty(gm);
  const now = await poolsNow(gm);
  await gm.evaluate(async ([made, id, pools]) => {
    const g = /** @type {any} */ (game);
    if (made && made !== id) await g.actors.get(made)?.delete();
    if (id) await g.actors.get(id)?.setFlag("sots-extras", "pools", pools);
  }, /** @type {const} */ ([now.party, was.party, was.pools]));
}
