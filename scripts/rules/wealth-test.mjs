/**
 * Wealth on a test's board, where money would help: each point pays for points
 * of the test in the ability's place. It stays Wealth: what the test does not
 * need is not spent, and nothing goes into the ability.
 */
import { extra } from "../sheet/board-parts.mjs";
import { paidWith } from "../sheet/life-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { drawStack, stackHtml } from "../sheet/stack.mjs";
import { rulesValues } from "./rules.mjs";
import { wealthLeft } from "./spending.mjs";
import { paletteColor } from "./table-store.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";

const t = words("Life");

/** The points of a test one Wealth pays for, by the rules values. */
const each = () => whole(rulesValues().wealthPoints);

/**
 * The pile of Wealth beside an ability's points; nothing while the hero has none.
 * @param {any} item the ability tested
 */
export function wealthRow(item) {
  const has = wealthLeft(item.parent);
  if (!has || !each() || item.type !== "generalAbility" || item.system.linkToResource) return "";
  const label = t("Test", { n: each() });
  return `<div class="form-group" style="--sots-extras-dot: ${esc(paletteColor("wealth"))}"><label>${esc(label)}</label><div class="form-fields">${stackHtml({ name: label, value: 0, max: has, input: `name="wealth" data-gives="${each()}"`, pile: "disabled" })}</div></div>`;
}

/**
 * The same, put away on the roll's board until it is wanted.
 * @param {any} item
 */
export const wealthExtra = (item) => { const row = wealthRow(item); return row ? extra("wealth", row) : null; };

/**
 * Who pays for the points of a test: Wealth put down first, the ability for the rest.
 * @param {any} item
 * @param {unknown} put the Wealth put down
 * @param {unknown} asked the points asked for
 * @param {{pool: number, least?: number}} has least: what the test must spend
 */
export function payersOf(item, put, asked, { pool, least = 0 }) {
  const paid = paidWith({ asked: whole(asked), least, pool, wealth: each() ? Math.min(whole(put), wealthLeft(item.parent)) : 0, each: each() });
  return { ...paid, row: paid.wealth ? { text: t("TestHow", { n: paid.wealth, points: paid.spend - paid.own }) } : null };
}

/**
 * Takes the Wealth a test spends.
 * @param {any} item
 * @param {number} n
 */
export const spendWealth = (item, n) => (n ? item.parent.update({ [`flags.${MODULE_ID}.sheet.wealth`]: wealthLeft(item.parent) - n }) : null);

/**
 * Rolls a test Wealth pays for in part. The system takes every point of a test
 * from the ability, so what Wealth pays for passes through it; a test that
 * fails to roll leaves the ability and the Wealth as they were.
 * @param {any} item
 * @param {{spend: number, own: number, wealth: number}} paying
 * @param {() => Promise<unknown>} test the system's own
 */
export async function testPaid(item, { spend, own, wealth }, test) {
  if (!wealth) return void (await test());
  const lent = spend - own;
  await item.update({ "system.pool": Number(item.system.pool) + lent });
  try {
    await test();
  } catch (error) {
    // the system has put back what it took: only what passed through is left to take out
    await item.update({ "system.pool": Number(item.system.pool) - lent });
    throw error;
  }
  await spendWealth(item, wealth);
}

/** The number of points a board spends. */
const spendOf = (/** @type {HTMLInputElement} */ input) => /** @type {HTMLInputElement|null} */ (input.form?.querySelector("[name=spend], .sots-points [name=n]") ?? null);

/** Marks the points of the pile that Wealth pays, so they show as Wealth. */
const paidByWealth = (/** @type {HTMLInputElement} */ spend, /** @type {HTMLInputElement} */ wealth) => {
  spend.dataset.other = String(whole(wealth.value) * whole(wealth.dataset.gives));
  spend.dataset.otherColor = paletteColor("wealth");
};

// what the Wealth gives can be spent on this very test, and is put on its pile
document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (input?.name !== "wealth" || !input.closest?.(".sots-roll-dialog")) return;
  const spend = spendOf(input);
  const more = (whole(input.value) - whole(input.dataset.was)) * whole(input.dataset.gives);
  input.dataset.was = String(whole(input.value));
  if (!spend || !more) return;
  spend.max = String(Number(spend.max) + more);
  paidByWealth(spend, input);
  spend.value = String(Math.max(Number(spend.min), Number(spend.value) + more));
  spend.dispatchEvent(new Event("input", { bubbles: true }));
});

// fewer points on the pile need less Wealth: what is not needed goes back
document.addEventListener("change", (event) => {
  const spend = /** @type {HTMLInputElement} */ (event.target);
  if (!spend?.closest?.(".sots-roll-dialog") || !["spend", "n"].includes(spend.name)) return;
  const wealth = /** @type {HTMLInputElement|null} */ (spend.form?.querySelector("[name=wealth]") ?? null);
  const gives = whole(wealth?.dataset.gives);
  if (!wealth || !gives) return;
  const put = whole(wealth.value);
  const need = Math.min(put, Math.ceil(whole(spend.value) / gives));
  if (need === put) return;
  spend.max = String(Number(spend.max) - (put - need) * gives);
  wealth.value = wealth.dataset.was = String(need);
  paidByWealth(spend, wealth);
  drawStack(wealth);
  drawStack(spend);
});
