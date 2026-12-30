/** Where a GM's own PDFs are kept on the server. */

/** The server folder a GM keeps their book PDFs in, for every world: `<book id>.pdf` is the whole record. */
export const SHELF = "sots-extras-books";

/** @returns {any} Foundry's own file picker, which also lists and writes the server's files */
export const picker = () => /** @type {any} */ (foundry).applications.apps.FilePicker.implementation;

/** @returns {Promise<Map<string, string>>} the server's path of each book PDF it holds, by book id */
export async function held() {
  try {
    const { files } = await picker().browse("data", SHELF);
    return new Map(/** @type {string[]} */ (files).map((p) => [decodeURIComponent(p.split("/").pop() ?? "").toLowerCase(), p]).filter(([n]) => n.endsWith(".pdf")).map(([n, p]) => [n.slice(0, -".pdf".length), p]));
  } catch {
    return new Map(); // no folder yet
  }
}

/**
 * Puts a book's PDF in the server's folder, as the GM could by hand.
 * @param {string} id
 * @param {File} file
 * @returns {Promise<boolean>} whether the server took it
 */
export async function keepPdf(id, file) {
  try {
    await picker().createDirectory("data", SHELF);
  } catch {
    // it is there already
  }
  try {
    const res = await picker().upload("data", SHELF, new File([file], `${id}.pdf`, { type: "application/pdf" }), {}, { notify: false });
    return Boolean(res?.path);
  } catch {
    return false;
  }
}
