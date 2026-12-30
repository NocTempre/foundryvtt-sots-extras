/**
 * Places externalized Corruption scarred: the stage a scene stands at, kept
 * on the scene, set by the GM in its settings, on the screen's notes, or from
 * the card a sorcerer's outward spend posts. The worst spend sets the stage;
 * a smaller one changes nothing. What each stage does, how it heals and what
 * cleansing costs are the GM's table. The GM says who comes in, and it takes
 * their Morale, once in a scene; the heroes pay between them to cleanse it, a
 * stage at a time.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { playerName, seatName } from "../adventure/scene-names.mjs";
import { boardAsked } from "../sheet/board.mjs";
import { boardHead, sumRow, whoField } from "../sheet/board-parts.mjs";
import { save } from "../sheet/board-save.mjs";
import { lacksTrack } from "../sheet/layout.mjs";
import { ask } from "../sheet/ask.mjs";
import { bandNames, soakAgainst } from "./field.mjs";
import { reaches } from "./frenzy.mjs";
import { people } from "./air.mjs";
import { setTable } from "./rules.mjs";
import { askFor, onPaid, openFor } from "./spending.mjs";
import { getTable, paletteColor, paletteIcon } from "./table-store.mjs";
import { change, tell } from "./undo.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { whole as int } from "../numbers.mjs";
import { hurt } from "../sheet/tracks.mjs";

/** The scene's flag for whom it has hurt since the table came, by a hero's id or a token's. */
const HURT = "scarHurt";

const t = words("Scar");
const stages = () => getTable("corruptionStages");

/** The stage a scene stands at, 0 for none. */
export const scarOf = (/** @type {any} */ scene) => int(scene?.getFlag(MODULE_ID, "scar"));

/**
 * The table's row for a stage, its last for a stage past it.
 * @param {number} n
 */
const rowOf = (n) => /** @type {Record<string, any>|undefined} */ (stages().findLast((r) => int((/\d+/u.exec(String(r.stage)))?.[0]) <= n));

/**
 * A scene's scar as the GM's screen shows it; null while the stages are unset and the scene has none.
 * @param {any} scene
 */
export function scarView(scene) {
  const n = scarOf(scene);
  if (!scene || (!n && !stages().length)) return null;
  const row = (n && rowOf(n)) || {};
  return {
    n,
    effect: String(row.effect ?? ""),
    heals: String(row.heals ?? ""),
    cleanse: String(row.cleanse ?? ""),
    cleanses: row.ability ? t("CleanseWith", { ability: String(row.ability) }) : t("Cleanse"),
    enter: int(row.loss) ? t(row.lingers ? "Linger" : "Enter") : "",
    ask: int(row.cost) && row.ability ? t("Ask") : "",
  };
}

/**
 * @param {any} scene
 * @param {number} n
 */
export const setScar = (scene, n) => (int(n) ? scene.setFlag(MODULE_ID, "scar", int(n)) : scene.unsetFlag(MODULE_ID, "scar"));

const form = (/** @type {string} */ label, /** @type {string} */ control) => `<div class="form-group"><label>${esc(label)}</label>${control}</div>`;
const whole = (/** @type {string} */ name, /** @type {number} */ value) => `<input name="${name}" type="number" min="0" step="1" value="${value}">`;
const head = (/** @type {any} */ scene, /** @type {number} */ n) => boardHead({ name: t("Place", { n }), who: seatName(scene), color: paletteColor("corruption"), icon: paletteIcon("corruption") });

/**
 * What the board would save on a stage's row of the table.
 * @param {Record<string, any>} row
 * @param {Record<string, string|number>} now the cells as the board has them
 * @returns {import("../sheet/board-save.mjs").Saver[]}
 */
function saveRow(row, now) {
  const changed = Object.entries(now).filter(([k, v]) => String(row[k] ?? "") !== String(v));
  if (!changed.length) return [];
  const label = words("Rules.Table.corruptionStages");
  return [{
    says: `${t("Place", { n: String(row.stage) })}: ${changed.map(([k, v]) => `${label(k)} ${v}`).join(", ")}`,
    run: async () => {
      await setTable("corruptionStages", stages().map((r) => (r.stage === row.stage ? { ...r, ...Object.fromEntries(changed) } : r)));
      return {};
    },
  }];
}

/**
 * What a stage takes from whoever comes in.
 * @param {Record<string, any>} row
 * @param {boolean} dark
 */
const lossOf = (row, dark) => int((dark && row.dark) || row.loss);

/** @typedef {{stage: number, name: string, row: Record<string, any>}} Spot a place in the scene, by its range from where the sorcerer stood, and the stage it is at */
/** @typedef {ReturnType<typeof people>[number]} Person */

/** Where in a corrupted scene someone may come in: it is a stage less with each range from where the sorcerer stood. */
function spotsOf(/** @type {number} */ n) {
  const names = bandNames();
  /** @type {Spot[]} */
  const spots = Array.from({ length: Math.min(n, Math.max(1, names.length)) }, (_, i) => ({ stage: n - i, name: names[i] ?? "", row: rowOf(n - i) ?? {} }));
  return spots.filter((x) => int(x.row.loss));
}

const spotOf = (/** @type {Spot[]} */ spots, /** @type {Record<string, any>} */ got) => spots.find((x) => x.stage === Number(got.at)) ?? spots[0];

/** The cell of a stage's row the board's loss stands for: that of the dark, where it has one. */
const cellOf = (/** @type {Spot} */ { row }, /** @type {Record<string, any>} */ got) => ({ [got.dark && int(row.dark) ? "dark" : "loss"]: int(got.loss) });

/** Someone in a scene, by id: a hero is one person, with or without a token here; a foe's tokens are each their own. */
const idOf = (/** @type {Person} */ p) => String(p.hero?.id ?? p.uuid.split(".").at(-1));

/** Those a place may hurt, each picked or not: the heroes it has not hurt this scene, or whoever is selected. */
function crowdOf(/** @type {any} */ scene, /** @type {Person[]} */ all) {
  const been = scene.getFlag(MODULE_ID, HURT) ?? {};
  const some = all.some((p) => p.picked);
  return all.map((p) => {
    const was = Boolean(been[idOf(p)]);
    return { id: p.uuid, name: p.name, img: p.img, on: !was && (some ? p.picked : Boolean(p.hero)), note: was ? t("Already1") : "" };
  });
}

/** Keeps the board in step with the place picked and the dark. */
function followEnter(/** @type {HTMLFormElement} */ f, /** @type {Spot[]} */ spots) {
  const field = (/** @type {string} */ name) => /** @type {HTMLInputElement} */ (f.elements.namedItem(name));
  const look = (/** @type {Event} */ event) => {
    const from = /** @type {HTMLInputElement|null} */ (event.target)?.name ?? "";
    const { row } = spotOf(spots, { at: field("at").value });
    if (from === "at") field("grit").checked = Boolean(row.grit);
    if (from === "at" || from === "dark") field("loss").value = String(lossOf(row, field("dark").checked));
    const dark = /** @type {HTMLElement|null} */ (f.querySelector("[data-dark]"));
    if (dark) dark.hidden = !int(row.dark);
    const says = f.querySelector(".sots-scar-does");
    if (says) says.textContent = [row.lingers ? t("LingerDoes") : "", row.possess ? t("PossessDoes") : "", t("Once")].filter(Boolean).join(" ");
  };
  f.addEventListener("input", look);
  look(new Event("open"));
}

/**
 * Asks who comes in, where, and what it takes of them.
 * @param {any} scene
 * @param {Spot[]} spots
 * @param {ReturnType<typeof crowdOf>} crowd
 * @param {{asked: boolean, night: boolean}} how asked: whether the board is shown
 */
function askEnter(scene, spots, crowd, { asked, night }) {
  const n = scarOf(scene);
  const places = spots.map((x) => `<option value="${x.stage}">${esc(x.name ? t("Spot", { n: x.stage, range: x.name }) : t("Place", { n: x.stage }))}</option>`);
  return ask(
    t("Place", { n }),
    `${head(scene, n)
    + sumRow({
      title: t("Morale"),
      start: form(t("At"), `<select name="at">${places.join("")}</select>`),
      pieces: `<div class="form-group" data-dark><label>${esc(t("Dark"))}</label><input type="checkbox" name="dark" ${night ? "checked" : ""}></div>`,
      final: form(t("Loses"), whole("loss", lossOf(spots[0].row, night))),
    })
    }${form(t("Grit"), `<input type="checkbox" name="grit" ${spots[0].row.grit ? "checked" : ""}>`)}<p class="hint sots-scar-does"></p>${whoField(t("Who"), crowd)}`,
    t("Go"),
    {},
    {
      board: asked,
      many: ["who"],
      savers: (now) => {
        const spot = spotOf(spots, now);
        return saveRow(spot.row, cellOf(spot, now));
      },
      follow: (f) => {
        followEnter(f, spots);
      },
    },
  );
}

/** What a place does to one who comes in: the Morale they lose, or, where they may be possessed, the choice on a card of their own. */
function hurts(/** @type {Person} */ p, /** @type {Spot} */ { row }, /** @type {number} */ loss, /** @type {boolean} */ grit) {
  const soak = grit ? soakAgainst(p.actor, "morale", []) : 0;
  const left = Math.max(0, loss - soak);
  const chooses = Boolean(left && row.possess && p.hero);
  const lossWord = () => {
    if (chooses) return "Chooses";
    return soak ? "LostGrit" : "Lost";
  };
  return { p, left, chooses, line: t(lossWord(), { name: p.name, n: left, loss, grit: soak }) };
}

/**
 * The GM says who comes into a corrupted place, and it takes their Morale. A
 * click takes the heroes it has not hurt this scene, a right click asks.
 * @param {any} scene
 */
export async function enterScar(scene) {
  const right = boardAsked();
  const n = scarOf(scene);
  const spots = game.user?.isGM && rowOf(n) ? spotsOf(n) : [];
  if (!spots.length) return;
  // Foundry's own daylight and night are 0 and 1; in between, the GM says
  const level = Number(scene.environment?.darknessLevel ?? 0);
  const asked = right || (level > 0 && level < 1 && Boolean(int(spots[0].row.dark)));
  const all = people().filter((p) => !lacksTrack(p.actor, "morale"));
  const crowd = crowdOf(scene, all);
  if (!asked && crowd.every((p) => !p.on)) {
    void ui.notifications?.info(t("AllHurt"), { console: false });
    return;
  }
  const got = /** @type {any} */ (await askEnter(scene, spots, crowd, { asked, night: level > 0 }));
  if (!got) return;
  const spot = spotOf(spots, got);
  if (got.save) {
    await save(null, saveRow(spot.row, cellOf(spot, got)));
    return;
  }
  const loss = int(got.loss);
  const who = all.filter((p) => got.who.includes(p.uuid));
  if (!who.length || !loss) return;
  await comeIn(scene, spot, who.map((p) => hurts(p, spot, loss, Boolean(got.grit))), Boolean(got.dark));
}

/** Takes what a place takes of those who came in, and says so. */
async function comeIn(/** @type {any} */ scene, /** @type {Spot} */ spot, /** @type {ReturnType<typeof hurts>[]} */ those, /** @type {boolean} */ dark) {
  const place = playerName(scene);
  /** @type {import("./undo.mjs").Change[]} */
  const changes = [];
  for (const { p, left, chooses } of those) if (left && !chooses) changes.push(...(await hurt(p.actor, "morale", left)).changes);
  changes.push(...(await change(scene, Object.fromEntries(those.map(({ p }) => [`flags.${MODULE_ID}.${HURT}.${idOf(p)}`, true])))));
  const at = [spot.name, dark && int(spot.row.dark) ? t("Dark") : ""].filter(Boolean).join(", ");
  await tell(null, `<p><b>${esc(place)}</b>: ${esc(t("Place", { n: spot.stage }))}${at ? ` (${esc(at)})` : ""}</p><ul>${those.map((x) => `<li>${esc(x.line)}</li>`).join("")}</ul>`, { changes });
  // one who may be possessed chooses last, on a card of their own
  for (const { p, left, chooses } of those) if (chooses) await reaches(p.actor, place, left);
}

/**
 * The table has left the place, or its scene is over: it may hurt them again.
 * @param {any} scene
 */
export async function leaveScar(scene) {
  if (scene?.getFlag(MODULE_ID, HURT)) await scene.unsetFlag(MODULE_ID, HURT);
}

/**
 * Asks the heroes for the points that cleanse a place by a stage: a click by the table, a right click by a board.
 * @param {any} scene
 */
export async function cleanseScar(scene) {
  const asked = boardAsked();
  const n = scarOf(scene);
  const row = rowOf(n);
  if (!game.user?.isGM || !row) return;
  const open = openFor((x) => x.kind === "scar" && x.scene === scene.id && x.stage === n);
  if (open && !asked) {
    void ui.notifications?.info(t("Open"), { console: false });
    return;
  }
  const cells = (/** @type {Record<string, any>} */ got) => ({ ability: String(got.ability ?? "").trim(), cost: int(got.cost), least: int(got.least) });
  const got = /** @type {any} */ (await ask(
    t("Ask"),
    `${head(scene, n)}${form(t("With"), `<input name="ability" type="text" value="${esc(row.ability ?? "")}">`)}${form(t("Cost"), whole("cost", int(row.cost)))}${form(t("LeastAt"), whole("least", int(row.least)))}`,
    t("AskOk"),
    {},
    { board: asked, savers: (now) => saveRow(row, cells(now)) },
  ));
  if (!got) return;
  const now = cells(got);
  if (got.save) {
    await save(null, saveRow(row, now));
    return;
  }
  if (!now.ability || !now.cost) return;
  await askFor({ ability: now.ability, need: now.cost, least: now.least, what: t("ToCleanse", { name: playerName(scene), n, to: n - 1 }), then: { kind: "scar", scene: scene.id, stage: n } });
}

/**
 * Enough was paid: the place is a stage better, unless it has grown worse since.
 * @param {{scene: string, stage: number}} what
 */
async function cleansed({ scene: id, stage }) {
  const scene = /** @type {any} */ (game.scenes?.get(id));
  const n = scarOf(scene);
  // a payment undone after the next stage was cleansed too leaves an older charge open: it is worth a stage still
  if (!n || n > stage) return null;
  const changes = await change(scene, { [`flags.${MODULE_ID}.scar`]: n - 1 });
  return { changes, says: t(n > 1 ? "Eased" : "Clean", { name: playerName(scene), n: n - 1 }) };
}

/**
 * The scene's settings carry its stage, so it is set by hand there too.
 * @param {any} app
 * @param {HTMLElement} element
 */
function scarField(app, element) {
  if (element.querySelector(".sots-scene-scar") || !scarView(app.document)) return;
  const group = document.createElement("div");
  group.className = "form-group sots-scene-scar";
  group.innerHTML = `<label>${esc(t("Stage"))}</label><div class="form-fields"><input type="number" name="flags.${MODULE_ID}.scar" min="0" step="1" value="${scarOf(app.document)}"></div>`;
  (element.querySelector('[data-tab="basics"]:not(a, button)') ?? element.querySelector("form") ?? element).append(group);
}

/**
 * The button the GM scars the place with, under a card that says a sorcerer let Corruption out.
 * @param {number} n
 */
export const scarButton = (n) => (stages().length ? `<button type="button" data-sots-scar="${n}">${esc(t("Mark", { n }))}</button>` : "");

/**
 * @param {HTMLButtonElement} button
 */
async function onClick(button) {
  if (!game.user?.isGM) return;
  // the table's scene is Foundry's active one
  const scene = game.scenes.active;
  if (!scene) {
    void ui.notifications?.warn(t("NoScene"), { console: false });
    return;
  }
  const [was, n] = [scarOf(scene), int(button.dataset.sotsScar)];
  if (n > was) await setScar(scene, n);
  ui.notifications?.info(t(n > was ? "Marked" : "Already", { name: seatName(scene), n: Math.max(n, was) }), { console: false });
}

export function registerScars() {
  onPaid("scar", cleansed);
  Hooks.on("updateScene", (/** @type {any} */ scene, /** @type {any} */ changed) => {
    if (changed.active === false && game.users?.activeGM?.isSelf) void leaveScar(scene);
  });
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    scarField(app, element);
  });
  onCard((_message, html) => {
    if (!game.user?.isGM) html.querySelector("[data-sots-scar]")?.remove();
  });
  onPress("[data-sots-scar]", onClick);
}
