/** A hero's tab of the character keeper, made up and laid out as it is, for the tests: its cells by the spreadsheet's names, any of them changed. */
import { GENERAL, INVESTIGATIVE } from "../../scripts/sheet/layout.mjs";

const COLUMNS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"];
const ROWS = 46;
/** Where the keeper has headings, whoever the hero is. */
const HEADED = { A: [1, 2, 3, 5, 10, 11, 13, 14, 15, 17, 18, 19, 21, 29, 32, 33, 39], H: [1, 5, 6, 16, 21, 26, 31, 37] };
/** The first row of each run of abilities. */
const RUNS = { Social: 7, Sentinel: 17, Sorcerer: 22, Thief: 27, Warrior: 32 };

/**
 * @param {Record<string, string>} cells what the hero has, such as `{ B1: "A Hero" }`
 * @returns {string[][]}
 */
export function keeperTab(cells) {
  /** @type {Record<string, string>} */
  const all = { I2: "Health", I3: "Morale" };
  for (const [column, rows] of Object.entries(HEADED)) for (const row of rows) all[`${column}${row}`] = "Heading";
  for (const { group, abilities } of INVESTIGATIVE) for (const [i, name] of abilities.entries()) all[`I${RUNS[/** @type {keyof typeof RUNS} */ (group)] + i}`] = `${name} (mine)`;
  for (const [i, { name }] of GENERAL.entries()) all[`I${38 + i}`] = name;
  Object.assign(all, cells);
  return Array.from({ length: ROWS }, (_, row) => COLUMNS.map((column) => all[`${column}${row + 1}`] ?? ""));
}

/** Its cells as a spreadsheet saves them, or with "\t" copies them. */
export const keeperText = (/** @type {string[][]} */ rows, by = ",") => rows.map((r) => r.map((c) => (/["\n]/u.test(c) || c.includes(by) ? `"${c.replaceAll("\"", "\"\"")}"` : c)).join(by)).join("\r\n");
