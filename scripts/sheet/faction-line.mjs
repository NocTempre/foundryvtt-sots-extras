/** The line that says a point of an Ally, an Enemy, a Favor or a Grudge was spent. */
import { tell } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";

const t = words("Buy");

/**
 * A point spent of an Ally or an Enemy, a Favor or a Grudge: a line that says so, with a blank for what it does.
 * @param {any} actor
 * @param {{name: string, side: "for"|"against"}} entry
 * @param {import("../rules/undo.mjs").Change[]} [changes] what it took, for the Undo
 * @param {{once?: boolean, secret?: boolean}} [how] once: a Favor or a Grudge; secret: told to the GMs alone, as an Enemy's point spent from the sheet is
 */
export const sayFaction = (actor, { name, side }, changes = [], { once = false, secret = false } = {}) => tell(actor, `<p>${esc(t("SpentFaction", { who: actor.name, side: t(`side.${once ? "once" : "rank"}.${side}`), name: name || "…" }))}</p>`, { changes, told: { blank: true }, ...(secret ? { gm: String(actor.name) } : {}) });
