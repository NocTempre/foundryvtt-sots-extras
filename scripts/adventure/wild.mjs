/**
 * The abilities that can always uncover an adventure's core clue (its wild
 * cards), kept on the adventure's journal as ability keys. The import sets
 * them from the book; the GM picks them from the journal's header, among the
 * abilities the ability groups name.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityChoices } from "../sheet/ability-groups.mjs";
import { withUnknown } from "./clue.mjs";
import { esc, words } from "../text.mjs";
import { boardHead } from "../sheet/board-parts.mjs";

const t = words("Wild");

/**
 * Asks which abilities are the adventure's wild cards, and keeps the answer.
 * @param {any} journal the adventure's journal
 */
export async function pickWild(journal) {
  const held = /** @type {string[]} */ (journal.getFlag(MODULE_ID, "wild") ?? []);
  const options = withUnknown(abilityChoices(), held).map((o) => `<option value="${esc(o.value)}" ${held.includes(o.value) ? "selected" : ""}>${esc(o.label)}</option>`).join("");
  const got = /** @type {any} */ (await foundry.applications.api.DialogV2.input({
    window: { title: t("Title") },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-wild-dialog"],
    content: `${boardHead({ name: t("Title") })}<p class="hint">${esc(t("Hint"))}</p><div class="form-group stacked"><multi-select name="wild">${options}</multi-select></div>`,
    ok: { label: t("Save") },
  }));
  if (!got) return;
  const wild = (Array.isArray(got.wild) ? got.wild : String(got.wild ?? "").split(",")).map(String).filter(Boolean);
  await journal.setFlag(MODULE_ID, "wild", wild);
}

export function registerWild() {
  Hooks.on("getHeaderControlsJournalEntrySheet", (/** @type {any} */ app, /** @type {any[]} */ controls) => {
    const journal = app.document;
    if (!game.user?.isGM || !journal?.getFlag?.(MODULE_ID, "adventure")) return;
    controls.push({ icon: "fa-solid fa-star", label: "SOTS-EXTRAS.Wild.Title", action: "sotsWild", onClick: () => {
      void pickWild(journal);
    } });
  });
}
