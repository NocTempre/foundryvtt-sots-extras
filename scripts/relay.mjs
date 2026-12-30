/**
 * Writes a player may ask for but not make: applying their damage to a foe,
 * a band test's result on an ally. The player's client asks the active GM's
 * with a Foundry user query; that client checks it and makes the write. Each
 * kind of request says which document it is asked for, and only a user who
 * owns that one, as Foundry's own permissions have it, is heard.
 */
import { MODULE_ID } from "./sheet/pack.mjs";

const QUERY = `${MODULE_ID}.relay`;
/** How long to wait for the GM's client to take a request, in milliseconds: a browser that dropped out never answers. */
const TIMEOUT = 10_000;

/** Asked for no document of a player's: the GM's alone. */
export const GM = Symbol("GM");
/** Any user may ask; the handler looks closer at what they ask for. */
export const ANYONE = Symbol("anyone");

/** @typedef {(data: any) => any} About the document a request is asked for, null for none, or GM */
/** @typedef {{about: About|typeof GM|typeof ANYONE, run: (data: any, user: any, doc: any) => any}} Handler doc: the document it is asked for */

/** @type {Map<string, Handler>} */
const handlers = new Map();

/**
 * Has a request done, or a question put, where its asker may ask it.
 * @param {Handler|undefined} handler
 * @param {any} data
 * @param {any} user who asks
 */
async function heard(handler, data, user) {
  if (!handler || !user) return undefined;
  const { about, run } = handler;
  const doc = typeof about === "function" ? await about(data) : about;
  if (doc !== ANYONE && !(doc === GM ? user.isGM : doc?.testUserPermission?.(user, "OWNER"))) return undefined;
  return run(data, user, doc);
}

/**
 * Names what the GM's client does for a request of this kind.
 * @param {string} kind
 * @param {Handler["about"]} about whose word it takes: the owner's of the document it returns, the GM's or anyone's
 * @param {Handler["run"]} run
 */
export function onRelay(kind, about, run) {
  handlers.set(kind, { about, run });
}

/** Whether a GM is here to make writes for the players. */
export const gmHere = () => Boolean(game.users?.activeGM);

/**
 * Runs the request here when this client is the active GM; otherwise asks the
 * active GM's client. Returns once that client has it, not once the write is made.
 * @param {string} kind
 * @param {any} data
 */
export async function relay(kind, data) {
  const gm = /** @type {any} */ (game.users?.activeGM);
  if (gm?.isSelf) {
    await heard(handlers.get(kind), data, game.user);
    return;
  }
  if (!gm) {
    void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "No GM", { console: false });
    return;
  }
  // Foundry refuses a query from a user whose role may not send one
  if (!game.user?.hasPermission(/** @type {any} */ ("QUERY_USER"))) {
    void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoQuery") ?? "Not allowed", { console: false });
    return;
  }
  try {
    await gm.query(QUERY, { kind, data }, { timeout: TIMEOUT });
  } catch {
    ui.notifications?.warn(game.i18n.localize("SOTS-EXTRAS.Relay.NoGM"), { console: false });
  }
}

/** How long a question to the GM's own eyes may stand, in milliseconds. */
const PATIENCE = 600_000;
const ASK = `${MODULE_ID}.ask`;

/** @type {Map<string, Handler>} */
const askers = new Map();

/**
 * Names what the GM is shown for a question of this kind; what it returns is the answer.
 * @param {string} kind
 * @param {Handler["about"]} about whose word it takes, as for onRelay
 * @param {Handler["run"]} run
 */
export function onAskGm(kind, about, run) {
  askers.set(kind, { about, run });
}

/**
 * Asks the active GM something only they can say, and waits for it.
 * @param {string} kind
 * @param {any} data
 * @returns {Promise<any>} the answer; null for none
 */
export async function askGm(kind, data) {
  const gm = /** @type {any} */ (game.users?.activeGM);
  if (gm?.isSelf) return (await heard(askers.get(kind), data, game.user)) ?? null;
  if (!gm || !game.user?.hasPermission(/** @type {any} */ ("QUERY_USER"))) {
    ui.notifications?.warn(game.i18n?.localize(`SOTS-EXTRAS.Relay.${gm ? "NoQuery" : "NoGM"}`) ?? "", { console: false });
    return null;
  }
  try {
    return (await gm.query(ASK, { kind, data }, { timeout: PATIENCE })) ?? null;
  } catch {
    return null;
  }
}

export function registerRelay() {
  Hooks.once("init", () => {
    /** @type {any} */ (CONFIG).queries[ASK] = async (/** @type {any} */ request, /** @type {{user: any}} */ { user }) =>
      (game.users?.activeGM?.isSelf ? (await heard(askers.get(String(request?.kind)), request?.data, user)) ?? null : null);
    // the server names the asking user: the request cannot name another
    /** @type {any} */ (CONFIG).queries[QUERY] = (/** @type {any} */ request, /** @type {{user: any}} */ { user }) => {
      // only the active GM answers; what goes wrong in a write shows on this client, as it does for the GM's own
      if (game.users?.activeGM?.isSelf) void heard(handlers.get(String(request?.kind)), request?.data, user);
    };
  });
}
