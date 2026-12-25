/**
 * True names. A hero whose name is known may be called by it once an
 * adventure, by their own player or by a friend who wrote the name down; one who knows another's finds them easier to hurt by Sorcery
 * (field.mjs). The names stand on the sheets of whoever bears or knows them,
 * typed by hand, and the GM keeps a foe's.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { partyHeroes } from "../party.mjs";
import { onRelay, relay } from "../relay.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { onNow, swap } from "./effects.mjs";
import { knows } from "./name-math.mjs";
import { rulesValues } from "./rules.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { postCard } from "../chat.mjs";
import { sync } from "./undo.mjs";

/** What a player asks the GM's client: to call a friend by name. */
const CALL = "callName";

const t = words("Names");

/** @param {any} actor */
export function namesOf(actor) {
  const n = actor?.getFlag(MODULE_ID, "names") ?? {};
  return { own: String(n.own ?? ""), told: String(n.told ?? ""), known: String(n.known ?? ""), used: Boolean(n.used), tokens: whole(n.tokens) };
}

/**
 * The friends whose true names a hero wrote down, for a button apiece.
 * @param {any} actor
 */
const friendsOf = (actor) => (actor.type === "pc" ? partyHeroes() : [])
  .filter((/** @type {any} */ a) => a !== actor && knows(namesOf(actor).known, namesOf(a).own))
  .map((/** @type {any} */ a) => ({ uuid: String(a.uuid), name: String(a.name), used: namesOf(a).used }));

/**
 * The box a sheet shows its owner: once the rules have true names, or the sheet holds one.
 * @param {any} actor
 */
export function namesView(actor) {
  if (!actor?.isOwner) return null;
  const rules = rulesValues();
  const names = namesOf(actor);
  if (!rules.trueNameTokens && !rules.trueNameEase && !names.own && !names.known) return null;
  return { ...names, calls: Boolean(names.own && rules.trueNameTokens), friends: rules.trueNameTokens ? friendsOf(actor) : [] };
}

/** What calling a hero by their true name may do for them. */
const GIVES = ["tokens", "shape", "mind"];

/**
 * Asks what calling a hero by their true name does.
 * @param {any} actor the one called
 * @returns {Promise<string>} "" for nothing
 */
async function pickGift(actor) {
  const tokens = whole(rulesValues().trueNameTokens);
  const held = Boolean(onNow(actor, "possessed"));
  const title = t("CallTitle", { name: actor.name });
  const choice = (/** @type {string} */ k, /** @type {number} */ i) => `<label class="sots-give-way"><input type="radio" name="what" value="${k}" ${i ? "" : "checked"}><span><b>${esc(t(`Gives.${k}`, { n: tokens, name: actor.name }))}</b>${k === "mind" && held ? ` ${esc(t("Held", { name: actor.name }))}` : ""}</span></label>`;
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-give"],
    content: `${boardHead({ name: title, color: paletteColor("ancestry"), icon: paletteIcon("ancestry") })}${GIVES.map(choice).join("")}`,
    ok: { label: t("Call"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.what.value },
    rejectClose: false,
  }));
  return String(got ?? "");
}

/**
 * Does what a call on a true name gives, for whoever may write the hero called.
 * @param {any} actor the one called
 * @param {string} what
 */
const called = (actor, what) => inTurn(actor, async () => {
  const names = namesOf(actor);
  // two friends may call at once: the name works for the first
  if (names.used || !GIVES.includes(what)) return;
  const n = whole(rulesValues().trueNameTokens);
  await actor.setFlag(MODULE_ID, "names", { used: true, ...(what === "tokens" ? { tokens: names.tokens + n } : {}) });
  // what the module keeps of a mind not their own is that they are possessed
  if (what === "mind") await swap(actor, ["possessed"]);
  await postCard(actor, `<p>${esc(t(`Did.${what}`, { name: actor.name, n }))}</p>`, { kind: "refresh" });
});

/**
 * Calls on a hero's true name, for the one thing the caller picks.
 * @param {any} caller whose sheet it is called from
 * @param {string} [friend] the uuid of the one called, where it is another
 */
export async function callName(caller, friend = "") {
  const actor = friend ? sync(friend) : caller;
  if (!actor || !caller.isOwner || !namesOf(actor).own || namesOf(actor).used) return;
  const what = await pickGift(actor);
  if (!what) return;
  if (actor.isOwner) await called(actor, what);
  else await relay(CALL, { caller: caller.uuid, friend, what });
}

/** A friend's name, called by a player who cannot write that friend's sheet. */
export function registerNames() {
  onRelay(CALL, (/** @type {any} */ data, /** @type {string} */ userId) => {
    const [caller, friend] = [sync(String(data?.caller)), sync(String(data?.friend))];
    const user = game.users?.get(userId);
    if (!user || !caller?.testUserPermission(user, "OWNER") || !friend || !knows(namesOf(caller).known, namesOf(friend).own)) return undefined;
    return called(friend, String(data.what));
  });
}
