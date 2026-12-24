/**
 * The sheets' lock, turned by the pen on the title bar: while it is on, what sets a
 * foe or the party up is hidden (styles/sheet.css) or only read, and what play
 * spends, marks and rolls works as ever. A hero sheet has two kinds of editing
 * in its place (hero-sheet.mjs) and holds its form the same way. It holds the sheet alone: damage,
 * effects and an import write to a locked actor as to any other.
 */

/**
 * Holds a drawn sheet's form, or frees it.
 * @param {{element: HTMLElement, locked: boolean, isEditable: boolean}} sheet
 * @param {string} form the fields that hold still
 */
export function holdForm({ element, locked, isEditable }, form) {
  element.classList.toggle("is-locked", locked);
  for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (element.querySelectorAll(form))) {
    // only a line of text can be only read
    if (el.localName !== "textarea" && !["text", "number"].includes(el.type)) el.disabled = locked || !isEditable;
    else el.readOnly = locked;
  }
}
