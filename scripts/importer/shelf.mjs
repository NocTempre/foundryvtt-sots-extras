/** Where a GM's own PDFs are kept on the server. */

/** The server folder a GM keeps their book PDFs in, for every world: `<book id>.pdf` is the whole record. */
export const SHELF = "sots-extras-books";

/** @returns {any} Foundry's own file picker, which also lists and writes the server's files */
export const picker = () => /** @type {any} */ (foundry).applications.apps.FilePicker.implementation;
