/**
 * The viewed scene's accent: one colour the GM picks in the scene's settings,
 * drawn as a thin band under each hero sheet's title bar, the underline of the
 * sheet's open page and the top edge of the scene screen. The rules' Scene
 * accents table keeps the ready-made ones (Night). It is set as a CSS
 * variable on the document, with a mark on the body so the band shows only
 * while the viewed scene has one.
 */
import { getTable } from "../rules/table-store.mjs";
import { MODULE_ID } from "./pack.mjs";

const t = (/** @type {string} */ key) => game.i18n?.localize(`SOTS-EXTRAS.Accent.${key}`) ?? key;
const accentOf = (/** @type {any} */ scene) => String(scene?.getFlag?.(MODULE_ID, "accent") ?? "");

/** @param {any} scene the viewed scene, if any */
function setAccent(scene) {
  const colour = foundry.utils.Color.fromString(accentOf(scene));
  const root = document.documentElement.style;
  if (colour.valid) {
    root.setProperty("--sots-extras-accent", colour.css);
    document.body.dataset.sotsExtrasAccent = "";
  } else {
    root.removeProperty("--sots-extras-accent");
    delete document.body.dataset.sotsExtrasAccent;
  }
}

/**
 * A ready-made accent: a button that puts its colour in the picker.
 * @param {Record<string, any>} row
 * @param {any} picker
 */
function readyMade({ name, color }, picker) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sots-ready-accent";
  button.style.setProperty("--sots-extras-dot", String(color));
  button.textContent = String(name);
  button.addEventListener("click", () => (picker.value = String(color)));
  return button;
}

/**
 * The accent's field in a scene's settings, under Basics.
 * @param {any} app
 * @param {HTMLElement} element
 */
function accentField(app, element) {
  if (element.querySelector(".sots-scene-accent")) return;
  const basics = element.querySelector('.tab[data-tab="basics"]');
  if (!basics) return;
  const group = document.createElement("div");
  group.className = "form-group sots-extras sots-scene-accent";
  const label = document.createElement("label");
  label.textContent = t("Label");
  const fields = document.createElement("div");
  fields.className = "form-fields";
  const picker = document.createElement("color-picker");
  picker.setAttribute("name", `flags.${MODULE_ID}.accent`);
  picker.setAttribute("value", accentOf(app.document));
  fields.append(picker, ...getTable("sceneAccents").filter((r) => r.name && r.color).map((r) => readyMade(r, picker)));
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = t("Hint");
  group.append(label, fields, hint);
  basics.append(group);
}

export function registerAccent() {
  Hooks.once("ready", () => setAccent(game.scenes?.viewed));
  Hooks.on("canvasReady", (/** @type {any} */ canvas) => setAccent(canvas.scene));
  Hooks.on("updateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    if (scene.isView && foundry.utils.hasProperty(change, `flags.${MODULE_ID}.accent`)) setAccent(scene);
  });
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => accentField(app, element));
}
