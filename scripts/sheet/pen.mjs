/** The pen in a window's title bar, which opens it for editing and shuts it again. */
import { words } from "../text.mjs";

const t = words("Reference");

/**
 * Puts the pen beside a window's close button.
 * @param {any} app a window whose frame is being made
 * @param {string} action the window's own action it calls
 */
export function addPen(app, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "header-control icon fa-solid fa-pen";
  button.dataset.action = action;
  button.dataset.tooltip = t("Edit");
  button.setAttribute("aria-label", t("Edit"));
  app.window.close?.before(button);
}
