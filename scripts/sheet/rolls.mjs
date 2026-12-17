/**
 * Phase 0 rolls from the hero and foe sheets: the roller types every number,
 * the system's own test and spend post the result, and nothing is applied.
 *
 * - A General test: points to spend and a Difficulty (the system's default
 *   Difficulty setting prefilled, a GUMSHOE SRD value); the system's
 *   `testAbility` rolls 1d6 plus the spend and posts its card.
 * - An investigative spend: the system's `spendAbility` posts it.
 * - A damage roll: dice and a modifier, both typed, posted as a plain roll.
 * - A foe's attack: 1d6 plus the bonus its sheet holds, posted as a plain roll.
 */
const { DialogV2 } = foundry.applications.api;

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Roll.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/**
 * @param {string} label
 * @param {string} name
 * @param {string|number} value
 * @param {Record<string, string|number>} [attrs]
 */
const field = (label, name, value, attrs = {}) =>
  `<div class="form-group"><label>${esc(label)}</label><input name="${name}" value="${esc(String(value))}" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(String(v))}"`).join(" ")}></div>`;

/**
 * Asks for the numbers; null when the dialog is closed.
 * @param {string} title
 * @param {string} content
 * @param {string} ok
 * @returns {Promise<Record<string, string>|null>}
 */
async function ask(title, content, ok) {
  const result = await DialogV2.prompt(/** @type {any} */ ({
    window: { title },
    classes: ["sots-extras", "sots-roll-dialog"],
    content,
    ok: { label: ok, callback: (_event, button) => Object.fromEntries(new FormData(/** @type {HTMLFormElement} */ (button.form)).entries()) },
    rejectClose: false,
  }));
  return /** @type {any} */ (result) ?? null;
}

/** @param {any} item a General ability */
export async function rollTest(item) {
  const pool = Number(item.system.pool ?? 0);
  // the system's own default Difficulty; blank when it has none, so the GM sets it
  /** @type {number|string} */
  let difficulty = "";
  try {
    const d = game.settings?.get("investigator", "defaultTestDifficulty");
    if (d != null) difficulty = Number(d);
  } catch {
    // no such setting on this system version: leave it to the GM
  }
  const got = await ask(
    t("TestTitle", { name: item.name }),
    field(t("Spend"), "spend", 0, { type: "number", min: 0, max: pool, step: 1 }) + field(t("Difficulty"), "difficulty", difficulty, { type: "number", min: 0, step: 1 }),
    t("Roll"),
  );
  if (!got) return;
  const spend = Math.max(0, Math.min(pool, Math.trunc(Number(got.spend) || 0)));
  const typed = String(got.difficulty ?? "").trim();
  await item.system.testAbility(spend, [], typed === "" ? null : Math.trunc(Number(typed)));
}

/** @param {any} item an investigative ability */
export async function spendInvestigative(item) {
  const pool = Number(item.system.pool ?? 0);
  const got = await ask(t("SpendTitle", { name: item.name }), field(t("Spend"), "spend", 1, { type: "number", min: 0, max: pool, step: 1 }), t("SpendOk"));
  if (!got) return;
  const spend = Math.max(0, Math.min(pool, Math.trunc(Number(got.spend) || 0)));
  if (spend > 0) await item.system.spendAbility(spend);
}

/**
 * A damage roll of typed dice and modifier, posted to chat for the table to apply.
 * @param {{actor: any, name: string, modifier?: number}} from who rolls, for which attack, and the modifier to offer
 */
export async function rollDamage({ actor, name, modifier = 0 }) {
  const got = await ask(
    t("DamageTitle", { name }),
    field(t("Dice"), "dice", "1d6", { type: "text", pattern: "\\d*d\\d+" }) + field(t("Modifier"), "modifier", modifier, { type: "number", step: 1 }),
    t("Roll"),
  );
  if (!got) return;
  const dice = /^\d*d\d+$/i.test(String(got.dice).trim()) ? String(got.dice).trim() : "1d6";
  const mod = Math.trunc(Number(got.modifier) || 0);
  await post(actor, mod ? `${dice} + ${mod}` : dice, t("DamageFlavor", { name }));
}

/**
 * A foe's attack: 1d6 plus the bonus the foe sheet holds, with any extra the
 * roller types; the table reads the result against the target's Threshold.
 * @param {{actor: any, name: string, bonus: number}} from
 */
export async function rollFoeAttack({ actor, name, bonus }) {
  const got = await ask(t("AttackTitle", { name }), field(t("Bonus"), "bonus", bonus, { type: "number", step: 1 }), t("Roll"));
  if (!got) return;
  const b = Math.trunc(Number(got.bonus) || 0);
  await post(actor, b ? `1d6 + ${b}` : "1d6", t("AttackFlavor", { name }));
}

/**
 * @param {any} actor
 * @param {string} formula
 * @param {string} flavor
 */
async function post(actor, formula, flavor) {
  const roll = await new foundry.dice.Roll(formula).evaluate();
  await roll.toMessage({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor });
}
