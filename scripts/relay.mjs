/**
 * Writes a player may ask for but not make: applying their damage to a foe,
 * a band test's result on an ally. The player's client sends the request on
 * the module's socket; the active GM's client checks it and makes the write.
 * Each kind of request has one handler, which decides whether the asking
 * user may have it.
 */
import { MODULE_ID } from "./sheet/pack.mjs";

const CHANNEL = `module.${MODULE_ID}`;

/** @type {Map<string, (data: any, userId: string) => Promise<void>|void>} */
const handlers = new Map();

/**
 * Names what the GM's client does for a request of this kind.
 * @param {string} kind
 * @param {(data: any, userId: string) => Promise<void>|void} handler
 */
export function onRelay(kind, handler) {
  handlers.set(kind, handler);
}

/** Whether a GM is here to make writes for the players. */
export const gmHere = () => Boolean(game.users?.activeGM);

/**
 * Runs the request here when this client is the active GM; otherwise sends it
 * to the active GM's client.
 * @param {string} kind
 * @param {any} data
 */
export async function relay(kind, data) {
  const userId = String(game.user?.id ?? "");
  if (game.users?.activeGM?.isSelf) return handlers.get(kind)?.(data, userId);
  if (!gmHere()) {
    ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "No GM");
    return;
  }
  game.socket?.emit(CHANNEL, { kind, data });
}

export function registerRelay() {
  Hooks.once("ready", () => {
    // the server adds the sender's user id: the request cannot name another user
    game.socket?.on(CHANNEL, (/** @type {any} */ request, /** @type {string} */ senderId) => {
      // only the active GM answers, and only for a user that exists
      if (!game.users?.activeGM?.isSelf || !game.users?.get(senderId)) return;
      void handlers.get(String(request?.kind))?.(request?.data, String(senderId));
    });
  });
}
